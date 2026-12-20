-- =============================================================================
-- World of Ideas: Claude's feed scan (AI job "feed_scan")
--
-- The For You order, and the swipe feed built on it, already has room for two
-- AI numbers per idea in idea_ai_signals: quality (0 to 1, worth up to the
-- "AI quality" weight, 20 points by default) and spam risk (cuts up to the
-- "Spam penalty" share of the score). Until now only the post review filled
-- them, and only for ideas in their first 3 days, so older ideas never got
-- quality points. This job reads every live idea that has no rating yet, or
-- whose words changed since it was rated, a few at a time.
--
--   * Off until an admin turns it on (Founder home > Claude, "Feed scan").
--   * Its own monthly limit ($5 by default, ai_job_caps) inside the main cap.
--   * It saves the two numbers, suggested tags and a one-line reason. Hiding an
--     idea is only ever a suggestion in ranking_review_queue for a person.
--   * Demo ideas (is_seed), ideas staff hid, and anything with a child-safety
--     report are left out.
--   * The post review hashes the same text, so an idea it already rated is
--     not read twice.
--
-- 1. The job: allowed in ai_usage, a model, off in ai_settings
-- 2. Per-job monthly limits
-- 3. The work list and saving results (server only)
-- 4. Schedule
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The job
-- -----------------------------------------------------------------------------
-- Keep every job any other migration added (they are in the settings row or
-- already in the usage log) and add feed_scan.
do $$
declare v_jobs text[];
begin
  select array_agg(distinct j order by j) into v_jobs from (
    select unnest(array['post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'feed_scan']) j
    union select jsonb_object_keys(models) from public.ai_settings
    union select jsonb_object_keys(jobs) from public.ai_settings
    union select job from public.ai_usage
  ) x;
  alter table public.ai_usage drop constraint if exists ai_usage_job_check;
  execute format('alter table public.ai_usage add constraint ai_usage_job_check check (job = any (%L::text[]))', v_jobs);
end $$;

update public.ai_settings set
  models = models || jsonb_build_object('feed_scan', 'claude-opus-5-5'),
  jobs   = jobs || jsonb_build_object('feed_scan', false)
where id = 1 and not (jobs ? 'feed_scan');

-- set_ai_settings used a fixed list of job names. Accept every job the
-- settings row knows, so a job added by a later migration works without
-- rewriting this function again.
create or replace function public.set_ai_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_models jsonb;
  v_jobs   jsonb;
  k text; v text;
  c_models constant text[] := array['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
  c_jobs   text[];
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select models, jobs into v_models, v_jobs from public.ai_settings where id = 1 for update;
  select array_agg(x) into c_jobs from (select jsonb_object_keys(v_jobs) x union select jsonb_object_keys(v_models)) y;
  if p_patch ? 'models' then
    for k, v in select * from jsonb_each_text(p_patch->'models') loop
      if not k = any(c_jobs) then raise exception 'unknown AI job %', k; end if;
      if not v = any(c_models) then raise exception 'unknown model %', v; end if;
      v_models := jsonb_set(v_models, array[k], to_jsonb(v));
    end loop;
  end if;
  if p_patch ? 'jobs' then
    for k, v in select * from jsonb_each_text(p_patch->'jobs') loop
      if not k = any(c_jobs) then raise exception 'unknown AI job %', k; end if;
      v_jobs := jsonb_set(v_jobs, array[k], to_jsonb(v::boolean));
    end loop;
  end if;
  update public.ai_settings set
    enabled           = coalesce((p_patch->>'enabled')::boolean, enabled),
    monthly_cap_cents = coalesce((p_patch->>'monthly_cap_cents')::integer, monthly_cap_cents),
    post_review_mode  = coalesce(p_patch->>'post_review_mode', post_review_mode),
    models = v_models, jobs = v_jobs,
    updated_by = auth.uid(), updated_at = now()
  where id = 1;
  return public.founder_ai_budget();
end $$;

-- -----------------------------------------------------------------------------
-- 2. Per-job monthly limits (inside the main monthly cap)
-- -----------------------------------------------------------------------------
create table public.ai_job_caps (
  job        text primary key,
  cap_cents  integer not null check (cap_cents between 0 and 100000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.ai_job_caps enable row level security;
create policy ai_job_caps_admin_read on public.ai_job_caps for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.ai_job_caps from anon, authenticated;

insert into public.ai_job_caps (job, cap_cents) values ('feed_scan', 500) on conflict (job) do nothing;

create function public.woi_ai_job_spent_cents(p_job text)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_cents), 0) from public.ai_usage
  where job = p_job and created_at >= public.woi_ai_month_start();
$$;
revoke execute on function public.woi_ai_job_spent_cents(text) from public, anon, authenticated;

-- Each limited job with its limit and what it spent this month (admins, server).
create function public.ai_job_caps_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  return coalesce((select jsonb_object_agg(c.job, jsonb_build_object(
      'cap_cents', c.cap_cents,
      'spent_cents', round(public.woi_ai_job_spent_cents(c.job), 2)))
    from public.ai_job_caps c), '{}'::jsonb);
end $$;

-- Set one job's monthly limit, in cents (admins). The job must be one the AI
-- settings know.
create function public.set_ai_job_cap(p_job text, p_cents integer)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if not exists (select 1 from public.ai_settings s where s.id = 1 and (s.jobs ? p_job or s.models ? p_job)) then
    raise exception 'unknown AI job %', p_job;
  end if;
  if p_cents is null or p_cents < 0 or p_cents > 100000 then
    raise exception 'the limit must be between $0 and $1,000';
  end if;
  insert into public.ai_job_caps (job, cap_cents, updated_by, updated_at)
  values (p_job, p_cents, auth.uid(), now())
  on conflict (job) do update set cap_cents = excluded.cap_cents, updated_by = excluded.updated_by, updated_at = now();
  return public.ai_job_caps_overview();
end $$;
revoke execute on function public.ai_job_caps_overview(), public.set_ai_job_cap(text, integer) from public, anon;

-- -----------------------------------------------------------------------------
-- 3. The work list and saving results (the Edge Function, service role)
-- -----------------------------------------------------------------------------
-- The words Claude reads for an idea. Same text the post review hashes.
create function public.woi_idea_scan_text(i public.ideas)
returns text language sql immutable as $$
  select left(coalesce(i.title, '') || E'\n\n' || coalesce(i.description, '') || E'\n\n' || coalesce(i.markdown_body, ''), 4000);
$$;

-- Live ideas with no rating, or whose words changed since: never-rated first,
-- then the ones highest in the feed. {skip} when the job's own limit is used up.
create function public.founder_ai_feed_scan_queue(p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cap numeric;
  v_spent numeric;
  v_items jsonb;
  v_waiting integer;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  select cap_cents into v_cap from public.ai_job_caps where job = 'feed_scan';
  v_spent := public.woi_ai_job_spent_cents('feed_scan');
  if v_cap is not null and v_spent >= v_cap then
    return jsonb_build_object('skip', 'the feed scan''s own monthly limit is used up',
      'items', '[]'::jsonb, 'spent_cents', round(v_spent, 2), 'cap_cents', v_cap);
  end if;

  with due as (
    select i.id, md5(public.woi_idea_scan_text(i)) hash, public.woi_idea_scan_text(i) body,
           i.category, i.stage, i.tags,
           coalesce(i.title_image, '') <> '' has_image,
           floor(extract(epoch from (now() - i.created_at)) / 86400)::integer age_days,
           r.score, a.idea_id is not null rated
    from public.ideas i
    join public.woi_idea_rank_scores(null) r on r.idea_id = i.id
    left join public.idea_ai_signals a on a.idea_id = i.id
    where not i.is_seed
      and not r.hidden
      and length(trim(coalesce(i.title, '') || coalesce(i.description, '') || coalesce(i.markdown_body, ''))) > 0
      and (a.idea_id is null or a.content_hash is distinct from md5(public.woi_idea_scan_text(i)))
      and not public.woi_has_child_safety('idea', i.id::text)
  ), picked as (
    select * from due order by rated, score desc nulls last, id
    limit least(greatest(coalesce(p_limit, 30), 1), 100)
  )
  select (select count(*) from due),
         coalesce((select jsonb_agg(jsonb_build_object(
             'id', d.id, 'hash', d.hash, 'body', d.body, 'category', d.category, 'stage', d.stage,
             'tags', to_jsonb(coalesce(d.tags, '{}')), 'has_image', d.has_image, 'age_days', d.age_days)
             order by d.rated, d.score desc nulls last, d.id) from picked d), '[]'::jsonb)
    into v_waiting, v_items;
  return jsonb_build_object('items', v_items, 'waiting', v_waiting,
    'spent_cents', round(v_spent, 2), 'cap_cents', v_cap);
end $$;

-- Save Claude's ratings. p_scores: [{idea_id, hash, quality, spam_risk, tags,
-- summary, reason}] or [{idea_id, hash, unrated: true, reason}] when Claude
-- could not rate one. A rating is only saved while the idea still has the
-- words Claude read. abuse_flags stay as the post review left them. Spam risk
-- of 0.9 or more queues a "hide" suggestion for staff; nothing is hidden here.
create function public.founder_ai_record_feed_scan(p_scores jsonb, p_model text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s jsonb;
  v_id uuid;
  v_q numeric;
  v_spam numeric;
  v_tags text[];
  v_saved integer := 0;
  v_unrated integer := 0;
  v_stale integer := 0;
  v_bad integer := 0;
  v_hide integer := 0;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  for s in select * from jsonb_array_elements(case when jsonb_typeof(p_scores) = 'array' then p_scores else '[]'::jsonb end) loop
    begin
      v_id := (s->>'idea_id')::uuid;
    exception when others then
      v_bad := v_bad + 1;
      continue;
    end;
    if not exists (select 1 from public.ideas i
                   where i.id = v_id and not i.is_seed
                     and md5(public.woi_idea_scan_text(i)) = coalesce(s->>'hash', '')) then
      v_stale := v_stale + 1;
      continue;
    end if;

    if coalesce((s->>'unrated')::boolean, false) then
      insert into public.idea_ai_signals (idea_id, quality, spam_risk, suggested_tags, summary, reason, model, content_hash, scanned_at)
      values (v_id, null, null, '{}', null, left(coalesce(s->>'reason', 'Claude could not rate this idea.'), 400), left(p_model, 60), s->>'hash', now())
      on conflict (idea_id) do update set quality = null, spam_risk = null, suggested_tags = '{}', summary = null,
        reason = excluded.reason, model = excluded.model, content_hash = excluded.content_hash, scanned_at = now();
      v_unrated := v_unrated + 1;
      continue;
    end if;

    if jsonb_typeof(s->'quality') <> 'number' or jsonb_typeof(s->'spam_risk') <> 'number' then
      v_bad := v_bad + 1;
      continue;
    end if;
    v_q := least(greatest((s->>'quality')::numeric, 0), 1);
    v_spam := least(greatest((s->>'spam_risk')::numeric, 0), 1);
    select coalesce(array_agg(distinct t), '{}') into v_tags from (
      select left(lower(trim(x)), 30) t
      from jsonb_array_elements_text(case when jsonb_typeof(s->'tags') = 'array' then s->'tags' else '[]'::jsonb end) x
      where trim(x) <> '' limit 5
    ) z;

    insert into public.idea_ai_signals (idea_id, quality, spam_risk, suggested_tags, summary, reason, model, content_hash, scanned_at)
    values (v_id, v_q, v_spam, v_tags, left(s->>'summary', 300), left(s->>'reason', 600), left(p_model, 60), s->>'hash', now())
    on conflict (idea_id) do update set quality = excluded.quality, spam_risk = excluded.spam_risk,
      suggested_tags = excluded.suggested_tags, summary = excluded.summary, reason = excluded.reason,
      model = excluded.model, content_hash = excluded.content_hash, scanned_at = now();
    v_saved := v_saved + 1;

    if v_spam >= 0.9 then
      insert into public.ranking_review_queue (idea_id, action, payload, reason, source)
      values (v_id, 'hide', '{}'::jsonb, left('Claude feed scan: likely spam. ' || coalesce(s->>'reason', ''), 400), 'ai')
      on conflict (idea_id, action) where status = 'pending'
      do update set reason = excluded.reason, created_at = now();
      v_hide := v_hide + 1;
    end if;
  end loop;
  return jsonb_build_object('saved', v_saved, 'unrated', v_unrated, 'stale', v_stale, 'bad', v_bad, 'hide_suggested', v_hide);
end $$;

revoke execute on function
  public.woi_idea_scan_text(public.ideas),
  public.founder_ai_feed_scan_queue(integer),
  public.founder_ai_record_feed_scan(jsonb, text)
from public, anon, authenticated;
grant execute on function
  public.founder_ai_feed_scan_queue(integer),
  public.founder_ai_record_feed_scan(jsonb, text)
to service_role;

-- -----------------------------------------------------------------------------
-- 4. Schedule: hourly at :45, and only when an admin has it on.
-- -----------------------------------------------------------------------------
create function public.woi_feed_scan_kick()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.ai_settings s
                 where s.id = 1 and s.enabled and coalesce((s.jobs->>'feed_scan')::boolean, false)) then
    return;
  end if;
  perform public.woi_founder_ai_kick('feed_scan');
end $$;
revoke execute on function public.woi_feed_scan_kick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('woi-ai-feed-scan', '45 * * * *', 'select public.woi_feed_scan_kick()');
    exception when others then
      raise notice 'pg_cron schedule not created: %', sqlerrm;
    end;
  end if;
end $$;
