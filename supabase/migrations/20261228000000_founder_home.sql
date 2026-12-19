-- =============================================================================
-- Founder home: the overseer screen for the site's leader.
--
--   1. AI settings, usage log and the monthly spend cap
--   2. AI suggestions (Claude suggests, a person approves) and how approval applies
--   3. AI digests (morning summary, weekly feed review) and the ask-box history
--   4. Read-only lookups Claude uses, and the post-review work list
--   5. Founder notes (private), the docs library and the pitch
--   6. Feature switches, launch milestones and automatic unlocks
--   7. Campaign board
--   8. Site controls: emergency switches and the site banner
--   9. The home snapshot and launch overview the screen reads
--  10. Schedules (pg_cron), each guarded so local Postgres still applies this
--
-- Rules this file keeps:
--   * Claude never changes anything itself. Its output lands in ai_suggestions
--     (or the existing ranking_review_queue) and a person approves it.
--   * Approving runs the same staff functions a person uses (moderate_content,
--     woi_hold_target, set_feed_ranking_weight), with the same checks.
--   * Nothing here touches money. Fund checks are notes for the council.
--   * Child-safety items never get an AI verdict a person could approve.
--   * The Edge Function (supabase/functions/founder-ai) holds the API key and
--     talks to Claude; this file only stores what it sends back.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Helpers
-- -----------------------------------------------------------------------------
create function public.woi_notify_admins(p_type text, p_message text, p_link text default '/admin')
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, actor_id, type, message, link)
  select p.id, null, p_type, p_message, p_link
  from public.profiles p where p.role = 'admin' and not p.is_banned;
$$;
revoke execute on function public.woi_notify_admins(text, text, text) from public, anon, authenticated;

-- The month the cap counts against, in the founder's time zone.
create function public.woi_ai_month_start()
returns timestamptz language sql stable as $$
  select (date_trunc('month', now() at time zone 'America/Phoenix')) at time zone 'America/Phoenix';
$$;

-- -----------------------------------------------------------------------------
-- 1. AI settings, usage and the cap
-- -----------------------------------------------------------------------------
create table public.ai_settings (
  id                 integer primary key default 1 check (id = 1),
  enabled            boolean not null default false,
  monthly_cap_cents  integer not null default 7500 check (monthly_cap_cents between 0 and 100000),
  -- Model per job. Every job starts on Claude Opus 5.5.
  models             jsonb not null default '{"post_review":"claude-opus-5-5","ask":"claude-opus-5-5","summary":"claude-opus-5-5","feed_review":"claude-opus-5-5","fund_check":"claude-opus-5-5"}'::jsonb,
  -- 'single': post review uses models.post_review for every post.
  -- 'haiku_first': Claude Haiku 5.5 first, models.post_review re-checks unsure ones.
  post_review_mode   text not null default 'single' check (post_review_mode in ('single', 'haiku_first')),
  -- Fund checks start off: money and legal work waits for the Idea Fund wave.
  jobs               jsonb not null default '{"post_review":true,"ask":true,"summary":true,"feed_review":true,"fund_check":false}'::jsonb,
  cap_notified_month date,
  updated_by         uuid references public.profiles(id) on delete set null,
  updated_at         timestamptz not null default now()
);
insert into public.ai_settings (id) values (1);
alter table public.ai_settings enable row level security;
create policy ai_settings_admin_read on public.ai_settings for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.ai_settings from anon, authenticated;

create table public.ai_usage (
  id                 bigserial primary key,
  job                text not null check (job in ('post_review', 'ask', 'summary', 'feed_review', 'fund_check')),
  model              text not null,
  input_tokens       integer not null default 0,
  output_tokens      integer not null default 0,
  cache_read_tokens  integer not null default 0,
  cache_write_tokens integer not null default 0,
  cost_cents         numeric(12, 4) not null default 0,
  user_id            uuid references public.profiles(id) on delete set null,
  ok                 boolean not null default true,
  note               text,
  created_at         timestamptz not null default now()
);
create index idx_ai_usage_created on public.ai_usage (created_at desc);
alter table public.ai_usage enable row level security;
create policy ai_usage_admin_read on public.ai_usage for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.ai_usage from anon, authenticated;

create function public.woi_ai_spent_cents()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_cents), 0) from public.ai_usage where created_at >= public.woi_ai_month_start();
$$;

-- What the Edge Function checks before every call (service role or an admin).
create function public.founder_ai_budget()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.ai_settings; v_spent numeric;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  select * into s from public.ai_settings where id = 1;
  v_spent := public.woi_ai_spent_cents();
  return jsonb_build_object(
    'enabled', s.enabled,
    'cap_cents', s.monthly_cap_cents,
    'spent_cents', round(v_spent, 2),
    'remaining_cents', greatest(round(s.monthly_cap_cents - v_spent, 2), 0),
    'over_cap', v_spent >= s.monthly_cap_cents,
    'models', s.models,
    'jobs', s.jobs,
    'post_review_mode', s.post_review_mode,
    'by_job', coalesce((select jsonb_object_agg(job, jsonb_build_object('cents', round(c, 2), 'calls', n)) from (
        select job, sum(cost_cents) c, count(*) n from public.ai_usage
        where created_at >= public.woi_ai_month_start() group by job) x), '{}'::jsonb)
  );
end $$;

-- Change AI settings (admins). Only the keys given change.
create function public.set_ai_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_models jsonb;
  v_jobs   jsonb;
  k text; v text;
  c_models constant text[] := array['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
  c_jobs   constant text[] := array['post_review', 'ask', 'summary', 'feed_review', 'fund_check'];
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select models, jobs into v_models, v_jobs from public.ai_settings where id = 1 for update;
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

-- The Edge Function logs every model call here (service role).
create function public.founder_ai_log_usage(
  p_job text, p_model text, p_input integer, p_output integer, p_cache_read integer, p_cache_write integer,
  p_cost_cents numeric, p_user uuid default null, p_ok boolean default true, p_note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.ai_settings; v_spent numeric; v_month date := (now() at time zone 'America/Phoenix')::date;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  insert into public.ai_usage (job, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_cents, user_id, ok, note)
  values (p_job, p_model, coalesce(p_input, 0), coalesce(p_output, 0), coalesce(p_cache_read, 0), coalesce(p_cache_write, 0),
          greatest(coalesce(p_cost_cents, 0), 0), p_user, coalesce(p_ok, true), left(p_note, 300));
  select * into s from public.ai_settings where id = 1 for update;
  v_spent := public.woi_ai_spent_cents();
  if v_spent >= s.monthly_cap_cents
     and (s.cap_notified_month is null or date_trunc('month', s.cap_notified_month) <> date_trunc('month', v_month)) then
    update public.ai_settings set cap_notified_month = v_month where id = 1;
    perform public.woi_notify_admins('ai',
      format('Claude reached this month''s $%s cap, so AI jobs are paused until the 1st. Everything else keeps working.',
             to_char(s.monthly_cap_cents / 100.0, 'FM999990.00')));
  end if;
  return jsonb_build_object('spent_cents', round(v_spent, 2), 'over_cap', v_spent >= s.monthly_cap_cents);
end $$;

-- -----------------------------------------------------------------------------
-- 2. Suggestions
-- -----------------------------------------------------------------------------
create table public.ai_suggestions (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('post_review', 'feed_weight', 'fund_check')),
  target_type   text not null,
  target_id     text not null,
  title         text not null,
  body          text not null default '',
  -- post_review: {action: remove|hold|release|escalate, category}
  -- feed_weight: {key, value, current}
  -- fund_check:  {checks: [{rule, ok, note}], questions: [..]}
  payload       jsonb not null default '{}'::jsonb,
  confidence    numeric check (confidence between 0 and 1),
  model         text,
  status        text not null default 'pending' check (status in ('pending', 'applied', 'dismissed')),
  created_at    timestamptz not null default now(),
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  decision_note text
);
create unique index uq_ai_suggestions_pending on public.ai_suggestions (kind, target_type, target_id) where status = 'pending';
create index idx_ai_suggestions_status on public.ai_suggestions (status, created_at desc);
alter table public.ai_suggestions enable row level security;
create policy ai_suggestions_staff_read on public.ai_suggestions for select to authenticated
  using (public.woi_is_admin(auth.uid())
         or (kind = 'post_review' and public.woi_is_admin_or_moderator(auth.uid())));
revoke insert, update, delete on public.ai_suggestions from anon, authenticated;

create function public.woi_has_child_safety(p_type text, p_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.reports where target_type = p_type and target_id = p_id and status = 'open'
      and public.woi_report_category(reason) = 'child_safety'
    union all
    select 1 from public.content_flags where target_type = p_type and target_id = p_id and status = 'open'
      and category = 'child_safety');
$$;

-- Approve (apply) or dismiss one suggestion. p_payload, when given, replaces
-- fields of the suggestion first ("Change" in the screen: a different action,
-- category or weight value).
create function public.decide_ai_suggestion(p_id uuid, p_approve boolean, p_note text default null, p_payload jsonb default null)
returns public.ai_suggestions language plpgsql security definer set search_path = public as $$
declare
  s public.ai_suggestions;
  v_me uuid := auth.uid();
  v_action text;
  v_cat text;
  v_held boolean;
  t record;
begin
  select * into s from public.ai_suggestions where id = p_id for update;
  if not found then raise exception 'no such suggestion'; end if;
  if s.kind = 'post_review' then
    if not public.woi_is_admin_or_moderator(v_me) then raise exception 'forbidden: moderators only'; end if;
  elsif not public.woi_is_admin(v_me) then
    raise exception 'forbidden: admins only';
  end if;
  if s.status <> 'pending' then raise exception 'this suggestion was already decided'; end if;
  if p_payload is not null then s.payload := s.payload || p_payload; end if;

  if not p_approve then
    update public.ai_suggestions set status = 'dismissed', decided_by = v_me, decided_at = now(),
           decision_note = left(p_note, 500), payload = s.payload
     where id = p_id returning * into s;
    return s;
  end if;

  if s.kind = 'post_review' then
    v_action := s.payload->>'action';
    v_cat := nullif(s.payload->>'category', '');
    if v_action <> 'escalate' and public.woi_has_child_safety(s.target_type, s.target_id) then
      raise exception 'This post has a child-safety report. Decide it in the Safety Queue instead.';
    end if;
    if v_action = 'remove' then
      perform public.moderate_content(s.target_type, s.target_id, 'remove', v_cat, 'none',
                                      coalesce(p_note, 'Approved from a Claude suggestion'));
    elsif v_action = 'release' then
      perform public.moderate_content(s.target_type, s.target_id, 'release', v_cat, 'none',
                                      coalesce(p_note, 'Approved from a Claude suggestion'));
    elsif v_action = 'hold' then
      select * into t from public.woi_safety_target_table(s.target_type);
      if not found or not t.holdable then
        raise exception 'This kind of post can''t be held. Remove it or leave it up.';
      end if;
      v_held := public.woi_hold_target(s.target_type, s.target_id,
                                       coalesce(p_note, 'Held by a moderator after a Claude suggestion'), v_cat, v_me);
      if not v_held then raise exception 'This post is already held or no longer exists.'; end if;
    elsif v_action not in ('escalate', 'keep') then
      raise exception 'unknown action %', v_action;
    end if;
  elsif s.kind = 'feed_weight' then
    perform public.set_feed_ranking_weight(s.payload->>'key', (s.payload->>'value')::numeric);
  end if;
  -- fund_check: approving only records that the council saw it. No money moves.

  update public.ai_suggestions set status = 'applied', decided_by = v_me, decided_at = now(),
         decision_note = left(p_note, 500), payload = s.payload
   where id = p_id returning * into s;
  return s;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Digests and the ask-box history
-- -----------------------------------------------------------------------------
create table public.ai_digests (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('morning', 'feed_review', 'weekly')),
  for_date   date not null,
  headline   text not null,
  body       text not null default '',
  model      text,
  created_at timestamptz not null default now(),
  unique (kind, for_date)
);
alter table public.ai_digests enable row level security;
create policy ai_digests_admin_read on public.ai_digests for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.ai_digests from anon, authenticated;

create table public.ai_questions (
  id         uuid primary key default gen_random_uuid(),
  asker_id   uuid not null references public.profiles(id) on delete cascade,
  question   text not null check (char_length(question) between 1 and 2000),
  answer     text not null default '',
  lookups    text[] not null default '{}',
  model      text,
  cost_cents numeric(12, 4) not null default 0,
  created_at timestamptz not null default now()
);
create index idx_ai_questions_asker on public.ai_questions (asker_id, created_at desc);
alter table public.ai_questions enable row level security;
create policy ai_questions_own on public.ai_questions for select to authenticated
  using (asker_id = auth.uid());
revoke insert, update, delete on public.ai_questions from anon, authenticated;

create function public.founder_ai_save_digest(p_kind text, p_for_date date, p_headline text, p_body text, p_model text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  insert into public.ai_digests (kind, for_date, headline, body, model)
  values (p_kind, p_for_date, left(p_headline, 300), left(p_body, 8000), p_model)
  on conflict (kind, for_date) do update set headline = excluded.headline, body = excluded.body,
    model = excluded.model, created_at = now()
  returning id into v_id;
  return v_id;
end $$;

create function public.founder_ai_save_question(p_asker uuid, p_question text, p_answer text, p_lookups text[], p_model text, p_cost numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  insert into public.ai_questions (asker_id, question, answer, lookups, model, cost_cents)
  values (p_asker, left(p_question, 2000), left(p_answer, 12000), coalesce(p_lookups, '{}'), p_model, coalesce(p_cost, 0))
  returning id into v_id;
  return v_id;
end $$;

-- Store one suggestion from Claude (service role). Pending suggestions on the
-- same thing are refreshed, not duplicated.
create function public.founder_ai_suggest(
  p_kind text, p_target_type text, p_target_id text, p_title text, p_body text, p_payload jsonb,
  p_confidence numeric, p_model text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if p_kind = 'feed_weight' then
    if not exists (select 1 from public.feed_ranking_weights where key = p_target_id) then
      raise exception 'unknown weight %', p_target_id;
    end if;
    v_payload := v_payload || jsonb_build_object('key', p_target_id,
      'current', (select value from public.feed_ranking_weights where key = p_target_id));
  end if;
  insert into public.ai_suggestions (kind, target_type, target_id, title, body, payload, confidence, model)
  values (p_kind, p_target_type, p_target_id, left(p_title, 200), left(coalesce(p_body, ''), 2000), v_payload,
          least(greatest(p_confidence, 0), 1), p_model)
  on conflict (kind, target_type, target_id) where status = 'pending'
  do update set title = excluded.title, body = excluded.body, payload = excluded.payload,
                confidence = excluded.confidence, model = excluded.model, created_at = now()
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- 4. What Claude reads
-- -----------------------------------------------------------------------------
-- Every post Claude has looked at, so an unchanged post is not read twice.
create table public.ai_reviewed (
  target_type  text not null,
  target_id    text not null,
  content_hash text not null,
  verdict      text not null,
  reviewed_at  timestamptz not null default now(),
  primary key (target_type, target_id)
);
alter table public.ai_reviewed enable row level security;
create policy ai_reviewed_staff_read on public.ai_reviewed for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.ai_reviewed from anon, authenticated;

-- The next posts for Claude to review (service role): new real ideas, comments
-- from accounts under 7 days old, and reported posts. Seed content and anything
-- with a child-safety report or flag are left out.
create function public.founder_ai_review_queue(p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  with cand as (
    select 'idea'::text target_type, i.id::text target_id, 'new_idea'::text why, i.author_id,
           left(coalesce(i.title, '') || E'\n\n' || coalesce(i.description, '') || E'\n\n' || coalesce(i.markdown_body, ''), 4000) body,
           i.created_at, false held
    from public.ideas i
    where not i.is_seed and i.created_at > now() - interval '3 days'
    union all
    select 'idea_comment', c.id::text, 'new_account_comment', c.user_id, left(c.text, 2000), c.created_at, c.held_at is not null
    from public.idea_comments c join public.profiles p on p.id = c.user_id
    where c.created_at > now() - interval '1 day' and p.created_at > now() - interval '7 days' and not p.is_seed
    union all
    select r.target_type, r.target_id, 'reported', t.author_id, left(coalesce(t.preview, ''), 2000), min(r.created_at), false
    from public.reports r
    cross join lateral public.woi_report_target(r.target_type, r.target_id) t
    where r.status = 'open' and r.target_type <> 'profile'
    group by r.target_type, r.target_id, t.author_id, t.preview
  ), scored as (
    select c.*, md5(c.body) hash
    from cand c
    where length(trim(c.body)) > 0
      and not public.woi_has_child_safety(c.target_type, c.target_id)
  )
  select coalesce(jsonb_agg(x order by x->>'why' = 'reported' desc, x->>'created_at'), '[]'::jsonb) into v from (
    select jsonb_build_object(
      'target_type', s.target_type, 'target_id', s.target_id, 'why', s.why, 'text', s.body, 'hash', s.hash,
      'created_at', s.created_at,
      'held', coalesce(s.held, false) or exists (select 1 from public.moderation_actions m
                where m.target_type = s.target_type and m.target_id = s.target_id and m.action = 'hold'
                  and not exists (select 1 from public.moderation_actions m2 where m2.target_type = s.target_type
                                   and m2.target_id = s.target_id and m2.action in ('release', 'remove') and m2.created_at > m.created_at)),
      'author_days_old', (select floor(extract(epoch from now() - p.created_at) / 86400) from public.profiles p where p.id = s.author_id),
      'author_strikes', (select count(*) from public.user_strikes k where k.user_id = s.author_id and k.created_at > now() - interval '180 days'),
      'report_reasons', (select coalesce(jsonb_agg(distinct r.reason), '[]'::jsonb) from public.reports r
                          where r.target_type = s.target_type and r.target_id = s.target_id and r.status = 'open')
    ) x
    from scored s
    where not exists (select 1 from public.ai_reviewed a
                      where a.target_type = s.target_type and a.target_id = s.target_id and a.content_hash = s.hash)
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
  ) y;
  return v;
end $$;

-- Store Claude's read of one post (service role). p_result:
--   {verdict: ok|remove|hold|release|escalate, category, quality, spam_risk,
--    confidence, reason, summary, tags}
create function public.founder_ai_record_review(p_target_type text, p_target_id text, p_hash text, p_model text, p_result jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_verdict text := coalesce(p_result->>'verdict', 'ok');
  v_cat text := nullif(p_result->>'category', '');
  v_conf numeric := least(greatest(coalesce((p_result->>'confidence')::numeric, 0.5), 0), 1);
  v_reason text := left(coalesce(p_result->>'reason', ''), 600);
  v_noun text;
  v_held boolean;
  v_id uuid;
  v_preview text;
  v_author text;
  v_idea text;
  t record;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if v_verdict not in ('ok', 'remove', 'hold', 'release', 'escalate') then v_verdict := 'ok'; end if;
  if v_cat = 'child_safety' then v_verdict := 'escalate'; end if;

  insert into public.ai_reviewed (target_type, target_id, content_hash, verdict)
  values (p_target_type, p_target_id, coalesce(p_hash, ''), v_verdict)
  on conflict (target_type, target_id) do update set content_hash = excluded.content_hash,
    verdict = excluded.verdict, reviewed_at = now();

  if p_target_type = 'idea' then
    insert into public.idea_ai_signals (idea_id, quality, spam_risk, abuse_flags, suggested_tags, summary, reason, model, content_hash, scanned_at)
    values (p_target_id::uuid,
            least(greatest((p_result->>'quality')::numeric, 0), 1),
            least(greatest((p_result->>'spam_risk')::numeric, 0), 1),
            case when v_cat is null or v_verdict = 'ok' then '{}'::text[] else array[v_cat] end,
            coalesce((select array_agg(left(lower(x), 30)) from (select jsonb_array_elements_text(coalesce(p_result->'tags', '[]'::jsonb)) x limit 5) z), '{}'),
            left(p_result->>'summary', 300), v_reason, p_model, p_hash, now())
    on conflict (idea_id) do update set quality = excluded.quality, spam_risk = excluded.spam_risk,
      abuse_flags = excluded.abuse_flags, suggested_tags = excluded.suggested_tags, summary = excluded.summary,
      reason = excluded.reason, model = excluded.model, content_hash = excluded.content_hash, scanned_at = now();
  end if;

  if v_verdict = 'ok' then return null; end if;

  select * into t from public.woi_safety_target_table(p_target_type);
  v_noun := coalesce(t.noun, 'post');
  -- Ideas and other non-holdable types can only be removed or left up.
  if v_verdict = 'hold' and (t.tbl is null or not t.holdable) then v_verdict := 'remove'; end if;
  if v_verdict = 'release' then
    v_held := exists (select 1 from public.moderation_actions m where m.target_type = p_target_type and m.target_id = p_target_id and m.action = 'hold');
    if not v_held then return null; end if;
  end if;

  -- What the moderator needs to decide without hunting: a short excerpt, who
  -- wrote it, and the idea to open for an idea or idea comment.
  select rt.preview, rt.author_name into v_preview, v_author from public.woi_report_target(p_target_type, p_target_id) rt;
  v_idea := case p_target_type
              when 'idea' then p_target_id
              when 'idea_comment' then (select c.idea_id::text from public.idea_comments c where c.id::text = p_target_id)
            end;

  v_id := public.founder_ai_suggest('post_review', p_target_type, p_target_id,
    case v_verdict
      when 'remove' then format('Remove this %s?', v_noun)
      when 'hold' then format('Hold this %s for review?', v_noun)
      when 'release' then format('Put this %s back up?', v_noun)
      else format('Child-safety check needed on a %s', v_noun) end,
    v_reason, jsonb_build_object('action', v_verdict, 'category', v_cat, 'summary', left(p_result->>'summary', 300),
                                 'excerpt', left(v_preview, 400), 'author', v_author, 'idea_id', v_idea),
    v_conf, p_model);

  if v_verdict = 'escalate' then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'safety', format('Claude flagged a %s for a child-safety check. Please look at it in the Safety Queue now.', v_noun), '/admin'
    from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned;
  end if;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Notes, library, pitch
-- -----------------------------------------------------------------------------
create table public.founder_notes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 4000),
  tags       text[] not null default '{}' check (cardinality(tags) <= 8),
  pinned     boolean not null default false,
  done       boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_founder_notes_owner on public.founder_notes (owner_id, done, pinned desc, created_at desc);
alter table public.founder_notes enable row level security;
-- Private to the person who wrote them. Only admins can start notes.
create policy founder_notes_own_read on public.founder_notes for select to authenticated using (owner_id = auth.uid());
create policy founder_notes_own_insert on public.founder_notes for insert to authenticated
  with check (owner_id = auth.uid() and public.woi_is_admin(auth.uid()));
create policy founder_notes_own_update on public.founder_notes for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy founder_notes_own_delete on public.founder_notes for delete to authenticated using (owner_id = auth.uid());
revoke all on public.founder_notes from anon;

create function public.woi_touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
create trigger founder_notes_touch before update on public.founder_notes
for each row execute function public.woi_touch_updated_at();

create table public.founder_library (
  id         uuid primary key default gen_random_uuid(),
  section    text not null check (section in ('legal', 'safety', 'fund', 'brand', 'product', 'launch')),
  title      text not null check (char_length(title) between 1 and 120),
  status     text not null default 'draft' check (status in ('draft', 'lawyer_review', 'live', 'reference')),
  location   text,                          -- where it lives in the repo or the app
  url        text check (url is null or url ~ '^https://'),
  summary    text not null default '' check (char_length(summary) <= 2000),
  sort       integer not null default 100,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.founder_library enable row level security;
create policy founder_library_admin_read on public.founder_library for select to authenticated using (public.woi_is_admin(auth.uid()));
create policy founder_library_admin_insert on public.founder_library for insert to authenticated with check (public.woi_is_admin(auth.uid()));
create policy founder_library_admin_update on public.founder_library for update to authenticated
  using (public.woi_is_admin(auth.uid())) with check (public.woi_is_admin(auth.uid()));
create policy founder_library_admin_delete on public.founder_library for delete to authenticated using (public.woi_is_admin(auth.uid()));
revoke all on public.founder_library from anon;
create trigger founder_library_touch before update on public.founder_library
for each row execute function public.woi_touch_updated_at();

-- Documents that live in the repository or the app. Links to private
-- documents (claude.ai) are added from the screen, not committed here,
-- because this repository is public.
insert into public.founder_library (section, title, status, location, summary, sort) values
  ('legal', 'Terms of Service', 'draft', 'src/data/legal.js',
   'Draft. Needs a lawyer''s read before launch. The contact email and copyright agent are placeholders.', 10),
  ('legal', 'Privacy Policy', 'draft', 'src/data/legal.js',
   'Draft. Must name every service that handles member data, including Anthropic once AI review is on.', 20),
  ('legal', 'IP and copyright policy', 'draft', 'src/data/legal.js',
   'Idea licenses (CC BY 4.0 by default), copyright notices and counter-notices.', 30),
  ('safety', 'Community rules', 'draft', 'Rules page in the app',
   'What is not allowed, how holds, strikes and appeals work.', 40),
  ('safety', 'Founder runbook', 'reference', 'docs/FOUNDER.md',
   'The Founder inbox lanes, report-brigade rules, the daily briefing and how to change its schedule.', 50),
  ('fund', 'Idea Fund rules', 'draft', 'docs/IDEA_FUND.md',
   'Dollar ledger, grants, council approvals (2, or 3 at $1,000 and up). Fiscal sponsor first, no tokens.', 60),
  ('brand', 'Brand basics', 'reference', 'src/redesign/ds.css',
   'Brand colour #c44a35 (passes AA on white). Lexend for headings, Inter for text, lucide icons. Each section has its own colour.', 70),
  ('product', 'Field Guide', 'live', 'Field Guide page in the app',
   'Official guides for members: safety, planning, running a club, licenses.', 80);

create table public.site_pitch (
  key        text primary key check (key in ('one_line', 'paragraph', 'full')),
  body       text not null check (char_length(body) between 1 and 6000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.site_pitch enable row level security;
create policy site_pitch_admin_read on public.site_pitch for select to authenticated using (public.woi_is_admin(auth.uid()));
create policy site_pitch_admin_update on public.site_pitch for update to authenticated
  using (public.woi_is_admin(auth.uid())) with check (public.woi_is_admin(auth.uid()));
revoke insert, delete on public.site_pitch from anon, authenticated;
create trigger site_pitch_touch before update on public.site_pitch
for each row execute function public.woi_touch_updated_at();

insert into public.site_pitch (key, body) values
  ('one_line', 'World of Ideas is where people turn ideas for a better world into real plans and do them together.'),
  ('paragraph', 'Post an idea, turn it into a plan with milestones and tasks, and find people to build it with. Members earn Trust from work that others confirm, join local volunteer days, and back the best ideas through a public Idea Fund that shows every dollar in and out.'),
  ('full', E'Most good ideas for the world stop at the idea. World of Ideas is built for the next step.\n\nAnyone can post an idea and turn it into a plan: a goal, milestones and tasks small enough to start this week. People join at the level that fits them, from watching to leading, and clubs give each idea a home with chat, a forum, files and votes.\n\nReputation comes from work, not noise. Trust grows when other members confirm what you did, and the best ideas rise because people are building them, not because they shout.\n\nThe money is public. The Idea Fund shows every dollar in and every dollar out, grants need council approvals, and nobody decides on their own idea.\n\nIt starts small on purpose: a founding group, local volunteer days, and features that open as the community grows into them.');

-- -----------------------------------------------------------------------------
-- 6. Feature switches, milestones, unlocks
-- -----------------------------------------------------------------------------
create table public.launch_milestones (
  key          text primary key,
  name         text not null,
  sort         integer not null,
  member_target integer not null check (member_target >= 0),
  target_date  date,
  is_gate      boolean not null default true,
  gate_checks  text not null default '',
  gate_met     boolean not null default false,
  gate_met_at  timestamptz,
  gate_met_by  uuid references public.profiles(id) on delete set null,
  reached_at   timestamptz,               -- first time real members hit the target
  unlocked_at  timestamptz                -- first time its unlocks were applied
);
alter table public.launch_milestones enable row level security;
create policy launch_milestones_admin_read on public.launch_milestones for select to authenticated using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.launch_milestones from anon, authenticated;

create table public.feature_flags (
  key         text primary key check (key ~ '^[a-z_]{2,40}$'),
  label       text not null,
  description text not null default '',
  state       text not null default 'off' check (state in ('off', 'staff', 'on')),
  ready       boolean not null default false,
  sort        integer not null default 100,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table public.feature_flags enable row level security;
-- Everyone may read the switches: the app hides what is off.
create policy feature_flags_read on public.feature_flags for select using (true);
revoke insert, update, delete on public.feature_flags from anon, authenticated;

create table public.feature_unlocks (
  milestone_key text not null references public.launch_milestones(key) on delete cascade,
  feature_key   text not null references public.feature_flags(key) on delete cascade,
  state         text not null check (state in ('staff', 'on')),
  note          text not null default '',
  applied_at    timestamptz,
  primary key (milestone_key, feature_key)
);
alter table public.feature_unlocks enable row level security;
create policy feature_unlocks_admin_read on public.feature_unlocks for select to authenticated using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.feature_unlocks from anon, authenticated;

-- From the launch campaign's milestone map (project file launch/milestones-and-unlocks.md).
insert into public.launch_milestones (key, name, sort, member_target, target_date, is_gate, gate_checks) values
  ('m0', 'Founding builders', 0, 50, '2027-01-04', true,
   '20 weekly actives; 50 real ideas; 10 volunteers; 500 eyes; reports answered within 24h'),
  ('m1', 'Founding members', 1, 250, '2027-01-25', false, 'Unlock step only, no gate'),
  ('m2', 'Launch ready', 2, 500, '2027-02-15', true,
   '100 weekly actives; 200 real ideas; 50 volunteers; 5 missions done with proof; 2,000 eyes; 30% week-2 return'),
  ('m3', 'Growing', 3, 2000, '2027-03-31', true,
   '400 weekly actives; 800 real ideas; 150 volunteers; 15 missions; 6,000 eyes; 30% week-2 return; load test passed; pause switches ready'),
  ('m4', 'Viral moment done', 4, 5000, '2027-04-30', true,
   '1,000 weekly actives; 2,500 real ideas; 400 volunteers; 40 missions; 15,000 eyes; 30% week-2 return; reports within 24h');

insert into public.feature_flags (key, label, description, state, sort) values
  ('volunteer_days',    'Volunteer days',        'Local volunteer events, sign-ups and check-in.', 'off', 10),
  ('spread_score',      'Spread',                'Points for bringing people to ideas and for upvoted comments.', 'off', 20),
  ('missions_globe',    'Missions and the globe','Missions and the 3D globe of local ideas.', 'off', 30),
  ('club_spaces',       'Club spaces',           'Chat, forum, files, votes and roles inside clubs.', 'off', 40),
  ('roles_marketplace', 'Roles (volunteer)',     'Volunteer roles posted by ideas and clubs.', 'off', 50),
  ('roles_paid',        'Roles (paid)',          'Paid roles. Needs Builder Trust or verified identity to post.', 'off', 60),
  ('sponsors_grants',   'Sponsors and grants',   'Brands and grants backing missions and ideas.', 'off', 70),
  ('coin_store',        'Coin store',            'Buying coins. Needs Stripe live, Vercel Pro and a legal review.', 'off', 80),
  ('idea_fund',         'Idea Fund',             'The public dollar fund and grant requests. Needs a legal review.', 'off', 90);

insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m1', 'volunteer_days', 'on', ''),
  ('m1', 'missions_globe', 'staff', ''),
  ('m1', 'spread_score', 'on', ''),
  ('m2', 'club_spaces', 'on', ''),
  ('m2', 'missions_globe', 'on', ''),
  ('m2', 'roles_marketplace', 'on', 'Volunteer roles only'),
  ('m3', 'roles_paid', 'on', ''),
  ('m3', 'sponsors_grants', 'on', ''),
  ('m3', 'coin_store', 'on', 'Needs Stripe live, Vercel Pro and a legal review'),
  ('m4', 'idea_fund', 'on', 'Needs a legal review');

-- Is a feature usable by this person? Unknown keys count as on, so code that
-- checks a switch nobody created keeps working.
create function public.woi_feature_on(p_key text, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select f.state = 'on' or (f.state = 'staff' and public.woi_is_admin_or_moderator(p_user))
                   from public.feature_flags f where f.key = p_key), true);
$$;

-- Real members: verified email, not an Example account, not banned.
create function public.woi_real_member_count()
returns integer language sql stable security definer set search_path = public, auth as $$
  select count(*)::integer from public.profiles p join auth.users u on u.id = p.id
  where not p.is_seed and not p.is_banned and u.email_confirmed_at is not null;
$$;

create function public.woi_weekly_actives()
returns integer language sql stable security definer set search_path = public as $$
  select count(distinct uid)::integer from (
    select author_id uid from public.ideas where created_at > now() - interval '7 days'
    union all select user_id from public.idea_comments where created_at > now() - interval '7 days'
    union all select user_id from public.idea_votes where created_at > now() - interval '7 days'
    union all select user_id from public.user_action_events where created_at > now() - interval '7 days'
  ) a join public.profiles p on p.id = a.uid where not p.is_seed;
$$;

-- Apply every unlock whose milestone is reached (and, for a gate, ticked as
-- met) and whose feature is marked ready. Each unlock applies once, so a
-- feature you switch back off stays off. Runs hourly and after every change.
create function public.run_launch_unlocks()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_members integer := public.woi_real_member_count();
  m record;
  u record;
  v_rank constant jsonb := '{"off":0,"staff":1,"on":2}';
  v_applied integer := 0;
  v_names text[];
begin
  if auth.role() not in ('service_role') and auth.uid() is not null and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  update public.launch_milestones set reached_at = now()
   where reached_at is null and v_members >= member_target;

  for m in select * from public.launch_milestones
           where reached_at is not null and (gate_met or not is_gate) order by sort loop
    v_names := '{}';
    for u in select fu.*, f.state cur, f.label from public.feature_unlocks fu join public.feature_flags f on f.key = fu.feature_key
             where fu.milestone_key = m.key and fu.applied_at is null and f.ready for update of fu loop
      if (v_rank->>u.state)::int > (v_rank->>u.cur)::int then
        update public.feature_flags set state = u.state, updated_at = now(), updated_by = null where key = u.feature_key;
      end if;
      update public.feature_unlocks set applied_at = now() where milestone_key = u.milestone_key and feature_key = u.feature_key;
      v_names := array_append(v_names, u.label || case when u.state = 'staff' then ' (staff only)' else '' end);
      v_applied := v_applied + 1;
    end loop;
    if cardinality(v_names) > 0 then
      update public.launch_milestones set unlocked_at = coalesce(unlocked_at, now()) where key = m.key;
      perform public.woi_notify_admins('launch',
        format('%s: %s %s now on.', m.name, array_to_string(v_names, ', '),
               case when cardinality(v_names) = 1 then 'is' else 'are' end));
    end if;
  end loop;
  return v_applied;
end $$;

-- Set a feature's state and/or Ready mark (admins).
create function public.set_feature(p_key text, p_state text default null, p_ready boolean default null)
returns public.feature_flags language plpgsql security definer set search_path = public as $$
declare f public.feature_flags;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if p_state is not null and p_state not in ('off', 'staff', 'on') then raise exception 'unknown state %', p_state; end if;
  update public.feature_flags set state = coalesce(p_state, state), ready = coalesce(p_ready, ready),
         updated_by = auth.uid(), updated_at = now()
   where key = p_key returning * into f;
  if f.key is null then raise exception 'unknown feature %', p_key; end if;
  -- A state set by hand wins over any unlock still waiting for this feature.
  if p_state is not null then
    update public.feature_unlocks fu set applied_at = now()
      from public.launch_milestones m
     where fu.milestone_key = m.key and fu.feature_key = p_key and fu.applied_at is null
       and m.reached_at is not null and (m.gate_met or not m.is_gate);
  end if;
  if p_ready then perform public.run_launch_unlocks(); end if;
  select * into f from public.feature_flags where key = p_key;
  return f;
end $$;

create function public.set_milestone_gate(p_key text, p_met boolean)
returns public.launch_milestones language plpgsql security definer set search_path = public as $$
declare m public.launch_milestones;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.launch_milestones set gate_met = p_met,
         gate_met_at = case when p_met then now() else null end,
         gate_met_by = case when p_met then auth.uid() else null end
   where key = p_key returning * into m;
  if m.key is null then raise exception 'unknown milestone %', p_key; end if;
  if p_met then perform public.run_launch_unlocks(); end if;
  select * into m from public.launch_milestones where key = p_key;
  return m;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Campaign board
-- -----------------------------------------------------------------------------
create table public.launch_campaign_items (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 140),
  channel    text not null default 'X',
  owner      text not null default '',
  status     text not null default 'idea' check (status in ('idea', 'drafting', 'scheduled', 'live', 'done')),
  phase      integer not null default 0 check (phase between 0 and 4),
  due_date   date,
  link       text check (link is null or link ~ '^https://'),
  share_code text check (share_code is null or share_code ~ '^[a-z0-9]{6,16}$'),
  notes      text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.launch_campaign_items enable row level security;
create policy campaign_admin_read on public.launch_campaign_items for select to authenticated using (public.woi_is_admin(auth.uid()));
create policy campaign_admin_insert on public.launch_campaign_items for insert to authenticated with check (public.woi_is_admin(auth.uid()));
create policy campaign_admin_update on public.launch_campaign_items for update to authenticated
  using (public.woi_is_admin(auth.uid())) with check (public.woi_is_admin(auth.uid()));
create policy campaign_admin_delete on public.launch_campaign_items for delete to authenticated using (public.woi_is_admin(auth.uid()));
revoke all on public.launch_campaign_items from anon;
create trigger launch_campaign_items_touch before update on public.launch_campaign_items
for each row execute function public.woi_touch_updated_at();

-- Sign-ups that arrived through a member's share code (Spread score tables,
-- when that feature is installed; 0 before).
create function public.woi_signups_by_code(p_code text)
returns integer language plpgsql stable security definer set search_path = public as $$
declare n integer := 0;
begin
  if p_code is null or to_regclass('public.share_codes') is null or to_regclass('public.share_arrivals') is null then
    return 0;
  end if;
  execute 'select count(distinct a.visitor_id) from public.share_arrivals a join public.share_codes c on c.user_id = a.sharer_id
           where c.code = $1 and a.new_member' into n using p_code;
  return coalesce(n, 0);
end $$;

-- -----------------------------------------------------------------------------
-- 8. Site controls: emergency switches and the banner
-- -----------------------------------------------------------------------------
create table public.site_controls (
  id               integer primary key default 1 check (id = 1),
  signups_paused   boolean not null default false,
  posting_paused   boolean not null default false,
  read_only        boolean not null default false,
  banner_text      text check (banner_text is null or char_length(banner_text) <= 200),
  banner_tone      text not null default 'info' check (banner_tone in ('info', 'good', 'warning')),
  banner_starts_at timestamptz,
  banner_ends_at   timestamptz,
  updated_by       uuid references public.profiles(id) on delete set null,
  updated_at       timestamptz not null default now()
);
insert into public.site_controls (id) values (1);
alter table public.site_controls enable row level security;
-- The app reads these to show the banner and explain a pause.
create policy site_controls_read on public.site_controls for select using (true);
revoke insert, update, delete on public.site_controls from anon, authenticated;

-- Who flipped an emergency switch, and when.
create table public.site_control_log (
  id         bigserial primary key,
  actor_id   uuid references public.profiles(id) on delete set null,
  change     text not null,
  created_at timestamptz not null default now()
);
alter table public.site_control_log enable row level security;
create policy site_control_log_admin_read on public.site_control_log for select to authenticated using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.site_control_log from anon, authenticated;

create function public.set_site_controls(p_patch jsonb)
returns public.site_controls language plpgsql security definer set search_path = public as $$
declare c public.site_controls; v_before public.site_controls;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select * into v_before from public.site_controls where id = 1 for update;
  update public.site_controls set
    signups_paused   = coalesce((p_patch->>'signups_paused')::boolean, signups_paused),
    posting_paused   = coalesce((p_patch->>'posting_paused')::boolean, posting_paused),
    read_only        = coalesce((p_patch->>'read_only')::boolean, read_only),
    banner_text      = case when p_patch ? 'banner_text' then nullif(trim(p_patch->>'banner_text'), '') else banner_text end,
    banner_tone      = coalesce(p_patch->>'banner_tone', banner_tone),
    banner_starts_at = case when p_patch ? 'banner_starts_at' then (p_patch->>'banner_starts_at')::timestamptz else banner_starts_at end,
    banner_ends_at   = case when p_patch ? 'banner_ends_at' then (p_patch->>'banner_ends_at')::timestamptz else banner_ends_at end,
    updated_by = auth.uid(), updated_at = now()
  where id = 1 returning * into c;
  if c.signups_paused <> v_before.signups_paused or c.posting_paused <> v_before.posting_paused or c.read_only <> v_before.read_only then
    insert into public.site_control_log (actor_id, change)
    values (auth.uid(),
            format('sign-ups %s, posting %s, read-only %s',
                   case when c.signups_paused then 'paused' else 'open' end,
                   case when c.posting_paused then 'paused' else 'open' end,
                   case when c.read_only then 'on' else 'off' end));
  end if;
  return c;
end $$;

-- Blocks new posts (posting paused or read-only) and every other write a
-- member makes (read-only). Staff and the server are never blocked; the seed
-- and migrations run without a signed-in user and are not blocked either.
create function public.woi_site_write_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare c public.site_controls; v_post boolean := tg_argv[0] = 'post';
begin
  if auth.uid() is null or auth.role() = 'service_role' then return new; end if;
  select * into c from public.site_controls where id = 1;
  if not (c.read_only or (v_post and c.posting_paused)) then return new; end if;
  if public.woi_is_admin_or_moderator(auth.uid()) then return new; end if;
  if c.read_only then
    raise exception 'World of Ideas is read-only for a short while. Please try again soon.' using errcode = 'P0001';
  end if;
  raise exception 'New posts are paused for a short while. Please try again soon.' using errcode = 'P0001';
end $$;

do $$
declare t text;
begin
  -- New posts of any kind. Reports, appeals, blocks and IP notices are never
  -- paused: people must always be able to ask for help.
  foreach t in array array['ideas', 'idea_comments', 'idea_wiki_entries', 'discussions', 'discussion_comments',
                           'guides', 'guide_comments', 'groups', 'group_posts', 'group_post_replies',
                           'group_chat_messages', 'group_files', 'group_media', 'group_wikis', 'group_proposals',
                           'chat_messages', 'messages', 'ama_questions', 'resources', 'plans', 'plan_milestones',
                           'plan_tasks', 'proofs', 'volunteer_events', 'roles', 'missions', 'sponsor_asks', 'fund_grants'] loop
    if to_regclass('public.' || t) is not null then
      execute format('create trigger woi_site_write_guard_post before insert on public.%I for each row execute function public.woi_site_write_guard(''post'')', t);
    end if;
  end loop;
  -- Everything else a member does: votes, saves, follows, joins, sign-ups.
  foreach t in array array['idea_votes', 'idea_comment_votes', 'discussion_votes', 'discussion_comment_votes', 'guide_votes',
                           'group_post_votes', 'group_proposal_votes', 'feasibility_votes', 'saved_ideas', 'follows',
                           'group_members', 'group_join_requests', 'applications', 'role_applications', 'stakes',
                           'commitments', 'event_signups', 'mission_claims', 'sponsor_pledges', 'connections', 'skill_vouches'] loop
    if to_regclass('public.' || t) is not null then
      execute format('create trigger woi_site_write_guard_other before insert on public.%I for each row execute function public.woi_site_write_guard(''other'')', t);
    end if;
  end loop;
end $$;

-- Pausing sign-ups stops new accounts at the database too. The app shows the
-- reason before anyone gets this far.
create function public.woi_signup_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select signups_paused from public.site_controls where id = 1) then
    raise exception 'Sign-ups are paused for a short while. Please try again soon.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger woi_signup_guard before insert on auth.users
for each row execute function public.woi_signup_guard();

-- -----------------------------------------------------------------------------
-- 9. What the screen reads
-- -----------------------------------------------------------------------------
create function public.launch_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_members integer;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  v_members := public.woi_real_member_count();
  return jsonb_build_object(
    'members', jsonb_build_object(
      'real', v_members,
      'all', (select count(*) from public.profiles),
      'example', (select count(*) from public.profiles where is_seed),
      'new_7d', (select count(*) from public.profiles p join auth.users u on u.id = p.id
                 where not p.is_seed and p.created_at > now() - interval '7 days'),
      'new_prev_7d', (select count(*) from public.profiles p
                 where not p.is_seed and p.created_at between now() - interval '14 days' and now() - interval '7 days'),
      'weekly_active', public.woi_weekly_actives(),
      'real_ideas', (select count(*) from public.ideas where not is_seed)),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object(
        'key', m.key, 'name', m.name, 'member_target', m.member_target, 'target_date', m.target_date,
        'is_gate', m.is_gate, 'gate_checks', m.gate_checks, 'gate_met', m.gate_met,
        'reached', m.reached_at is not null, 'unlocked_at', m.unlocked_at,
        'unlocks', (select coalesce(jsonb_agg(jsonb_build_object('feature', fu.feature_key, 'label', f.label, 'state', fu.state,
                      'note', fu.note, 'applied', fu.applied_at is not null) order by f.sort), '[]'::jsonb)
                    from public.feature_unlocks fu join public.feature_flags f on f.key = fu.feature_key where fu.milestone_key = m.key)
      ) order by m.sort) from public.launch_milestones m), '[]'::jsonb),
    'features', coalesce((select jsonb_agg(to_jsonb(f) order by f.sort) from public.feature_flags f), '[]'::jsonb),
    'campaign', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('signups', public.woi_signups_by_code(c.share_code))
                                           order by c.phase, c.due_date nulls last, c.created_at)
                          from public.launch_campaign_items c), '[]'::jsonb),
    'example_share', (select jsonb_build_object('top50', count(*) filter (where i.is_seed), 'of', count(*))
                      from (select r.idea_id from public.woi_idea_rank_scores(null) r where not r.hidden
                            order by r.score desc limit 50) t join public.ideas i on i.id = t.idea_id),
    'controls', (select to_jsonb(c) from public.site_controls c where id = 1)
  );
end $$;

create function public.founder_home_snapshot()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_next jsonb; v_members integer;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  v_members := public.woi_real_member_count();
  select jsonb_build_object('key', key, 'name', name, 'member_target', member_target, 'target_date', target_date,
                            'is_gate', is_gate, 'gate_met', gate_met)
    into v_next from public.launch_milestones where unlocked_at is null and (reached_at is null or (is_gate and not gate_met))
    order by sort limit 1;
  return jsonb_build_object(
    'members', v_members,
    'weekly_active', public.woi_weekly_actives(),
    'next_milestone', v_next,
    'briefing', (select jsonb_build_object('for_date', for_date, 'status', status, 'items', items)
                 from public.daily_briefings order by for_date desc limit 1),
    'morning', (select jsonb_build_object('for_date', for_date, 'headline', headline, 'body', body, 'created_at', created_at)
                from public.ai_digests where kind = 'morning' order by for_date desc limit 1),
    'feed_review', (select jsonb_build_object('for_date', for_date, 'headline', headline, 'body', body)
                    from public.ai_digests where kind = 'feed_review' order by for_date desc limit 1),
    'ai', public.founder_ai_budget() || jsonb_build_object(
            'pending', (select count(*) from public.ai_suggestions where status = 'pending'),
            'ranking_pending', (select count(*) from public.ranking_review_queue where status = 'pending')),
    'notes_open', (select count(*) from public.founder_notes where owner_id = auth.uid() and not done),
    'controls', (select to_jsonb(c) from public.site_controls c where id = 1)
  );
end $$;

-- One read-only lookup for Claude. Called by the Edge Function, either with
-- the asking admin's own session (the ask box) or as the server (scheduled
-- jobs). Under the server, lookups that check "who is asking" run as the
-- longest-serving admin for this one call.
create function public.founder_ai_lookup(p_name text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce((p_args->>'limit')::integer, 20), 1), 50);
  v_q     text := nullif(trim(coalesce(p_args->>'query', '')), '');
  v_id    text := nullif(trim(coalesce(p_args->>'id', '')), '');
  v_uuid  uuid;
  v       jsonb;
  v_admin uuid;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  if auth.uid() is null then
    select id into v_admin from public.profiles where role = 'admin' and not is_banned order by created_at limit 1;
    if v_admin is not null then perform set_config('request.jwt.claim.sub', v_admin::text, true); end if;
  end if;
  begin v_uuid := v_id::uuid; exception when others then v_uuid := null; end;

  case p_name
  when 'overview' then
    v := public.founder_home_snapshot() - 'controls';
  when 'inbox' then
    select coalesce(jsonb_agg(jsonb_build_object('lane', lane, 'urgency', urgency, 'type', item_type, 'id', item_id,
             'title', title, 'preview', left(preview, 200), 'about', about_name, 'waiting_since', waiting_since)), '[]'::jsonb)
      into v from public.founder_inbox(v_limit);
  when 'briefing' then
    select to_jsonb(b) - 'id' into v from public.daily_briefings b order by for_date desc limit 1;
  when 'feed_top' then
    select coalesce(jsonb_agg(to_jsonb(r) - 'note'), '[]'::jsonb) into v
      from (select * from public.admin_feed_ranking_preview(v_limit, false)) r;
  when 'feed_weights' then
    select coalesce(jsonb_agg(jsonb_build_object('key', key, 'value', value, 'default', default_value, 'min', min_value,
             'max', max_value, 'label', label, 'description', description) order by sort_order), '[]'::jsonb)
      into v from public.feed_ranking_weights;
  when 'idea' then
    select jsonb_build_object('id', i.id, 'title', i.title, 'category', i.category, 'tags', i.tags, 'created_at', i.created_at,
             'example', i.is_seed, 'author', p.display_name, 'author_id', i.author_id, 'votes', i.votes, 'comments', i.comment_count,
             'views', i.view_count, 'shares', i.shares, 'description', left(i.description, 600),
             'ai', (select to_jsonb(a) - 'idea_id' - 'content_hash' from public.idea_ai_signals a where a.idea_id = i.id),
             'open_reports', (select count(*) from public.reports r where r.target_type = 'idea' and r.target_id = i.id::text and r.status = 'open'))
      into v from public.ideas i left join public.profiles p on p.id = i.author_id where i.id = v_uuid;
  when 'search_ideas' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'category', category, 'votes', votes,
             'created_at', created_at, 'example', is_seed)), '[]'::jsonb)
      into v from (select * from public.ideas
                   where v_q is null or title ilike '%' || v_q || '%' or description ilike '%' || v_q || '%'
                   order by created_at desc limit v_limit) x;
  when 'person' then
    select jsonb_build_object('id', p.id, 'name', p.display_name, 'role', p.role, 'joined', p.created_at, 'example', p.is_seed,
             'banned', p.is_banned,
             'strikes_180d', (select count(*) from public.user_strikes k where k.user_id = p.id and k.created_at > now() - interval '180 days'),
             'ideas', (select count(*) from public.ideas i where i.author_id = p.id),
             'comments', (select count(*) from public.idea_comments c where c.user_id = p.id),
             'reports_against', (select count(*) from public.reports r where r.target_type = 'profile' and r.target_id = p.id::text))
      into v from public.profiles p
     where (v_uuid is not null and p.id = v_uuid) or (v_uuid is null and v_q is not null and p.display_name ilike v_q)
     order by p.created_at limit 1;
  when 'members' then
    v := jsonb_build_object(
      'real', public.woi_real_member_count(),
      'weekly_active', public.woi_weekly_actives(),
      'signups_by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'n', n) order by d), '[]'::jsonb) from (
          select (created_at at time zone 'America/Phoenix')::date d, count(*) n from public.profiles
          where not is_seed and created_at > now() - interval '14 days' group by 1) s));
  when 'launch' then
    v := public.launch_overview() - 'controls';
  when 'fund' then
    if to_regprocedure('public.fund_summary(boolean)') is null then
      v := jsonb_build_object('available', false, 'note', 'The Idea Fund is not installed on this database yet.');
    else
      execute 'select public.fund_summary(false)' into v;
      execute $q$select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'idea', g.idea_title,
                 'amount_cents', g.amount_cents, 'status', g.status, 'approvals_needed', g.approvals_needed,
                 'approvals', (select count(*) from public.fund_grant_decisions d where d.grant_id = g.id and d.decision = 'approve'),
                 'purpose', left(g.purpose, 600), 'budget', g.budget, 'requested_by', g.requested_by, 'created_at', g.created_at)
                 order by g.created_at), '[]'::jsonb)
               from public.fund_grants g where not g.is_seed and g.status in ('requested', 'community_vote', 'approved')$q$
        into v_q;
      v := v || jsonb_build_object('open_grants', v_q::jsonb);
    end if;
  when 'notes' then
    select coalesce(jsonb_agg(jsonb_build_object('body', body, 'tags', tags, 'pinned', pinned, 'done', done, 'created_at', created_at)
             order by pinned desc, created_at desc), '[]'::jsonb)
      into v from (select * from public.founder_notes
                   where owner_id = auth.uid() and (v_q is null or body ilike '%' || v_q || '%' or v_q = any(tags))
                   order by pinned desc, created_at desc limit v_limit) n;
  when 'ai_usage' then
    v := public.founder_ai_budget();
  when 'suggestions' then
    select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'body', left(body, 300), 'payload', payload,
             'confidence', confidence, 'created_at', created_at) order by created_at desc), '[]'::jsonb)
      into v from (select * from public.ai_suggestions where status = 'pending' order by created_at desc limit v_limit) s;
  when 'library' then
    select coalesce(jsonb_agg(jsonb_build_object('section', section, 'title', title, 'status', status, 'location', location,
             'summary', summary, 'updated_at', updated_at) order by sort), '[]'::jsonb)
      into v from public.founder_library;
  when 'pitch' then
    select coalesce(jsonb_object_agg(key, body), '{}'::jsonb) into v from public.site_pitch;
  else
    raise exception 'unknown lookup %', p_name;
  end case;
  return coalesce(v, 'null'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function
  public.founder_ai_log_usage(text, text, integer, integer, integer, integer, numeric, uuid, boolean, text),
  public.founder_ai_save_digest(text, date, text, text, text),
  public.founder_ai_save_question(uuid, text, text, text[], text, numeric),
  public.founder_ai_suggest(text, text, text, text, text, jsonb, numeric, text),
  public.founder_ai_review_queue(integer),
  public.founder_ai_record_review(text, text, text, text, jsonb),
  public.woi_ai_spent_cents(),
  public.woi_has_child_safety(text, text),
  public.woi_signups_by_code(text)
from public, anon, authenticated;
grant execute on function
  public.founder_ai_log_usage(text, text, integer, integer, integer, integer, numeric, uuid, boolean, text),
  public.founder_ai_save_digest(text, date, text, text, text),
  public.founder_ai_save_question(uuid, text, text, text[], text, numeric),
  public.founder_ai_suggest(text, text, text, text, text, jsonb, numeric, text),
  public.founder_ai_review_queue(integer),
  public.founder_ai_record_review(text, text, text, text, jsonb)
to service_role;

revoke execute on function
  public.founder_ai_budget(), public.set_ai_settings(jsonb), public.decide_ai_suggestion(uuid, boolean, text, jsonb),
  public.set_feature(text, text, boolean), public.set_milestone_gate(text, boolean), public.run_launch_unlocks(),
  public.set_site_controls(jsonb), public.launch_overview(), public.founder_home_snapshot(),
  public.founder_ai_lookup(text, jsonb), public.woi_real_member_count(), public.woi_weekly_actives()
from public, anon;
grant execute on function
  public.founder_ai_budget(), public.set_ai_settings(jsonb), public.decide_ai_suggestion(uuid, boolean, text, jsonb),
  public.set_feature(text, text, boolean), public.set_milestone_gate(text, boolean), public.run_launch_unlocks(),
  public.set_site_controls(jsonb), public.launch_overview(), public.founder_home_snapshot(),
  public.founder_ai_lookup(text, jsonb), public.woi_real_member_count(), public.woi_weekly_actives()
to authenticated, service_role;
grant execute on function public.woi_feature_on(text, uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 10. Schedules
-- -----------------------------------------------------------------------------
-- Calls the founder-ai Edge Function for one timed job. Needs pg_net and two
-- Vault secrets: founder_ai_url (the function's https URL) and
-- founder_ai_cron_secret (the same value as the function's
-- FOUNDER_AI_CRON_SECRET). Without them it does nothing.
create function public.woi_founder_ai_kick(p_job text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return;
  end if;
  -- Grant checks wait until the Idea Fund wave is open to everyone.
  if p_job = 'fund_check' and not exists (select 1 from public.feature_flags where key = 'idea_fund' and state = 'on') then
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'founder_ai_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'founder_ai_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 60000)'
    using v_url, jsonb_build_object('job', p_job),
          jsonb_build_object('Content-Type', 'application/json', 'x-founder-ai-cron', v_secret);
end $$;
revoke execute on function public.woi_founder_ai_kick(text) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      -- Times are UTC. 14:00 UTC is 7:00 AM in Phoenix (no daylight saving).
      perform cron.schedule('woi-launch-unlocks', '5 * * * *', 'select public.run_launch_unlocks()');
      perform cron.schedule('woi-ai-post-review', '*/15 * * * *', 'select public.woi_founder_ai_kick(''post_review'')');
      perform cron.schedule('woi-ai-morning', '10 14 * * *', 'select public.woi_founder_ai_kick(''summary'')');
      perform cron.schedule('woi-ai-fund-check', '15 14 * * *', 'select public.woi_founder_ai_kick(''fund_check'')');
      perform cron.schedule('woi-ai-feed-review', '20 14 * * 1', 'select public.woi_founder_ai_kick(''feed_review'')');
    exception when others then
      raise notice 'pg_cron schedules not created: %', sqlerrm;
    end;
  end if;
end $$;
