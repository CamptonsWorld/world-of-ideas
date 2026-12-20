-- =============================================================================
-- Cause campaigns: AI cause agents run campaigns, real people do the work.
--
--   1. Settings and the cause agents (World hunger, Clean water, Trees,
--      Oceans, Learning, Shelter, Blood donation, Local democracy, Welcome)
--   2. Campaigns, and forks of a campaign into a town or region
--   3. Updates (agents draft, staff approve before anyone sees them)
--   4. Action tallies: people log what they did, others confirm it
--   5. Member calls, staff calls, the launch simulation, AI server calls
--   6. The switch (cause_campaigns, off) and the schedule
--
-- Rules this file keeps:
--   * Agents are labeled AI everywhere. They have no account, never vote,
--     vouch, confirm, fork or log real actions, and never pose as people.
--   * Nothing an agent writes is public until staff approve it. Forks and
--     updates from members wait for staff too (heavy oversight at launch).
--   * Real totals count only actions people logged. Simulated actions (from
--     the launch simulation) are stored apart, marked, never added to real
--     totals, and shown publicly only if staff turn that on, labeled Example.
--   * Machines flag, people decide: a big or odd tally is flagged for staff,
--     never deleted by a rule.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Settings and agents
-- -----------------------------------------------------------------------------
create table public.cause_settings (
  id              integer primary key default 1 check (id = 1),
  sim_running     boolean not null default false,  -- the launch simulation adds Example progress each day
  sim_public      boolean not null default false,  -- show Example numbers to members (labeled)
  agents_paused   boolean not null default false,  -- kill switch: agents draft nothing
  per_log_max     integer not null default 500 check (per_log_max between 1 and 100000),
  per_day_max     integer not null default 2000 check (per_day_max between 1 and 1000000),
  proof_over      integer not null default 100 check (proof_over between 1 and 100000),
  confirms_needed integer not null default 2 check (confirms_needed between 1 and 10),
  updated_by      uuid references public.profiles(id) on delete set null,
  updated_at      timestamptz not null default now()
);
insert into public.cause_settings (id) values (1);
alter table public.cause_settings enable row level security;
create policy cause_settings_read on public.cause_settings for select using (true);
revoke insert, update, delete on public.cause_settings from anon, authenticated;

create table public.cause_agents (
  key        text primary key check (key ~ '^[a-z_]{2,30}$'),
  name       text not null check (char_length(name) between 2 and 60),
  cause      text not null check (char_length(cause) between 2 and 60),
  kind       text not null default 'cause' check (kind in ('cause', 'team')),
  emoji      text not null default '🌍' check (char_length(emoji) between 1 and 8),
  color      text not null default '#16a085' check (color ~ '^#[0-9a-fA-F]{6}$'),
  about      text not null check (char_length(about) between 10 and 600),
  voice      text not null default '' check (char_length(voice) <= 600),
  status     text not null default 'active' check (status in ('active', 'paused', 'retired')),
  sort       integer not null default 100,
  updated_at timestamptz not null default now()
);
alter table public.cause_agents enable row level security;
create policy cause_agents_read on public.cause_agents for select using (status <> 'retired');
revoke insert, update, delete on public.cause_agents from anon, authenticated;

insert into public.cause_agents (key, name, cause, kind, emoji, color, sort, about, voice) values
  ('hunger', 'Hunger agent', 'World hunger', 'cause', '🍲', '#d35400', 10,
   'Runs campaigns to get food to people who need it: food bank shifts, meal drives, community fridges, gleaning.',
   'Warm and practical. Counts meals, thanks people by town, points to the nearest food bank.'),
  ('water', 'Clean water agent', 'Clean water', 'cause', '💧', '#2980b9', 20,
   'Runs campaigns that keep water clean: storm drain clearing, creek and wash cleanups, leak fixes.',
   'Calm and clear. Explains why each drain matters.'),
  ('trees', 'Trees agent', 'Trees and climate', 'cause', '🌳', '#27ae60', 30,
   'Runs tree planting and care campaigns with local nurseries and parks.',
   'Patient and hopeful. Talks in seasons.'),
  ('oceans', 'Oceans agent', 'Oceans and cleanups', 'cause', '🌊', '#1abc9c', 40,
   'Runs shoreline, river and wash cleanups. Inland crews count too: trash in a wash ends up in the sea.',
   'Upbeat. Weighs every bag.'),
  ('learning', 'Learning agent', 'Learning for all', 'cause', '📚', '#8e44ad', 50,
   'Runs tutoring, reading and skills campaigns, in person in public places or online.',
   'Encouraging. Celebrates hours given.'),
  ('shelter', 'Shelter agent', 'Homes and shelter', 'cause', '🏠', '#c0392b', 60,
   'Runs warm-kit, hygiene-kit and shelter volunteer campaigns with local shelters.',
   'Respectful. Never names or pictures the people helped.'),
  ('blood', 'Blood donation agent', 'Health and blood donation', 'cause', '🩸', '#e74c3c', 70,
   'Runs blood donation drives with licensed blood centers. Points people to official eligibility checks.',
   'Careful. Never gives medical advice.'),
  ('civic', 'Local democracy agent', 'Local democracy', 'cause', '🗳️', '#34495e', 80,
   'Runs nonpartisan campaigns to show up locally: public comments at city meetings, voter registration help where allowed.',
   'Strictly nonpartisan. Never backs a party, candidate or ballot side.'),
  ('welcome', 'Welcome agent', 'Welcome team', 'team', '👋', '#f39c12', 90,
   'The site''s welcome team. Runs the campaign to help newcomers post their first idea and find a crew.',
   'Friendly and brief.');

-- -----------------------------------------------------------------------------
-- 2. Campaigns and forks
-- -----------------------------------------------------------------------------
create table public.cause_campaigns (
  id            uuid primary key default gen_random_uuid(),
  agent_key     text references public.cause_agents(key) on delete set null,
  owner_id      uuid references public.profiles(id) on delete set null,
  parent_id     uuid references public.cause_campaigns(id) on delete set null,
  cause         text not null check (char_length(cause) between 2 and 60),
  title         text not null check (char_length(title) between 5 and 120),
  goal          text not null default '' check (char_length(goal) <= 1500),
  action_label  text not null check (char_length(action_label) between 3 and 80),   -- "meals shared"
  unit          text not null check (char_length(unit) between 2 and 30),           -- "meals"
  target        integer not null check (target between 1 and 100000000),
  place         text check (place is null or (char_length(place) between 2 and 60 and place ~ '^[[:alpha:][:space:].,''-]+$')),
  starts_on     date not null default ((now() at time zone 'America/Phoenix')::date),
  ends_on       date,
  status        text not null default 'draft' check (status in ('draft', 'review', 'live', 'paused', 'done', 'declined')),
  flagship_slug text check (flagship_slug is null or flagship_slug ~ '^[a-z0-9-]{2,40}$'),
  idea_id       uuid references public.ideas(id) on delete set null,
  how_to        text not null default '' check (char_length(how_to) <= 2000),
  safety_note   text not null default '' check (char_length(safety_note) <= 600),
  paused_reason text check (char_length(paused_reason) <= 300),
  review_note   text check (char_length(review_note) <= 500),
  approved_by   uuid references public.profiles(id) on delete set null,
  approved_at   timestamptz,
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on),
  -- Either an agent runs it or a person forked it, never both, never neither.
  check ((agent_key is not null) <> (owner_id is not null))
);
create index idx_cause_campaigns_status on public.cause_campaigns (status, created_at desc);
create index idx_cause_campaigns_parent on public.cause_campaigns (parent_id);
create index idx_cause_campaigns_owner on public.cause_campaigns (owner_id);
alter table public.cause_campaigns enable row level security;
create policy cause_campaigns_read on public.cause_campaigns for select
  using (status in ('live', 'paused', 'done') or owner_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.cause_campaigns from anon, authenticated;
create trigger cause_campaigns_touch before update on public.cause_campaigns
for each row execute function public.woi_touch_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Updates
-- -----------------------------------------------------------------------------
create table public.cause_updates (
  id            uuid primary key default gen_random_uuid(),
  campaign_id   uuid not null references public.cause_campaigns(id) on delete cascade,
  agent_key     text references public.cause_agents(key) on delete set null,
  author_id     uuid references public.profiles(id) on delete set null,
  kind          text not null default 'update' check (kind in ('update', 'milestone', 'ask', 'fork_invite', 'thanks')),
  body          text not null check (char_length(body) between 5 and 1500),
  status        text not null default 'proposed' check (status in ('proposed', 'published', 'rejected')),
  is_simulation boolean not null default false,
  source        text not null default 'person' check (source in ('ai', 'sim', 'person')),
  model         text,
  reviewed_by   uuid references public.profiles(id) on delete set null,
  reviewed_at   timestamptz,
  review_note   text check (char_length(review_note) <= 500),
  created_at    timestamptz not null default now(),
  published_at  timestamptz,
  check ((agent_key is not null) <> (author_id is not null))
);
create index idx_cause_updates_campaign on public.cause_updates (campaign_id, created_at desc);
create index idx_cause_updates_waiting on public.cause_updates (created_at) where status = 'proposed';
alter table public.cause_updates enable row level security;
create policy cause_updates_read on public.cause_updates for select
  using ((status = 'published' and not is_simulation) or author_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.cause_updates from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Action tallies
-- -----------------------------------------------------------------------------
create table public.cause_actions (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.cause_campaigns(id) on delete cascade,
  user_id      uuid references public.profiles(id) on delete cascade,
  agent_key    text references public.cause_agents(key) on delete set null,
  amount       integer not null check (amount between 1 and 100000),
  did_on       date not null,
  place        text check (place is null or (char_length(place) between 2 and 60 and place ~ '^[[:alpha:][:space:].,''-]+$')),
  note         text not null default '' check (char_length(note) <= 500),
  proof_link   text check (proof_link is null or proof_link ~ '^https://'),
  is_simulated boolean not null default false,
  status       text not null default 'counted' check (status in ('counted', 'confirmed', 'flagged', 'removed')),
  flag_reason  text check (char_length(flag_reason) <= 300),
  confirms     integer not null default 0,
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  review_note  text check (char_length(review_note) <= 500),
  created_at   timestamptz not null default now(),
  -- Real actions come from a person. Simulated ones from an agent, marked.
  check ((user_id is not null and agent_key is null and not is_simulated)
      or (user_id is null and agent_key is not null and is_simulated))
);
create index idx_cause_actions_campaign on public.cause_actions (campaign_id, created_at desc);
create index idx_cause_actions_user on public.cause_actions (user_id, did_on);
create index idx_cause_actions_flagged on public.cause_actions (created_at) where status = 'flagged';
alter table public.cause_actions enable row level security;
create policy cause_actions_own_read on public.cause_actions for select
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.cause_actions from anon, authenticated;

create table public.cause_action_confirms (
  action_id  uuid not null references public.cause_actions(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (action_id, user_id)
);
alter table public.cause_action_confirms enable row level security;
create policy cause_action_confirms_own on public.cause_action_confirms for select using (user_id = auth.uid());
revoke insert, update, delete on public.cause_action_confirms from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5a. Helpers
-- -----------------------------------------------------------------------------
-- A campaign and every fork under it.
create function public.woi_cause_tree(p_id uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  with recursive t(id, depth) as (
    select p_id, 0
    union all
    select c.id, t.depth + 1 from public.cause_campaigns c join t on c.parent_id = t.id
    where c.status in ('live', 'paused', 'done') and t.depth < 6)
  select id from t;
$$;

-- Real and Example totals for a campaign, forks included.
create function public.woi_cause_totals(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'real', coalesce(sum(amount) filter (where not is_simulated and status in ('counted', 'confirmed')), 0),
    'confirmed', coalesce(sum(amount) filter (where not is_simulated and status = 'confirmed'), 0),
    'people', count(distinct user_id) filter (where not is_simulated and status in ('counted', 'confirmed')),
    'places', count(distinct lower(place)) filter (where not is_simulated and status in ('counted', 'confirmed') and place is not null),
    'example', coalesce(sum(amount) filter (where is_simulated and status <> 'removed'), 0),
    'flagged', count(*) filter (where status = 'flagged'))
  from public.cause_actions where campaign_id in (select public.woi_cause_tree(p_id));
$$;

create function public.woi_cause_member_ok(p_min_days integer default 3)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); p public.profiles;
begin
  if v_me is null then raise exception 'Please log in first.'; end if;
  if not public.woi_feature_on('cause_campaigns', v_me) then raise exception 'Cause campaigns are not open yet.'; end if;
  select * into p from public.profiles where id = v_me;
  if p.is_banned then raise exception 'Your account can''t do this right now.'; end if;
  if p.is_seed then raise exception 'Example accounts can''t take part.'; end if;
  if p.created_at > now() - make_interval(days => p_min_days) then
    raise exception 'New accounts can do this after % days. Thanks for your patience.', p_min_days;
  end if;
  return v_me;
end $$;
revoke execute on function public.woi_cause_member_ok(integer) from public, anon;

create function public.woi_cause_staff()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  return auth.uid();
end $$;
revoke execute on function public.woi_cause_staff() from public, anon;

create function public.woi_cause_card(c public.cause_campaigns, p_sim boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'goal', c.goal, 'cause', c.cause, 'action_label', c.action_label, 'unit', c.unit,
    'target', c.target, 'place', c.place, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status,
    'flagship_slug', c.flagship_slug, 'idea_id', c.idea_id, 'parent_id', c.parent_id, 'how_to', c.how_to,
    'safety_note', c.safety_note, 'is_seed', c.is_seed, 'paused_reason', c.paused_reason,
    'agent', (select jsonb_build_object('key', a.key, 'name', a.name, 'emoji', a.emoji, 'color', a.color, 'cause', a.cause,
                                        'kind', a.kind, 'is_ai', true)
              from public.cause_agents a where a.key = c.agent_key),
    'owner', (select jsonb_build_object('id', p.id, 'name', p.display_name, 'avatar', p.avatar_url)
              from public.profiles p where p.id = c.owner_id),
    'forks', (select count(*) from public.cause_campaigns f where f.parent_id = c.id and f.status in ('live', 'paused', 'done')),
    'totals', case when p_sim then public.woi_cause_totals(c.id)
                   else public.woi_cause_totals(c.id) - 'example' end);
$$;

-- -----------------------------------------------------------------------------
-- 5b. Member calls
-- -----------------------------------------------------------------------------
create function public.causes_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); s public.cause_settings; v_sim boolean;
begin
  if not public.woi_feature_on('cause_campaigns', v_me) then
    return jsonb_build_object('open', false);
  end if;
  select * into s from public.cause_settings where id = 1;
  v_sim := s.sim_public or public.woi_is_admin_or_moderator(v_me);
  return jsonb_build_object(
    'open', true,
    'show_examples', v_sim,
    'sim_running', s.sim_running,
    'agents', coalesce((select jsonb_agg(jsonb_build_object('key', a.key, 'name', a.name, 'cause', a.cause, 'kind', a.kind,
                 'emoji', a.emoji, 'color', a.color, 'about', a.about, 'status', a.status, 'is_ai', true) order by a.sort)
                 from public.cause_agents a where a.status <> 'retired' and a.kind <> 'lead'), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(public.woi_cause_card(c, v_sim) order by c.agent_key nulls last, c.created_at)
                 from public.cause_campaigns c where c.status = 'live' and c.parent_id is null), '[]'::jsonb),
    'mine', case when v_me is null then '[]'::jsonb else coalesce((
                 select jsonb_agg(public.woi_cause_card(c, v_sim) order by c.created_at desc)
                 from public.cause_campaigns c where c.owner_id = v_me), '[]'::jsonb) end,
    'my_total', case when v_me is null then 0 else (select coalesce(sum(amount), 0) from public.cause_actions
                 where user_id = v_me and status in ('counted', 'confirmed')) end,
    'rules', jsonb_build_object('per_log_max', s.per_log_max, 'per_day_max', s.per_day_max, 'proof_over', s.proof_over,
                                'confirms_needed', s.confirms_needed)
  );
end $$;
grant execute on function public.causes_overview() to anon, authenticated;

create function public.cause_campaign(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); c public.cause_campaigns; s public.cause_settings; v_sim boolean; v_staff boolean;
begin
  if not public.woi_feature_on('cause_campaigns', v_me) then raise exception 'Cause campaigns are not open yet.'; end if;
  select * into c from public.cause_campaigns where id = p_id;
  v_staff := public.woi_is_admin_or_moderator(v_me);
  if not found or not (c.status in ('live', 'paused', 'done') or c.owner_id = v_me or v_staff) then
    raise exception 'This campaign isn''t open.';
  end if;
  select * into s from public.cause_settings where id = 1;
  v_sim := s.sim_public or v_staff;
  return public.woi_cause_card(c, v_sim) || jsonb_build_object(
    'show_examples', v_sim,
    'parent', (select jsonb_build_object('id', x.id, 'title', x.title, 'place', x.place) from public.cause_campaigns x where x.id = c.parent_id),
    'fork_list', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'place', f.place, 'status', f.status,
                   'target', f.target, 'totals', public.woi_cause_totals(f.id) - 'example') order by f.created_at)
                   from public.cause_campaigns f where f.parent_id = c.id and f.status in ('live', 'paused', 'done')), '[]'::jsonb),
    'updates', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'body', u.body,
                   'at', coalesce(u.published_at, u.created_at), 'status', u.status, 'is_example', u.is_simulation,
                   'by', coalesce(a.name, p.display_name), 'is_ai', u.agent_key is not null, 'emoji', a.emoji) order by coalesce(u.published_at, u.created_at) desc)
                   from (select * from public.cause_updates u where u.campaign_id = c.id
                         and ((u.status = 'published' and (not u.is_simulation or v_sim)) or (u.author_id = v_me and u.status = 'proposed'))
                         order by coalesce(u.published_at, u.created_at) desc limit 30) u
                   left join public.cause_agents a on a.key = u.agent_key
                   left join public.profiles p on p.id = u.author_id), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'amount', x.amount, 'did_on', x.did_on, 'place', x.place,
                   'status', x.status, 'confirms', x.confirms, 'name', p.display_name, 'avatar', p.avatar_url,
                   'mine', x.user_id = v_me,
                   'confirmed_by_me', exists (select 1 from public.cause_action_confirms k where k.action_id = x.id and k.user_id = v_me))
                   order by x.created_at desc)
                   from (select * from public.cause_actions a where a.campaign_id = c.id and not a.is_simulated
                         and a.status in ('counted', 'confirmed') order by a.created_at desc limit 40) x
                   join public.profiles p on p.id = x.user_id), '[]'::jsonb),
    'top_places', coalesce((select jsonb_agg(jsonb_build_object('place', pl, 'amount', amt) order by amt desc)
                   from (select initcap(lower(place)) pl, sum(amount) amt from public.cause_actions
                         where campaign_id in (select public.woi_cause_tree(c.id)) and not is_simulated
                           and status in ('counted', 'confirmed') and place is not null
                         group by 1 order by 2 desc limit 8) t), '[]'::jsonb),
    'my_actions', case when v_me is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id', x.id,
                   'amount', x.amount, 'did_on', x.did_on, 'place', x.place, 'note', x.note, 'status', x.status,
                   'flag_reason', x.flag_reason, 'confirms', x.confirms, 'created_at', x.created_at) order by x.created_at desc)
                   from (select * from public.cause_actions where campaign_id = c.id and user_id = v_me
                         order by created_at desc limit 30) x), '[]'::jsonb) end,
    'can_post', c.owner_id = v_me and c.status = 'live'
  );
end $$;
grant execute on function public.cause_campaign(uuid) to anon, authenticated;

-- Log what you did. Big or odd tallies are flagged for staff, not refused.
create function public.log_cause_action(p_campaign uuid, p_amount integer, p_did_on date default null, p_place text default null,
                                        p_note text default '', p_proof_link text default null)
returns public.cause_actions language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := public.woi_cause_member_ok(1);
  c public.cause_campaigns;
  s public.cause_settings;
  v_day date := coalesce(p_did_on, public.woi_phoenix_today());
  v_today_sum integer;
  v_median numeric;
  v_flag text;
  a public.cause_actions;
  v_new boolean;
begin
  select * into s from public.cause_settings where id = 1;
  select * into c from public.cause_campaigns where id = p_campaign;
  if not found or c.status <> 'live' then raise exception 'This campaign isn''t taking tallies right now.'; end if;
  if p_amount is null or p_amount < 1 then raise exception 'Enter how many %.', c.unit; end if;
  if p_amount > s.per_log_max then
    raise exception 'One entry can be up to % %. Split a bigger day into a few entries with proof.', s.per_log_max, c.unit;
  end if;
  if v_day > public.woi_phoenix_today() then raise exception 'You can''t log something that hasn''t happened yet.'; end if;
  if v_day < public.woi_phoenix_today() - 30 then raise exception 'Log actions within 30 days of doing them.'; end if;
  if v_day < c.starts_on then raise exception 'This campaign started on %.', c.starts_on; end if;
  select coalesce(sum(amount), 0) into v_today_sum from public.cause_actions
   where user_id = v_me and did_on = v_day and status <> 'removed';
  if v_today_sum + p_amount > s.per_day_max then
    raise exception 'That''s more than % in one day across campaigns. Staff can help with a big event.', s.per_day_max;
  end if;
  if (select count(*) from public.cause_actions where user_id = v_me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'That''s a lot of entries in an hour. Try again a bit later.';
  end if;

  v_new := (select created_at > now() - interval '7 days' from public.profiles where id = v_me);
  select percentile_cont(0.5) within group (order by amount) into v_median
    from (select amount from public.cause_actions where campaign_id = c.id and not is_simulated and status in ('counted', 'confirmed')
          order by created_at desc limit 200) x;
  v_flag := case
    when p_amount > s.proof_over and nullif(trim(coalesce(p_proof_link, '')), '') is null
      then format('Over %s %s without a proof link', s.proof_over, c.unit)
    when v_median is not null and (select count(*) from public.cause_actions where campaign_id = c.id and not is_simulated) >= 10
         and p_amount > greatest(v_median * 10, 20)
      then 'Much bigger than most entries'
    when v_new and p_amount > 50 then 'Big entry from a new account'
    end;

  insert into public.cause_actions (campaign_id, user_id, amount, did_on, place, note, proof_link, status, flag_reason)
  values (c.id, v_me, p_amount, v_day, nullif(trim(coalesce(p_place, '')), ''), left(coalesce(p_note, ''), 500),
          nullif(trim(coalesce(p_proof_link, '')), ''),
          case when v_flag is null then 'counted' else 'flagged' end, v_flag)
  returning * into a;
  return a;
end $$;
revoke execute on function public.log_cause_action(uuid, integer, date, text, text, text) from anon;

create function public.remove_my_cause_action(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in first.'; end if;
  delete from public.cause_actions where id = p_id and user_id = auth.uid() and created_at > now() - interval '24 hours'
    and status <> 'removed';
  if not found then raise exception 'You can remove your own entries for 24 hours. After that, ask staff.'; end if;
end $$;
revoke execute on function public.remove_my_cause_action(uuid) from anon;

-- Confirm someone else's action (you saw it, or you were there).
create function public.confirm_cause_action(p_id uuid)
returns public.cause_actions language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_member_ok(3); a public.cause_actions; v_need integer;
begin
  select * into a from public.cause_actions where id = p_id for update;
  if not found or a.is_simulated or a.status not in ('counted', 'confirmed') then raise exception 'This entry can''t be confirmed.'; end if;
  if a.user_id = v_me then raise exception 'Someone else has to confirm your entry.'; end if;
  insert into public.cause_action_confirms (action_id, user_id) values (p_id, v_me)
  on conflict do nothing;
  if not found then raise exception 'You already confirmed this one.'; end if;
  select confirms_needed into v_need from public.cause_settings where id = 1;
  update public.cause_actions set confirms = confirms + 1,
         status = case when confirms + 1 >= v_need then 'confirmed' else status end
   where id = p_id returning * into a;
  return a;
end $$;
revoke execute on function public.confirm_cause_action(uuid) from anon;

-- Fork a live campaign into your town. It waits for staff before it goes live.
create function public.fork_cause_campaign(p_parent uuid, p_place text, p_title text default null, p_target integer default null,
                                           p_goal text default null, p_ends_on date default null)
returns public.cause_campaigns language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_member_ok(3); par public.cause_campaigns; c public.cause_campaigns; v_place text := trim(coalesce(p_place, ''));
begin
  select * into par from public.cause_campaigns where id = p_parent;
  if not found or par.status <> 'live' then raise exception 'Only live campaigns can be forked.'; end if;
  if char_length(v_place) < 2 then raise exception 'Name the town or area this fork is for.'; end if;
  if (select count(*) from public.cause_campaigns where owner_id = v_me and status in ('review', 'live')) >= 3 then
    raise exception 'You can run 3 forks at a time. Finish or pause one first.';
  end if;
  if exists (select 1 from public.cause_campaigns where parent_id = par.id and owner_id = v_me and lower(place) = lower(v_place)
             and status in ('review', 'live')) then
    raise exception 'You already have a fork of this campaign for %.', v_place;
  end if;
  insert into public.cause_campaigns (owner_id, parent_id, cause, title, goal, action_label, unit, target, place,
                                      starts_on, ends_on, status, flagship_slug, how_to, safety_note)
  values (v_me, par.id, par.cause, -- "Meals shared in Tucson": the parent's title often carries its own target.
          coalesce(nullif(trim(p_title), ''), left(upper(left(par.action_label, 1)) || substr(par.action_label, 2) || ' in ' || v_place, 120)),
          coalesce(nullif(trim(p_goal), ''), par.goal), par.action_label, par.unit,
          greatest(1, coalesce(p_target, greatest(1, par.target / 20))), v_place,
          public.woi_phoenix_today(), coalesce(p_ends_on, par.ends_on), 'review', par.flagship_slug, par.how_to, par.safety_note)
  returning * into c;
  perform public.woi_notify_admins('causes', format('New fork to review: %s', c.title), '/?founder=causes');
  return c;
end $$;
revoke execute on function public.fork_cause_campaign(uuid, text, text, integer, text, date) from anon;

-- A fork's owner posts an update. Staff approve it before others see it.
create function public.post_cause_update(p_campaign uuid, p_body text, p_kind text default 'update')
returns public.cause_updates language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_member_ok(3); c public.cause_campaigns; u public.cause_updates;
begin
  select * into c from public.cause_campaigns where id = p_campaign;
  if not found or c.owner_id is distinct from v_me then raise exception 'Only the person running this fork can post updates.'; end if;
  if c.status <> 'live' then raise exception 'Updates open once the campaign is live.'; end if;
  if (select count(*) from public.cause_updates where author_id = v_me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Five updates a day is plenty. Try again tomorrow.';
  end if;
  insert into public.cause_updates (campaign_id, author_id, kind, body, source)
  values (c.id, v_me, case when p_kind in ('update', 'milestone', 'ask', 'thanks') then p_kind else 'update' end, trim(p_body), 'person')
  returning * into u;
  return u;
end $$;
revoke execute on function public.post_cause_update(uuid, text, text) from anon;

-- -----------------------------------------------------------------------------
-- 5c. Staff calls
-- -----------------------------------------------------------------------------
create function public.set_cause_settings(p_patch jsonb)
returns public.cause_settings language plpgsql security definer set search_path = public as $$
declare s public.cause_settings;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.cause_settings set
    sim_running     = coalesce((p_patch->>'sim_running')::boolean, sim_running),
    sim_public      = coalesce((p_patch->>'sim_public')::boolean, sim_public),
    agents_paused   = coalesce((p_patch->>'agents_paused')::boolean, agents_paused),
    per_log_max     = coalesce((p_patch->>'per_log_max')::integer, per_log_max),
    per_day_max     = coalesce((p_patch->>'per_day_max')::integer, per_day_max),
    proof_over      = coalesce((p_patch->>'proof_over')::integer, proof_over),
    confirms_needed = coalesce((p_patch->>'confirms_needed')::integer, confirms_needed),
    updated_by = auth.uid(), updated_at = now()
  where id = 1 returning * into s;
  return s;
end $$;

create function public.set_cause_agent(p_key text, p_patch jsonb)
returns public.cause_agents language plpgsql security definer set search_path = public as $$
declare a public.cause_agents;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.cause_agents set
    status = coalesce(p_patch->>'status', status),
    about  = coalesce(nullif(trim(p_patch->>'about'), ''), about),
    voice  = coalesce(p_patch->>'voice', voice),
    updated_at = now()
  where key = p_key returning * into a;
  if a.key is null then raise exception 'unknown agent %', p_key; end if;
  -- A paused agent's waiting drafts stay waiting; it drafts nothing new.
  return a;
end $$;

-- Staff create a campaign for an agent (starts as a draft).
create function public.create_cause_campaign(p_patch jsonb)
returns public.cause_campaigns language plpgsql security definer set search_path = public as $$
declare c public.cause_campaigns; a public.cause_agents;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select * into a from public.cause_agents where key = p_patch->>'agent_key';
  if not found then raise exception 'Pick an agent to run it.'; end if;
  insert into public.cause_campaigns (agent_key, cause, title, goal, action_label, unit, target, place, starts_on, ends_on,
                                      flagship_slug, how_to, safety_note, status)
  values (a.key, a.cause, trim(p_patch->>'title'), coalesce(p_patch->>'goal', ''), trim(p_patch->>'action_label'),
          trim(p_patch->>'unit'), (p_patch->>'target')::integer, nullif(trim(p_patch->>'place'), ''),
          coalesce((p_patch->>'starts_on')::date, public.woi_phoenix_today()), (p_patch->>'ends_on')::date,
          nullif(p_patch->>'flagship_slug', ''), coalesce(p_patch->>'how_to', ''), coalesce(p_patch->>'safety_note', ''), 'draft')
  returning * into c;
  return c;
end $$;

-- Edit a campaign or change its status: live, paused, done, draft.
create function public.set_cause_campaign(p_id uuid, p_patch jsonb)
returns public.cause_campaigns language plpgsql security definer set search_path = public as $$
declare c public.cause_campaigns; v_status text := p_patch->>'status';
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select * into c from public.cause_campaigns where id = p_id for update;
  if not found then raise exception 'no such campaign'; end if;
  if v_status is not null and v_status not in ('draft', 'live', 'paused', 'done') then raise exception 'unknown status %', v_status; end if;
  if v_status = 'paused' and char_length(trim(coalesce(p_patch->>'paused_reason', ''))) < 3 then
    raise exception 'Say why it''s paused. People who joined will see it.';
  end if;
  update public.cause_campaigns set
    title         = coalesce(nullif(trim(p_patch->>'title'), ''), title),
    goal          = coalesce(p_patch->>'goal', goal),
    target        = coalesce((p_patch->>'target')::integer, target),
    -- A draft that goes live starts today (seeded drafts can sit for weeks).
    starts_on     = case when p_patch ? 'starts_on' then (p_patch->>'starts_on')::date
                         when v_status = 'live' and c.status = 'draft' then public.woi_phoenix_today()
                         else starts_on end,
    ends_on       = case when p_patch ? 'ends_on' then (p_patch->>'ends_on')::date else ends_on end,
    how_to        = coalesce(p_patch->>'how_to', how_to),
    safety_note   = coalesce(p_patch->>'safety_note', safety_note),
    flagship_slug = case when p_patch ? 'flagship_slug' then nullif(p_patch->>'flagship_slug', '') else flagship_slug end,
    status        = coalesce(v_status, status),
    paused_reason = case when v_status = 'paused' then trim(p_patch->>'paused_reason') when v_status is not null then null else paused_reason end,
    approved_by   = case when v_status = 'live' and approved_by is null then auth.uid() else approved_by end,
    approved_at   = case when v_status = 'live' and approved_at is null then now() else approved_at end
  where id = p_id returning * into c;
  return c;
end $$;

-- Approve or decline a member's fork.
create function public.review_cause_campaign(p_id uuid, p_approve boolean, p_note text default null)
returns public.cause_campaigns language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_staff(); c public.cause_campaigns;
begin
  select * into c from public.cause_campaigns where id = p_id for update;
  if not found or c.status <> 'review' then raise exception 'This fork isn''t waiting for review.'; end if;
  if not p_approve and char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Tell them why, so they can fix it.';
  end if;
  update public.cause_campaigns set status = case when p_approve then 'live' else 'declined' end,
         review_note = left(p_note, 500), approved_by = case when p_approve then v_me end,
         approved_at = case when p_approve then now() end
   where id = p_id returning * into c;
  if c.owner_id is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (c.owner_id, null, 'causes',
            case when p_approve then format('Your fork "%s" is live. Go get people moving.', c.title)
                 else format('Your fork "%s" needs changes: %s', c.title, left(p_note, 200)) end,
            '/?page=causes&campaign=' || c.id);
  end if;
  return c;
end $$;

-- Publish or reject an update (agent drafts and member posts). Staff may
-- fix the words first.
create function public.review_cause_update(p_id uuid, p_approve boolean, p_note text default null, p_body text default null)
returns public.cause_updates language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_staff(); u public.cause_updates;
begin
  select * into u from public.cause_updates where id = p_id for update;
  if not found or u.status <> 'proposed' then raise exception 'This update isn''t waiting.'; end if;
  update public.cause_updates set status = case when p_approve then 'published' else 'rejected' end,
         body = coalesce(nullif(trim(p_body), ''), body),
         reviewed_by = v_me, reviewed_at = now(), review_note = left(p_note, 500),
         published_at = case when p_approve then now() end
   where id = p_id returning * into u;
  return u;
end $$;

-- confirm | remove | restore a tally.
create function public.review_cause_action(p_id uuid, p_action text, p_note text default null)
returns public.cause_actions language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_staff(); a public.cause_actions;
begin
  select * into a from public.cause_actions where id = p_id for update;
  if not found then raise exception 'no such entry'; end if;
  if p_action = 'remove' and char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Write a short reason. The person who logged it will see it.';
  end if;
  update public.cause_actions set
    status = case p_action when 'confirm' then 'confirmed' when 'remove' then 'removed' when 'restore' then 'counted'
             else status end,
    reviewed_by = v_me, reviewed_at = now(), review_note = left(p_note, 500)
  where id = p_id returning * into a;
  if p_action not in ('confirm', 'remove', 'restore') then raise exception 'unknown action %', p_action; end if;
  if p_action = 'remove' and a.user_id is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (a.user_id, null, 'causes', format('Staff removed one of your tallies (%s): %s', a.amount, left(p_note, 200)),
            '/?page=causes&campaign=' || a.campaign_id);
  end if;
  return a;
end $$;

-- Everything staff need on one screen.
create function public.cause_staff_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then perform public.woi_cause_staff(); end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'updated_by' from public.cause_settings s where id = 1),
    'switch', (select state from public.feature_flags where key = 'cause_campaigns'),
    'agents', coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object(
                 'campaigns', (select count(*) from public.cause_campaigns c where c.agent_key = a.key and c.status = 'live'),
                 'drafts_waiting', (select count(*) from public.cause_updates u where u.agent_key = a.key and u.status = 'proposed'))
                 order by a.sort) from public.cause_agents a where a.kind <> 'lead'), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(public.woi_cause_card(c, true) || jsonb_build_object('created_at', c.created_at,
                 'paused_reason', c.paused_reason, 'review_note', c.review_note) order by c.status, c.created_at desc)
                 from (select * from public.cause_campaigns where status <> 'declined' order by created_at desc limit 200) c), '[]'::jsonb),
    'forks_waiting', coalesce((select jsonb_agg(public.woi_cause_card(c, false) || jsonb_build_object('created_at', c.created_at,
                 'parent_title', (select x.title from public.cause_campaigns x where x.id = c.parent_id)) order by c.created_at)
                 from public.cause_campaigns c where c.status = 'review'), '[]'::jsonb),
    'updates_waiting', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'body', u.body, 'source', u.source,
                 'is_example', u.is_simulation, 'created_at', u.created_at, 'campaign', cc.title, 'campaign_id', cc.id,
                 'by', coalesce(a.name || ' (AI)', p.display_name)) order by u.created_at)
                 from public.cause_updates u join public.cause_campaigns cc on cc.id = u.campaign_id
                 left join public.cause_agents a on a.key = u.agent_key left join public.profiles p on p.id = u.author_id
                 where u.status = 'proposed'), '[]'::jsonb),
    'flagged', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'amount', x.amount, 'did_on', x.did_on, 'place', x.place,
                 'note', x.note, 'proof_link', x.proof_link, 'flag_reason', x.flag_reason, 'created_at', x.created_at,
                 'campaign', cc.title, 'unit', cc.unit, 'name', p.display_name, 'user_id', x.user_id) order by x.created_at)
                 from public.cause_actions x join public.cause_campaigns cc on cc.id = x.campaign_id
                 left join public.profiles p on p.id = x.user_id where x.status = 'flagged'), '[]'::jsonb),
    'totals', (select jsonb_build_object(
                 'real', coalesce(sum(amount) filter (where not is_simulated and status in ('counted', 'confirmed')), 0),
                 'example', coalesce(sum(amount) filter (where is_simulated and status <> 'removed'), 0),
                 'people', count(distinct user_id) filter (where not is_simulated and status in ('counted', 'confirmed')),
                 'entries_7d', count(*) filter (where not is_simulated and created_at > now() - interval '7 days'))
               from public.cause_actions)
  );
end $$;

-- Cause events for the exec board feed.
create function public.woi_cause_feed(p_before timestamptz, p_limit integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]'::jsonb) from (
    select * from (
      select u.created_at at, 'cause' kind, null::text seat, coalesce(a.name || ' (AI)', p.display_name, 'Member') who,
             c.title title, left(u.body, 400) body, u.status tone, 'cause_update' ref_type, u.id::text ref_id, null::text channel
        from public.cause_updates u join public.cause_campaigns c on c.id = u.campaign_id
        left join public.cause_agents a on a.key = u.agent_key left join public.profiles p on p.id = u.author_id
       where u.created_at < p_before
      union all
      select c.created_at, 'cause', null, coalesce(p.display_name, a.name || ' (AI)'),
             case when c.parent_id is not null then 'Fork: ' else 'Campaign: ' end || c.title,
             coalesce(c.place, 'Everywhere') || ' · ' || c.status, c.status, 'cause_campaign', c.id::text, null
        from public.cause_campaigns c left join public.profiles p on p.id = c.owner_id left join public.cause_agents a on a.key = c.agent_key
       where c.created_at < p_before
      union all
      select x.created_at, 'cause', null, coalesce(p.display_name, 'Member'), 'Flagged tally: ' || c.title,
             format('%s %s · %s', x.amount, c.unit, coalesce(x.flag_reason, '')), 'flagged', 'cause_action', x.id::text, null
        from public.cause_actions x join public.cause_campaigns c on c.id = x.campaign_id left join public.profiles p on p.id = x.user_id
       where x.status = 'flagged' and x.created_at < p_before
    ) y order by y.at desc limit p_limit) x;
$$;
revoke execute on function public.woi_cause_feed(timestamptz, integer) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5d. The launch simulation: Example progress so the place feels alive
-- before real people arrive. Every row it makes is marked simulated.
-- -----------------------------------------------------------------------------
create function public.run_cause_sim(p_seed double precision default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.cause_settings;
  c record;
  v_days integer; v_per_day numeric; v_amt integer; v_done integer;
  v_places text[] := array['Phoenix', 'Austin', 'Detroit', 'Oakland', 'Atlanta', 'Denver', 'Toronto', 'Manchester', 'Lagos', 'Nairobi',
                           'Mumbai', 'Manila', 'Lima', 'Mexico City', 'Berlin', 'Sydney'];
  v_actions integer := 0; v_updates integer := 0;
begin
  if auth.role() <> 'service_role' and auth.uid() is not null and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  select * into s from public.cause_settings where id = 1;
  if not s.sim_running or s.agents_paused then return jsonb_build_object('skipped', 'the simulation is off'); end if;
  if p_seed is not null then perform setseed(p_seed); end if;
  for c in select cc.*, a.name agent_name from public.cause_campaigns cc join public.cause_agents a on a.key = cc.agent_key
           where cc.status = 'live' and a.status = 'active' loop
    -- Only once a day per campaign.
    continue when exists (select 1 from public.cause_actions x where x.campaign_id = c.id and x.is_simulated
                          and x.did_on = public.woi_phoenix_today());
    v_days := greatest(14, coalesce(c.ends_on, c.starts_on + 60) - c.starts_on);
    v_per_day := c.target::numeric / v_days * 0.6;   -- Example pace: a bit behind target, like a real launch
    for i in 1..(1 + floor(random() * 3))::integer loop
      v_amt := greatest(1, round(v_per_day / 2 * (0.4 + random() * 1.2)))::integer;
      insert into public.cause_actions (campaign_id, agent_key, amount, did_on, place, is_simulated, status)
      values (c.id, c.agent_key, least(v_amt, 100000), public.woi_phoenix_today(),
              coalesce(c.place, v_places[1 + floor(random() * array_length(v_places, 1))::integer]), true, 'counted');
      v_actions := v_actions + 1;
    end loop;
    -- Every third day the agent drafts a progress note (it still waits for staff).
    if (public.woi_phoenix_today() - c.starts_on) % 3 = 0
       and not exists (select 1 from public.cause_updates u where u.campaign_id = c.id and u.source = 'sim'
                       and u.created_at > now() - interval '2 days') then
      select coalesce(sum(amount), 0) into v_done from public.cause_actions where campaign_id = c.id and is_simulated;
      insert into public.cause_updates (campaign_id, agent_key, kind, body, status, is_simulation, source)
      values (c.id, c.agent_key, 'update',
              format('Example update: day %s, %s of %s %s so far. Thank you to everyone who pitched in this week. Want to bring this to your town? Fork it.',
                     public.woi_phoenix_today() - c.starts_on + 1, to_char(v_done, 'FM999,999,999'), to_char(c.target, 'FM999,999,999'), c.unit),
              'proposed', true, 'sim');
      v_updates := v_updates + 1;
    end if;
  end loop;
  return jsonb_build_object('actions', v_actions, 'updates', v_updates);
end $$;
revoke execute on function public.run_cause_sim(double precision) from public, anon;

-- Clear every Example number and draft (before launch day, say).
create function public.clear_cause_sim()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n1 integer; n2 integer;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  delete from public.cause_actions where is_simulated;
  get diagnostics n1 = row_count;
  delete from public.cause_updates where is_simulation;
  get diagnostics n2 = row_count;
  return jsonb_build_object('actions', n1, 'updates', n2);
end $$;

-- -----------------------------------------------------------------------------
-- 5e. AI server calls: agents draft one update per live campaign a day
-- -----------------------------------------------------------------------------
create function public.cause_ai_context()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if (select agents_paused from public.cause_settings where id = 1) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'campaign_id', c.id, 'title', c.title, 'goal', c.goal, 'unit', c.unit, 'action_label', c.action_label, 'target', c.target,
      'place', c.place, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'flagship', c.flagship_slug,
      'agent', jsonb_build_object('key', a.key, 'name', a.name, 'cause', a.cause, 'about', a.about, 'voice', a.voice),
      'totals', public.woi_cause_totals(c.id) - 'example',
      'forks', (select count(*) from public.cause_campaigns f where f.parent_id = c.id and f.status = 'live'),
      'top_places', (select jsonb_agg(pl) from (select initcap(lower(place)) pl from public.cause_actions
                     where campaign_id in (select public.woi_cause_tree(c.id)) and not is_simulated and place is not null
                     group by 1 order by sum(amount) desc limit 5) t),
      'recent_updates', (select jsonb_agg(left(body, 300)) from (select body from public.cause_updates
                     where campaign_id = c.id and status = 'published' order by published_at desc limit 3) t)))
    from public.cause_campaigns c join public.cause_agents a on a.key = c.agent_key
    where c.status = 'live' and a.status = 'active'
      and not exists (select 1 from public.cause_updates u where u.campaign_id = c.id and u.source = 'ai'
                      and u.created_at > now() - interval '20 hours')), '[]'::jsonb);
end $$;
revoke execute on function public.cause_ai_context() from public, anon, authenticated;

create function public.cause_ai_propose(p_campaign uuid, p_kind text, p_body text, p_model text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.cause_campaigns; v_id uuid;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if (select agents_paused from public.cause_settings where id = 1) then return null; end if;
  select * into c from public.cause_campaigns where id = p_campaign and status = 'live' and agent_key is not null;
  if not found then return null; end if;
  insert into public.cause_updates (campaign_id, agent_key, kind, body, status, source, model)
  values (c.id, c.agent_key, case when p_kind in ('update', 'milestone', 'ask', 'fork_invite', 'thanks') then p_kind else 'update' end,
          left(trim(p_body), 1500), 'proposed', 'ai', p_model)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.cause_ai_propose(uuid, text, text, text) from public, anon, authenticated;

update public.ai_settings set
  models = models || jsonb_build_object('cause_agent', 'claude-opus-5-5'),
  jobs   = jobs || jsonb_build_object('cause_agent', false)
where id = 1 and not (models ? 'cause_agent');

-- -----------------------------------------------------------------------------
-- 6. The switch, moderation registry and schedule
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('cause_campaigns', 'Cause campaigns', 'Campaigns run by AI cause agents: log real actions, confirm others, fork into your town.', 'off', 95)
on conflict (key) do nothing;

-- When the moderation registry is installed, moderators can act on member
-- updates and forks like any other post (order-safe: runs before or after it).
do $$ begin
  if to_regclass('public.moderation_targets') is not null then
    insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn, in_safety_queue)
    values ('cause_update', 'cause_updates', 'author_id', false, 'campaign update', null, 'body', null, true),
           ('cause_campaign', 'cause_campaigns', 'owner_id', false, 'campaign fork', 'title', 'goal', null, true)
    on conflict (target_type) do nothing;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      -- 15:00 UTC is 8:00 AM in Phoenix.
      perform cron.schedule('woi-cause-sim', '0 15 * * *', 'select public.run_cause_sim()');
      perform cron.schedule('woi-cause-agents', '30 14 * * *', 'select public.woi_exec_kick(''cause_agent'')');
    exception when others then
      raise notice 'pg_cron schedules not created: %', sqlerrm;
    end;
  end if;
end $$;
