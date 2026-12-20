-- =============================================================================
-- World of Ideas: the Commons
-- =============================================================================
-- Five new places, each behind its own wave switch (all start off):
--
--   idea_helpers  AI idea helpers. Members talk with a helper (blueprint,
--                 plan, research, critic, doc, wiki, policy, pitch, team,
--                 brainstorm) about their idea. The helper only drafts: the
--                 member decides what to publish, and anything published goes
--                 through the same checks as everything else. The Edge
--                 Function supabase/functions/idea-helpers is the only place
--                 that calls Claude; this file keeps the sessions, the daily
--                 allowance per person and a monthly spending cap of its own.
--   wiki          Wiki and docs. Shared pages (articles, blueprints, how-tos,
--                 reference, policy briefs) with full history. Edits from
--                 Builder Trust and staff go live; everyone else's wait for a
--                 reviewer, who can't be the author.
--   forum         Site-wide forum. The existing discussions table gains
--                 boards, pins, locks, an answer mark and an idea link.
--   vote_board    Community vote board. Polls on features, rules, priorities
--                 and choices. One person one vote, accounts 7+ days old at
--                 the moment voting opened, secret ballots, advisory results
--                 with a written answer from the team.
--   top_ideas     Top ideas and the policy desk. A ranked board of ideas, the
--                 People's Agenda (nominate, endorse, shortlist at 25), and
--                 open drafting of bills, ordinances, resolutions, petitions
--                 and letters, with versions, co-editors and signatures.
--                 Nonpartisan: drafts are about policy, never candidates.
--
-- Writes go through the functions below (security definer); members cannot
-- write the new tables directly. The forum keeps the discussions table's
-- existing policies and adds a guard for the new staff-only columns.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Switches, settings and who may take part
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('idea_helpers', 'AI idea helpers', 'Members develop ideas with Claude: blueprints, plans, research, docs, wiki drafts, policy drafts. Has its own monthly cap.', 'off', 110),
  ('wiki',         'Wiki and docs',   'Shared pages with history and review: articles, blueprints, how-tos, reference, policy briefs.', 'off', 120),
  ('forum',        'Forum',           'Site-wide forum boards with pins, locks and answers.', 'off', 130),
  ('vote_board',   'Vote board',      'Community polls: one person one vote, advisory, with a written answer from the team.', 'off', 140),
  ('top_ideas',    'Top ideas and policy desk', 'Ranked ideas, the People''s Agenda and open drafting of bills, petitions and letters.', 'off', 150)
on conflict (key) do nothing;

insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m0', 'forum', 'on', 'Founding builders need a place to talk'),
  ('m0', 'wiki', 'on', ''),
  ('m1', 'top_ideas', 'on', ''),
  ('m1', 'idea_helpers', 'staff', 'Staff try it first; watch the AI spend'),
  ('m2', 'idea_helpers', 'on', 'Check the monthly helper cap first'),
  ('m2', 'vote_board', 'on', 'Enough members for votes to mean something')
on conflict do nothing;

create table public.commons_settings (
  id               integer primary key default 1 check (id = 1),
  vote_min_days    integer not null default 7 check (vote_min_days between 0 and 365),
  shortlist_at     integer not null default 25 check (shortlist_at between 2 and 100000),
  reviewer_trust   integer not null default 300 check (reviewer_trust >= 0),
  updated_by       uuid references public.profiles(id) on delete set null,
  updated_at       timestamptz not null default now()
);
insert into public.commons_settings (id) values (1);
alter table public.commons_settings enable row level security;
create policy commons_settings_read on public.commons_settings for select using (true);
revoke insert, update, delete on public.commons_settings from anon, authenticated;

create function public.woi_is_staff(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.woi_is_admin_or_moderator(p_user), false);
$$;

-- May this person vote, endorse or sign? Real accounts only: confirmed email,
-- old enough at p_at, not banned, not a demo account.
create function public.woi_commons_eligible(p_user uuid, p_at timestamptz default now())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = p_user and not p.is_banned and not p.is_seed
      and u.email_confirmed_at is not null
      and p.created_at <= p_at - make_interval(days => (select vote_min_days from public.commons_settings where id = 1))
  );
$$;

create function public.woi_commons_why_not(p_user uuid, p_at timestamptz default now())
returns text language plpgsql stable security definer set search_path = public, auth as $$
declare p public.profiles; v_confirmed timestamptz; v_days integer;
begin
  if p_user is null then return 'Sign in first.'; end if;
  select * into p from public.profiles where id = p_user;
  if not found then return 'Sign in first.'; end if;
  if p.is_banned then return 'Your account can''t take part right now.'; end if;
  if p.is_seed then return 'Example accounts can''t vote.'; end if;
  select email_confirmed_at into v_confirmed from auth.users where id = p_user;
  if v_confirmed is null then return 'Confirm your email first.'; end if;
  select vote_min_days into v_days from public.commons_settings where id = 1;
  if p.created_at > p_at - make_interval(days => v_days) then
    return format('Accounts can vote once they are %s days old (counted from when voting opened).', v_days);
  end if;
  return null;
end $$;

create function public.woi_require_feature(p_key text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_feature_on(p_key, auth.uid()) then
    raise exception 'This part of World of Ideas hasn''t opened yet.' using errcode = 'P0403';
  end if;
end $$;

-- Counts this person's rows in the last window; raises past the limit.
create function public.woi_commons_rate(p_what text, p_count integer, p_max integer, p_window text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.woi_is_staff(auth.uid()) then return; end if;
  if p_count >= p_max then
    raise exception 'rate limit: you can add up to % % per %. Please try again later.', p_max, p_what, p_window
      using errcode = 'P0429';
  end if;
end $$;

create function public.woi_slugify(p_text text)
returns text language sql immutable as $$
  select left(trim(both '-' from regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '-', 'g')), 80);
$$;

-- -----------------------------------------------------------------------------
-- 1. AI idea helpers
-- -----------------------------------------------------------------------------
create table public.helper_settings (
  id                   integer primary key default 1 check (id = 1),
  enabled              boolean not null default false,
  model                text not null default 'claude-opus-5-5'
                         check (model in ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5')),
  monthly_cap_cents    integer not null default 2500 check (monthly_cap_cents between 0 and 1000000),
  daily_turns          integer not null default 10 check (daily_turns between 0 and 500),
  builder_daily_turns  integer not null default 25 check (builder_daily_turns between 0 and 500),
  min_account_days     integer not null default 1 check (min_account_days between 0 and 365),
  web_search           boolean not null default true,
  cap_notified_month   date,
  updated_by           uuid references public.profiles(id) on delete set null,
  updated_at           timestamptz not null default now()
);
insert into public.helper_settings (id) values (1);
alter table public.helper_settings enable row level security;
create policy helper_settings_admin_read on public.helper_settings for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.helper_settings from anon, authenticated;

create table public.helper_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  helper      text not null check (helper in ('brainstorm', 'blueprint', 'plan', 'research', 'critic', 'doc', 'wiki', 'policy', 'pitch', 'team')),
  idea_id     uuid references public.ideas(id) on delete set null,
  title       text not null default 'New session' check (length(title) <= 200),
  archived    boolean not null default false,
  turns       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index idx_helper_sessions_user on public.helper_sessions (user_id, updated_at desc);
alter table public.helper_sessions enable row level security;
create policy helper_sessions_own_read on public.helper_sessions for select to authenticated using (user_id = auth.uid());
create policy helper_sessions_own_delete on public.helper_sessions for delete to authenticated using (user_id = auth.uid());
revoke insert, update on public.helper_sessions from anon, authenticated;

create table public.helper_messages (
  id          bigserial primary key,
  session_id  uuid not null references public.helper_sessions(id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null check (length(content) <= 60000),
  sources     jsonb not null default '[]'::jsonb,
  model       text,
  cost_cents  numeric(12, 4) not null default 0,
  created_at  timestamptz not null default now()
);
create index idx_helper_messages_session on public.helper_messages (session_id, id);
alter table public.helper_messages enable row level security;
create policy helper_messages_own_read on public.helper_messages for select to authenticated
  using (exists (select 1 from public.helper_sessions s where s.id = session_id and s.user_id = auth.uid()));
revoke insert, update, delete on public.helper_messages from anon, authenticated;

create table public.helper_usage (
  id                 bigserial primary key,
  user_id            uuid references public.profiles(id) on delete set null,
  session_id         uuid references public.helper_sessions(id) on delete set null,
  helper             text not null,
  model              text not null,
  input_tokens       integer not null default 0,
  output_tokens      integer not null default 0,
  cache_read_tokens  integer not null default 0,
  cache_write_tokens integer not null default 0,
  web_searches       integer not null default 0,
  cost_cents         numeric(12, 4) not null default 0,
  ok                 boolean not null default true,
  note               text,
  created_at         timestamptz not null default now()
);
create index idx_helper_usage_user on public.helper_usage (user_id, created_at desc);
create index idx_helper_usage_created on public.helper_usage (created_at desc);
alter table public.helper_usage enable row level security;
create policy helper_usage_read on public.helper_usage for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.helper_usage from anon, authenticated;

create function public.woi_helper_spent_cents()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_cents), 0) from public.helper_usage where created_at >= public.woi_ai_month_start();
$$;

-- Where this person stands: can they start a turn, and if not, why not.
create function public.helper_status()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  s public.helper_settings; v_uid uuid := auth.uid(); p public.profiles;
  v_used integer := 0; v_limit integer; v_spent numeric; v_reason text; v_confirmed timestamptz;
begin
  select * into s from public.helper_settings where id = 1;
  v_spent := public.woi_helper_spent_cents();
  if v_uid is not null then
    select * into p from public.profiles where id = v_uid;
    -- Counted when a turn starts, so many requests at once can't slip past.
    select count(*) into v_used from public.helper_messages m join public.helper_sessions hs on hs.id = m.session_id
      where hs.user_id = v_uid and m.role = 'user' and m.created_at > now() - interval '24 hours';
    select email_confirmed_at into v_confirmed from auth.users where id = v_uid;
  end if;
  v_limit := case when v_uid is not null and (public.woi_is_staff(v_uid) or public.woi_trust_score(v_uid) >= 300)
                  then s.builder_daily_turns else s.daily_turns end;
  v_reason := case
    when not public.woi_feature_on('idea_helpers', v_uid) then 'Idea helpers haven''t opened yet.'
    when v_uid is null then 'Sign in to use the idea helpers.'
    when not s.enabled then 'The idea helpers are switched off right now.'
    when p.is_banned or coalesce(p.posting_suspended_until > now(), false) then 'Your account can''t use the helpers right now.'
    when v_confirmed is null and not public.woi_is_staff(v_uid) then 'Confirm your email to use the helpers.'
    when p.created_at > now() - make_interval(days => s.min_account_days) and not public.woi_is_staff(v_uid)
      then format('New accounts can use the helpers after %s day(s).', s.min_account_days)
    when v_spent >= s.monthly_cap_cents then 'The helpers have used this month''s budget. They come back on the 1st.'
    when v_used >= v_limit then format('You''ve used today''s %s helper replies. More tomorrow.', v_limit)
    else null end;
  return jsonb_build_object(
    'can_use', v_reason is null, 'reason', v_reason,
    'used_today', v_used, 'daily_limit', v_limit,
    'model', s.model, 'web_search', s.web_search, 'enabled', s.enabled,
    'over_cap', v_spent >= s.monthly_cap_cents
  );
end $$;

-- The member's side of one turn, called by the Edge Function with the
-- member's own token: checks the allowance, opens or continues a session,
-- stores the member's message and hands back what the helper needs.
create function public.helper_begin_turn(p_session uuid, p_helper text, p_idea uuid, p_message text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_status jsonb; v_sess public.helper_sessions; v_idea jsonb; v_history jsonb;
begin
  v_status := public.helper_status();
  if not (v_status->>'can_use')::boolean then
    raise exception '%', v_status->>'reason' using errcode = 'P0429';
  end if;
  if length(trim(coalesce(p_message, ''))) < 2 then raise exception 'Write a message first.'; end if;
  if length(p_message) > 12000 then raise exception 'That message is too long (12,000 characters at most).'; end if;

  if p_session is not null then
    select * into v_sess from public.helper_sessions where id = p_session and user_id = v_uid for update;
    if not found then raise exception 'That helper session was not found.'; end if;
    if v_sess.turns >= 40 then raise exception 'This session is full. Start a new one (you can paste in what you need).'; end if;
  else
    if p_helper is null or p_helper not in ('brainstorm', 'blueprint', 'plan', 'research', 'critic', 'doc', 'wiki', 'policy', 'pitch', 'team') then
      raise exception 'Pick a helper first.';
    end if;
    insert into public.helper_sessions (user_id, helper, idea_id, title)
    values (v_uid, p_helper, p_idea, left(regexp_replace(trim(p_message), '\s+', ' ', 'g'), 80))
    returning * into v_sess;
  end if;

  insert into public.helper_messages (session_id, role, content) values (v_sess.id, 'user', p_message);
  update public.helper_sessions set turns = turns + 1, updated_at = now() where id = v_sess.id;

  if v_sess.idea_id is not null then
    select jsonb_build_object('id', i.id, 'title', i.title, 'category', i.category,
             'description', left(coalesce(i.description, ''), 4000), 'body', left(coalesce(i.markdown_body, ''), 12000),
             'city', i.city, 'license', to_jsonb(i)->>'license')
    into v_idea from public.ideas i where i.id = v_sess.idea_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content) order by m.id), '[]'::jsonb)
  into v_history from (
    select * from public.helper_messages where session_id = v_sess.id order by id desc limit 24
  ) m;

  return jsonb_build_object('session_id', v_sess.id, 'helper', v_sess.helper, 'idea', v_idea,
                            'history', v_history, 'model', v_status->>'model',
                            'web_search', (v_status->>'web_search')::boolean);
end $$;

-- The server's side: stores the helper's reply and what it cost.
create function public.helper_finish_turn(
  p_session uuid, p_user uuid, p_content text, p_sources jsonb, p_model text,
  p_input integer, p_output integer, p_cache_read integer, p_cache_write integer,
  p_web_searches integer, p_cost_cents numeric, p_ok boolean default true, p_note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.helper_settings; v_spent numeric; v_helper text; v_id bigint;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  select helper into v_helper from public.helper_sessions where id = p_session;
  if p_ok and length(coalesce(p_content, '')) > 0 then
    insert into public.helper_messages (session_id, role, content, sources, model, cost_cents)
    values (p_session, 'assistant', left(p_content, 60000), coalesce(p_sources, '[]'::jsonb), p_model, greatest(coalesce(p_cost_cents, 0), 0))
    returning id into v_id;
    update public.helper_sessions set updated_at = now() where id = p_session;
  end if;
  insert into public.helper_usage (user_id, session_id, helper, model, input_tokens, output_tokens, cache_read_tokens,
                                   cache_write_tokens, web_searches, cost_cents, ok, note)
  values (p_user, p_session, coalesce(v_helper, 'unknown'), coalesce(p_model, 'unknown'), coalesce(p_input, 0), coalesce(p_output, 0),
          coalesce(p_cache_read, 0), coalesce(p_cache_write, 0), coalesce(p_web_searches, 0),
          greatest(coalesce(p_cost_cents, 0), 0), coalesce(p_ok, true), left(p_note, 300));

  select * into s from public.helper_settings where id = 1 for update;
  v_spent := public.woi_helper_spent_cents();
  if v_spent >= s.monthly_cap_cents
     and (s.cap_notified_month is null or date_trunc('month', s.cap_notified_month) <> date_trunc('month', (now() at time zone 'America/Phoenix')::date)) then
    update public.helper_settings set cap_notified_month = (now() at time zone 'America/Phoenix')::date where id = 1;
    perform public.woi_notify_admins('ai', format('The idea helpers reached this month''s $%s cap and are paused until the 1st.',
                                                  to_char(s.monthly_cap_cents / 100.0, 'FM999990.00')));
  end if;
  return jsonb_build_object('message_id', v_id, 'spent_cents', round(v_spent, 2));
end $$;

create function public.helper_rename_session(p_session uuid, p_title text, p_archived boolean default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.helper_sessions
  set title = coalesce(nullif(left(trim(coalesce(p_title, '')), 200), ''), title),
      archived = coalesce(p_archived, archived)
  where id = p_session and user_id = auth.uid();
  if not found then raise exception 'That helper session was not found.'; end if;
end $$;

-- Admins: spend this month and the settings.
create function public.helper_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.helper_settings;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select * into s from public.helper_settings where id = 1;
  return jsonb_build_object(
    'settings', to_jsonb(s),
    'spent_cents', round(public.woi_helper_spent_cents(), 2),
    'turns_month', (select count(*) from public.helper_usage where created_at >= public.woi_ai_month_start()),
    'people_month', (select count(distinct user_id) from public.helper_usage where created_at >= public.woi_ai_month_start()),
    'by_helper', coalesce((select jsonb_object_agg(helper, jsonb_build_object('turns', n, 'cents', round(c, 2))) from (
        select helper, count(*) n, sum(cost_cents) c from public.helper_usage
        where created_at >= public.woi_ai_month_start() group by helper) x), '{}'::jsonb)
  );
end $$;

create function public.set_helper_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.helper_settings set
    enabled             = coalesce((p_patch->>'enabled')::boolean, enabled),
    model               = coalesce(p_patch->>'model', model),
    monthly_cap_cents   = coalesce((p_patch->>'monthly_cap_cents')::integer, monthly_cap_cents),
    daily_turns         = coalesce((p_patch->>'daily_turns')::integer, daily_turns),
    builder_daily_turns = coalesce((p_patch->>'builder_daily_turns')::integer, builder_daily_turns),
    min_account_days    = coalesce((p_patch->>'min_account_days')::integer, min_account_days),
    web_search          = coalesce((p_patch->>'web_search')::boolean, web_search),
    updated_by = auth.uid(), updated_at = now()
  where id = 1;
  return public.helper_admin_overview();
end $$;

-- -----------------------------------------------------------------------------
-- 2. Wiki and docs
-- -----------------------------------------------------------------------------
create table public.wiki_pages (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,90}$'),
  title               text not null check (length(title) between 3 and 160),
  kind                text not null default 'article' check (kind in ('article', 'blueprint', 'how_to', 'reference', 'policy_brief')),
  category            text not null default 'community',
  idea_id             uuid references public.ideas(id) on delete set null,
  summary             text not null default '' check (length(summary) <= 500),
  body                text not null default '' check (length(body) <= 100000),
  status              text not null default 'pending' check (status in ('pending', 'published', 'archived')),
  locked              boolean not null default false,
  created_by          uuid references public.profiles(id) on delete set null,
  last_editor         uuid references public.profiles(id) on delete set null,
  current_revision_id uuid,
  revisions           integer not null default 0,
  ai_assisted         boolean not null default false,
  is_seed             boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index idx_wiki_pages_kind on public.wiki_pages (kind, updated_at desc);
create index idx_wiki_pages_idea on public.wiki_pages (idea_id);

create table public.wiki_revisions (
  id               uuid primary key default gen_random_uuid(),
  page_id          uuid not null references public.wiki_pages(id) on delete cascade,
  author_id        uuid references public.profiles(id) on delete set null,
  title            text not null,
  summary          text not null default '',
  body             text not null default '',
  note             text not null default '' check (length(note) <= 300),
  base_revision_id uuid references public.wiki_revisions(id) on delete set null,
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  ai_assisted      boolean not null default false,
  reviewed_by      uuid references public.profiles(id) on delete set null,
  reviewed_at      timestamptz,
  review_note      text,
  is_seed          boolean not null default false,
  created_at       timestamptz not null default now()
);
create index idx_wiki_revisions_page on public.wiki_revisions (page_id, created_at desc);
create index idx_wiki_revisions_pending on public.wiki_revisions (created_at) where status = 'pending';
create index idx_wiki_revisions_author on public.wiki_revisions (author_id, created_at desc);
alter table public.wiki_pages add constraint wiki_pages_current_revision_fkey
  foreign key (current_revision_id) references public.wiki_revisions(id) on delete set null;

create function public.woi_wiki_reviewer(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and (public.woi_is_staff(p_user)
    or (public.woi_trust_score(p_user) >= (select reviewer_trust from public.commons_settings where id = 1)
        and exists (select 1 from public.profiles where id = p_user and not is_banned)));
$$;

alter table public.wiki_pages enable row level security;
create policy wiki_pages_read on public.wiki_pages for select using (
  status = 'published' or created_by = auth.uid() or public.woi_wiki_reviewer(auth.uid()));
revoke insert, update, delete on public.wiki_pages from anon, authenticated;

alter table public.wiki_revisions enable row level security;
create policy wiki_revisions_read on public.wiki_revisions for select using (
  (status = 'approved' and exists (select 1 from public.wiki_pages p where p.id = page_id and p.status = 'published'))
  or author_id = auth.uid() or public.woi_wiki_reviewer(auth.uid()));
revoke insert, update, delete on public.wiki_revisions from anon, authenticated;

create function public.woi_wiki_apply(p_rev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.wiki_revisions;
begin
  select * into r from public.wiki_revisions where id = p_rev;
  update public.wiki_pages set
    title = r.title, summary = r.summary, body = r.body,
    status = case when status = 'archived' then status else 'published' end,
    current_revision_id = r.id, last_editor = r.author_id, ai_assisted = r.ai_assisted,
    revisions = revisions + 1, updated_at = now()
  where id = r.page_id;
end $$;
revoke execute on function public.woi_wiki_apply(uuid) from public, anon, authenticated;

-- Submit a new page (p_page null) or an edit. Returns where it went.
create function public.wiki_submit(
  p_page uuid, p_title text, p_body text, p_summary text default '', p_kind text default 'article',
  p_category text default 'community', p_note text default '', p_ai boolean default false, p_idea uuid default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_page public.wiki_pages; v_rev uuid; v_slug text; v_live boolean; n integer;
begin
  perform public.woi_require_feature('wiki');
  if not public.woi_can_post() then raise exception 'Your account can''t post right now.'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'Give the page a title.'; end if;
  if length(trim(coalesce(p_body, ''))) < 20 then raise exception 'Write a little more first (20 characters at least).'; end if;
  if length(p_body) > 100000 then raise exception 'That page is too long (100,000 characters at most).'; end if;
  select count(*) into n from public.wiki_revisions where author_id = v_uid and created_at > now() - interval '24 hours';
  perform public.woi_commons_rate('wiki edits', n, 20, 'day');

  v_live := public.woi_wiki_reviewer(v_uid);
  if p_page is null then
    select count(*) into n from public.wiki_pages where created_by = v_uid and created_at > now() - interval '24 hours';
    perform public.woi_commons_rate('new wiki pages', n, 5, 'day');
    v_slug := public.woi_slugify(p_title);
    if length(v_slug) < 2 then v_slug := 'page'; end if;
    if exists (select 1 from public.wiki_pages where slug = v_slug) then
      v_slug := left(v_slug, 80) || '-' || substr(md5(random()::text), 1, 5);
    end if;
    insert into public.wiki_pages (slug, title, kind, category, idea_id, summary, body, status, created_by, ai_assisted)
    values (v_slug, left(trim(p_title), 160), coalesce(p_kind, 'article'), left(coalesce(nullif(p_category, ''), 'community'), 40),
            p_idea, left(coalesce(p_summary, ''), 500), '', 'pending', v_uid, coalesce(p_ai, false))
    returning * into v_page;
  else
    select * into v_page from public.wiki_pages where id = p_page for update;
    if not found then raise exception 'That page was not found.'; end if;
    if v_page.status = 'archived' and not public.woi_is_staff(v_uid) then raise exception 'That page is archived.'; end if;
    if v_page.locked and not public.woi_is_staff(v_uid) then raise exception 'That page is locked. Suggest a change in the forum instead.'; end if;
    if v_page.status = 'pending' and v_page.created_by is distinct from v_uid and not v_live then
      raise exception 'That page is still waiting for review.';
    end if;
  end if;

  insert into public.wiki_revisions (page_id, author_id, title, summary, body, note, base_revision_id, ai_assisted)
  values (v_page.id, v_uid, left(trim(p_title), 160), left(coalesce(p_summary, ''), 500), p_body,
          left(coalesce(p_note, ''), 300), v_page.current_revision_id, coalesce(p_ai, false))
  returning id into v_rev;

  if v_live then
    update public.wiki_revisions set status = 'approved', reviewed_by = v_uid, reviewed_at = now(), review_note = 'Trusted editor'
    where id = v_rev;
    perform public.woi_wiki_apply(v_rev);
  end if;
  return jsonb_build_object('page_id', v_page.id, 'slug', v_page.slug, 'revision_id', v_rev,
                            'status', case when v_live then 'live' else 'review' end);
end $$;

create function public.wiki_review(p_rev uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.wiki_revisions; v_page public.wiki_pages;
begin
  perform public.woi_require_feature('wiki');
  if not public.woi_wiki_reviewer(auth.uid()) then raise exception 'Only reviewers can do that.'; end if;
  select * into r from public.wiki_revisions where id = p_rev for update;
  if not found then raise exception 'That edit was not found.'; end if;
  if r.status <> 'pending' then raise exception 'That edit was already reviewed.'; end if;
  if r.author_id = auth.uid() and not public.woi_is_staff(auth.uid()) then raise exception 'Someone else has to review your own edit.'; end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Tell the author why, so they can fix it.'; end if;
  update public.wiki_revisions set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(p_note, 500)
  where id = p_rev;
  select * into v_page from public.wiki_pages where id = r.page_id;
  if p_approve then
    perform public.woi_wiki_apply(p_rev);
  end if;
  if r.author_id is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (r.author_id, auth.uid(), 'wiki',
            case when p_approve then format('Your edit to "%s" is live. Thank you!', r.title)
                 else format('Your edit to "%s" was not accepted: %s', r.title, left(p_note, 200)) end,
            '/?page=wiki&wiki=' || v_page.slug);
  end if;
  return jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end);
end $$;

create function public.wiki_moderate(p_page uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can do that.'; end if;
  update public.wiki_pages set
    locked = case p_action when 'lock' then true when 'unlock' then false else locked end,
    status = case p_action when 'archive' then 'archived' when 'restore' then
               case when current_revision_id is null then 'pending' else 'published' end else status end,
    updated_at = now()
  where id = p_page;
  if not found then raise exception 'That page was not found.'; end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Forum: boards on the existing discussions
-- -----------------------------------------------------------------------------
create table public.forum_boards (
  id          text primary key check (id ~ '^[a-z][a-z0-9-]{1,30}$'),
  name        text not null,
  description text not null default '',
  emoji       text not null default '💬',
  sort        integer not null default 100,
  staff_only  boolean not null default false,
  is_archived boolean not null default false
);
alter table public.forum_boards enable row level security;
create policy forum_boards_read on public.forum_boards for select using (true);
revoke insert, update, delete on public.forum_boards from anon, authenticated;

insert into public.forum_boards (id, name, description, emoji, sort, staff_only) values
  ('announcements', 'Announcements', 'News from the World of Ideas team.', '📣', 0, true),
  ('general', 'General', 'Anything about changing the world that doesn''t fit elsewhere.', '💬', 10, false),
  ('idea-help', 'Help with an idea', 'Stuck? Ask for feedback, skills or a second opinion on your idea.', '🧭', 20, false),
  ('inventions', 'Inventions and blueprints', 'Designs, prototypes, parts, materials and build logs.', '🛠️', 30, false),
  ('policy', 'Policy and civic change', 'Laws, local rules, petitions and how to move them. Nonpartisan: talk policy, not candidates.', '🏛️', 40, false),
  ('wiki-talk', 'Wiki and docs talk', 'Plan, discuss and fix wiki pages and guides.', '📚', 50, false),
  ('showcase', 'Show and tell', 'Share progress, wins and lessons from your projects.', '🎉', 60, false),
  ('site-feedback', 'Site feedback', 'Bugs, ideas and requests for World of Ideas itself.', '🧪', 70, false)
on conflict (id) do nothing;

alter table public.discussions
  add column board               text not null default 'general' references public.forum_boards(id),
  add column pinned              boolean not null default false,
  add column locked              boolean not null default false,
  add column ai_assisted         boolean not null default false,
  add column idea_id             uuid references public.ideas(id) on delete set null,
  add column answered_comment_id uuid references public.discussion_comments(id) on delete set null,
  add column last_activity_at    timestamptz not null default now();
update public.discussions set
  board = case category when 'invention' then 'inventions' when 'policy' then 'policy' else 'general' end,
  last_activity_at = coalesce((select max(c.created_at) from public.discussion_comments c where c.discussion_id = discussions.id), created_at);
create index idx_discussions_board on public.discussions (board, pinned desc, last_activity_at desc);

-- Members can't set the staff-only parts; boards marked staff-only and
-- archived boards take no new threads from members.
-- Runs as the caller (not security definer), so current_user tells members
-- apart from server functions, like woi_protect_discussion_columns does.
create function public.woi_forum_guard()
returns trigger language plpgsql set search_path = public as $$
declare b public.forum_boards; v_staff boolean := public.woi_is_staff(auth.uid());
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    new.pinned := false; new.locked := false; new.answered_comment_id := null; new.last_activity_at := now();
    select * into b from public.forum_boards where id = new.board;
    if b.is_archived then raise exception 'That board is closed.'; end if;
    if b.staff_only and not v_staff then raise exception 'Only the team posts in %.', b.name; end if;
  elsif not v_staff then
    new.pinned := old.pinned; new.locked := old.locked; new.board := old.board;
    new.answered_comment_id := old.answered_comment_id; new.last_activity_at := old.last_activity_at;
    if old.locked and (new.title is distinct from old.title or new.body is distinct from old.body) then
      raise exception 'This thread is locked.';
    end if;
  end if;
  return new;
end $$;
create trigger trg_discussions_forum_guard before insert or update on public.discussions
  for each row execute function public.woi_forum_guard();

create function public.woi_forum_comment_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon')
     and exists (select 1 from public.discussions d where d.id = new.discussion_id and d.locked)
     and not public.woi_is_staff(auth.uid()) then
    raise exception 'This thread is locked.';
  end if;
  return new;
end $$;
create trigger trg_discussion_comments_forum_guard before insert on public.discussion_comments
  for each row execute function public.woi_forum_comment_guard();

create function public.woi_forum_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.discussions set last_activity_at = greatest(last_activity_at, new.created_at) where id = new.discussion_id;
  return null;
end $$;
create trigger trg_discussion_comments_activity after insert on public.discussion_comments
  for each row execute function public.woi_forum_activity();

create function public.forum_moderate(p_thread uuid, p_action text, p_board text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can do that.'; end if;
  if p_action = 'move' and not exists (select 1 from public.forum_boards where id = p_board) then
    raise exception 'Pick a board to move it to.';
  end if;
  update public.discussions set
    pinned = case p_action when 'pin' then true when 'unpin' then false else pinned end,
    locked = case p_action when 'lock' then true when 'unlock' then false else locked end,
    board  = case when p_action = 'move' then p_board else board end
  where id = p_thread;
  if not found then raise exception 'That thread was not found.'; end if;
end $$;

-- The asker (or a moderator) marks the reply that answered the thread.
create function public.forum_mark_answer(p_thread uuid, p_comment uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.discussions;
begin
  select * into d from public.discussions where id = p_thread;
  if not found then raise exception 'That thread was not found.'; end if;
  if d.author_id is distinct from auth.uid() and not public.woi_is_staff(auth.uid()) then
    raise exception 'Only the person who asked can mark the answer.';
  end if;
  if p_comment is not null and not exists (select 1 from public.discussion_comments where id = p_comment and discussion_id = p_thread) then
    raise exception 'That reply is not in this thread.';
  end if;
  update public.discussions set answered_comment_id = p_comment where id = p_thread;
end $$;

-- Board list with counts. Runs as the caller, so held threads stay hidden.
create function public.forum_board_stats()
returns table (board text, threads bigint, last_activity_at timestamptz)
language sql stable as $$
  select d.board, count(*), max(d.last_activity_at) from public.discussions d group by d.board;
$$;

-- -----------------------------------------------------------------------------
-- 4. Vote board
-- -----------------------------------------------------------------------------
create table public.board_polls (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (length(title) between 5 and 200),
  body               text not null default '' check (length(body) <= 8000),
  kind               text not null default 'general' check (kind in ('feature', 'rule', 'priority', 'choice', 'general')),
  method             text not null default 'single' check (method in ('single', 'multi')),
  max_choices        integer not null default 1 check (max_choices between 1 and 10),
  results_visibility text not null default 'after_vote' check (results_visibility in ('live', 'after_vote', 'after_close')),
  status             text not null default 'proposed' check (status in ('proposed', 'open', 'closed', 'declined')),
  days               integer not null default 7 check (days between 1 and 30),
  opens_at           timestamptz,
  closes_at          timestamptz,
  voter_count        integer not null default 0,
  result             jsonb,
  response           text check (length(response) <= 4000),
  responded_at       timestamptz,
  decline_reason     text,
  created_by         uuid references public.profiles(id) on delete set null,
  decided_by         uuid references public.profiles(id) on delete set null,
  is_seed            boolean not null default false,
  created_at         timestamptz not null default now()
);
create index idx_board_polls_status on public.board_polls (status, closes_at);

create table public.board_poll_options (
  id          uuid primary key default gen_random_uuid(),
  poll_id     uuid not null references public.board_polls(id) on delete cascade,
  label       text not null check (length(label) between 1 and 160),
  sort        integer not null default 0
);
create index idx_board_poll_options_poll on public.board_poll_options (poll_id, sort);

create table public.board_poll_votes (
  poll_id     uuid not null references public.board_polls(id) on delete cascade,
  option_id   uuid not null references public.board_poll_options(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (poll_id, option_id, user_id)
);
create index idx_board_poll_votes_user on public.board_poll_votes (user_id, poll_id);

alter table public.board_polls enable row level security;
create policy board_polls_read on public.board_polls for select using (
  status in ('open', 'closed') or created_by = auth.uid() or public.woi_is_staff(auth.uid()));
revoke insert, update, delete on public.board_polls from anon, authenticated;
alter table public.board_poll_options enable row level security;
create policy board_poll_options_read on public.board_poll_options for select using (
  exists (select 1 from public.board_polls p where p.id = poll_id));
revoke insert, update, delete on public.board_poll_options from anon, authenticated;
-- Secret ballot: you see only your own votes. Totals come from board_poll_results.
alter table public.board_poll_votes enable row level security;
create policy board_poll_votes_own on public.board_poll_votes for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.board_poll_votes from anon, authenticated;

create function public.woi_board_tally(p_poll uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'votes',
           (select count(*) from public.board_poll_votes v where v.option_id = o.id)) order by o.sort, o.label), '[]'::jsonb)
  from public.board_poll_options o where o.poll_id = p_poll;
$$;

-- Closes every poll whose time is up and freezes its result.
create function public.woi_board_close_due()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with due as (
    update public.board_polls set status = 'closed', result = public.woi_board_tally(id)
    where status = 'open' and closes_at <= now() returning id
  ) select count(*) into n from due;
  return n;
end $$;

create function public.board_poll_propose(
  p_title text, p_body text, p_options text[], p_kind text default 'general', p_method text default 'single',
  p_max_choices integer default 1, p_days integer default 7, p_results text default 'after_vote', p_open boolean default false
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_staff boolean := public.woi_is_staff(auth.uid()); n integer; v_opts text[];
begin
  perform public.woi_require_feature('vote_board');
  if not public.woi_can_post() then raise exception 'Your account can''t post right now.'; end if;
  if not v_staff and not public.woi_commons_eligible(v_uid) then
    raise exception '%', coalesce(public.woi_commons_why_not(v_uid), 'You can''t propose polls yet.');
  end if;
  select count(*) into n from public.board_polls where created_by = v_uid and created_at > now() - interval '24 hours';
  perform public.woi_commons_rate('poll proposals', n, 3, 'day');
  -- Blank and repeated choices drop out; the rest keep the order given.
  select array_agg(label order by first_n) into v_opts from (
    select left(trim(t.o), 160) label, min(t.idx) first_n from unnest(coalesce(p_options, '{}')) with ordinality t(o, idx)
    where length(trim(t.o)) > 0 group by left(trim(t.o), 160)
  ) x;
  if coalesce(array_length(v_opts, 1), 0) < 2 then raise exception 'Give at least two choices.'; end if;
  if array_length(v_opts, 1) > 12 then raise exception 'Twelve choices at most.'; end if;
  insert into public.board_polls (title, body, kind, method, max_choices, days, results_visibility, created_by)
  values (left(trim(p_title), 200), left(coalesce(p_body, ''), 8000), coalesce(p_kind, 'general'), coalesce(p_method, 'single'),
          case when p_method = 'multi' then least(greatest(coalesce(p_max_choices, 2), 1), array_length(v_opts, 1)) else 1 end,
          least(greatest(coalesce(p_days, 7), 1), 30), coalesce(p_results, 'after_vote'), v_uid)
  returning id into v_id;
  insert into public.board_poll_options (poll_id, label, sort)
  select v_id, o.label, (o.idx - 1)::int from unnest(v_opts) with ordinality o(label, idx);
  if p_open and v_staff then
    perform public.board_poll_open(v_id, null);
  elsif not v_staff then
    perform public.woi_notify_admins('vote_board', format('New poll proposal waiting: "%s"', left(trim(p_title), 120)), '/?page=votes');
  end if;
  return v_id;
end $$;

create function public.board_poll_open(p_poll uuid, p_days integer default null)
returns void language plpgsql security definer set search_path = public as $$
declare p public.board_polls;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can open polls.'; end if;
  select * into p from public.board_polls where id = p_poll for update;
  if not found then raise exception 'That poll was not found.'; end if;
  if p.status not in ('proposed', 'declined') then raise exception 'That poll is already %.', p.status; end if;
  update public.board_polls set status = 'open', opens_at = now(),
    days = coalesce(least(greatest(p_days, 1), 30), days),
    closes_at = now() + make_interval(days => coalesce(least(greatest(p_days, 1), 30), days)),
    decided_by = auth.uid(), decline_reason = null
  where id = p_poll;
  if p.created_by is not null and p.created_by <> auth.uid() then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (p.created_by, auth.uid(), 'vote_board', format('Your poll "%s" is open for voting.', p.title), '/?page=votes');
  end if;
end $$;

create function public.board_poll_decline(p_poll uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.board_polls;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can do that.'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why, so the person can improve it.'; end if;
  update public.board_polls set status = 'declined', decline_reason = left(p_reason, 500), decided_by = auth.uid()
  where id = p_poll and status = 'proposed' returning * into p;
  if not found then raise exception 'Only proposed polls can be declined.'; end if;
  if p.created_by is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (p.created_by, auth.uid(), 'vote_board', format('Your poll "%s" was not opened: %s', p.title, left(p_reason, 200)), '/?page=votes');
  end if;
end $$;

-- Staff close a poll early, and/or write the team's answer to the result.
create function public.board_poll_respond(p_poll uuid, p_response text, p_close boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can do that.'; end if;
  if p_close then
    update public.board_polls set status = 'closed', closes_at = least(closes_at, now()), result = public.woi_board_tally(id)
    where id = p_poll and status = 'open';
  end if;
  if length(trim(coalesce(p_response, ''))) > 0 then
    update public.board_polls set response = left(p_response, 4000), responded_at = now() where id = p_poll and status = 'closed';
    if not found then raise exception 'Answer a poll once it has closed.'; end if;
  end if;
end $$;

-- Cast or change your vote. An empty list takes your vote back.
create function public.board_poll_vote(p_poll uuid, p_options uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); p public.board_polls; v_n integer; v_had boolean;
begin
  perform public.woi_require_feature('vote_board');
  perform public.woi_board_close_due();
  select * into p from public.board_polls where id = p_poll for update;
  if not found then raise exception 'That poll was not found.'; end if;
  if p.status <> 'open' then raise exception 'Voting on this poll has closed.'; end if;
  if not public.woi_commons_eligible(v_uid, p.opens_at) then
    raise exception '%', coalesce(public.woi_commons_why_not(v_uid, p.opens_at), 'You can''t vote on this poll.');
  end if;
  v_n := coalesce(array_length(p_options, 1), 0);
  if v_n > p.max_choices then raise exception 'Pick up to % choice(s).', p.max_choices; end if;
  if v_n > 0 and (select count(*) from public.board_poll_options where poll_id = p_poll and id = any(p_options)) <> v_n then
    raise exception 'Those choices are not on this poll.';
  end if;
  v_had := exists (select 1 from public.board_poll_votes where poll_id = p_poll and user_id = v_uid);
  delete from public.board_poll_votes where poll_id = p_poll and user_id = v_uid;
  insert into public.board_poll_votes (poll_id, option_id, user_id)
  select p_poll, o, v_uid from unnest(coalesce(p_options, '{}')) o;
  update public.board_polls set voter_count = voter_count + (case when v_n > 0 then 1 else 0 end) - (case when v_had then 1 else 0 end)
  where id = p_poll;
  return public.board_poll_results(p_poll);
end $$;

create function public.board_poll_results(p_poll uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.board_polls; v_uid uuid := auth.uid(); v_mine uuid[]; v_see boolean;
begin
  perform public.woi_board_close_due();
  select * into p from public.board_polls where id = p_poll;
  if not found or (p.status not in ('open', 'closed') and p.created_by is distinct from v_uid and not public.woi_is_staff(v_uid)) then
    raise exception 'That poll was not found.';
  end if;
  select coalesce(array_agg(option_id), '{}') into v_mine from public.board_poll_votes where poll_id = p_poll and user_id = v_uid;
  v_see := p.status = 'closed' or p.results_visibility = 'live'
           or (p.results_visibility = 'after_vote' and cardinality(v_mine) > 0)
           or (p.status = 'open' and public.woi_is_staff(v_uid) and p.results_visibility <> 'after_close');
  return jsonb_build_object(
    'poll_id', p.id, 'status', p.status, 'voters', p.voter_count, 'closes_at', p.closes_at,
    'my_votes', to_jsonb(v_mine), 'can_see', v_see,
    'options', case when v_see then coalesce(p.result, public.woi_board_tally(p.id))
                    else (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.sort), '[]'::jsonb)
                          from public.board_poll_options o where o.poll_id = p.id) end,
    'can_vote', p.status = 'open' and public.woi_commons_eligible(v_uid, p.opens_at),
    'why_not', case when p.status = 'open' then public.woi_commons_why_not(v_uid, p.opens_at) end
  );
end $$;

-- -----------------------------------------------------------------------------
-- 5. Top ideas, the People's Agenda and the policy desk
-- -----------------------------------------------------------------------------
create table public.agenda_items (
  id               uuid primary key default gen_random_uuid(),
  idea_id          uuid not null unique references public.ideas(id) on delete cascade,
  nominated_by     uuid references public.profiles(id) on delete set null,
  why              text not null check (length(why) between 10 and 2000),
  scope            text not null default 'local' check (scope in ('local', 'state', 'national', 'global', 'organization')),
  place            text not null default '' check (length(place) <= 120),
  stage            text not null default 'nominated' check (stage in ('nominated', 'shortlisted', 'drafting', 'ready', 'sent', 'won', 'closed')),
  endorsements     integer not null default 0,
  stage_note       text,
  outcome_url      text check (outcome_url is null or outcome_url ~ '^https://'),
  is_seed          boolean not null default false,
  created_at       timestamptz not null default now(),
  stage_changed_at timestamptz not null default now()
);
create index idx_agenda_items_stage on public.agenda_items (stage, endorsements desc);

create table public.agenda_endorsements (
  item_id    uuid not null references public.agenda_items(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);

alter table public.agenda_items enable row level security;
create policy agenda_items_read on public.agenda_items for select using (true);
revoke insert, update, delete on public.agenda_items from anon, authenticated;
alter table public.agenda_endorsements enable row level security;
create policy agenda_endorsements_own on public.agenda_endorsements for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.agenda_endorsements from anon, authenticated;

create function public.woi_agenda_stage_rank(p_stage text)
returns integer language sql immutable as $$
  select array_position(array['nominated', 'shortlisted', 'drafting', 'ready', 'sent', 'won', 'closed'], p_stage);
$$;

create function public.agenda_nominate(p_idea uuid, p_why text, p_scope text default 'local', p_place text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid; n integer; v_author uuid; v_title text;
begin
  perform public.woi_require_feature('top_ideas');
  if not public.woi_can_post() then raise exception 'Your account can''t post right now.'; end if;
  if not public.woi_is_staff(v_uid) and not public.woi_commons_eligible(v_uid) then
    raise exception '%', coalesce(public.woi_commons_why_not(v_uid), 'You can''t nominate yet.');
  end if;
  select author_id, title into v_author, v_title from public.ideas where id = p_idea;
  if not found then raise exception 'That idea was not found.'; end if;
  if exists (select 1 from public.agenda_items where idea_id = p_idea) then raise exception 'That idea is already on the Agenda.'; end if;
  select count(*) into n from public.agenda_items where nominated_by = v_uid and created_at > now() - interval '24 hours';
  perform public.woi_commons_rate('nominations', n, 3, 'day');
  if length(trim(coalesce(p_why, ''))) < 10 then raise exception 'Say in a sentence why this idea belongs on the Agenda.'; end if;
  insert into public.agenda_items (idea_id, nominated_by, why, scope, place)
  values (p_idea, v_uid, left(trim(p_why), 2000), coalesce(p_scope, 'local'), left(coalesce(p_place, ''), 120))
  returning id into v_id;
  -- The person nominating counts as the first endorsement.
  if public.woi_commons_eligible(v_uid) then
    perform public.agenda_endorse(v_id, true);
  end if;
  if v_author is not null and v_author <> v_uid then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_author, v_uid, 'agenda', format('Your idea "%s" was nominated for the People''s Agenda.', v_title), '/?page=top&tab=agenda');
  end if;
  return v_id;
end $$;

create function public.agenda_endorse(p_item uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); a public.agenda_items; v_at integer; v_author uuid; v_title text;
begin
  perform public.woi_require_feature('top_ideas');
  select * into a from public.agenda_items where id = p_item for update;
  if not found then raise exception 'That Agenda item was not found.'; end if;
  if p_on then
    if not public.woi_commons_eligible(v_uid) then
      raise exception '%', coalesce(public.woi_commons_why_not(v_uid), 'You can''t endorse yet.');
    end if;
    if a.stage = 'closed' then raise exception 'That item is closed.'; end if;
    insert into public.agenda_endorsements (item_id, user_id) values (p_item, v_uid) on conflict do nothing;
  else
    delete from public.agenda_endorsements where item_id = p_item and user_id = v_uid;
  end if;
  update public.agenda_items set endorsements = (select count(*) from public.agenda_endorsements where item_id = p_item)
  where id = p_item returning * into a;
  select shortlist_at into v_at from public.commons_settings where id = 1;
  if a.stage = 'nominated' and a.endorsements >= v_at then
    update public.agenda_items set stage = 'shortlisted', stage_changed_at = now() where id = p_item;
    select author_id, title into v_author, v_title from public.ideas where id = a.idea_id;
    if v_author is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (v_author, null, 'agenda', format('"%s" made the People''s Agenda shortlist with %s endorsements. Next: draft it on the policy desk.', v_title, a.endorsements), '/?page=top&tab=agenda');
    end if;
    perform public.woi_notify_admins('agenda', format('"%s" reached the Agenda shortlist.', v_title), '/?page=top&tab=agenda');
    a.stage := 'shortlisted';
  end if;
  return jsonb_build_object('endorsements', a.endorsements, 'stage', a.stage, 'mine', p_on);
end $$;

create function public.agenda_set_stage(p_item uuid, p_stage text, p_note text default null, p_url text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can move Agenda items.'; end if;
  if p_url is not null and p_url !~ '^https://' then raise exception 'Links must start with https://'; end if;
  update public.agenda_items set stage = p_stage, stage_note = coalesce(left(p_note, 1000), stage_note),
    outcome_url = coalesce(p_url, outcome_url), stage_changed_at = now()
  where id = p_item;
  if not found then raise exception 'That Agenda item was not found.'; end if;
end $$;

-- Ranked ideas. p_period: 'week', 'month' or 'all'. Activity in the period
-- counts (upvotes, comments, confirmed work, Agenda endorsements); 'all' adds
-- each idea's all-time votes.
create function public.top_ideas(p_period text default 'week', p_category text default null, p_limit integer default 30)
returns table (idea_id uuid, title text, category text, author_id uuid, author_name text, thumbnail_url text,
               votes integer, recent_votes integer, recent_comments integer, builders integer,
               endorsements integer, agenda_stage text, score numeric, is_seed boolean)
language sql stable security definer set search_path = public as $$
  with since as (
    select case p_period when 'month' then now() - interval '30 days' when 'all' then '-infinity'::timestamptz
                else now() - interval '7 days' end as t
  ), v as (
    select iv.idea_id, sum(iv.direction)::int n from public.idea_votes iv, since where iv.created_at > since.t group by iv.idea_id
  ), c as (
    select ic.idea_id, count(*)::int n from public.idea_comments ic, since
    where ic.created_at > since.t and ic.held_at is null group by ic.idea_id
  ), w as (
    select pr.idea_id, pr.people n from public.woi_idea_progress() pr
  )
  select i.id, i.title, i.category, i.author_id, i.author_name, coalesce(i.thumbnail_url, i.title_image),
         i.votes, coalesce(v.n, 0), coalesce(c.n, 0), coalesce(w.n, 0),
         coalesce(a.endorsements, 0), a.stage,
         round((coalesce(v.n, 0) + coalesce(c.n, 0) * 0.5 + coalesce(w.n, 0) * 3 + coalesce(a.endorsements, 0) * 2
                + case when p_period = 'all' then i.votes else 0 end)::numeric, 1),
         i.is_seed
  from public.ideas i
  left join v on v.idea_id = i.id
  left join c on c.idea_id = i.id
  left join w on w.idea_id = i.id
  left join public.agenda_items a on a.idea_id = i.id
  where (p_category is null or i.category = p_category)
    and (p_period = 'all' or v.n is not null or c.n is not null or w.n is not null or a.id is not null)
  order by 13 desc, i.votes desc, i.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

create table public.policy_drafts (
  id             uuid primary key default gen_random_uuid(),
  agenda_item_id uuid references public.agenda_items(id) on delete set null,
  idea_id        uuid references public.ideas(id) on delete set null,
  title          text not null check (length(title) between 5 and 200),
  kind           text not null default 'bill' check (kind in ('bill', 'ordinance', 'resolution', 'petition', 'open_letter', 'org_policy')),
  scope          text not null default 'local' check (scope in ('local', 'state', 'national', 'global', 'organization')),
  place          text not null default '' check (length(place) <= 120),
  summary        text not null default '' check (length(summary) <= 2000),
  body           text not null default '' check (length(body) <= 100000),
  status         text not null default 'draft' check (status in ('draft', 'review', 'ready', 'sent', 'archived')),
  author_id      uuid references public.profiles(id) on delete set null,
  ai_assisted    boolean not null default false,
  version        integer not null default 1,
  signatures     integer not null default 0,
  staff_note     text,
  sent_to        text,
  is_seed        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index idx_policy_drafts_status on public.policy_drafts (status, updated_at desc);

create table public.policy_editors (
  draft_id   uuid not null references public.policy_drafts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  added_by   uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (draft_id, user_id)
);

create table public.policy_versions (
  id         bigserial primary key,
  draft_id   uuid not null references public.policy_drafts(id) on delete cascade,
  version    integer not null,
  title      text not null,
  summary    text not null,
  body       text not null,
  edited_by  uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (draft_id, version)
);

create table public.policy_signatures (
  draft_id   uuid not null references public.policy_drafts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  show_name  boolean not null default false,
  comment    text check (length(comment) <= 500),
  created_at timestamptz not null default now(),
  primary key (draft_id, user_id)
);

create function public.woi_policy_can_edit(p_draft uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and (public.woi_is_staff(p_user)
    or exists (select 1 from public.policy_drafts d where d.id = p_draft and d.author_id = p_user)
    or exists (select 1 from public.policy_editors e where e.draft_id = p_draft and e.user_id = p_user));
$$;

alter table public.policy_drafts enable row level security;
create policy policy_drafts_read on public.policy_drafts for select using (
  status <> 'archived' or author_id = auth.uid() or public.woi_is_staff(auth.uid()));
revoke insert, update, delete on public.policy_drafts from anon, authenticated;
alter table public.policy_editors enable row level security;
create policy policy_editors_read on public.policy_editors for select using (true);
revoke insert, update, delete on public.policy_editors from anon, authenticated;
alter table public.policy_versions enable row level security;
create policy policy_versions_read on public.policy_versions for select using (
  exists (select 1 from public.policy_drafts d where d.id = draft_id));
revoke insert, update, delete on public.policy_versions from anon, authenticated;
alter table public.policy_signatures enable row level security;
create policy policy_signatures_own on public.policy_signatures for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.policy_signatures from anon, authenticated;

-- Create (p_id null) or update a draft. Each save keeps the old version.
create function public.policy_save(
  p_id uuid, p_title text, p_summary text, p_body text, p_kind text default 'bill', p_scope text default 'local',
  p_place text default '', p_agenda_item uuid default null, p_idea uuid default null, p_ai boolean default false
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); d public.policy_drafts; v_id uuid; n integer; v_idea uuid := p_idea;
begin
  perform public.woi_require_feature('top_ideas');
  if not public.woi_can_post() then raise exception 'Your account can''t post right now.'; end if;
  if length(trim(coalesce(p_title, ''))) < 5 then raise exception 'Give the draft a title.'; end if;
  if length(coalesce(p_body, '')) > 100000 then raise exception 'That draft is too long.'; end if;
  if p_id is null then
    select count(*) into n from public.policy_drafts where author_id = v_uid and created_at > now() - interval '24 hours';
    perform public.woi_commons_rate('policy drafts', n, 3, 'day');
    if p_agenda_item is not null then
      select idea_id into v_idea from public.agenda_items where id = p_agenda_item;
      if not found then raise exception 'That Agenda item was not found.'; end if;
    end if;
    insert into public.policy_drafts (agenda_item_id, idea_id, title, kind, scope, place, summary, body, author_id, ai_assisted)
    values (p_agenda_item, v_idea, left(trim(p_title), 200), coalesce(p_kind, 'bill'), coalesce(p_scope, 'local'),
            left(coalesce(p_place, ''), 120), left(coalesce(p_summary, ''), 2000), coalesce(p_body, ''), v_uid, coalesce(p_ai, false))
    returning id into v_id;
    if p_agenda_item is not null then
      update public.agenda_items set stage = 'drafting', stage_changed_at = now()
      where id = p_agenda_item and public.woi_agenda_stage_rank(stage) < public.woi_agenda_stage_rank('drafting');
    end if;
    return v_id;
  end if;
  select * into d from public.policy_drafts where id = p_id for update;
  if not found then raise exception 'That draft was not found.'; end if;
  if not public.woi_policy_can_edit(p_id, v_uid) then raise exception 'Only the draft''s editors can change it. Suggest changes in its discussion.'; end if;
  if d.status not in ('draft', 'review') and not public.woi_is_staff(v_uid) then
    raise exception 'This draft is %. Ask a moderator to reopen it for edits.', d.status;
  end if;
  insert into public.policy_versions (draft_id, version, title, summary, body, edited_by)
  values (d.id, d.version, d.title, d.summary, d.body, v_uid) on conflict do nothing;
  update public.policy_drafts set title = left(trim(p_title), 200), summary = left(coalesce(p_summary, ''), 2000),
    body = coalesce(p_body, ''), kind = coalesce(p_kind, kind), scope = coalesce(p_scope, scope), place = left(coalesce(p_place, place), 120),
    ai_assisted = ai_assisted or coalesce(p_ai, false), version = version + 1, updated_at = now()
  where id = p_id;
  return p_id;
end $$;

create function public.policy_add_editor(p_draft uuid, p_user uuid, p_on boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare d public.policy_drafts;
begin
  select * into d from public.policy_drafts where id = p_draft;
  if not found then raise exception 'That draft was not found.'; end if;
  if d.author_id is distinct from auth.uid() and not public.woi_is_staff(auth.uid()) then
    raise exception 'Only the draft''s author can add editors.';
  end if;
  if p_on then
    if (select count(*) from public.policy_editors where draft_id = p_draft) >= 20 then raise exception 'Twenty editors at most.'; end if;
    insert into public.policy_editors (draft_id, user_id, added_by) values (p_draft, p_user, auth.uid()) on conflict do nothing;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (p_user, auth.uid(), 'policy', format('You can now edit the draft "%s".', d.title), '/?page=top&policy=' || d.id);
  else
    delete from public.policy_editors where draft_id = p_draft and user_id = p_user;
  end if;
end $$;

-- Authors move a draft between draft and review (signatures open in review)
-- and can archive it. Moderators mark it ready (checked: nonpartisan, no
-- personal attacks, accurate), sent (with where it went), or reopen it.
create function public.policy_set_status(p_draft uuid, p_status text, p_note text default null, p_sent_to text default null)
returns void language plpgsql security definer set search_path = public as $$
declare d public.policy_drafts; v_staff boolean := public.woi_is_staff(auth.uid());
begin
  select * into d from public.policy_drafts where id = p_draft for update;
  if not found then raise exception 'That draft was not found.'; end if;
  if p_status not in ('draft', 'review', 'ready', 'sent', 'archived') then raise exception 'Unknown status.'; end if;
  if not v_staff then
    if d.author_id is distinct from auth.uid() then raise exception 'Only the draft''s author can do that.'; end if;
    if not (p_status in ('draft', 'review', 'archived') and d.status in ('draft', 'review')) then
      raise exception 'A moderator checks drafts before they are marked ready or sent.';
    end if;
  end if;
  if p_status = 'sent' and length(trim(coalesce(p_sent_to, ''))) < 3 then raise exception 'Say where it was sent.'; end if;
  update public.policy_drafts set status = p_status, staff_note = coalesce(left(p_note, 1000), staff_note),
    sent_to = coalesce(left(p_sent_to, 300), sent_to), updated_at = now()
  where id = p_draft;
  if d.agenda_item_id is not null and p_status in ('ready', 'sent') then
    update public.agenda_items set stage = p_status, stage_changed_at = now()
    where id = d.agenda_item_id and public.woi_agenda_stage_rank(stage) < public.woi_agenda_stage_rank(p_status);
  end if;
  if v_staff and d.author_id is not null and d.author_id <> auth.uid() then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (d.author_id, auth.uid(), 'policy', format('Your draft "%s" is now %s.%s', d.title, p_status,
            case when p_note is not null then ' Note: ' || left(p_note, 200) else '' end), '/?page=top&policy=' || d.id);
  end if;
end $$;

create function public.policy_sign(p_draft uuid, p_on boolean, p_show_name boolean default false, p_comment text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); d public.policy_drafts;
begin
  perform public.woi_require_feature('top_ideas');
  select * into d from public.policy_drafts where id = p_draft for update;
  if not found then raise exception 'That draft was not found.'; end if;
  if p_on then
    if d.status not in ('review', 'ready', 'sent') then raise exception 'Signatures open once the draft is in review.'; end if;
    if not public.woi_commons_eligible(v_uid) then
      raise exception '%', coalesce(public.woi_commons_why_not(v_uid), 'You can''t sign yet.');
    end if;
    insert into public.policy_signatures (draft_id, user_id, show_name, comment)
    values (p_draft, v_uid, coalesce(p_show_name, false), left(nullif(trim(coalesce(p_comment, '')), ''), 500))
    on conflict (draft_id, user_id) do update set show_name = excluded.show_name, comment = excluded.comment;
  else
    delete from public.policy_signatures where draft_id = p_draft and user_id = v_uid;
  end if;
  update public.policy_drafts set signatures = (select count(*) from public.policy_signatures where draft_id = p_draft)
  where id = p_draft returning * into d;
  return jsonb_build_object('signatures', d.signatures, 'mine', p_on);
end $$;

-- Signers who chose to show their name.
create function public.policy_public_signers(p_draft uuid, p_limit integer default 50)
returns table (user_id uuid, display_name text, username text, avatar_url text, comment text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.user_id, p.display_name, p.username, p.avatar_url, s.comment, s.created_at
  from public.policy_signatures s join public.profiles p on p.id = s.user_id
  join public.policy_drafts d on d.id = s.draft_id
  where s.draft_id = p_draft and s.show_name and not p.is_banned and d.status <> 'archived'
  order by s.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

-- -----------------------------------------------------------------------------
-- 6. Safety checks on everything people publish here (flag only; reviews,
--    staff checks and the report button handle the rest)
-- -----------------------------------------------------------------------------
create trigger trg_wiki_revisions_safety_scan before insert on public.wiki_revisions
  for each row execute function public.woi_safety_scan('wiki_revision', 'author_id', 'false', 'title', 'summary', 'body');
create trigger trg_board_polls_safety_scan before insert or update of title, body on public.board_polls
  for each row execute function public.woi_safety_scan('poll', 'created_by', 'false', 'title', 'body');
create trigger trg_agenda_items_safety_scan before insert or update of why on public.agenda_items
  for each row execute function public.woi_safety_scan('agenda_item', 'nominated_by', 'false', 'why');
create trigger trg_policy_drafts_safety_scan before insert or update of title, summary, body on public.policy_drafts
  for each row execute function public.woi_safety_scan('policy_draft', 'author_id', 'false', 'title', 'summary', 'body');

-- -----------------------------------------------------------------------------
-- 7. Who may call what
-- -----------------------------------------------------------------------------
revoke execute on function
  public.woi_commons_rate(text, integer, integer, text),
  public.woi_commons_eligible(uuid, timestamptz),
  public.woi_commons_why_not(uuid, timestamptz),
  public.woi_board_close_due(),
  public.woi_board_tally(uuid),
  public.helper_finish_turn(uuid, uuid, text, jsonb, text, integer, integer, integer, integer, integer, numeric, boolean, text)
from public, anon, authenticated;
grant execute on function public.helper_finish_turn(uuid, uuid, text, jsonb, text, integer, integer, integer, integer, integer, numeric, boolean, text) to service_role;
revoke execute on function
  public.helper_begin_turn(uuid, text, uuid, text), public.helper_rename_session(uuid, text, boolean),
  public.helper_admin_overview(), public.set_helper_settings(jsonb),
  public.wiki_submit(uuid, text, text, text, text, text, text, boolean, uuid), public.wiki_review(uuid, boolean, text),
  public.wiki_moderate(uuid, text), public.forum_moderate(uuid, text, text), public.forum_mark_answer(uuid, uuid),
  public.board_poll_propose(text, text, text[], text, text, integer, integer, text, boolean), public.board_poll_open(uuid, integer),
  public.board_poll_decline(uuid, text), public.board_poll_respond(uuid, text, boolean), public.board_poll_vote(uuid, uuid[]),
  public.agenda_nominate(uuid, text, text, text), public.agenda_endorse(uuid, boolean), public.agenda_set_stage(uuid, text, text, text),
  public.policy_save(uuid, text, text, text, text, text, text, uuid, uuid, boolean), public.policy_add_editor(uuid, uuid, boolean),
  public.policy_set_status(uuid, text, text, text), public.policy_sign(uuid, boolean, boolean, text)
from public, anon;
