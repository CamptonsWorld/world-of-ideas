-- AI discussion summaries: "What people are saying" on ideas, and a catch-up
-- summary on long forum threads.
--
-- * Behind the idea_summaries switch (off; staff at m1, everyone at m2).
-- * Chosen per post: the idea's author (or the thread's author) turns it on.
--   Staff can too. Nothing is summarised unless someone chose it.
-- * Claude reads only what anyone can already read (no held comments, nothing
--   from banned members) and writes a short summary, the mood, themes, open
--   questions, suggestions and concerns. It never changes votes, rankings or
--   counts, and it never names or quotes people.
-- * The founder-ai Edge Function does the work (job idea_summary), every 10
--   minutes and only when a summary is due. It counts against the main monthly
--   AI cap and against its own smaller cap here (summary_settings).
-- * Members read through summary_get(); the tables themselves are closed.
-- See docs/AI_SUMMARIES.md.

-- -----------------------------------------------------------------------------
-- 0. Switch
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('idea_summaries', 'AI discussion summaries',
   'A short AI summary of what people are saying (mood, open questions, suggestions) on ideas and long forum threads whose authors turn it on. Counts against the AI cap.',
   'off', 170)
on conflict (key) do nothing;

insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m1', 'idea_summaries', 'staff', 'Staff try it on a few ideas; watch the summary spend'),
  ('m2', 'idea_summaries', 'on', 'Enough comments for summaries to be worth reading')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 1. A new AI job under the main cap
-- -----------------------------------------------------------------------------
alter table public.ai_usage drop constraint if exists ai_usage_job_check;
alter table public.ai_usage add constraint ai_usage_job_check
  check (job in ('post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'idea_summary'));

update public.ai_settings set
  models = models || jsonb_build_object('idea_summary', 'claude-opus-5-5'),
  jobs   = jobs || jsonb_build_object('idea_summary', true)
where id = 1 and not (models ? 'idea_summary');

-- Same as before, with idea_summary added to the jobs it knows.
create or replace function public.set_ai_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_models jsonb;
  v_jobs   jsonb;
  k text; v text;
  c_models constant text[] := array['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
  c_jobs   constant text[] := array['post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'idea_summary'];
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

-- -----------------------------------------------------------------------------
-- 2. Settings
-- -----------------------------------------------------------------------------
create table public.summary_settings (
  id                 integer primary key default 1 check (id = 1),
  -- Its own monthly cap, inside the main AI cap, so summaries can never eat
  -- the founder jobs' budget. $10 by default.
  monthly_cap_cents  integer not null default 1000 check (monthly_cap_cents between 0 and 100000),
  min_comments       integer not null default 5 check (min_comments between 2 and 100),
  -- Refresh once this many new comments have come in, at most every min_hours.
  refresh_after      integer not null default 3 check (refresh_after between 1 and 100),
  min_hours          integer not null default 6 check (min_hours between 1 and 168),
  per_run            integer not null default 8 check (per_run between 1 and 50),
  -- Manual "Refresh now" presses per author per day (staff unlimited).
  owner_refreshes    integer not null default 2 check (owner_refreshes between 0 and 20),
  -- Forum threads need this many replies before a summary is offered.
  thread_min_replies integer not null default 12 check (thread_min_replies between 3 and 200),
  updated_by         uuid references public.profiles(id) on delete set null,
  updated_at         timestamptz not null default now()
);
insert into public.summary_settings (id) values (1) on conflict do nothing;
alter table public.summary_settings enable row level security;
create policy summary_settings_read on public.summary_settings for select using (true);
revoke insert, update, delete on public.summary_settings from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Summaries
-- -----------------------------------------------------------------------------
create table public.ai_summaries (
  id            uuid primary key default gen_random_uuid(),
  target_type   text not null check (target_type in ('idea', 'thread')),
  target_id     uuid not null,
  enabled       boolean not null default true,
  enabled_by    uuid references public.profiles(id) on delete set null,
  status        text not null default 'waiting' check (status in ('waiting', 'too_few', 'ready', 'held', 'failed')),
  summary       text,
  mood          text check (mood in ('positive', 'mostly_positive', 'mixed', 'mostly_critical', 'critical', 'quiet')),
  counts        jsonb not null default '{}'::jsonb,   -- {positive, neutral, critical}: comments in each
  themes        jsonb not null default '[]'::jsonb,   -- [{label, count, mood}]
  questions     jsonb not null default '[]'::jsonb,   -- [{text, comment_id, answered}]
  suggestions   jsonb not null default '[]'::jsonb,   -- [{text, comment_id, count}]
  concerns      jsonb not null default '[]'::jsonb,   -- [{text, comment_id}]
  source_count  integer not null default 0,
  source_hash   text,
  model         text,
  cost_cents    numeric(12, 4) not null default 0,   -- every run, added up
  runs          integer not null default 0,
  generated_at  timestamptz,
  requested_at  timestamptz default now(),
  failed_at     timestamptz,
  fail_note     text,
  hidden_at     timestamptz,
  hidden_reason text,
  hidden_by     uuid references public.profiles(id) on delete set null,
  accurate      integer not null default 0,
  inaccurate    integer not null default 0,
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (target_type, target_id)
);
create index idx_ai_summaries_due on public.ai_summaries (requested_at) where enabled and hidden_at is null;

create table public.ai_summary_history (
  id           bigserial primary key,
  summary_id   uuid not null references public.ai_summaries(id) on delete cascade,
  mood         text,
  counts       jsonb not null default '{}'::jsonb,
  source_count integer not null default 0,
  created_at   timestamptz not null default now()
);
create index idx_ai_summary_history on public.ai_summary_history (summary_id, created_at desc);

create table public.ai_summary_feedback (
  summary_id uuid not null references public.ai_summaries(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  accurate   boolean not null,
  created_at timestamptz not null default now(),
  primary key (summary_id, user_id)
);

create table public.ai_summary_refreshes (
  id         bigserial primary key,
  summary_id uuid not null references public.ai_summaries(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_ai_summary_refreshes on public.ai_summary_refreshes (user_id, created_at desc);

-- Closed: everything goes through the functions below.
alter table public.ai_summaries enable row level security;
alter table public.ai_summary_history enable row level security;
alter table public.ai_summary_feedback enable row level security;
alter table public.ai_summary_refreshes enable row level security;
revoke all on public.ai_summaries, public.ai_summary_history, public.ai_summary_feedback, public.ai_summary_refreshes
  from anon, authenticated;

-- When an idea or thread goes, its summary goes too.
create function public.woi_summary_drop_target()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.ai_summaries where target_type = tg_argv[0] and target_id = old.id;
  return old;
end $$;
create trigger trg_ideas_drop_summary after delete on public.ideas
  for each row execute function public.woi_summary_drop_target('idea');
create trigger trg_discussions_drop_summary after delete on public.discussions
  for each row execute function public.woi_summary_drop_target('thread');

-- -----------------------------------------------------------------------------
-- 4. Helpers
-- -----------------------------------------------------------------------------
-- The idea or thread: its author, title and whether this person may see it.
create function public.woi_summary_target(p_type text, p_id uuid, p_viewer uuid default auth.uid())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if p_type = 'idea' then
    select jsonb_build_object('owner_id', i.author_id, 'title', i.title, 'is_seed', i.is_seed, 'visible', true,
                              'about', left(coalesce(nullif(i.description, ''), i.markdown_body, ''), 800))
      into v from public.ideas i where i.id = p_id;
  elsif p_type = 'thread' then
    select jsonb_build_object('owner_id', d.author_id, 'title', d.title, 'is_seed', d.is_seed,
                              'visible', d.held_at is null or d.author_id = p_viewer or public.woi_is_admin_or_moderator(p_viewer),
                              'about', left(coalesce(d.body, ''), 800))
      into v from public.discussions d where d.id = p_id;
  end if;
  return v;
end $$;

-- What a summary is made from: words anyone can read. For an idea: its
-- comments, plus forum threads linked to it and their replies. For a thread:
-- its replies. Held posts and banned members' posts are left out.
create function public.woi_summary_sources(p_type text, p_id uuid, p_limit integer default 120)
returns table (id uuid, body text, votes integer, is_reply boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select * from (
    select c.id, c.text, c.votes, c.parent_id is not null, c.created_at
    from public.idea_comments c left join public.profiles p on p.id = c.user_id
    where p_type = 'idea' and c.idea_id = p_id and c.held_at is null and not coalesce(p.is_banned, false)
      and length(trim(c.text)) > 0
    union all
    select d.id, d.title || E'\n' || coalesce(d.body, ''), d.votes, false, d.created_at
    from public.discussions d left join public.profiles p on p.id = d.author_id
    where p_type = 'idea' and d.idea_id = p_id and d.held_at is null and not coalesce(p.is_banned, false)
    union all
    select c.id, c.content, c.votes, true, c.created_at
    from public.discussion_comments c
    join public.discussions d on d.id = c.discussion_id
    left join public.profiles p on p.id = c.user_id
    where ((p_type = 'idea' and d.idea_id = p_id and d.held_at is null) or (p_type = 'thread' and d.id = p_id))
      and c.held_at is null and not coalesce(p.is_banned, false) and length(trim(c.content)) > 0
  ) s
  order by s.created_at desc
  limit greatest(coalesce(p_limit, 120), 1);
$$;

create function public.woi_summary_count(p_type text, p_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.woi_summary_sources(p_type, p_id, 100000);
$$;

create function public.woi_summary_min(p_type text)
returns integer language sql stable security definer set search_path = public as $$
  select case when p_type = 'thread' then s.thread_min_replies else s.min_comments end
  from public.summary_settings s where s.id = 1;
$$;

create function public.woi_summary_can_manage(p_type text, p_id uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and (
    public.woi_is_admin_or_moderator(p_user)
    or ((public.woi_summary_target(p_type, p_id, p_user)->>'owner_id')::uuid = p_user
        and exists (select 1 from public.profiles p where p.id = p_user and not p.is_banned)));
$$;

-- The site's safety rules, applied to Claude's own words before they show.
create function public.woi_summary_safety(p_text text)
returns text language plpgsql stable security definer set search_path = public as $$
declare r public.safety_rules; v_hold text; v_sev integer := 0;
begin
  for r in select * from public.safety_rules where enabled and action = 'hold' loop
    if p_text ~* r.pattern and public.woi_safety_severity(r.category) > v_sev then
      v_hold := r.category; v_sev := public.woi_safety_severity(r.category);
    end if;
  end loop;
  return v_hold;
end $$;

-- A clean list from Claude's JSON: only objects, text clipped, at most p_max.
create function public.woi_summary_list(p_list jsonb, p_max integer, p_ids uuid[])
returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(x.o order by x.n), '[]'::jsonb) from (
    select n, jsonb_strip_nulls(jsonb_build_object(
      'text', left(btrim(coalesce(e->>'text', e->>'label')), 220),
      'label', case when e ? 'label' then left(btrim(e->>'label'), 40) end,
      'count', case when jsonb_typeof(e->'count') = 'number' then greatest(round((e->>'count')::numeric)::integer, 1) end,
      'mood', case when e->>'mood' in ('positive', 'neutral', 'critical') then e->>'mood' end,
      'answered', case when jsonb_typeof(e->'answered') = 'boolean' then (e->>'answered')::boolean end,
      -- Only links to comments that were really in the discussion.
      'comment_id', case when (e->>'comment_id') ~* '^[0-9a-f-]{36}$' and (e->>'comment_id')::uuid = any(p_ids) then e->>'comment_id' end
    )) o
    from jsonb_array_elements(case when jsonb_typeof(p_list) = 'array' then p_list else '[]'::jsonb end) with ordinality t(e, n)
    where jsonb_typeof(e) = 'object' and length(btrim(coalesce(e->>'text', e->>'label', ''))) > 0
    order by n limit greatest(p_max, 0)
  ) x;
$$;

-- -----------------------------------------------------------------------------
-- 5. What people call
-- -----------------------------------------------------------------------------
-- Everything the summary card needs. Visitors see a summary only when it is
-- on, ready and not hidden; the author and staff also see its state.
create function public.summary_get(p_type text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  t        jsonb;
  s        public.ai_summaries;
  st       public.summary_settings;
  v_manage boolean;
  v_staff  boolean := public.woi_is_admin_or_moderator(auth.uid());
  v_count  integer;
  v_min    integer;
  v_left   integer;
begin
  if p_type not in ('idea', 'thread') then raise exception 'Unknown kind of post.'; end if;
  if not public.woi_feature_on('idea_summaries', v_uid) then
    return jsonb_build_object('feature', false);
  end if;
  t := public.woi_summary_target(p_type, p_id, v_uid);
  if t is null or not (t->>'visible')::boolean then
    return jsonb_build_object('feature', true, 'found', false);
  end if;
  select * into st from public.summary_settings where id = 1;
  select * into s from public.ai_summaries where target_type = p_type and target_id = p_id;
  v_manage := public.woi_summary_can_manage(p_type, p_id, v_uid);
  v_min := public.woi_summary_min(p_type);
  v_count := public.woi_summary_count(p_type, p_id);

  if s.id is null or not s.enabled or (s.hidden_at is not null and not v_staff) or (s.status <> 'ready' and not v_manage) then
    return jsonb_build_object('feature', true, 'found', true, 'on', coalesce(s.enabled, false) and s.hidden_at is null,
      'status', case when s.hidden_at is not null then 'hidden' when s.id is null or not s.enabled then 'off' else s.status end,
      'can_manage', v_manage, 'comments', v_count, 'min_comments', v_min,
      'hidden_reason', case when v_manage then s.hidden_reason end,
      'last_summary_at', case when v_manage then s.generated_at end,
      'fail_note', case when v_manage and s.status = 'failed' then s.fail_note end);
  end if;

  if v_manage and not v_staff then
    select greatest(st.owner_refreshes - count(*), 0)::integer into v_left
    from public.ai_summary_refreshes r where r.user_id = v_uid and r.created_at > now() - interval '24 hours';
  end if;

  return jsonb_build_object(
    'feature', true, 'found', true, 'on', true,
    'id', s.id, 'status', case when s.hidden_at is not null then 'hidden' else s.status end,
    'summary', s.summary, 'mood', s.mood, 'counts', s.counts, 'themes', s.themes,
    'questions', s.questions, 'suggestions', s.suggestions, 'concerns', s.concerns,
    'source_count', s.source_count, 'generated_at', s.generated_at, 'example', s.is_seed,
    'comments', v_count, 'min_comments', v_min, 'new_since', greatest(v_count - s.source_count, 0),
    'accurate', s.accurate, 'inaccurate', s.inaccurate,
    'my_feedback', (select f.accurate from public.ai_summary_feedback f where f.summary_id = s.id and f.user_id = v_uid),
    'history', coalesce((select jsonb_agg(jsonb_build_object('mood', h.mood, 'counts', h.counts, 'at', h.created_at) order by h.created_at)
                         from (select * from public.ai_summary_history h where h.summary_id = s.id order by h.created_at desc limit 10) h), '[]'::jsonb),
    'reach', jsonb_build_object(
      'share_visits_7d', case when p_type = 'idea' then (select count(*)::integer from public.share_arrivals a
                              where a.kind = 'idea' and a.target_id = p_id and a.created_at > now() - interval '7 days') else 0 end,
      'comments_7d', (select count(*)::integer from public.woi_summary_sources(p_type, p_id, 100000) x where x.created_at > now() - interval '7 days')),
    'can_manage', v_manage, 'can_hide', v_staff,
    'refreshes_left', case when v_staff then null else v_left end,
    'requested', s.requested_at is not null and s.requested_at > coalesce(s.generated_at, '-infinity'::timestamptz),
    'hidden_reason', case when v_staff then s.hidden_reason end
  );
end $$;

-- The author (or staff) turns the summary on or off for their post.
create function public.summary_set(p_type text, p_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_until timestamptz; v_count integer; v_min integer;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if not public.woi_feature_on('idea_summaries', v_uid) then raise exception 'AI summaries aren''t open yet.'; end if;
  if public.woi_summary_target(p_type, p_id, v_uid) is null then raise exception 'That post wasn''t found.'; end if;
  if not public.woi_summary_can_manage(p_type, p_id, v_uid) then
    raise exception 'Only the author of this post can choose an AI summary for it.';
  end if;
  if p_on then
    select posting_suspended_until into v_until from public.profiles where id = v_uid;
    if v_until is not null and v_until > now() and not public.woi_is_admin_or_moderator(v_uid) then
      raise exception 'You can''t turn this on while your posting is paused.';
    end if;
  end if;
  v_count := public.woi_summary_count(p_type, p_id);
  v_min := public.woi_summary_min(p_type);
  insert into public.ai_summaries (target_type, target_id, enabled, enabled_by, status, requested_at)
  values (p_type, p_id, p_on, v_uid, case when v_count >= v_min then 'waiting' else 'too_few' end, case when p_on then now() end)
  on conflict (target_type, target_id) do update set
    enabled = excluded.enabled,
    enabled_by = case when excluded.enabled then excluded.enabled_by else ai_summaries.enabled_by end,
    status = case when ai_summaries.status in ('ready', 'held') then ai_summaries.status
                  when v_count >= v_min then 'waiting' else 'too_few' end,
    requested_at = case when excluded.enabled and ai_summaries.status <> 'ready' then now() else ai_summaries.requested_at end,
    updated_at = now();
  return public.summary_get(p_type, p_id);
end $$;

-- "Refresh now": the author a few times a day, staff any time.
create function public.summary_refresh(p_type text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); s public.ai_summaries; v_n integer; v_max integer;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if not public.woi_summary_can_manage(p_type, p_id, v_uid) then raise exception 'Only the author of this post can refresh its summary.'; end if;
  select * into s from public.ai_summaries where target_type = p_type and target_id = p_id;
  if s.id is null or not s.enabled then raise exception 'Turn the summary on first.'; end if;
  if s.hidden_at is not null then raise exception 'A moderator hid this summary.'; end if;
  if public.woi_summary_count(p_type, p_id) < public.woi_summary_min(p_type) then
    raise exception 'A summary needs at least % comments.', public.woi_summary_min(p_type);
  end if;
  if s.generated_at is not null and public.woi_summary_count(p_type, p_id) = s.source_count then
    raise exception 'No new comments since the last summary.';
  end if;
  if not public.woi_is_admin_or_moderator(v_uid) then
    select owner_refreshes into v_max from public.summary_settings where id = 1;
    select count(*) into v_n from public.ai_summary_refreshes where user_id = v_uid and created_at > now() - interval '24 hours';
    if v_n >= v_max then raise exception 'rate limit: % refreshes a day. It also refreshes by itself as comments come in.', v_max; end if;
  end if;
  insert into public.ai_summary_refreshes (summary_id, user_id) values (s.id, v_uid);
  update public.ai_summaries set requested_at = now(), failed_at = null, updated_at = now() where id = s.id;
  return public.summary_get(p_type, p_id);
end $$;

-- "Is this fair?" One answer per member; press again to take it back.
create function public.summary_feedback(p_summary uuid, p_accurate boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); s public.ai_summaries;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if exists (select 1 from public.profiles where id = v_uid and is_banned) then raise exception 'You can''t do that here.'; end if;
  select * into s from public.ai_summaries where id = p_summary;
  if s.id is null or not s.enabled or s.status <> 'ready' or s.hidden_at is not null then raise exception 'That summary isn''t showing.'; end if;
  if p_accurate is null then
    delete from public.ai_summary_feedback where summary_id = s.id and user_id = v_uid;
  else
    insert into public.ai_summary_feedback (summary_id, user_id, accurate) values (s.id, v_uid, p_accurate)
    on conflict (summary_id, user_id) do update set accurate = excluded.accurate, created_at = now();
  end if;
  update public.ai_summaries set
    accurate = (select count(*) from public.ai_summary_feedback where summary_id = s.id and accurate),
    inaccurate = (select count(*) from public.ai_summary_feedback where summary_id = s.id and not accurate)
  where id = s.id;
  return jsonb_build_object('accurate', (select accurate from public.ai_summaries where id = s.id),
                            'inaccurate', (select inaccurate from public.ai_summaries where id = s.id),
                            'my_feedback', p_accurate);
end $$;

-- Staff hide or show a summary. Logged; the author is told.
create function public.summary_hide(p_summary uuid, p_hide boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); s public.ai_summaries; t jsonb;
begin
  if not public.woi_is_admin_or_moderator(v_uid) then raise exception 'forbidden: staff only'; end if;
  select * into s from public.ai_summaries where id = p_summary;
  if s.id is null then raise exception 'That summary wasn''t found.'; end if;
  if p_hide and length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a short reason.'; end if;
  t := public.woi_summary_target(s.target_type, s.target_id, v_uid);
  update public.ai_summaries set
    hidden_at = case when p_hide then now() end,
    hidden_reason = case when p_hide then left(trim(p_reason), 300) end,
    hidden_by = case when p_hide then v_uid end,
    status = case when not p_hide and status = 'held' and summary is not null then 'ready' else status end,
    updated_at = now()
  where id = s.id;
  insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, snapshot, notes)
  values (v_uid, case when p_hide then 'hold' else 'release' end, 'ai_summary', s.id::text, (t->>'owner_id')::uuid,
          jsonb_build_object('summary', s.summary, 'target_type', s.target_type, 'target_id', s.target_id), left(p_reason, 300));
  if p_hide and (t->>'owner_id') is not null and not coalesce((t->>'is_seed')::boolean, false) then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values ((t->>'owner_id')::uuid, null, 'moderation',
            format('A moderator hid the AI summary on "%s": %s', left(t->>'title', 80), left(trim(p_reason), 200)),
            case when s.target_type = 'idea' then '/?idea=' || s.target_id else '/?page=forum&thread=' || s.target_id end);
  end if;
  return jsonb_build_object('hidden', p_hide);
end $$;

-- -----------------------------------------------------------------------------
-- 6. The founder-ai Edge Function (service role)
-- -----------------------------------------------------------------------------
create function public.woi_summary_spent_cents()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_cents), 0) from public.ai_usage
  where job = 'idea_summary' and created_at >= public.woi_ai_month_start();
$$;

-- Summaries that are due, with what to read. Also moves summaries between
-- "too few comments" and "waiting" as comments come and go.
create function public.summary_queue(p_limit integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare st public.summary_settings; v_out jsonb := '[]'::jsonb; r record; v_ids uuid[]; v_hash text; v_count integer; t jsonb;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if not exists (select 1 from public.feature_flags where key = 'idea_summaries' and state <> 'off') then
    return jsonb_build_object('skip', 'AI summaries are switched off', 'items', '[]'::jsonb);
  end if;
  select * into st from public.summary_settings where id = 1;
  if public.woi_summary_spent_cents() >= st.monthly_cap_cents then
    return jsonb_build_object('skip', 'This month''s summary budget is used up', 'items', '[]'::jsonb);
  end if;

  update public.ai_summaries s set status = 'waiting', requested_at = coalesce(s.requested_at, now()), updated_at = now()
  where s.status = 'too_few' and s.enabled and s.hidden_at is null
    and public.woi_summary_count(s.target_type, s.target_id) >= public.woi_summary_min(s.target_type);

  for r in
    select s.*, public.woi_summary_count(s.target_type, s.target_id) as n_now
    from public.ai_summaries s
    where s.enabled and s.hidden_at is null and not s.is_seed and s.status in ('waiting', 'ready', 'failed')
      and (s.failed_at is null or s.failed_at < now() - interval '6 hours')
    order by s.requested_at desc nulls last, s.updated_at
  loop
    exit when jsonb_array_length(v_out) >= coalesce(p_limit, st.per_run);
    t := public.woi_summary_target(r.target_type, r.target_id, null);
    continue when t is null or exists (select 1 from public.profiles p where p.id = (t->>'owner_id')::uuid and p.is_banned);
    if r.n_now < public.woi_summary_min(r.target_type) then
      update public.ai_summaries set status = case when summary is null then 'too_few' else status end, updated_at = now() where id = r.id;
      continue;
    end if;
    continue when not (
      r.status in ('waiting', 'failed')
      or (r.requested_at is not null and r.requested_at > coalesce(r.generated_at, '-infinity'::timestamptz))
      or (r.n_now - r.source_count >= st.refresh_after and r.generated_at < now() - make_interval(hours => st.min_hours)));
    select array_agg(x.id), md5(string_agg(x.id::text || ':' || md5(x.body), ',' order by x.id)), count(*)
      into v_ids, v_hash, v_count
    from public.woi_summary_sources(r.target_type, r.target_id, 100000) x;
    if v_hash is not distinct from r.source_hash and r.summary is not null then
      update public.ai_summaries set requested_at = null, updated_at = now() where id = r.id;
      continue;
    end if;
    v_out := v_out || jsonb_build_object(
      'id', r.id, 'target_type', r.target_type, 'target_id', r.target_id,
      'title', t->>'title', 'about', t->>'about', 'hash', v_hash, 'count', v_count,
      'sources', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', left(x.body, 700), 'votes', x.votes,
                                                               'reply', x.is_reply, 'at', x.created_at) order by x.created_at), '[]'::jsonb)
                  from public.woi_summary_sources(r.target_type, r.target_id, 120) x));
  end loop;
  return jsonb_build_object('items', v_out, 'left_cents', round(st.monthly_cap_cents - public.woi_summary_spent_cents(), 2));
end $$;

-- Store Claude's answer after cleaning it. Anything the site's safety rules
-- would hold waits for a moderator.
create function public.summary_save(p_id uuid, p_hash text, p_count integer, p_model text, p_cost numeric, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s        public.ai_summaries;
  v_ids    uuid[];
  v_counts jsonb;
  v_mood   text;
  v_text   text;
  v_hold   text;
  v_status text;
  v_q jsonb; v_s jsonb; v_c jsonb; v_t jsonb;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  select * into s from public.ai_summaries where id = p_id for update;
  if s.id is null then return jsonb_build_object('ok', false, 'error', 'gone'); end if;
  select array_agg(x.id) into v_ids from public.woi_summary_sources(s.target_type, s.target_id, 100000) x;
  v_ids := coalesce(v_ids, '{}'::uuid[]);

  v_text := left(btrim(coalesce(p_result->>'summary', '')), 900);
  if length(v_text) < 20 then
    update public.ai_summaries set status = case when summary is null then 'failed' else status end,
      failed_at = now(), fail_note = 'Claude''s answer was empty', requested_at = null,
      runs = runs + 1, cost_cents = cost_cents + greatest(coalesce(p_cost, 0), 0), updated_at = now() where id = s.id;
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;
  v_mood := case when p_result->>'mood' in ('positive', 'mostly_positive', 'mixed', 'mostly_critical', 'critical', 'quiet')
                 then p_result->>'mood' else 'mixed' end;
  select jsonb_object_agg(k, case when jsonb_typeof(p_result->'counts'->k) = 'number'
                                  then least(greatest(round((p_result->'counts'->>k)::numeric)::integer, 0), 100000) else 0 end)
    into v_counts from unnest(array['positive', 'neutral', 'critical']) k;
  v_t := public.woi_summary_list(p_result->'themes', 5, v_ids);
  v_q := public.woi_summary_list(p_result->'questions', 5, v_ids);
  v_s := public.woi_summary_list(p_result->'suggestions', 5, v_ids);
  v_c := public.woi_summary_list(p_result->'concerns', 4, v_ids);

  v_hold := public.woi_summary_safety(concat_ws(E'\n', v_text,
    (select string_agg(e->>'text', E'\n') from jsonb_array_elements(v_t || v_q || v_s || v_c) e)));
  v_status := case when v_hold is not null then 'held' else 'ready' end;

  update public.ai_summaries set
    summary = v_text, mood = v_mood, counts = v_counts, themes = v_t, questions = v_q, suggestions = v_s, concerns = v_c,
    source_count = coalesce(p_count, cardinality(v_ids)), source_hash = p_hash, model = left(p_model, 60),
    cost_cents = cost_cents + greatest(coalesce(p_cost, 0), 0), runs = runs + 1,
    status = v_status, generated_at = now(), requested_at = null, failed_at = null, fail_note = null,
    hidden_reason = case when v_hold is not null then 'Automatic check: ' || public.woi_safety_label(v_hold)
                         when hidden_at is null then null else hidden_reason end,
    updated_at = now()
  where id = s.id;
  insert into public.ai_summary_history (summary_id, mood, counts, source_count)
  values (s.id, v_mood, v_counts, coalesce(p_count, cardinality(v_ids)));
  delete from public.ai_summary_history h where h.summary_id = s.id
    and h.id not in (select id from public.ai_summary_history where summary_id = s.id order by created_at desc limit 30);
  return jsonb_build_object('ok', true, 'status', v_status);
end $$;

create function public.summary_fail(p_id uuid, p_note text, p_cost numeric default 0)
returns void language sql security definer set search_path = public as $$
  update public.ai_summaries set
    status = case when summary is null then 'failed' else status end,
    failed_at = now(), fail_note = left(coalesce(p_note, 'failed'), 200), requested_at = null,
    runs = runs + 1, cost_cents = cost_cents + greatest(coalesce(p_cost, 0), 0), updated_at = now()
  where id = p_id and auth.role() = 'service_role';
$$;

-- Wake founder-ai only when a summary is due (cron, every 10 minutes).
create function public.woi_summary_kick()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.feature_flags where key = 'idea_summaries' and state <> 'off') then return; end if;
  if not exists (
    select 1 from public.ai_summaries s, public.summary_settings st
    where st.id = 1 and s.enabled and s.hidden_at is null and not s.is_seed
      and (s.failed_at is null or s.failed_at < now() - interval '6 hours')
      and (s.status in ('waiting', 'failed')
           or (s.status = 'too_few' and public.woi_summary_count(s.target_type, s.target_id) >= public.woi_summary_min(s.target_type))
           or (s.requested_at is not null and s.requested_at > coalesce(s.generated_at, '-infinity'::timestamptz))
           or (s.generated_at < now() - make_interval(hours => st.min_hours)
               and public.woi_summary_count(s.target_type, s.target_id) - s.source_count >= st.refresh_after))
  ) then return; end if;
  perform public.woi_founder_ai_kick('idea_summary');
end $$;

-- -----------------------------------------------------------------------------
-- 7. Staff
-- -----------------------------------------------------------------------------
create function public.summary_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare st public.summary_settings;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  select * into st from public.summary_settings where id = 1;
  return jsonb_build_object(
    'settings', to_jsonb(st) - 'updated_by',
    'spent_cents', round(public.woi_summary_spent_cents(), 2),
    'runs_this_month', (select count(*) from public.ai_usage where job = 'idea_summary' and created_at >= public.woi_ai_month_start()),
    'by_status', coalesce((select jsonb_object_agg(k, n) from (
        select case when hidden_at is not null then 'hidden' when not enabled then 'off' else status end k, count(*) n
        from public.ai_summaries where not is_seed group by 1) x), '{}'::jsonb),
    -- Mood across every showing idea summary: for the founder's dashboard.
    'mood', (select jsonb_build_object(
        'ideas', count(*),
        'positive', coalesce(sum((counts->>'positive')::integer), 0),
        'neutral', coalesce(sum((counts->>'neutral')::integer), 0),
        'critical', coalesce(sum((counts->>'critical')::integer), 0),
        'by_mood', coalesce(jsonb_object_agg(mood, n) filter (where mood is not null), '{}'::jsonb))
      from (select s.*, count(*) over (partition by s.mood) n from public.ai_summaries s
            where s.target_type = 'idea' and s.enabled and s.status = 'ready' and s.hidden_at is null and not s.is_seed) y),
    'needs_a_look', coalesce((select jsonb_agg(row_to_json(z)) from (
        select s.id, s.target_type, s.target_id, public.woi_summary_target(s.target_type, s.target_id, null)->>'title' as title,
               case when s.status = 'held' then 'held by the safety check'
                    when s.inaccurate >= 3 and s.inaccurate > s.accurate then 'members say it isn''t fair'
                    else 'mostly critical' end as why,
               s.mood, s.summary, s.hidden_reason, s.accurate, s.inaccurate, s.generated_at
        from public.ai_summaries s
        where s.enabled and s.hidden_at is null and not s.is_seed
          and (s.status = 'held' or (s.inaccurate >= 3 and s.inaccurate > s.accurate)
               or (s.status = 'ready' and s.mood in ('mostly_critical', 'critical')))
        order by (s.status = 'held') desc, s.updated_at desc limit 15) z), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(row_to_json(z)) from (
        select s.id, s.target_type, s.target_id, public.woi_summary_target(s.target_type, s.target_id, null)->>'title' as title,
               s.status, s.mood, s.source_count, s.runs, round(s.cost_cents, 2) cost_cents, s.generated_at, s.hidden_at is not null as hidden
        from public.ai_summaries s where not s.is_seed order by s.updated_at desc limit 15) z), '[]'::jsonb)
  );
end $$;

create function public.set_summary_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.summary_settings set
    monthly_cap_cents  = coalesce((p_patch->>'monthly_cap_cents')::integer, monthly_cap_cents),
    min_comments       = coalesce((p_patch->>'min_comments')::integer, min_comments),
    refresh_after      = coalesce((p_patch->>'refresh_after')::integer, refresh_after),
    min_hours          = coalesce((p_patch->>'min_hours')::integer, min_hours),
    per_run            = coalesce((p_patch->>'per_run')::integer, per_run),
    owner_refreshes    = coalesce((p_patch->>'owner_refreshes')::integer, owner_refreshes),
    thread_min_replies = coalesce((p_patch->>'thread_min_replies')::integer, thread_min_replies),
    updated_by = auth.uid(), updated_at = now()
  where id = 1;
  return public.summary_overview();
end $$;

-- -----------------------------------------------------------------------------
-- 8. Grants and the schedule
-- -----------------------------------------------------------------------------
revoke execute on function
  public.woi_summary_drop_target(), public.woi_summary_target(text, uuid, uuid), public.woi_summary_sources(text, uuid, integer),
  public.woi_summary_count(text, uuid), public.woi_summary_min(text), public.woi_summary_can_manage(text, uuid, uuid),
  public.woi_summary_safety(text), public.woi_summary_list(jsonb, integer, uuid[]), public.woi_summary_spent_cents(),
  public.woi_summary_kick(),
  public.summary_queue(integer), public.summary_save(uuid, text, integer, text, numeric, jsonb), public.summary_fail(uuid, text, numeric)
from public, anon, authenticated;
grant execute on function public.summary_queue(integer), public.summary_save(uuid, text, integer, text, numeric, jsonb),
  public.summary_fail(uuid, text, numeric) to service_role;
revoke execute on function public.summary_set(text, uuid, boolean), public.summary_refresh(text, uuid),
  public.summary_feedback(uuid, boolean), public.summary_hide(uuid, boolean, text),
  public.summary_overview(), public.set_summary_settings(jsonb) from public, anon;
grant execute on function public.summary_get(text, uuid) to anon, authenticated;
grant execute on function public.summary_set(text, uuid, boolean), public.summary_refresh(text, uuid),
  public.summary_feedback(uuid, boolean), public.summary_hide(uuid, boolean, text),
  public.summary_overview(), public.set_summary_settings(jsonb) to authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('woi-ai-idea-summaries', '*/10 * * * *', 'select public.woi_summary_kick()');
    exception when others then
      raise notice 'pg_cron schedule not created: %', sqlerrm;
    end;
  end if;
end $$;
