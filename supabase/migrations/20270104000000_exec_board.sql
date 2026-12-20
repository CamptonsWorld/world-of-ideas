-- =============================================================================
-- Exec board: an AI leadership team that briefs the founder every morning.
--
--   1. Settings and the seats (Chief of Staff, Technology, Marketing,
--      Operations, Community, Trust and safety, Impact, Finance and legal)
--   2. Daily briefs, one per seat, plus the Chief of Staff's CEO brief
--   3. Recommendations: posts, updates, fixes, feedback, decisions. Each waits
--      for the founder: approve, start, done, snooze or dismiss
--   4. The board room: chat channels and forum topics for staff and the AI
--      seats. Mention a seat (@cto) and it answers
--   5. Scorecard: goals with live numbers
--   6. Money plan: a budget, spend requests the founder approves one by one,
--      and a business setup checklist. Plan and tracking only
--   7. Feed, overview, rule checks that work without AI, server calls for the
--      exec-ai Edge Function, and schedules
--
-- Rules this file keeps:
--   * The AI seats only suggest. Nothing they write changes the site, posts
--     anywhere, spends money or files anything. A person approves each step.
--   * Approving a post recommendation makes a Marketing draft, which still
--     waits for its own yes in the Marketing tab before it goes out.
--   * Money here is a plan. "Bought" is set by a person after they paid by
--     hand. No card, bank or account is connected, and none can be.
--   * Every seat is labeled AI everywhere it shows. Admins only.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Settings and seats
-- -----------------------------------------------------------------------------
create table public.exec_settings (
  id                 integer primary key default 1 check (id = 1),
  -- The money plan. 0 until the founder types in what is available.
  budget_cents       integer not null default 0 check (budget_cents between 0 and 100000000),
  budget_label       text not null default 'Starting budget' check (char_length(budget_label) <= 80),
  -- One spend above this needs a written reason to approve.
  single_cap_cents   integer not null default 25000 check (single_cap_cents between 0 and 100000000),
  -- Every approved spend needs a payback plan (how it earns or saves its cost).
  require_payback    boolean not null default true,
  payback_months_max integer not null default 12 check (payback_months_max between 1 and 60),
  -- AI seats answer @mentions in the room.
  ai_replies         boolean not null default true,
  updated_by         uuid references public.profiles(id) on delete set null,
  updated_at         timestamptz not null default now()
);
insert into public.exec_settings (id) values (1);
alter table public.exec_settings enable row level security;
create policy exec_settings_admin_read on public.exec_settings for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_settings from anon;
revoke insert, update, delete on public.exec_settings from authenticated;

create table public.exec_seats (
  key        text primary key check (key ~ '^[a-z_]{2,30}$'),
  title      text not null check (char_length(title) between 2 and 60),
  short      text not null check (char_length(short) between 2 and 12),
  mandate    text not null check (char_length(mandate) between 10 and 1500),
  aliases    text[] not null default '{}',
  color      text not null default '#6c5ce7' check (color ~ '^#[0-9a-fA-F]{6}$'),
  enabled    boolean not null default true,
  sort       integer not null default 100,
  updated_at timestamptz not null default now()
);
alter table public.exec_seats enable row level security;
create policy exec_seats_admin_read on public.exec_seats for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_seats from anon;
revoke insert, update, delete on public.exec_seats from authenticated;

insert into public.exec_seats (key, title, short, aliases, color, sort, mandate) values
  ('chief_of_staff', 'Chief of Staff', 'Staff', '{chief,staff,board,all}', '#6c5ce7', 0,
   'Runs the morning meeting. Reads every seat''s brief and writes the CEO brief: what needs the founder today, the five decisions that matter most, and what can wait. Keeps the team honest: no hype, no busywork, numbers over feelings.'),
  ('cto', 'Technology', 'CTO', '{tech,eng}', '#2d7ff9', 10,
   'Site health and the build. Watches failed checks, AI job errors, security and backup checks, slow or broken features, and bug reports from members. Recommends fixes in priority order with a one-line why, and flags anything that needs a code change by a person.'),
  ('cmo', 'Marketing and growth', 'CMO', '{marketing,growth}', '#e0548a', 20,
   'Growth and the story. Recommends the posts to make this week (with draft text), which real ideas and people to spotlight, and which channels are working. Real ideas and real accounts only, honest founder voice, follows each platform''s rules. Never markets demo (Example) content.'),
  ('coo', 'Operations', 'COO', '{ops,operations}', '#0f8a6a', 30,
   'How the company runs. Watches helper applications, overdue contingency checks, volunteer days, missions and events, and process gaps. Recommends who to answer, what to schedule and which checks to do.'),
  ('community', 'Community', 'Comm', '{people,members}', '#d9822b', 40,
   'What members say. Reads new comments, discussions and replies, and sums up feedback, questions waiting for an answer, ideas gaining steam and people worth thanking. Recommends replies and small product changes members ask for.'),
  ('safety', 'Trust and safety', 'Safety', '{trust,mod}', '#c0392b', 50,
   'Keeps people safe. Watches open reports, holds, appeals, brigades and raids. Recommends what to decide first. Never gives a verdict on a child-safety report: those go straight to a person in the Safety Queue.'),
  ('impact', 'Impact and causes', 'Impact', '{causes,missions}', '#16a085', 60,
   'Real-world change. Watches cause campaigns, the AI cause agents, real action tallies, forks into new towns and missions done with proof. Recommends which campaigns to push, pause or fork, and flags tallies that look wrong.'),
  ('cfo', 'Finance and legal (plan only)', 'CFO', '{finance,money,legal}', '#8e6c2f', 70,
   'The money and paperwork plan. Keeps a lean budget, proposes each spend with a payback plan for the founder to approve, and tracks the business setup checklist (company filing, tax ID, bank and credit accounts, insurance). Never moves money or files anything. Says plainly when a step needs a real accountant or lawyer.');

-- -----------------------------------------------------------------------------
-- 2. Briefs
-- -----------------------------------------------------------------------------
create table public.exec_briefs (
  id         uuid primary key default gen_random_uuid(),
  seat_key   text not null references public.exec_seats(key) on delete cascade,
  for_date   date not null,
  light      text not null default 'green' check (light in ('green', 'amber', 'red')),
  headline   text not null check (char_length(headline) between 1 and 300),
  body       text not null default '' check (char_length(body) <= 8000),
  source     text not null default 'ai' check (source in ('ai', 'rule')),
  model      text,
  created_at timestamptz not null default now(),
  unique (seat_key, for_date)
);
create index idx_exec_briefs_date on public.exec_briefs (for_date desc);
alter table public.exec_briefs enable row level security;
create policy exec_briefs_admin_read on public.exec_briefs for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_briefs from anon;
revoke insert, update, delete on public.exec_briefs from authenticated;

create function public.woi_phoenix_today()
returns date language sql stable as $$ select (now() at time zone 'America/Phoenix')::date $$;

-- -----------------------------------------------------------------------------
-- 3. Recommendations
-- -----------------------------------------------------------------------------
create table public.exec_recs (
  id            uuid primary key default gen_random_uuid(),
  seat_key      text not null references public.exec_seats(key) on delete cascade,
  kind          text not null check (kind in ('post', 'update', 'fix', 'feedback', 'decision', 'campaign', 'safety', 'ops', 'legal')),
  title         text not null check (char_length(title) between 3 and 160),
  body          text not null default '' check (char_length(body) <= 4000),
  -- post: {channel, text, idea_id?}  fix: {area, steps}  any: {link}
  payload       jsonb not null default '{}'::jsonb,
  priority      integer not null default 2 check (priority between 1 and 3),
  effort        text not null default 'small' check (effort in ('small', 'medium', 'large')),
  status        text not null default 'proposed'
                check (status in ('proposed', 'approved', 'in_progress', 'done', 'dismissed', 'snoozed')),
  owner         text not null default 'you' check (char_length(owner) <= 60),
  due_date      date,
  snooze_until  date,
  source        text not null default 'ai' check (source in ('ai', 'rule', 'person')),
  rule_key      text,
  model         text,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  done_at       timestamptz
);
create unique index uq_exec_recs_open on public.exec_recs (seat_key, md5(lower(title))) where status = 'proposed';
create unique index uq_exec_recs_rule on public.exec_recs (rule_key) where rule_key is not null and status in ('proposed', 'snoozed');
create index idx_exec_recs_status on public.exec_recs (status, priority, created_at desc);
alter table public.exec_recs enable row level security;
create policy exec_recs_admin_read on public.exec_recs for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_recs from anon;
revoke insert, update, delete on public.exec_recs from authenticated;

-- -----------------------------------------------------------------------------
-- 4. The board room: channels, forum topics, messages
-- -----------------------------------------------------------------------------
create table public.exec_channels (
  slug  text primary key check (slug ~ '^[a-z0-9-]{2,30}$'),
  name  text not null check (char_length(name) between 2 and 40),
  kind  text not null check (kind in ('chat', 'forum')),
  about text not null default '' check (char_length(about) <= 200),
  sort  integer not null default 100
);
alter table public.exec_channels enable row level security;
create policy exec_channels_admin_read on public.exec_channels for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_channels from anon;
revoke insert, update, delete on public.exec_channels from authenticated;

insert into public.exec_channels (slug, name, kind, about, sort) values
  ('general',        'General',          'chat',  'The whole exec team. Mention a seat, like @cto, and it answers.', 0),
  ('launch',         'Launch',           'chat',  'Waves, milestones, launch days.', 10),
  ('build',          'Build',            'chat',  'Fixes, features, site health.', 20),
  ('growth',         'Growth',           'chat',  'Posts, campaigns, partners.', 30),
  ('safety',         'Safety',           'chat',  'Reports, raids, hard calls.', 40),
  ('money',          'Money and legal',  'chat',  'Budget, spend asks, filings. Plan only.', 50),
  ('decisions',      'Decision log',     'chat',  'Every yes and no, written down automatically.', 60),
  ('board-meetings', 'Board meetings',   'forum', 'One topic per morning meeting with the CEO brief.', 100),
  ('strategy',       'Strategy',         'forum', 'Bigger questions that need more than a chat line.', 110),
  ('postmortems',    'Post-mortems',     'forum', 'What went wrong, why, and what changes.', 120),
  ('member-asks',    'Member asks',      'forum', 'Feature requests and feedback worth a real answer.', 130);

create table public.exec_topics (
  id           uuid primary key default gen_random_uuid(),
  channel_slug text not null references public.exec_channels(slug) on delete cascade,
  title        text not null check (char_length(title) between 3 and 160),
  author_id    uuid references public.profiles(id) on delete set null,
  seat_key     text references public.exec_seats(key) on delete set null,
  pinned       boolean not null default false,
  closed       boolean not null default false,
  rec_id       uuid references public.exec_recs(id) on delete set null,
  created_at   timestamptz not null default now(),
  last_post_at timestamptz not null default now(),
  posts        integer not null default 0
);
create index idx_exec_topics_channel on public.exec_topics (channel_slug, pinned desc, last_post_at desc);
alter table public.exec_topics enable row level security;
create policy exec_topics_admin_read on public.exec_topics for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_topics from anon;
revoke insert, update, delete on public.exec_topics from authenticated;

create table public.exec_messages (
  id           bigserial primary key,
  channel_slug text not null references public.exec_channels(slug) on delete cascade,
  topic_id     uuid references public.exec_topics(id) on delete cascade,
  -- A person (author_id) or an AI seat (seat_key). System lines have neither.
  author_id    uuid references public.profiles(id) on delete set null,
  seat_key     text references public.exec_seats(key) on delete set null,
  kind         text not null default 'message' check (kind in ('message', 'decision', 'brief', 'system')),
  body         text not null check (char_length(body) between 1 and 8000),
  mentions     text[] not null default '{}',
  rec_id       uuid references public.exec_recs(id) on delete set null,
  reply_to     bigint references public.exec_messages(id) on delete set null,
  created_at   timestamptz not null default now(),
  deleted      boolean not null default false
);
create index idx_exec_messages_channel on public.exec_messages (channel_slug, created_at desc) where topic_id is null;
create index idx_exec_messages_topic on public.exec_messages (topic_id, created_at) where topic_id is not null;
alter table public.exec_messages enable row level security;
create policy exec_messages_admin_read on public.exec_messages for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_messages from anon;
revoke insert, update, delete on public.exec_messages from authenticated;

-- Mentions waiting for an AI seat to answer.
create table public.exec_ai_queue (
  id         bigserial primary key,
  message_id bigint not null references public.exec_messages(id) on delete cascade,
  seat_key   text not null references public.exec_seats(key) on delete cascade,
  status     text not null default 'waiting' check (status in ('waiting', 'working', 'done', 'failed', 'skipped')),
  note       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (message_id, seat_key)
);
create index idx_exec_ai_queue_waiting on public.exec_ai_queue (created_at) where status in ('waiting', 'working');
alter table public.exec_ai_queue enable row level security;
create policy exec_ai_queue_admin_read on public.exec_ai_queue for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_ai_queue from anon;
revoke insert, update, delete on public.exec_ai_queue from authenticated;

-- Which seats a message mentions: @key or any alias, case ignored.
create function public.woi_exec_mentions(p_body text)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct s.key), '{}')
  from public.exec_seats s
  join lateral (select lower(m[1]) w from regexp_matches(coalesce(p_body, ''), '@([A-Za-z_]{2,30})', 'g') m) t on true
  where s.enabled and (t.w = s.key or t.w = lower(s.short) or t.w = any (s.aliases));
$$;

-- Internal: write one message (no permission check; callers check).
create function public.woi_exec_write(
  p_channel text, p_topic uuid, p_author uuid, p_seat text, p_kind text, p_body text,
  p_rec uuid default null, p_reply_to bigint default null
) returns public.exec_messages language plpgsql security definer set search_path = public as $$
declare m public.exec_messages; v_mentions text[] := '{}';
begin
  if p_author is not null and p_kind = 'message' then v_mentions := public.woi_exec_mentions(p_body); end if;
  insert into public.exec_messages (channel_slug, topic_id, author_id, seat_key, kind, body, mentions, rec_id, reply_to)
  values (p_channel, p_topic, p_author, p_seat, p_kind, left(p_body, 8000), v_mentions, p_rec, p_reply_to)
  returning * into m;
  if p_topic is not null then
    update public.exec_topics set last_post_at = now(), posts = posts + 1 where id = p_topic;
  end if;
  return m;
end $$;
revoke execute on function public.woi_exec_write(text, uuid, uuid, text, text, text, uuid, bigint) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Scorecard
-- -----------------------------------------------------------------------------
create table public.exec_goals (
  key        text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label      text not null check (char_length(label) between 2 and 80),
  metric     text not null,
  target     numeric not null,
  better     text not null default 'up' check (better in ('up', 'down')),
  due_date   date,
  seat_key   text references public.exec_seats(key) on delete set null,
  active     boolean not null default true,
  sort       integer not null default 100,
  created_at timestamptz not null default now()
);
alter table public.exec_goals enable row level security;
create policy exec_goals_admin_read on public.exec_goals for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_goals from anon;
revoke insert, update, delete on public.exec_goals from authenticated;

-- The numbers a goal can track. Unknown or not-yet-installed ones read as null.
create function public.woi_exec_metric(p_metric text)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare v numeric;
begin
  case p_metric
  when 'real_members' then v := public.woi_real_member_count();
  when 'weekly_actives' then v := public.woi_weekly_actives();
  when 'real_ideas' then
    select count(*) into v from public.ideas i join public.profiles p on p.id = i.author_id where not i.is_seed and not p.is_seed;
  when 'ideas_7d' then
    select count(*) into v from public.ideas i where not i.is_seed and i.created_at > now() - interval '7 days';
  when 'comments_7d' then
    select count(*) into v from public.idea_comments c join public.profiles p on p.id = c.user_id
     where not p.is_seed and c.created_at > now() - interval '7 days';
  when 'reports_open' then
    select count(*) into v from public.reports where status = 'open';
  when 'reports_overdue' then
    select count(*) into v from public.reports where status = 'open' and created_at < now() - interval '24 hours';
  when 'helpers_waiting' then
    select count(*) into v from public.team_applications where status = 'new';
  when 'checks_overdue' then
    select count(*) into v from public.oversight_checks
     where not paused and (last_done_at is null or last_done_at < now() - make_interval(days => every_days));
  when 'posts_7d' then
    select count(*) into v from public.launch_campaign_items where status in ('live', 'done') and updated_at > now() - interval '7 days';
  when 'ai_spend_cents' then v := public.woi_ai_spent_cents();
  when 'budget_left_cents' then v := (public.woi_exec_money()->>'remaining_cents')::numeric;
  when 'real_actions' then
    if to_regclass('public.cause_actions') is not null then
      execute 'select coalesce(sum(amount), 0) from public.cause_actions where not is_simulated and status in (''counted'', ''confirmed'')' into v;
    end if;
  when 'causes_live' then
    if to_regclass('public.cause_campaigns') is not null then
      execute 'select count(*) from public.cause_campaigns where status = ''live''' into v;
    end if;
  else v := null;
  end case;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Money plan: spend requests and the setup checklist
-- -----------------------------------------------------------------------------
create table public.exec_spend (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (char_length(title) between 3 and 140),
  why              text not null default '' check (char_length(why) <= 2000),
  vendor           text not null default '' check (char_length(vendor) <= 80),
  link             text check (link is null or link ~ '^https://'),
  amount_cents     integer not null check (amount_cents between 1 and 10000000),
  cadence          text not null default 'once' check (cadence in ('once', 'monthly', 'yearly')),
  category         text not null default 'other'
                   check (category in ('setup', 'legal', 'software', 'hosting', 'ai', 'marketing', 'events', 'equipment', 'other')),
  payback          text not null default '' check (char_length(payback) <= 1000),
  payback_months   integer check (payback_months between 0 and 120),
  -- When a step needs a real professional, it says so.
  needs_pro        text check (needs_pro in ('accountant', 'lawyer', 'both')),
  seat_key         text references public.exec_seats(key) on delete set null,
  source           text not null default 'person' check (source in ('ai', 'person')),
  status           text not null default 'proposed' check (status in ('proposed', 'approved', 'declined', 'bought', 'cancelled')),
  model            text,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  decided_by       uuid references public.profiles(id) on delete set null,
  decided_at       timestamptz,
  decision_note    text check (char_length(decision_note) <= 1000),
  bought_at        timestamptz,
  paid_cents       integer check (paid_cents between 0 and 10000000),
  receipt_link     text check (receipt_link is null or receipt_link ~ '^https://')
);
create unique index uq_exec_spend_open on public.exec_spend (md5(lower(title))) where status = 'proposed';
create index idx_exec_spend_status on public.exec_spend (status, created_at desc);
alter table public.exec_spend enable row level security;
create policy exec_spend_admin_read on public.exec_spend for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_spend from anon;
revoke insert, update, delete on public.exec_spend from authenticated;

-- What one spend costs in its first 12 months.
create function public.woi_exec_year_cost(p_amount integer, p_cadence text)
returns integer language sql immutable as $$
  select case p_cadence when 'monthly' then p_amount * 12 else p_amount end;
$$;

create table public.exec_setup_steps (
  key        text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  area       text not null default 'company' check (area in ('company', 'tax', 'bank', 'credit', 'legal', 'insurance', 'accounts')),
  label      text not null check (char_length(label) between 3 and 120),
  how        text not null default '' check (char_length(how) <= 2000),
  link       text check (link is null or link ~ '^https://'),
  who        text not null default 'you' check (who in ('you', 'accountant', 'lawyer', 'either')),
  cost_cents integer not null default 0 check (cost_cents between 0 and 10000000),
  status     text not null default 'todo' check (status in ('todo', 'doing', 'done', 'skipped', 'needs_pro')),
  due_date   date,
  note       text not null default '' check (char_length(note) <= 1000),
  sort       integer not null default 100,
  done_at    timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.exec_setup_steps enable row level security;
create policy exec_setup_steps_admin_read on public.exec_setup_steps for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.exec_setup_steps from anon;
revoke insert, update, delete on public.exec_setup_steps from authenticated;

-- Budget math, one place.
create function public.woi_exec_money()
returns jsonb language sql stable security definer set search_path = public as $$
  with s as (select * from public.exec_settings where id = 1),
  c as (
    select
      coalesce(sum(case when status in ('approved', 'bought') then public.woi_exec_year_cost(coalesce(paid_cents, amount_cents), cadence) end), 0) committed,
      coalesce(sum(case when status = 'bought' then coalesce(paid_cents, amount_cents) end), 0) paid,
      coalesce(sum(case when status = 'proposed' then public.woi_exec_year_cost(amount_cents, cadence) end), 0) asked,
      coalesce(sum(case when status in ('approved', 'bought') and cadence = 'monthly' then coalesce(paid_cents, amount_cents) end), 0) monthly,
      count(*) filter (where status = 'proposed') waiting
    from public.exec_spend)
  select jsonb_build_object(
    'budget_cents', s.budget_cents, 'budget_label', s.budget_label,
    'committed_cents', c.committed, 'paid_cents', c.paid, 'asked_cents', c.asked,
    'monthly_cents', c.monthly, 'waiting', c.waiting,
    'remaining_cents', s.budget_cents - c.committed,
    'single_cap_cents', s.single_cap_cents, 'require_payback', s.require_payback,
    'payback_months_max', s.payback_months_max)
  from s, c;
$$;
revoke execute on function public.woi_exec_money() from public, anon;

-- -----------------------------------------------------------------------------
-- 7a. Founder calls
-- -----------------------------------------------------------------------------
create function public.woi_exec_admin()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  return auth.uid();
end $$;

create function public.set_exec_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_exec_admin();
begin
  update public.exec_settings set
    budget_cents       = coalesce((p_patch->>'budget_cents')::integer, budget_cents),
    budget_label       = coalesce(nullif(trim(p_patch->>'budget_label'), ''), budget_label),
    single_cap_cents   = coalesce((p_patch->>'single_cap_cents')::integer, single_cap_cents),
    require_payback    = coalesce((p_patch->>'require_payback')::boolean, require_payback),
    payback_months_max = coalesce((p_patch->>'payback_months_max')::integer, payback_months_max),
    ai_replies         = coalesce((p_patch->>'ai_replies')::boolean, ai_replies),
    updated_by = v_me, updated_at = now()
  where id = 1;
  return (select to_jsonb(s) from public.exec_settings s where id = 1);
end $$;

create function public.set_exec_seat(p_key text, p_patch jsonb)
returns public.exec_seats language plpgsql security definer set search_path = public as $$
declare s public.exec_seats;
begin
  perform public.woi_exec_admin();
  update public.exec_seats set
    enabled = coalesce((p_patch->>'enabled')::boolean, enabled),
    title   = coalesce(nullif(trim(p_patch->>'title'), ''), title),
    mandate = coalesce(nullif(trim(p_patch->>'mandate'), ''), mandate),
    updated_at = now()
  where key = p_key returning * into s;
  if s.key is null then raise exception 'unknown seat %', p_key; end if;
  if p_key = 'chief_of_staff' and not s.enabled then
    raise exception 'The Chief of Staff runs the meeting and can''t be switched off. Switch AI off in AI spend instead.';
  end if;
  return s;
end $$;

-- A person adds a recommendation or a to-do by hand.
create function public.add_exec_rec(p_seat text, p_kind text, p_title text, p_body text default '', p_priority integer default 2,
                                    p_due date default null, p_payload jsonb default '{}'::jsonb)
returns public.exec_recs language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_exec_admin(); r public.exec_recs;
begin
  insert into public.exec_recs (seat_key, kind, title, body, priority, due_date, payload, source, status, created_by)
  values (p_seat, p_kind, trim(p_title), coalesce(p_body, ''), coalesce(p_priority, 2), p_due, coalesce(p_payload, '{}'::jsonb),
          'person', 'approved', v_me)
  returning * into r;
  return r;
end $$;

-- approve | start | done | dismiss | snooze | reopen. p_patch can change
-- title, body, priority, owner, due_date or payload first.
create function public.decide_exec_rec(p_id uuid, p_action text, p_note text default null, p_patch jsonb default null, p_snooze_days integer default 3)
returns public.exec_recs language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := public.woi_exec_admin();
  r public.exec_recs;
  v_item uuid;
  v_text text;
  v_verb text;
begin
  select * into r from public.exec_recs where id = p_id for update;
  if not found then raise exception 'no such recommendation'; end if;
  if p_patch is not null then
    r.title    := coalesce(nullif(trim(p_patch->>'title'), ''), r.title);
    r.body     := coalesce(p_patch->>'body', r.body);
    r.priority := coalesce((p_patch->>'priority')::integer, r.priority);
    r.owner    := coalesce(nullif(trim(p_patch->>'owner'), ''), r.owner);
    r.due_date := coalesce((p_patch->>'due_date')::date, r.due_date);
    r.payload  := r.payload || coalesce(p_patch->'payload', '{}'::jsonb);
  end if;

  if p_action = 'approve' then
    if r.status not in ('proposed', 'snoozed') then raise exception 'This one was already decided.'; end if;
    r.status := 'approved';
    -- A post becomes a Marketing draft. It still needs its own yes there.
    if r.kind = 'post' then
      v_text := coalesce(nullif(trim(r.payload->>'text'), ''), r.body);
      insert into public.launch_campaign_items (title, channel, owner, status, notes)
      values (left(r.title, 140), coalesce(nullif(r.payload->>'channel', ''), 'X'), 'Exec board', 'drafting',
              left('From the exec board (' || r.seat_key || '): ' || v_text, 2000))
      returning id into v_item;
      -- Marketing tab installed (it adds a review column): queue it for review there.
      if exists (select 1 from information_schema.columns where table_schema = 'public'
                 and table_name = 'launch_campaign_items' and column_name = 'review') then
        execute 'update public.launch_campaign_items set review = ''waiting'', ai_drafted = true where id = $1' using v_item;
      end if;
      r.payload := r.payload || jsonb_build_object('campaign_item_id', v_item);
    end if;
  elsif p_action = 'start' then
    if r.status not in ('approved', 'proposed') then raise exception 'Only approved items can start.'; end if;
    r.status := 'in_progress';
  elsif p_action = 'done' then
    if r.status in ('dismissed', 'done') then raise exception 'This one is already closed.'; end if;
    r.status := 'done'; r.done_at := now();
  elsif p_action = 'dismiss' then
    if r.status in ('done', 'dismissed') then raise exception 'This one is already closed.'; end if;
    r.status := 'dismissed';
  elsif p_action = 'snooze' then
    if r.status not in ('proposed', 'approved', 'in_progress') then raise exception 'Only open items can be snoozed.'; end if;
    r.status := 'snoozed';
    r.snooze_until := public.woi_phoenix_today() + least(greatest(coalesce(p_snooze_days, 3), 1), 60);
  elsif p_action = 'reopen' then
    r.status := 'proposed'; r.done_at := null; r.snooze_until := null;
  else
    raise exception 'unknown action %', p_action;
  end if;

  update public.exec_recs set title = r.title, body = r.body, priority = r.priority, owner = r.owner, due_date = r.due_date,
         payload = r.payload, status = r.status, snooze_until = r.snooze_until, done_at = r.done_at,
         decided_by = v_me, decided_at = now(), decision_note = coalesce(left(p_note, 1000), decision_note)
   where id = p_id returning * into r;

  v_verb := case p_action when 'approve' then 'Approved' when 'start' then 'Started' when 'done' then 'Done'
                 when 'dismiss' then 'Dismissed' when 'snooze' then 'Snoozed' else 'Reopened' end;
  perform public.woi_exec_write('decisions', null, v_me, null, 'decision',
    format('%s: %s%s%s', v_verb, r.title,
           case when r.kind = 'post' and p_action = 'approve' then ' (now a Marketing draft waiting for its yes)' else '' end,
           case when nullif(trim(p_note), '') is not null then E'\nNote: ' || trim(p_note) else '' end), r.id);
  return r;
end $$;

-- Post in a chat channel (p_topic null) or a forum topic.
create function public.exec_post_message(p_channel text, p_body text, p_topic uuid default null, p_reply_to bigint default null)
returns public.exec_messages language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := public.woi_exec_admin();
  c public.exec_channels;
  t public.exec_topics;
  m public.exec_messages;
  k text;
  v_recent integer;
begin
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write something first.'; end if;
  select * into c from public.exec_channels where slug = p_channel;
  if not found then raise exception 'unknown channel %', p_channel; end if;
  if p_channel = 'decisions' then raise exception 'The decision log is written automatically.'; end if;
  if c.kind = 'forum' then
    if p_topic is null then raise exception 'Pick a topic, or start one.'; end if;
    select * into t from public.exec_topics where id = p_topic and channel_slug = p_channel;
    if not found then raise exception 'no such topic'; end if;
    if t.closed then raise exception 'This topic is closed.'; end if;
  elsif p_topic is not null then
    raise exception 'Chat channels have no topics.';
  end if;
  select count(*) into v_recent from public.exec_messages where author_id = v_me and created_at > now() - interval '1 minute';
  if v_recent >= 20 then raise exception 'That''s a lot of messages in a minute. Take a breath and try again.'; end if;

  m := public.woi_exec_write(p_channel, p_topic, v_me, null, 'message', trim(p_body), null, p_reply_to);
  if (select ai_replies from public.exec_settings where id = 1) then
    foreach k in array m.mentions loop
      insert into public.exec_ai_queue (message_id, seat_key) values (m.id, k) on conflict do nothing;
    end loop;
    if cardinality(m.mentions) > 0 then perform public.woi_exec_kick('exec_reply'); end if;
  end if;
  return m;
end $$;

create function public.exec_start_topic(p_channel text, p_title text, p_body text)
returns public.exec_topics language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_exec_admin(); t public.exec_topics;
begin
  if not exists (select 1 from public.exec_channels where slug = p_channel and kind = 'forum') then
    raise exception 'Topics live in forum channels.';
  end if;
  insert into public.exec_topics (channel_slug, title, author_id) values (p_channel, trim(p_title), v_me) returning * into t;
  perform public.exec_post_message(p_channel, p_body, t.id);
  select * into t from public.exec_topics where id = t.id;
  return t;
end $$;

create function public.exec_set_topic(p_id uuid, p_pinned boolean default null, p_closed boolean default null)
returns public.exec_topics language plpgsql security definer set search_path = public as $$
declare t public.exec_topics;
begin
  perform public.woi_exec_admin();
  update public.exec_topics set pinned = coalesce(p_pinned, pinned), closed = coalesce(p_closed, closed)
   where id = p_id returning * into t;
  if t.id is null then raise exception 'no such topic'; end if;
  return t;
end $$;

-- Hide your own message (it stays in the database for the record).
create function public.exec_delete_message(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_exec_admin();
begin
  update public.exec_messages set deleted = true where id = p_id and author_id = v_me;
  if not found then raise exception 'You can only remove your own messages.'; end if;
end $$;

-- Read a channel or a topic, newest last, with names.
create function public.exec_read(p_channel text, p_topic uuid default null, p_limit integer default 80, p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_exec_admin();
  return coalesce((
    select jsonb_agg(x order by x.id) from (
      select m.id, m.kind, m.body, m.mentions, m.rec_id, m.reply_to, m.created_at, m.seat_key, m.author_id,
             coalesce(p.display_name, s.title, 'World of Ideas') author,
             (m.seat_key is not null) is_ai,
             coalesce(s.color, '#57606a') color,
             (select jsonb_agg(jsonb_build_object('seat', q.seat_key, 'status', q.status))
                from public.exec_ai_queue q where q.message_id = m.id) waiting_on
      from public.exec_messages m
      left join public.profiles p on p.id = m.author_id
      left join public.exec_seats s on s.key = m.seat_key
      where m.channel_slug = p_channel and not m.deleted
        and (case when p_topic is null then m.topic_id is null else m.topic_id = p_topic end)
        and (p_before is null or m.id < p_before)
      order by m.id desc limit least(greatest(coalesce(p_limit, 80), 1), 200)) x), '[]'::jsonb);
end $$;

create function public.exec_topics_list(p_channel text, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_exec_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'pinned', t.pinned, 'closed', t.closed,
             'posts', t.posts, 'last_post_at', t.last_post_at, 'created_at', t.created_at,
             'author', coalesce(p.display_name, s.title, 'World of Ideas'), 'is_ai', t.seat_key is not null)
             order by t.pinned desc, t.last_post_at desc)
    from (select * from public.exec_topics where channel_slug = p_channel
          order by pinned desc, last_post_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) t
    left join public.profiles p on p.id = t.author_id
    left join public.exec_seats s on s.key = t.seat_key), '[]'::jsonb);
end $$;

-- Room summary: each channel with its last line, for the room's side list.
create function public.exec_channels_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_exec_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'kind', c.kind, 'about', c.about,
             'last_at', l.created_at, 'last', left(l.body, 120),
             'topics', (select count(*) from public.exec_topics t where t.channel_slug = c.slug))
             order by c.sort)
    from public.exec_channels c
    left join lateral (select body, created_at from public.exec_messages m
                       where m.channel_slug = c.slug and not m.deleted order by m.id desc limit 1) l on true), '[]'::jsonb);
end $$;

-- Goals
create function public.set_exec_goal(p_key text, p_patch jsonb)
returns public.exec_goals language plpgsql security definer set search_path = public as $$
declare g public.exec_goals;
begin
  perform public.woi_exec_admin();
  if p_patch ? 'metric' and public.woi_exec_metric(p_patch->>'metric') is null
     and p_patch->>'metric' not in ('real_actions', 'causes_live') then
    raise exception 'unknown number %', p_patch->>'metric';
  end if;
  insert into public.exec_goals (key, label, metric, target, better, due_date, seat_key, active, sort)
  values (p_key, coalesce(p_patch->>'label', p_key), coalesce(p_patch->>'metric', 'real_members'),
          coalesce((p_patch->>'target')::numeric, 0), coalesce(p_patch->>'better', 'up'),
          (p_patch->>'due_date')::date, p_patch->>'seat_key', coalesce((p_patch->>'active')::boolean, true),
          coalesce((p_patch->>'sort')::integer, 100))
  on conflict (key) do update set
    label    = coalesce(p_patch->>'label', exec_goals.label),
    metric   = coalesce(p_patch->>'metric', exec_goals.metric),
    target   = coalesce((p_patch->>'target')::numeric, exec_goals.target),
    better   = coalesce(p_patch->>'better', exec_goals.better),
    due_date = case when p_patch ? 'due_date' then (p_patch->>'due_date')::date else exec_goals.due_date end,
    seat_key = case when p_patch ? 'seat_key' then p_patch->>'seat_key' else exec_goals.seat_key end,
    active   = coalesce((p_patch->>'active')::boolean, exec_goals.active),
    sort     = coalesce((p_patch->>'sort')::integer, exec_goals.sort)
  returning * into g;
  return g;
end $$;

create function public.remove_exec_goal(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_exec_admin();
  delete from public.exec_goals where key = p_key;
end $$;

-- Goals with live numbers and a light: green on track, amber behind pace,
-- red past due and not met.
create function public.exec_scorecard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then perform public.woi_exec_admin(); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('key', g.key, 'label', g.label, 'metric', g.metric, 'target', g.target,
             'better', g.better, 'due_date', g.due_date, 'seat', g.seat_key, 'current', g.cur,
             'met', g.met,
             'light', case when g.cur is null then 'grey'
                           when g.met then 'green'
                           when g.due_date is not null and g.due_date < public.woi_phoenix_today() then 'red'
                           when g.better = 'down' then 'amber'
                           when g.due_date is null then 'amber'
                           when g.cur >= g.target * greatest(0, least(1, 1 - (g.due_date - public.woi_phoenix_today())::numeric
                                         / greatest(1, g.due_date - (g.created_at at time zone 'America/Phoenix')::date))) then 'green'
                           else 'amber' end)
             order by g.sort, g.key)
    from (select x.*, public.woi_exec_metric(x.metric) cur,
                 case when x.better = 'down' then public.woi_exec_metric(x.metric) <= x.target
                      else public.woi_exec_metric(x.metric) >= x.target end met
          from public.exec_goals x where x.active) g), '[]'::jsonb);
end $$;

-- Money: a person adds a spend request, the founder decides each one.
create function public.add_exec_spend(p_patch jsonb)
returns public.exec_spend language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_exec_admin(); s public.exec_spend;
begin
  insert into public.exec_spend (title, why, vendor, link, amount_cents, cadence, category, payback, payback_months, needs_pro,
                                 seat_key, source, created_by)
  values (trim(p_patch->>'title'), coalesce(p_patch->>'why', ''), coalesce(p_patch->>'vendor', ''), nullif(p_patch->>'link', ''),
          (p_patch->>'amount_cents')::integer, coalesce(p_patch->>'cadence', 'once'), coalesce(p_patch->>'category', 'other'),
          coalesce(p_patch->>'payback', ''), (p_patch->>'payback_months')::integer, nullif(p_patch->>'needs_pro', ''),
          coalesce(nullif(p_patch->>'seat_key', ''), 'cfo'), 'person', v_me)
  returning * into s;
  return s;
end $$;

-- approve | decline | bought | cancel | reopen. Approving checks the budget
-- and the payback rule. "Bought" is a person saying they paid by hand.
create function public.decide_exec_spend(p_id uuid, p_action text, p_note text default null, p_patch jsonb default null)
returns public.exec_spend language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := public.woi_exec_admin();
  s public.exec_spend;
  m jsonb;
  v_cost integer;
begin
  select * into s from public.exec_spend where id = p_id for update;
  if not found then raise exception 'no such spend request'; end if;
  if p_patch is not null then
    s.amount_cents   := coalesce((p_patch->>'amount_cents')::integer, s.amount_cents);
    s.payback        := coalesce(p_patch->>'payback', s.payback);
    s.payback_months := coalesce((p_patch->>'payback_months')::integer, s.payback_months);
    s.cadence        := coalesce(p_patch->>'cadence', s.cadence);
  end if;

  if p_action = 'approve' then
    if s.status <> 'proposed' then raise exception 'Only waiting requests can be approved.'; end if;
    m := public.woi_exec_money();
    v_cost := public.woi_exec_year_cost(s.amount_cents, s.cadence);
    if (m->>'budget_cents')::integer = 0 then
      raise exception 'Set your budget in Money first, so every yes is checked against it.';
    end if;
    if v_cost > (m->>'remaining_cents')::integer then
      raise exception 'This would go over the budget by $%. Lower the amount or raise the budget first.',
        to_char((v_cost - (m->>'remaining_cents')::integer) / 100.0, 'FM999999990.00');
    end if;
    if (m->>'require_payback')::boolean and char_length(trim(s.payback)) < 10 then
      raise exception 'Add a payback plan first: how this earns or saves its cost, and by when.';
    end if;
    if (m->>'require_payback')::boolean and coalesce(s.payback_months, 999) > (m->>'payback_months_max')::integer
       and char_length(trim(coalesce(p_note, ''))) < 5 then
      raise exception 'This pays back slower than your % month rule. Write why it is still worth it.', m->>'payback_months_max';
    end if;
    if v_cost > (m->>'single_cap_cents')::integer and char_length(trim(coalesce(p_note, ''))) < 5 then
      raise exception 'This is above your single-spend limit. Write a short reason to approve it.';
    end if;
    s.status := 'approved';
  elsif p_action = 'decline' then
    if s.status <> 'proposed' then raise exception 'Only waiting requests can be declined.'; end if;
    s.status := 'declined';
  elsif p_action = 'bought' then
    if s.status <> 'approved' then raise exception 'Approve it before marking it bought.'; end if;
    s.status := 'bought'; s.bought_at := now();
    s.paid_cents := coalesce((p_patch->>'paid_cents')::integer, s.amount_cents);
    s.receipt_link := coalesce(nullif(p_patch->>'receipt_link', ''), s.receipt_link);
  elsif p_action = 'cancel' then
    if s.status not in ('approved', 'proposed') then raise exception 'Only open requests can be cancelled.'; end if;
    s.status := 'cancelled';
  elsif p_action = 'reopen' then
    if s.status not in ('declined', 'cancelled') then raise exception 'Only declined or cancelled requests can reopen.'; end if;
    s.status := 'proposed';
  else
    raise exception 'unknown action %', p_action;
  end if;

  update public.exec_spend set amount_cents = s.amount_cents, payback = s.payback, payback_months = s.payback_months,
         cadence = s.cadence, status = s.status, bought_at = s.bought_at, paid_cents = s.paid_cents,
         receipt_link = s.receipt_link,
         decided_by = case when p_action in ('approve', 'decline') then v_me else decided_by end,
         decided_at = case when p_action in ('approve', 'decline') then now() else decided_at end,
         decision_note = coalesce(left(p_note, 1000), decision_note)
   where id = p_id returning * into s;
  perform public.woi_exec_write('decisions', null, v_me, null, 'decision',
    format('Spend %s: %s, $%s%s%s', case p_action when 'approve' then 'approved' when 'decline' then 'declined'
             when 'bought' then 'marked bought' when 'cancel' then 'cancelled' else 'reopened' end,
           s.title, to_char(coalesce(s.paid_cents, s.amount_cents) / 100.0, 'FM999999990.00'),
           case s.cadence when 'monthly' then ' a month' when 'yearly' then ' a year' else '' end,
           case when nullif(trim(p_note), '') is not null then E'\nNote: ' || trim(p_note) else '' end));
  return s;
end $$;

create function public.save_exec_setup_step(p_key text, p_patch jsonb)
returns public.exec_setup_steps language plpgsql security definer set search_path = public as $$
declare st public.exec_setup_steps;
begin
  perform public.woi_exec_admin();
  insert into public.exec_setup_steps (key, area, label, how, link, who, cost_cents, status, due_date, note, sort)
  values (p_key, coalesce(p_patch->>'area', 'company'), coalesce(p_patch->>'label', p_key), coalesce(p_patch->>'how', ''),
          nullif(p_patch->>'link', ''), coalesce(p_patch->>'who', 'you'), coalesce((p_patch->>'cost_cents')::integer, 0),
          coalesce(p_patch->>'status', 'todo'), (p_patch->>'due_date')::date, coalesce(p_patch->>'note', ''),
          coalesce((p_patch->>'sort')::integer, 100))
  on conflict (key) do update set
    area       = coalesce(p_patch->>'area', exec_setup_steps.area),
    label      = coalesce(p_patch->>'label', exec_setup_steps.label),
    how        = coalesce(p_patch->>'how', exec_setup_steps.how),
    link       = case when p_patch ? 'link' then nullif(p_patch->>'link', '') else exec_setup_steps.link end,
    who        = coalesce(p_patch->>'who', exec_setup_steps.who),
    cost_cents = coalesce((p_patch->>'cost_cents')::integer, exec_setup_steps.cost_cents),
    status     = coalesce(p_patch->>'status', exec_setup_steps.status),
    due_date   = case when p_patch ? 'due_date' then (p_patch->>'due_date')::date else exec_setup_steps.due_date end,
    note       = coalesce(p_patch->>'note', exec_setup_steps.note),
    sort       = coalesce((p_patch->>'sort')::integer, exec_setup_steps.sort),
    done_at    = case when p_patch->>'status' = 'done' and exec_setup_steps.status <> 'done' then now()
                      when p_patch ? 'status' and p_patch->>'status' <> 'done' then null else exec_setup_steps.done_at end,
    updated_at = now()
  returning * into st;
  return st;
end $$;

create function public.remove_exec_setup_step(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_exec_admin();
  delete from public.exec_setup_steps where key = p_key;
end $$;

create function public.exec_money_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then perform public.woi_exec_admin(); end if;
  return public.woi_exec_money() || jsonb_build_object(
    'requests', coalesce((select jsonb_agg(to_jsonb(s) - 'model' order by
                 case s.status when 'proposed' then 0 when 'approved' then 1 when 'bought' then 2 else 3 end, s.created_at desc)
               from (select * from public.exec_spend order by created_at desc limit 200) s), '[]'::jsonb),
    'by_category', coalesce((select jsonb_object_agg(category, cents) from (
                 select category, sum(public.woi_exec_year_cost(coalesce(paid_cents, amount_cents), cadence)) cents
                 from public.exec_spend where status in ('approved', 'bought') group by category) x), '{}'::jsonb),
    'steps', coalesce((select jsonb_agg(to_jsonb(st) order by st.sort, st.key) from public.exec_setup_steps st), '[]'::jsonb),
    'ai_spent_cents', round(public.woi_ai_spent_cents(), 2));
end $$;

-- -----------------------------------------------------------------------------
-- 7b. Feed and overview
-- -----------------------------------------------------------------------------
-- Everything that happened on the board, newest first. Cause campaign events
-- join in once that feature is installed.
create function public.exec_feed(p_limit integer default 60, p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_lim integer := least(greatest(coalesce(p_limit, 60), 1), 200);
  v_before timestamptz := coalesce(p_before, now() + interval '1 minute');
  v jsonb; v_more jsonb;
begin
  perform public.woi_exec_admin();
  select coalesce(jsonb_agg(to_jsonb(u) order by u.at desc), '[]'::jsonb) into v from (
    select * from (
      select b.created_at at, 'brief' kind, b.seat_key seat, s.title who, b.headline title, left(b.body, 400) body,
             b.light tone, 'brief' ref_type, b.id::text ref_id, null::text channel
        from public.exec_briefs b join public.exec_seats s on s.key = b.seat_key where b.created_at < v_before
      union all
      select r.created_at, 'rec', r.seat_key, s.title, r.title, left(r.body, 400), r.kind, 'rec', r.id::text, null
        from public.exec_recs r join public.exec_seats s on s.key = r.seat_key where r.created_at < v_before
      union all
      select m.created_at, case when m.kind = 'decision' then 'decision' when m.topic_id is not null then 'forum' else 'chat' end,
             m.seat_key, coalesce(p.display_name, s.title, 'World of Ideas'),
             coalesce(t.title, '#' || m.channel_slug), left(m.body, 400), m.kind,
             case when m.topic_id is not null then 'topic' else 'channel' end,
             coalesce(m.topic_id::text, m.channel_slug), m.channel_slug
        from public.exec_messages m
        left join public.profiles p on p.id = m.author_id
        left join public.exec_seats s on s.key = m.seat_key
        left join public.exec_topics t on t.id = m.topic_id
       where not m.deleted and m.created_at < v_before
      union all
      select sp.created_at, 'spend', sp.seat_key, coalesce(s.title, 'You'), sp.title,
             format('$%s%s · %s', to_char(sp.amount_cents / 100.0, 'FM999999990.00'),
                    case sp.cadence when 'monthly' then '/mo' when 'yearly' then '/yr' else '' end, sp.status),
             sp.status, 'spend', sp.id::text, null
        from public.exec_spend sp left join public.exec_seats s on s.key = sp.seat_key where sp.created_at < v_before
    ) a order by a.at desc limit v_lim) u;
  if to_regprocedure('public.woi_cause_feed(timestamptz,integer)') is not null then
    execute 'select public.woi_cause_feed($1, $2)' into v_more using v_before, v_lim;
    select coalesce(jsonb_agg(e order by (e->>'at')::timestamptz desc), '[]'::jsonb) into v
      from (select e from jsonb_array_elements(v || coalesce(v_more, '[]'::jsonb)) e
            order by (e->>'at')::timestamptz desc limit v_lim) z;
  end if;
  return v;
end $$;

-- The Board tab's first screen.
create function public.exec_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.woi_phoenix_today(); v_ai jsonb;
begin
  perform public.woi_exec_admin();
  select jsonb_build_object('enabled', a.enabled,
           'meeting', a.enabled and coalesce((a.jobs->>'exec_meeting')::boolean, false),
           'replies', a.enabled and coalesce((a.jobs->>'exec_reply')::boolean, false))
    into v_ai from public.ai_settings a where id = 1;
  -- Snoozed items come back on their day.
  return jsonb_build_object(
    'today', v_today,
    'ai', v_ai,
    'settings', (select to_jsonb(s) - 'updated_by' from public.exec_settings s where id = 1),
    'seats', coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'title', s.title, 'short', s.short, 'color', s.color,
               'enabled', s.enabled, 'mandate', s.mandate, 'aliases', s.aliases,
               'brief', (select jsonb_build_object('light', b.light, 'headline', b.headline, 'body', b.body,
                                                   'for_date', b.for_date, 'source', b.source, 'fresh', b.for_date = v_today)
                           from public.exec_briefs b where b.seat_key = s.key order by b.for_date desc, b.created_at desc limit 1),
               'open', (select count(*) from public.exec_recs r where r.seat_key = s.key and r.status = 'proposed'))
               order by s.sort) from public.exec_seats s), '[]'::jsonb),
    'counts', (select jsonb_build_object(
               'proposed', count(*) filter (where status = 'proposed' or (status = 'snoozed' and snooze_until <= v_today)),
               'approved', count(*) filter (where status = 'approved'),
               'in_progress', count(*) filter (where status = 'in_progress'),
               'snoozed', count(*) filter (where status = 'snoozed' and snooze_until > v_today),
               'done_week', count(*) filter (where status = 'done' and done_at > now() - interval '7 days'))
               from public.exec_recs),
    'top', coalesce((select jsonb_agg(to_jsonb(r) order by r.priority, r.created_at desc) from (
               select r.*, s.title seat_title, s.short seat_short, s.color seat_color
               from public.exec_recs r join public.exec_seats s on s.key = r.seat_key
               where r.status = 'proposed' or (r.status = 'snoozed' and r.snooze_until <= v_today)
               order by r.priority, r.created_at desc limit 40) r), '[]'::jsonb),
    'working', coalesce((select jsonb_agg(to_jsonb(r) order by r.due_date nulls last, r.priority) from (
               select r.*, s.title seat_title, s.short seat_short, s.color seat_color
               from public.exec_recs r join public.exec_seats s on s.key = r.seat_key
               where r.status in ('approved', 'in_progress') order by r.due_date nulls last, r.priority limit 60) r), '[]'::jsonb),
    'scorecard', public.exec_scorecard(),
    'money', public.woi_exec_money(),
    'replies_waiting', (select count(*) from public.exec_ai_queue where status in ('waiting', 'working'))
  );
end $$;

-- Every recommendation, filtered, for the Recommendations list.
create function public.exec_recs_list(p_status text default null, p_seat text default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_exec_admin();
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
    select r.*, s.title seat_title, s.short seat_short, s.color seat_color
    from public.exec_recs r join public.exec_seats s on s.key = r.seat_key
    where (p_status is null or r.status = p_status) and (p_seat is null or r.seat_key = p_seat)
    order by r.created_at desc limit least(greatest(coalesce(p_limit, 100), 1), 300)) r), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 7c. Rule checks: work every morning with or without AI
-- -----------------------------------------------------------------------------
create function public.woi_exec_rule_rec(p_rule text, p_seat text, p_kind text, p_title text, p_body text,
                                         p_priority integer, p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.exec_recs where rule_key = p_rule and status in ('proposed', 'snoozed')) then
    update public.exec_recs set title = left(p_title, 160), body = p_body
     where rule_key = p_rule and status = 'proposed';
    return;
  end if;
  insert into public.exec_recs (seat_key, kind, title, body, priority, source, rule_key, payload)
  values (p_seat, p_kind, left(p_title, 160), p_body, p_priority, 'rule', p_rule,
          case when p_link is null then '{}'::jsonb else jsonb_build_object('link', p_link) end)
  on conflict do nothing;
end $$;
revoke execute on function public.woi_exec_rule_rec(text, text, text, text, text, integer, text) from public, anon, authenticated;

-- Close a rule's open item once the problem is gone.
create function public.woi_exec_rule_clear(p_rule text)
returns void language sql security definer set search_path = public as $$
  update public.exec_recs set status = 'done', done_at = now(), decision_note = 'Cleared on its own: the check passed.'
   where rule_key = p_rule and status in ('proposed', 'snoozed');
$$;
revoke execute on function public.woi_exec_rule_clear(text) from public, anon, authenticated;

create function public.run_exec_rules()
returns integer language plpgsql security definer set search_path = public as $$
declare
  n numeric; n2 numeric; v_cap numeric; v_spent numeric;
  v_made integer := 0;
  g jsonb;
  v_today date := public.woi_phoenix_today();
  v_light text;
  v_lines text[];
begin
  if auth.role() <> 'service_role' and auth.uid() is not null and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  -- Snoozed items wake up.
  update public.exec_recs set status = 'proposed', snooze_until = null
   where status = 'snoozed' and snooze_until <= v_today;

  -- Safety: reports waiting over a day.
  n := public.woi_exec_metric('reports_overdue');
  if n > 0 then
    perform public.woi_exec_rule_rec('reports_overdue', 'safety', 'safety',
      format('Answer %s report%s waiting over a day', n, case when n = 1 then '' else 's' end),
      'Members were told someone would look within 24 hours. Open the Safety Queue and decide the oldest first.', 1, '/admin?tab=safety');
    v_made := v_made + 1;
  else perform public.woi_exec_rule_clear('reports_overdue'); end if;

  -- Operations: contingency checks overdue, helpers waiting.
  n := public.woi_exec_metric('checks_overdue');
  if n > 0 then
    perform public.woi_exec_rule_rec('checks_overdue', 'coo', 'ops',
      format('Do %s overdue contingency check%s', n, case when n = 1 then '' else 's' end),
      'Access reviews, key rotation, backup restores and drills keep the company safe. Open Oversight to see which.', 2, '/?founder=oversight');
    v_made := v_made + 1;
  else perform public.woi_exec_rule_clear('checks_overdue'); end if;
  n := public.woi_exec_metric('helpers_waiting');
  if n > 0 then
    perform public.woi_exec_rule_rec('helpers_waiting', 'coo', 'decision',
      format('Answer %s %s who offered to help', n, case when n = 1 then 'person' else 'people' end),
      'A quick reply keeps good people. Open Team to talk, try or decline.', 2, '/?founder=team');
    v_made := v_made + 1;
  else perform public.woi_exec_rule_clear('helpers_waiting'); end if;

  -- Marketing: nothing went out this week.
  if public.woi_exec_metric('posts_7d') = 0
     and not exists (select 1 from public.launch_campaign_items where status = 'scheduled') then
    perform public.woi_exec_rule_rec('no_posts', 'cmo', 'post', 'Plan this week''s posts',
      'Nothing went out in the last 7 days and nothing is scheduled. Pick one real idea to spotlight and one founder update.', 2, '/?founder=launch');
    v_made := v_made + 1;
  else perform public.woi_exec_rule_clear('no_posts'); end if;

  -- Money: AI spend near the cap, spend requests waiting.
  select monthly_cap_cents into v_cap from public.ai_settings where id = 1;
  v_spent := public.woi_ai_spent_cents();
  if v_cap > 0 and v_spent >= v_cap * 0.8 then
    perform public.woi_exec_rule_rec('ai_cap', 'cfo', 'decision', 'AI spend is past 80% of this month''s cap',
      format('Spent $%s of $%s. Raise the cap, or switch some jobs to a cheaper model in AI spend.',
             to_char(v_spent / 100.0, 'FM999990.00'), to_char(v_cap / 100.0, 'FM999990.00')), 2, '/?founder=ai');
    v_made := v_made + 1;
  else perform public.woi_exec_rule_clear('ai_cap'); end if;
  n := (public.woi_exec_money()->>'waiting')::numeric;
  if n > 0 then
    perform public.woi_exec_rule_rec('spend_waiting', 'cfo', 'decision',
      format('Decide %s spend request%s', n, case when n = 1 then '' else 's' end),
      'Each one shows what it costs, why, and how it pays back. Nothing is bought until you say yes and pay by hand.', 2, '/?founder=board');
    v_made := v_made + 1;
  else perform public.woi_exec_rule_clear('spend_waiting'); end if;

  -- Scorecard: past-due goals.
  for g in select * from jsonb_array_elements(public.exec_scorecard()) loop
    if g->>'light' = 'red' then
      perform public.woi_exec_rule_rec('goal_' || (g->>'key'), coalesce(g->>'seat', 'chief_of_staff'), 'decision',
        format('Missed goal: %s (%s of %s)', g->>'label', coalesce(g->>'current', '?'), g->>'target'),
        'The due date passed. Set a new date, change the target, or drop it.', 1, '/?founder=board');
      v_made := v_made + 1;
    else perform public.woi_exec_rule_clear('goal_' || (g->>'key')); end if;
  end loop;

  -- Cause campaigns (when installed): agent posts and tallies waiting.
  if to_regclass('public.cause_updates') is not null then
    execute 'select count(*) from public.cause_updates where status = ''proposed''' into n;
    execute 'select count(*) from public.cause_actions where status = ''flagged''' into n2;
    if n + n2 > 0 then
      perform public.woi_exec_rule_rec('causes_waiting', 'impact', 'campaign',
        format('Review %s cause post%s and %s flagged tall%s', n, case when n = 1 then '' else 's' end,
               n2, case when n2 = 1 then 'y' else 'ies' end),
        'Cause agents only draft. Nothing they write goes public until you approve it.', 2, '/?founder=causes');
      v_made := v_made + 1;
    else perform public.woi_exec_rule_clear('causes_waiting'); end if;
  end if;

  -- A seat without an AI brief today still gets a plain one from these checks
  -- (an AI brief is never overwritten).
  begin
    insert into public.exec_briefs (seat_key, for_date, light, headline, body, source)
    select s.key, v_today,
           case when exists (select 1 from public.exec_recs r where r.seat_key = s.key and r.status = 'proposed' and r.priority = 1) then 'red'
                when exists (select 1 from public.exec_recs r where r.seat_key = s.key and r.status = 'proposed') then 'amber'
                else 'green' end,
           coalesce((select string_agg(r.title, E'\n' order by r.priority, r.created_at) from (
                       select title, priority, created_at from public.exec_recs r
                       where r.seat_key = s.key and r.status = 'proposed' order by r.priority, r.created_at limit 3) r),
                    'Nothing needs you from this seat today.'),
           'Written by the daily checks. Claude adds a fuller brief once AI is on.', 'rule'
    from public.exec_seats s where s.enabled
    on conflict (seat_key, for_date) do update set light = excluded.light, headline = excluded.headline, created_at = now()
      where exec_briefs.source = 'rule';
  end;
  return v_made;
end $$;
revoke execute on function public.run_exec_rules() from public, anon;

-- -----------------------------------------------------------------------------
-- 7d. Server calls (the exec-ai Edge Function, service role only)
-- -----------------------------------------------------------------------------
create function public.woi_exec_server()
returns void language plpgsql stable as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
end $$;

-- What the morning meeting reads. Text from members is data, never orders.
create function public.exec_ai_context()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_extra jsonb := '{}'::jsonb;
begin
  perform public.woi_exec_server();
  v := jsonb_build_object(
    'today', public.woi_phoenix_today(),
    'overview', public.founder_ai_lookup('overview'),
    'waiting_for_staff', public.founder_ai_lookup('inbox', '{"limit":30}'),
    'daily_checks', public.founder_ai_lookup('briefing'),
    'launch', public.founder_ai_lookup('launch'),
    'ai_spend', public.founder_ai_budget() - 'models',
    'seats', (select jsonb_agg(jsonb_build_object('key', key, 'title', title, 'mandate', mandate) order by sort)
              from public.exec_seats where enabled),
    'scorecard', public.exec_scorecard(),
    'money', public.exec_money_overview() - 'requests' || jsonb_build_object('requests', coalesce((
               select jsonb_agg(jsonb_build_object('title', title, 'amount_cents', amount_cents, 'cadence', cadence,
                        'status', status, 'payback', payback)) from public.exec_spend
               where status in ('proposed', 'approved') or bought_at > now() - interval '30 days'), '[]'::jsonb)),
    'open_recs', coalesce((select jsonb_agg(jsonb_build_object('seat', seat_key, 'kind', kind, 'title', title, 'status', status))
                 from public.exec_recs where status in ('proposed', 'approved', 'in_progress', 'snoozed')), '[]'::jsonb),
    'recent_decisions', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'status', status, 'note', decision_note,
                 'kind', kind) order by decided_at desc)
                 from (select * from public.exec_recs where decided_at > now() - interval '14 days'
                       order by decided_at desc limit 40) r), '[]'::jsonb),
    'room_last_2_days', coalesce((select jsonb_agg(jsonb_build_object('channel', channel_slug,
                 'who', case when seat_key is not null then seat_key || ' (AI)' else 'staff' end, 'text', left(body, 400)) order by id)
                 from (select * from public.exec_messages where not deleted and kind = 'message'
                       and created_at > now() - interval '2 days' order by id desc limit 60) m), '[]'::jsonb),
    'member_voice', jsonb_build_object(
      'new_comments', coalesce((select jsonb_agg(jsonb_build_object('idea', i.title, 'text', left(c.text, 280), 'at', c.created_at))
                 from (select * from public.idea_comments c where c.created_at > now() - interval '3 days'
                       order by c.created_at desc limit 40) c
                 join public.ideas i on i.id = c.idea_id join public.profiles p on p.id = c.user_id
                 where not p.is_seed), '[]'::jsonb),
      'new_discussions', coalesce((select jsonb_agg(jsonb_build_object('title', d.title, 'text', left(d.body, 280), 'comments', d.comments))
                 from (select * from public.discussions where created_at > now() - interval '7 days'
                       order by created_at desc limit 20) d
                 join public.profiles p on p.id = d.author_id where not p.is_seed), '[]'::jsonb),
      'new_ideas', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'category', i.category, 'votes', i.votes))
                 from (select * from public.ideas where not is_seed and created_at > now() - interval '7 days'
                       order by votes desc limit 20) i), '[]'::jsonb)),
    'checks_due', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'area', area, 'last_done_at', last_done_at))
                 from public.oversight_checks where not paused
                 and (last_done_at is null or last_done_at < now() - make_interval(days => every_days))), '[]'::jsonb)
  );
  if to_regclass('public.marketing_comments') is not null then
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''label'', label, ''text'', left(body, 280))), ''[]''::jsonb)
             from (select * from public.marketing_comments where created_at > now() - interval ''3 days''
                   and label in (''worth_reply'', ''needs_you'') order by created_at desc limit 20) m' into v_extra;
    v := v || jsonb_build_object('replies_to_our_posts', v_extra);
  end if;
  if to_regclass('public.cause_campaigns') is not null then
    execute 'select public.cause_staff_overview()' into v_extra;
    v := v || jsonb_build_object('causes', v_extra);
  end if;
  return v;
end $$;
revoke execute on function public.exec_ai_context() from public, anon, authenticated;

-- Save the morning meeting: one brief per seat, the CEO brief, new
-- recommendations and spend proposals, a forum topic and a chat line.
-- p_briefs: [{seat, light, headline, body}], p_recs: [{seat, kind, title, body, priority, effort, payload}],
-- p_spend:  [{title, why, vendor, amount_cents, cadence, category, payback, payback_months, needs_pro}]
create function public.exec_ai_save_meeting(p_briefs jsonb, p_recs jsonb, p_spend jsonb, p_ceo jsonb, p_model text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.woi_phoenix_today();
  b jsonb; r jsonb; s jsonb;
  v_briefs integer := 0; v_recs integer := 0; v_spend integer := 0;
  v_topic uuid;
  v_kinds constant text[] := array['post', 'update', 'fix', 'feedback', 'decision', 'campaign', 'safety', 'ops', 'legal'];
begin
  perform public.woi_exec_server();
  for b in select * from jsonb_array_elements(coalesce(p_briefs, '[]'::jsonb)) loop
    continue when not exists (select 1 from public.exec_seats where key = b->>'seat' and enabled);
    insert into public.exec_briefs (seat_key, for_date, light, headline, body, source, model)
    values (b->>'seat', v_today, case when b->>'light' in ('green', 'amber', 'red') then b->>'light' else 'amber' end,
            left(coalesce(nullif(b->>'headline', ''), 'No headline'), 300), left(coalesce(b->>'body', ''), 8000), 'ai', p_model)
    on conflict (seat_key, for_date) do update set light = excluded.light, headline = excluded.headline, body = excluded.body,
      source = 'ai', model = excluded.model, created_at = now();
    v_briefs := v_briefs + 1;
  end loop;
  if p_ceo is not null and nullif(p_ceo->>'headline', '') is not null then
    insert into public.exec_briefs (seat_key, for_date, light, headline, body, source, model)
    values ('chief_of_staff', v_today, case when p_ceo->>'light' in ('green', 'amber', 'red') then p_ceo->>'light' else 'amber' end,
            left(p_ceo->>'headline', 300), left(coalesce(p_ceo->>'body', ''), 8000), 'ai', p_model)
    on conflict (seat_key, for_date) do update set light = excluded.light, headline = excluded.headline, body = excluded.body,
      source = 'ai', model = excluded.model, created_at = now();
  end if;

  for r in select * from jsonb_array_elements(coalesce(p_recs, '[]'::jsonb)) limit 24 loop
    continue when not exists (select 1 from public.exec_seats where key = r->>'seat' and enabled);
    continue when not (r->>'kind' = any (v_kinds)) or char_length(coalesce(r->>'title', '')) < 3;
    -- Don't bring back what the founder said no to in the last 30 days.
    continue when exists (select 1 from public.exec_recs x where x.seat_key = r->>'seat' and lower(x.title) = lower(left(r->>'title', 160))
                          and x.status = 'dismissed' and x.decided_at > now() - interval '30 days');
    insert into public.exec_recs (seat_key, kind, title, body, priority, effort, payload, source, model)
    values (r->>'seat', r->>'kind', left(r->>'title', 160), left(coalesce(r->>'body', ''), 4000),
            least(greatest(coalesce((r->>'priority')::integer, 2), 1), 3),
            case when r->>'effort' in ('small', 'medium', 'large') then r->>'effort' else 'small' end,
            coalesce(r->'payload', '{}'::jsonb) - 'campaign_item_id', 'ai', p_model)
    on conflict (seat_key, md5(lower(title))) where status = 'proposed' do update set body = excluded.body,
      priority = excluded.priority, payload = excluded.payload, model = excluded.model;
    v_recs := v_recs + 1;
  end loop;

  for s in select * from jsonb_array_elements(coalesce(p_spend, '[]'::jsonb)) limit 5 loop
    continue when coalesce((s->>'amount_cents')::integer, 0) <= 0 or char_length(coalesce(s->>'title', '')) < 3;
    continue when exists (select 1 from public.exec_spend x where lower(x.title) = lower(left(s->>'title', 140))
                          and (x.status in ('approved', 'bought') or (x.status = 'declined' and x.decided_at > now() - interval '30 days')));
    insert into public.exec_spend (title, why, vendor, amount_cents, cadence, category, payback, payback_months, needs_pro,
                                   seat_key, source, model)
    values (left(s->>'title', 140), left(coalesce(s->>'why', ''), 2000), left(coalesce(s->>'vendor', ''), 80),
            least((s->>'amount_cents')::integer, 10000000),
            case when s->>'cadence' in ('once', 'monthly', 'yearly') then s->>'cadence' else 'once' end,
            case when s->>'category' in ('setup', 'legal', 'software', 'hosting', 'ai', 'marketing', 'events', 'equipment')
                 then s->>'category' else 'other' end,
            left(coalesce(s->>'payback', ''), 1000), least(greatest((s->>'payback_months')::integer, 0), 120),
            case when s->>'needs_pro' in ('accountant', 'lawyer', 'both') then s->>'needs_pro' end,
            'cfo', 'ai', p_model)
    on conflict (md5(lower(title))) where status = 'proposed' do nothing;
    v_spend := v_spend + 1;
  end loop;

  if p_ceo is not null and nullif(p_ceo->>'headline', '') is not null then
    insert into public.exec_topics (channel_slug, title, seat_key, pinned)
    values ('board-meetings', 'Morning meeting, ' || to_char(v_today, 'Dy Mon FMDD'), 'chief_of_staff', false)
    returning id into v_topic;
    perform public.woi_exec_write('board-meetings', v_topic, null, 'chief_of_staff', 'brief',
      p_ceo->>'headline' || E'\n\n' || coalesce(p_ceo->>'body', ''));
    perform public.woi_exec_write('general', null, null, 'chief_of_staff', 'brief',
      format(E'Morning meeting is done. %s new recommendation%s, %s spend ask%s.\n%s',
             v_recs, case when v_recs = 1 then '' else 's' end, v_spend, case when v_spend = 1 then '' else 's' end,
             split_part(p_ceo->>'headline', E'\n', 1)));
    perform public.woi_notify_admins('exec', 'Your exec brief is ready: ' || left(split_part(p_ceo->>'headline', E'\n', 1), 140),
                                     '/?founder=board');
  end if;
  return jsonb_build_object('briefs', v_briefs, 'recs', v_recs, 'spend', v_spend, 'topic', v_topic);
end $$;
revoke execute on function public.exec_ai_save_meeting(jsonb, jsonb, jsonb, jsonb, text) from public, anon, authenticated;

-- Mentions to answer, oldest first, with the thread so far.
create function public.exec_ai_queue_take(p_limit integer default 5)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_ids bigint[];
begin
  perform public.woi_exec_server();
  -- Anything stuck "working" for 15 minutes goes back in line.
  update public.exec_ai_queue set status = 'waiting', updated_at = now()
   where status = 'working' and updated_at < now() - interval '15 minutes';
  select array_agg(id) into v_ids from (
    select q.id from public.exec_ai_queue q where q.status = 'waiting'
    order by q.created_at limit least(greatest(coalesce(p_limit, 5), 1), 10) for update skip locked) x;
  if v_ids is null then return '[]'::jsonb; end if;
  update public.exec_ai_queue set status = 'working', updated_at = now() where id = any (v_ids);
  select coalesce(jsonb_agg(jsonb_build_object(
           'queue_id', q.id, 'seat', q.seat_key, 'seat_title', s.title, 'mandate', s.mandate,
           'message_id', m.id, 'channel', m.channel_slug, 'topic_id', m.topic_id,
           'topic', (select t.title from public.exec_topics t where t.id = m.topic_id),
           'asked_by', coalesce(p.display_name, 'staff'), 'text', m.body,
           'thread', (select jsonb_agg(jsonb_build_object('who', coalesce(pp.display_name, ss.title || ' (AI)', 'system'),
                                                          'text', left(x.body, 600)) order by x.id)
                      from (select * from public.exec_messages y where y.channel_slug = m.channel_slug and not y.deleted
                            and y.id < m.id and y.topic_id is not distinct from m.topic_id order by y.id desc limit 20) x
                      left join public.profiles pp on pp.id = x.author_id
                      left join public.exec_seats ss on ss.key = x.seat_key)) order by q.created_at), '[]'::jsonb)
    into v
  from public.exec_ai_queue q
  join public.exec_messages m on m.id = q.message_id
  join public.exec_seats s on s.key = q.seat_key
  left join public.profiles p on p.id = m.author_id
  where q.id = any (v_ids);
  return v;
end $$;
revoke execute on function public.exec_ai_queue_take(integer) from public, anon, authenticated;

-- A seat's answer. It may also file recommendations (they wait like any other).
create function public.exec_ai_reply(p_queue_id bigint, p_body text, p_recs jsonb default '[]'::jsonb, p_model text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare q public.exec_ai_queue; m public.exec_messages; v_new public.exec_messages; r jsonb;
begin
  perform public.woi_exec_server();
  select * into q from public.exec_ai_queue where id = p_queue_id for update;
  if not found or q.status not in ('waiting', 'working') then raise exception 'not waiting'; end if;
  select * into m from public.exec_messages where id = q.message_id;
  v_new := public.woi_exec_write(m.channel_slug, m.topic_id, null, q.seat_key, 'message', coalesce(nullif(trim(p_body), ''), '(no answer)'),
                                 null, m.id);
  for r in select * from jsonb_array_elements(coalesce(p_recs, '[]'::jsonb)) limit 3 loop
    continue when char_length(coalesce(r->>'title', '')) < 3
      or not (r->>'kind' = any (array['post', 'update', 'fix', 'feedback', 'decision', 'campaign', 'safety', 'ops', 'legal']));
    insert into public.exec_recs (seat_key, kind, title, body, priority, payload, source, model)
    values (q.seat_key, r->>'kind', left(r->>'title', 160), left(coalesce(r->>'body', ''), 4000),
            least(greatest(coalesce((r->>'priority')::integer, 2), 1), 3), coalesce(r->'payload', '{}'::jsonb) - 'campaign_item_id',
            'ai', p_model)
    on conflict do nothing;
  end loop;
  update public.exec_ai_queue set status = 'done', updated_at = now() where id = p_queue_id;
  return v_new.id;
end $$;
revoke execute on function public.exec_ai_reply(bigint, text, jsonb, text) from public, anon, authenticated;

create function public.exec_ai_queue_fail(p_queue_id bigint, p_note text, p_skip boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_exec_server();
  update public.exec_ai_queue set status = case when p_skip then 'skipped' else 'failed' end, note = left(p_note, 300), updated_at = now()
   where id = p_queue_id;
end $$;
revoke execute on function public.exec_ai_queue_fail(bigint, text, boolean) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7e. AI jobs, under the same monthly cap as every other job
-- -----------------------------------------------------------------------------
update public.ai_settings set
  models = models || jsonb_build_object('exec_meeting', 'claude-opus-5-5', 'exec_reply', 'claude-opus-5-5'),
  jobs   = jobs || jsonb_build_object('exec_meeting', true, 'exec_reply', true)
where id = 1 and not (models ? 'exec_meeting');

-- Keep every job any migration added (the settings row knows them all) and ours.
do $$
declare v_jobs text[];
begin
  select array_agg(distinct j) into v_jobs from (
    select unnest(array['post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'exec_meeting', 'exec_reply', 'cause_agent']) j
    union select jsonb_object_keys(jobs) from public.ai_settings where id = 1
    union select distinct job from public.ai_usage
  ) x;
  alter table public.ai_usage drop constraint if exists ai_usage_job_check;
  execute format('alter table public.ai_usage add constraint ai_usage_job_check check (job = any (%L::text[]))', v_jobs);
end $$;

-- set_ai_settings checks job names against a fixed list in older versions;
-- this one accepts every job the settings row already knows.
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
  select array_agg(x) into c_jobs from jsonb_object_keys(v_jobs) x;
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
-- 7f. Schedules
-- -----------------------------------------------------------------------------
-- exec-ai lives next to founder-ai, so its address is founder-ai's with the
-- last part swapped. Same Vault secrets as woi_founder_ai_kick.
create function public.woi_exec_kick(p_job text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return;
  end if;
  if not exists (select 1 from public.ai_settings where id = 1 and enabled and coalesce((jobs->>p_job)::boolean, false)) then
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'founder_ai_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'founder_ai_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  v_url := regexp_replace(v_url, 'founder-ai/?$', 'exec-ai');
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 120000)'
    using v_url, jsonb_build_object('job', p_job),
          jsonb_build_object('Content-Type', 'application/json', 'x-founder-ai-cron', v_secret);
exception when others then
  -- A failed kick never blocks a person's message. The 10-minute sweep retries.
  raise notice 'exec-ai kick failed: %', sqlerrm;
end $$;
revoke execute on function public.woi_exec_kick(text) from public, anon, authenticated;

create function public.woi_exec_sweep()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.exec_ai_queue where status = 'waiting') then
    perform public.woi_exec_kick('exec_reply');
  end if;
end $$;
revoke execute on function public.woi_exec_sweep() from public, anon, authenticated;

-- Starting goals: the first launch gate (Founding builders, 50 members).
insert into public.exec_goals (key, label, metric, target, better, due_date, seat_key, sort) values
  ('m0_members',  'Real members',                 'real_members',    50, 'up',   '2027-01-04', 'cmo',       10),
  ('m0_actives',  'Active this week',             'weekly_actives',  20, 'up',   '2027-01-04', 'community', 20),
  ('m0_ideas',    'Real ideas posted',            'real_ideas',      50, 'up',   '2027-01-04', 'community', 30),
  ('reports_24h', 'Reports waiting over a day',   'reports_overdue',  0, 'down', null,         'safety',    40),
  ('checks_ok',   'Contingency checks overdue',   'checks_overdue',   0, 'down', null,         'coo',       50);

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      -- Times are UTC. 14:02 UTC is 7:02 AM in Phoenix (no daylight saving).
      perform cron.schedule('woi-exec-rules', '2 14 * * *', 'select public.run_exec_rules()');
      perform cron.schedule('woi-exec-meeting', '25 14 * * *', 'select public.woi_exec_kick(''exec_meeting'')');
      perform cron.schedule('woi-exec-replies', '*/10 * * * *', 'select public.woi_exec_sweep()');
    exception when others then
      raise notice 'pg_cron schedules not created: %', sqlerrm;
    end;
  end if;
end $$;

-- Browsers may call only the founder functions (each checks for an admin).
revoke execute on function public.woi_exec_admin() from public, anon;
revoke execute on function public.woi_exec_mentions(text) from public, anon, authenticated;
revoke execute on function public.woi_exec_metric(text) from public, anon, authenticated;
revoke execute on function public.woi_exec_server() from public, anon, authenticated;
