-- =============================================================================
-- Team and helpers: the people who help run World of Ideas.
--
--   1. team_groups: roles (moderators, admins, social team, seed backers) and
--      committees (safety, listings, growth, welcome, build, fund and legal)
--   2. team_applications: members offer to help; admins decide
--   3. team_members: who is on each team, with 30-day trials
--   4. team_log: every decision, for the founder to look back on
--   5. What members read and do: team_open_groups, team_apply, team_withdraw,
--      my_team_applications
--   6. What admins do: team_admin_overview, team_decide, team_set_member,
--      team_invite, team_give_tools, set_team_group, add_team_committee,
--      remove_team_committee
--   7. The Founder home snapshot gets a team line and overdue checks
--   8. Oversight: a checklist of contingencies (access reviews, key rotation,
--      backup restores, drills), who holds staff tools and what they did,
--      and the sign-up funnel
--
-- Rules this file keeps:
--   * Joining a team never grants staff powers. Moderator or admin tools are a
--     separate step an admin takes (team_give_tools), only for people on a
--     team that comes with them, and only for members 18 and older.
--   * Applicants never see staff notes. Nobody else sees who applied.
--   * Teams that review other people's posts or speak for World of Ideas are
--     18+ (every team starts that way; the founder can change a committee).
--   * Nothing here takes or promises money. Seed backers only note interest,
--     and that team starts closed while money work is paused.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Teams
-- -----------------------------------------------------------------------------
create table public.team_groups (
  key              text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  kind             text not null check (kind in ('role', 'committee')),
  name             text not null check (char_length(name) between 2 and 60),
  summary          text not null default '' check (char_length(summary) <= 300),
  duties           text[] not null default '{}',
  needs            text[] not null default '{}',
  seats            integer not null default 5 check (seats between 1 and 500),
  opens_with       text references public.launch_milestones(key) on delete set null,
  recruiting       boolean not null default false,
  invite_only      boolean not null default false,
  paused_note      text check (char_length(paused_note) <= 200),
  grants_role      text check (grants_role in ('moderator', 'admin')),
  min_account_days integer not null default 7 check (min_account_days between 0 and 365),
  adults_only      boolean not null default true,
  clean_record     boolean not null default false,
  sort             integer not null default 100,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint team_groups_tools_are_adult check (grants_role is null or adults_only)
);
alter table public.team_groups enable row level security;
create policy team_groups_read on public.team_groups for select using (true);
revoke insert, update, delete on public.team_groups from anon, authenticated;
create trigger team_groups_touch before update on public.team_groups
for each row execute function public.woi_touch_updated_at();

insert into public.team_groups
  (key, kind, name, summary, duties, needs, seats, opens_with, recruiting, invite_only, paused_note, grants_role,
   min_account_days, adults_only, clean_record, sort)
values
  ('moderators', 'role', 'Moderators',
   'Answer reports within a day, hold or remove what breaks the rules, and explain every call.',
   array['Clear reports and held posts in the Safety Queue',
         'Tell the author and the reporter what you decided and why',
         'Pass appeals of your own calls to another moderator'],
   array['18 or older', 'A member for 30 days', 'No strikes in the last 90 days', 'About 3 hours a week'],
   6, 'm0', true, false, null, 'moderator', 30, true, true, 10),
  ('admins', 'role', 'Admins',
   'Run the site with the founder: switches, staff tools and the hardest calls.',
   array['Cover the Founder inbox when the founder is away',
         'Decide bans and rule changes with the founder',
         'Keep sign-ins, secrets and backups safe'],
   array['By invitation from the founder', 'A moderator for 60 days first', 'Two-step sign-in turned on'],
   2, null, false, true, null, 'admin', 90, true, true, 20),
  ('social_team', 'role', 'Social team',
   'Show the world the ideas that are working, on X and other networks.',
   array['Post 3 to 5 times a week from the campaign board',
         'Turn finished missions into share cards and short clips',
         'Answer people who ask what World of Ideas is'],
   array['18 or older', 'A member for 7 days', 'Links to posts you have made', 'About 2 hours a week'],
   5, 'm0', true, false, null, null, 7, true, false, 30),
  ('seed_backers', 'role', 'Seed backers',
   'People who want to back World of Ideas early with money, services or introductions.',
   array['Tell us how you might help: money later, services, or introductions',
         'Join a short call when funding opens'],
   array['18 or older', 'Nothing is paid or promised on the site'],
   20, null, false, false, 'Funding talks start with the funding wave. For now we only note interest.', null, 0, true, false, 40),
  ('safety_committee', 'committee', 'Safety committee',
   'Keeps the rules fair and short, and decides the appeals a moderator can''t.',
   array['Review the rules and safety checks each month',
         'Decide hard appeals and disagreements between moderators',
         'Read the transparency numbers and suggest fixes'],
   array['18 or older', 'A member for 30 days', 'No strikes in the last 90 days'],
   5, 'm0', true, false, null, null, 30, true, true, 110),
  ('listings_committee', 'committee', 'Listings committee',
   'Keeps jobs, volunteer days and missions about doing good: no scams and nothing in bad taste.',
   array['Check listings the scam scan holds',
         'Keep the list of what listings may and may not offer',
         'Spot-check Opportunities, Volunteer and Missions each week'],
   array['18 or older', 'A member for 14 days', 'No strikes in the last 90 days'],
   5, 'm1', false, false, null, null, 14, true, true, 120),
  ('growth_committee', 'committee', 'Growth committee',
   'Plans the invite waves, partnerships and launch moment that make World of Ideas huge.',
   array['Plan each invite wave and who it reaches',
         'Line up partner clubs, schools and nonprofits',
         'Shape the viral moment and the marketing campaign'],
   array['18 or older', 'A member for 14 days'],
   5, 'm0', true, false, null, null, 14, true, false, 130),
  ('welcome_committee', 'committee', 'Welcome committee',
   'Greets new members, helps them post a first idea, and helps new clubs get started.',
   array['Welcome new members within a day',
         'Answer questions from people who are new',
         'Help new clubs write their first plan'],
   array['18 or older', 'A member for 14 days', 'Friendly and patient'],
   6, 'm0', true, false, null, null, 14, true, false, 140),
  ('build_committee', 'committee', 'Build committee',
   'Tests the site, sorts feedback, and helps with the open-source code.',
   array['Test new pages on phones and computers and report problems',
         'Sort the feedback inbox each week',
         'Review or write code on GitHub (AGPL-3.0)'],
   array['18 or older', 'A member for 7 days', 'Comfortable testing, writing or coding'],
   8, 'm0', true, false, null, null, 7, true, false, 150),
  ('fund_committee', 'committee', 'Fund and legal committee',
   'Will run the Idea Fund council and legal reviews when that wave opens.',
   array['Review grant requests against the public ledger',
         'Work with the fiscal sponsor and lawyers'],
   array['18 or older', 'A member for 30 days', 'No strikes in the last 90 days'],
   5, 'm4', false, false, 'Paused with all money and legal work until its wave.', null, 30, true, true, 160);

-- -----------------------------------------------------------------------------
-- 2. Offers to help
-- -----------------------------------------------------------------------------
create table public.team_applications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  group_key      text not null references public.team_groups(key) on delete cascade,
  why            text not null check (char_length(why) between 20 and 1500),
  skills         text not null default '' check (char_length(skills) <= 800),
  hours_per_week integer check (hours_per_week between 1 and 60),
  time_zone      text check (char_length(time_zone) <= 60),
  link           text check (link is null or (char_length(link) <= 300 and link ~* '^https://[^[:space:]]+$')),
  status         text not null default 'new' check (status in ('new', 'talking', 'trial', 'accepted', 'declined', 'withdrawn')),
  staff_note     text check (char_length(staff_note) <= 2000),
  decided_by     uuid references public.profiles(id) on delete set null,
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index team_applications_one_open on public.team_applications (user_id, group_key)
  where status in ('new', 'talking', 'trial');
create index team_applications_open on public.team_applications (created_at) where status in ('new', 'talking', 'trial');
create index team_applications_user on public.team_applications (user_id, created_at desc);
alter table public.team_applications enable row level security;
-- Admins read them here; applicants read their own through my_team_applications(),
-- which leaves out the staff note.
create policy team_applications_admin_read on public.team_applications for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.team_applications from anon, authenticated;
create trigger team_applications_touch before update on public.team_applications
for each row execute function public.woi_touch_updated_at();
-- Read-only mode stops new offers too, like every other member action.
create trigger woi_site_write_guard_other before insert on public.team_applications
for each row execute function public.woi_site_write_guard('other');

-- -----------------------------------------------------------------------------
-- 3. Who is on each team
-- -----------------------------------------------------------------------------
create table public.team_members (
  group_key      text not null references public.team_groups(key) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  role           text not null default 'member' check (role in ('lead', 'member', 'trial')),
  joined_at      timestamptz not null default now(),
  trial_ends_at  timestamptz,
  added_by       uuid references public.profiles(id) on delete set null,
  application_id uuid references public.team_applications(id) on delete set null,
  primary key (group_key, user_id)
);
create index team_members_user on public.team_members (user_id);
alter table public.team_members enable row level security;
create policy team_members_read on public.team_members for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.team_members from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. The log
-- -----------------------------------------------------------------------------
create table public.team_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,
  group_key  text,
  user_id    uuid references public.profiles(id) on delete set null,
  detail     text,
  created_at timestamptz not null default now()
);
create index team_log_recent on public.team_log (created_at desc);
alter table public.team_log enable row level security;
create policy team_log_admin_read on public.team_log for select to authenticated using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.team_log from anon, authenticated;

create function public.woi_team_log(p_action text, p_group text, p_user uuid, p_detail text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.team_log (actor_id, action, group_key, user_id, detail) values (auth.uid(), p_action, p_group, p_user, p_detail);
$$;

create function public.woi_team_notify(p_user uuid, p_message text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, actor_id, type, message, link) values (p_user, null, 'team', p_message, p_link);
$$;

-- Why someone can't offer to help with a team right now, or null if they can.
-- Internal: it reads the private age band, so the browser never calls it with
-- someone else's id.
create function public.woi_team_block_reason(p_user uuid, p_key text)
returns text language plpgsql stable security definer set search_path = public as $$
declare g public.team_groups; p public.profiles; v_days integer;
begin
  select * into g from public.team_groups where key = p_key;
  if not found then return 'That team does not exist.'; end if;
  if p_user is null then return 'Log in to offer help.'; end if;
  select * into p from public.profiles where id = p_user;
  if not found or p.is_banned then return 'This account can''t offer help.'; end if;
  if p.is_seed then return 'Example accounts can''t offer help.'; end if;
  if exists (select 1 from public.team_members m where m.group_key = p_key and m.user_id = p_user) then
    return 'You are already on this team.';
  end if;
  if exists (select 1 from public.team_applications a where a.group_key = p_key and a.user_id = p_user
             and a.status in ('new', 'talking', 'trial')) then
    return 'You already offered to help here.';
  end if;
  if g.invite_only then return 'This team is by invitation.'; end if;
  if not g.recruiting then return coalesce(g.paused_note, 'Not taking offers right now.'); end if;
  if g.adults_only and public.woi_age_band(p_user) is distinct from '18+' then
    return 'This team is for members 18 and older.';
  end if;
  v_days := floor(extract(epoch from (now() - p.created_at)) / 86400);
  if v_days < g.min_account_days then
    return format('Open after %s days on World of Ideas. You can offer from %s.', g.min_account_days,
                  to_char((p.created_at + make_interval(days => g.min_account_days)) at time zone 'America/Phoenix', 'Mon FMDD'));
  end if;
  if p.posting_suspended_until > now() then return 'You can offer once your posting break ends.'; end if;
  if g.clean_record and exists (select 1 from public.user_strikes s where s.user_id = p_user and s.revoked_at is null
                                and s.created_at > now() - interval '90 days') then
    return 'This team needs 90 days without a strike.';
  end if;
  return null;
end $$;

-- Takes staff tools back when someone leaves the last team that gave them.
-- Never lowers an admin to remove moderator tools, never removes the last admin.
create function public.woi_team_drop_tools(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare v_cur text;
begin
  select role into v_cur from public.profiles where id = p_user;
  if v_cur is distinct from p_role then return; end if;
  if exists (select 1 from public.team_members m join public.team_groups g on g.key = m.group_key
             where m.user_id = p_user and g.grants_role = p_role) then
    return;
  end if;
  if p_role = 'admin' then
    if p_user = auth.uid() then raise exception 'You can''t remove your own admin tools.'; end if;
    if (select count(*) from public.profiles where role = 'admin' and not is_banned) <= 1 then
      raise exception 'World of Ideas needs at least one admin.';
    end if;
    update public.profiles set role = case when exists (
             select 1 from public.team_members m join public.team_groups g on g.key = m.group_key
             where m.user_id = p_user and g.grants_role = 'moderator') then 'moderator' else 'user' end
      where id = p_user;
  else
    update public.profiles set role = 'user' where id = p_user and role = 'moderator';
  end if;
  perform public.woi_team_log('tools_off', null, p_user, p_role);
end $$;

-- -----------------------------------------------------------------------------
-- 5. What members read and do
-- -----------------------------------------------------------------------------
-- Every team with open seats, what it asks, and whether the caller can offer.
create function public.team_open_groups()
returns table (key text, kind text, name text, summary text, duties text[], needs text[], seats integer, filled integer,
               recruiting boolean, invite_only boolean, paused_note text, opens_with text, opens_with_name text,
               my_status text, can_apply boolean, why_not text)
language sql stable security definer set search_path = public as $$
  select g.key, g.kind, g.name, g.summary, g.duties, g.needs, g.seats,
         (select count(*)::integer from public.team_members m where m.group_key = g.key),
         g.recruiting, g.invite_only, g.paused_note, g.opens_with, ms.name,
         coalesce((select case when m.role = 'trial' then 'trial' else 'member' end
                     from public.team_members m where m.group_key = g.key and m.user_id = auth.uid()),
                  (select a.status from public.team_applications a where a.group_key = g.key and a.user_id = auth.uid()
                     order by a.created_at desc limit 1)),
         r.reason is null, r.reason
  from public.team_groups g
  left join public.launch_milestones ms on ms.key = g.opens_with
  cross join lateral (select public.woi_team_block_reason(auth.uid(), g.key) as reason) r
  order by case g.kind when 'role' then 0 else 1 end, g.sort, g.name;
$$;

create function public.team_apply(p_group text, p_why text, p_skills text default '', p_hours integer default null,
                                  p_time_zone text default null, p_link text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_reason text; v_id uuid; v_name text; v_who text;
begin
  if v_uid is null then raise exception 'Log in to offer help.'; end if;
  v_reason := public.woi_team_block_reason(v_uid, p_group);
  if v_reason is not null then raise exception '%', v_reason; end if;
  if (select count(*) from public.team_applications where user_id = v_uid and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You can offer help to 3 teams a day. Please try again tomorrow.';
  end if;
  p_why := trim(coalesce(p_why, ''));
  if char_length(p_why) < 20 then raise exception 'Tell us a little more about why you want to help (20 characters or more).'; end if;
  if char_length(p_why) > 1500 then raise exception 'Please keep it under 1,500 characters.'; end if;
  p_link := nullif(trim(coalesce(p_link, '')), '');
  if p_link is not null and p_link !~* '^https://[^[:space:]]+$' then raise exception 'Links must start with https://'; end if;
  if p_hours is not null and (p_hours < 1 or p_hours > 60) then raise exception 'Hours a week must be between 1 and 60.'; end if;
  insert into public.team_applications (user_id, group_key, why, skills, hours_per_week, time_zone, link)
  values (v_uid, p_group, p_why, left(trim(coalesce(p_skills, '')), 800), p_hours,
          nullif(left(trim(coalesce(p_time_zone, '')), 60), ''), p_link)
  returning id into v_id;
  select name into v_name from public.team_groups where key = p_group;
  select display_name into v_who from public.profiles where id = v_uid;
  perform public.woi_notify_admins('team_application', format('%s offered to help with %s.', coalesce(v_who, 'A member'), v_name), '/?founder=team');
  perform public.woi_team_log('applied', p_group, v_uid, null);
  return v_id;
end $$;

create function public.team_withdraw(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.team_applications; v_role text;
begin
  select * into a from public.team_applications where id = p_id and user_id = auth.uid() for update;
  if not found or a.status not in ('new', 'talking', 'trial') then raise exception 'There is no open offer to take back.'; end if;
  update public.team_applications set status = 'withdrawn' where id = p_id;
  if a.status = 'trial' then
    delete from public.team_members where group_key = a.group_key and user_id = a.user_id and role = 'trial';
    select grants_role into v_role from public.team_groups where key = a.group_key;
    if v_role is not null then perform public.woi_team_drop_tools(a.user_id, v_role); end if;
  end if;
  perform public.woi_team_log('withdrew', a.group_key, a.user_id, null);
end $$;

create function public.my_team_applications()
returns table (id uuid, group_key text, group_name text, status text, why text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.group_key, g.name, a.status, a.why, a.created_at, a.updated_at
  from public.team_applications a join public.team_groups g on g.key = a.group_key
  where a.user_id = auth.uid()
  order by a.created_at desc
  limit 50;
$$;

-- -----------------------------------------------------------------------------
-- 6. What admins do
-- -----------------------------------------------------------------------------
create function public.woi_team_require_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
end $$;

-- Everything the Team tab shows: each team with its people and how active
-- they are, open offers with the facts that help decide, and the log.
create function public.team_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_groups jsonb; v_apps jsonb; v_log jsonb;
begin
  perform public.woi_team_require_admin();
  select coalesce(jsonb_agg(to_jsonb(g) || jsonb_build_object(
           'opens_with_name', ms.name,
           'members', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'user_id', m.user_id, 'name', p.display_name, 'avatar_url', p.avatar_url, 'role', m.role,
                      'joined_at', m.joined_at, 'trial_ends_at', m.trial_ends_at, 'site_role', p.role,
                      'adult', case public.woi_age_band(m.user_id) when '18+' then true when '13-17' then false end,
                      'decisions_30d', (select count(*) from public.reports r where r.reviewed_by = m.user_id
                                         and r.reviewed_at > now() - interval '30 days'),
                      'last_decision_at', (select max(r.reviewed_at) from public.reports r where r.reviewed_by = m.user_id),
                      'overturned_90d', (select count(*) from public.appeals ap join public.user_strikes s on s.id = ap.strike_id
                                          where s.issued_by = m.user_id and ap.status = 'overturned'
                                            and ap.decided_at > now() - interval '90 days'))
                    order by case m.role when 'lead' then 0 when 'member' then 1 else 2 end, m.joined_at)
             from public.team_members m join public.profiles p on p.id = m.user_id
             where m.group_key = g.key), '[]'::jsonb))
         order by case g.kind when 'role' then 0 else 1 end, g.sort, g.name), '[]'::jsonb)
    into v_groups
  from public.team_groups g left join public.launch_milestones ms on ms.key = g.opens_with;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'user_id', a.user_id, 'name', p.display_name, 'avatar_url', p.avatar_url,
           'group_key', a.group_key, 'group_name', g.name, 'why', a.why, 'skills', a.skills,
           'hours_per_week', a.hours_per_week, 'time_zone', a.time_zone, 'link', a.link, 'status', a.status,
           'staff_note', a.staff_note, 'created_at', a.created_at, 'decided_at', a.decided_at,
           'account_days', floor(extract(epoch from (now() - p.created_at)) / 86400)::integer,
           'trust', public.woi_trust_score(a.user_id),
           'trust_level', public.woi_trust_level(public.woi_trust_score(a.user_id)),
           'strikes_90d', (select count(*) from public.user_strikes s where s.user_id = a.user_id and s.revoked_at is null
                            and s.created_at > now() - interval '90 days'),
           'adult', case public.woi_age_band(a.user_id) when '18+' then true when '13-17' then false end,
           'ideas', (select count(*) from public.ideas i where i.author_id = a.user_id and not i.is_seed),
           'site_role', p.role,
           'other_teams', (select coalesce(jsonb_agg(g2.name order by g2.sort), '[]'::jsonb)
                            from public.team_members m2 join public.team_groups g2 on g2.key = m2.group_key
                            where m2.user_id = a.user_id and m2.group_key <> a.group_key))
         order by case a.status when 'new' then 0 when 'talking' then 1 when 'trial' then 2 else 3 end, a.created_at), '[]'::jsonb)
    into v_apps
  from public.team_applications a
  join public.team_groups g on g.key = a.group_key
  join public.profiles p on p.id = a.user_id
  where a.status in ('new', 'talking', 'trial')
     or (a.status in ('accepted', 'declined') and a.decided_at > now() - interval '30 days');

  select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'group_key', l.group_key, 'detail', l.detail,
           'created_at', l.created_at, 'actor', pa.display_name, 'person', pu.display_name) order by l.created_at desc), '[]'::jsonb)
    into v_log
  from (select * from public.team_log order by created_at desc limit 30) l
  left join public.profiles pa on pa.id = l.actor_id
  left join public.profiles pu on pu.id = l.user_id;

  return jsonb_build_object('groups', v_groups, 'applications', v_apps, 'log', v_log);
end $$;

create function public.team_decide(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.team_applications; g public.team_groups; v_msg text;
begin
  perform public.woi_team_require_admin();
  if p_status not in ('talking', 'trial', 'accepted', 'declined') then raise exception 'Unknown decision %', p_status; end if;
  select * into a from public.team_applications where id = p_id for update;
  if not found then raise exception 'That offer is gone.'; end if;
  if a.status not in ('new', 'talking', 'trial') then raise exception 'That offer was already decided.'; end if;
  if a.status = p_status then raise exception 'That offer is already marked %.', p_status; end if;
  if a.status = 'trial' and p_status = 'talking' then raise exception 'They are already on a trial.'; end if;
  select * into g from public.team_groups where key = a.group_key;
  if p_status in ('trial', 'accepted') and g.adults_only and public.woi_age_band(a.user_id) is distinct from '18+' then
    raise exception 'This team is for members 18 and older.';
  end if;
  update public.team_applications
     set status = p_status, staff_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), staff_note),
         decided_by = auth.uid(), decided_at = now()
   where id = p_id;

  if p_status = 'trial' then
    insert into public.team_members (group_key, user_id, role, trial_ends_at, added_by, application_id)
    values (a.group_key, a.user_id, 'trial', now() + interval '30 days', auth.uid(), p_id)
    on conflict (group_key, user_id) do update set role = 'trial', trial_ends_at = excluded.trial_ends_at, application_id = excluded.application_id;
    v_msg := format('You are on a 30-day trial with %s. Welcome aboard!', g.name);
  elsif p_status = 'accepted' then
    insert into public.team_members (group_key, user_id, role, added_by, application_id)
    values (a.group_key, a.user_id, 'member', auth.uid(), p_id)
    on conflict (group_key, user_id) do update
      set role = case when public.team_members.role = 'lead' then 'lead' else 'member' end, trial_ends_at = null;
    v_msg := format('You are now part of %s. Thank you for helping run World of Ideas!', g.name);
  elsif p_status = 'declined' then
    delete from public.team_members where group_key = a.group_key and user_id = a.user_id and role = 'trial';
    if g.grants_role is not null then perform public.woi_team_drop_tools(a.user_id, g.grants_role); end if;
    v_msg := format('Thanks for offering to help with %s. We can''t add you right now, but please keep building with us.', g.name);
  else
    v_msg := format('Thanks for offering to help with %s. Someone from the team will message you soon.', g.name);
  end if;
  perform public.woi_team_notify(a.user_id, v_msg, '/?helpers=' || g.key);
  perform public.woi_team_log(p_status, a.group_key, a.user_id, nullif(trim(coalesce(p_note, '')), ''));
end $$;

-- Change someone's place on a team: lead, member, trial, or remove (p_role null).
create function public.team_set_member(p_group text, p_user uuid, p_role text default null)
returns void language plpgsql security definer set search_path = public as $$
declare m public.team_members; g public.team_groups;
begin
  perform public.woi_team_require_admin();
  select * into g from public.team_groups where key = p_group;
  if not found then raise exception 'That team does not exist.'; end if;
  select * into m from public.team_members where group_key = p_group and user_id = p_user for update;
  if not found then raise exception 'They are not on this team.'; end if;
  if p_role is null then
    delete from public.team_members where group_key = p_group and user_id = p_user;
    update public.team_applications set status = 'declined', decided_by = auth.uid(), decided_at = now()
      where group_key = p_group and user_id = p_user and status in ('new', 'talking', 'trial');
    if g.grants_role is not null then perform public.woi_team_drop_tools(p_user, g.grants_role); end if;
    perform public.woi_team_notify(p_user, format('You are no longer on %s. Thank you for your help.', g.name), '/?helpers=' || g.key);
    perform public.woi_team_log('removed', p_group, p_user, null);
    return;
  end if;
  if p_role not in ('lead', 'member', 'trial') then raise exception 'Unknown team role %', p_role; end if;
  update public.team_members
     set role = p_role, trial_ends_at = case when p_role = 'trial' then coalesce(m.trial_ends_at, now() + interval '30 days') end
   where group_key = p_group and user_id = p_user;
  if m.role = 'trial' and p_role <> 'trial' then
    update public.team_applications set status = 'accepted', decided_by = auth.uid(), decided_at = now()
      where group_key = p_group and user_id = p_user and status = 'trial';
    perform public.woi_team_notify(p_user, format('You are now part of %s. Thank you for helping run World of Ideas!', g.name), '/?helpers=' || g.key);
  end if;
  perform public.woi_team_log('role_' || p_role, p_group, p_user, null);
end $$;

-- Add someone directly, by their name on the site (invite-only teams, people
-- the founder already knows).
create function public.team_invite(p_group text, p_name text, p_role text default 'member')
returns uuid language plpgsql security definer set search_path = public as $$
declare g public.team_groups; v_user uuid; v_banned boolean;
begin
  perform public.woi_team_require_admin();
  select * into g from public.team_groups where key = p_group;
  if not found then raise exception 'That team does not exist.'; end if;
  if p_role not in ('lead', 'member', 'trial') then raise exception 'Unknown team role %', p_role; end if;
  select id, is_banned into v_user, v_banned from public.profiles
   where lower(display_name) = lower(trim(regexp_replace(coalesce(p_name, ''), '^@', ''))) and not is_seed
   order by created_at limit 1;
  if v_user is null then raise exception 'No member is called %.', trim(p_name); end if;
  if v_banned then raise exception 'That account is banned.'; end if;
  if g.adults_only and public.woi_age_band(v_user) is distinct from '18+' then
    raise exception 'This team is for members 18 and older.';
  end if;
  if exists (select 1 from public.team_members where group_key = p_group and user_id = v_user) then
    raise exception 'They are already on this team.';
  end if;
  insert into public.team_members (group_key, user_id, role, trial_ends_at, added_by)
  values (p_group, v_user, p_role, case when p_role = 'trial' then now() + interval '30 days' end, auth.uid());
  perform public.woi_team_notify(v_user, format('You were added to %s. Thank you for helping run World of Ideas!', g.name), '/?helpers=' || g.key);
  perform public.woi_team_log('added', p_group, v_user, p_role);
  return v_user;
end $$;

-- Staff tools: the one step that changes what someone can do on the site.
create function public.team_give_tools(p_group text, p_user uuid, p_on boolean)
returns text language plpgsql security definer set search_path = public as $$
declare g public.team_groups; p public.profiles;
begin
  perform public.woi_team_require_admin();
  select * into g from public.team_groups where key = p_group;
  if not found then raise exception 'That team does not exist.'; end if;
  if g.grants_role is null then raise exception 'This team does not come with staff tools.'; end if;
  select * into p from public.profiles where id = p_user;
  if not found then raise exception 'That member does not exist.'; end if;
  if p_on then
    if not exists (select 1 from public.team_members where group_key = p_group and user_id = p_user) then
      raise exception 'Add them to the team first.';
    end if;
    if p.is_banned then raise exception 'That account is banned.'; end if;
    if public.woi_age_band(p_user) is distinct from '18+' then raise exception 'Staff tools are for members 18 and older.'; end if;
    if g.grants_role = 'admin' then
      update public.profiles set role = 'admin' where id = p_user;
      perform public.woi_team_notify(p_user, 'You now have admin tools. Founder home and Staff tools are on your You page.', '/?founder=today');
    elsif p.role = 'user' then
      update public.profiles set role = 'moderator' where id = p_user;
      perform public.woi_team_notify(p_user, 'You now have moderator tools. The Safety Queue is under Moderation on your You page.', '/?founder=staff');
    end if;
    perform public.woi_team_log('tools_on', p_group, p_user, g.grants_role);
  else
    if p.role is distinct from g.grants_role then return p.role; end if;
    if g.grants_role = 'admin' then
      if p_user = auth.uid() then raise exception 'You can''t remove your own admin tools.'; end if;
      if (select count(*) from public.profiles where role = 'admin' and not is_banned) <= 1 then
        raise exception 'World of Ideas needs at least one admin.';
      end if;
      update public.profiles set role = case when exists (
               select 1 from public.team_members m join public.team_groups g2 on g2.key = m.group_key
               where m.user_id = p_user and g2.grants_role = 'moderator') then 'moderator' else 'user' end
        where id = p_user;
    else
      update public.profiles set role = 'user' where id = p_user and role = 'moderator';
    end if;
    perform public.woi_team_log('tools_off', p_group, p_user, g.grants_role);
  end if;
  return (select role from public.profiles where id = p_user);
end $$;

-- Change a team's settings: whether it takes offers, its seats, its words.
create function public.set_team_group(p_key text, p_patch jsonb)
returns public.team_groups language plpgsql security definer set search_path = public as $$
declare g public.team_groups;
begin
  perform public.woi_team_require_admin();
  select * into g from public.team_groups where key = p_key for update;
  if not found then raise exception 'That team does not exist.'; end if;
  update public.team_groups set
    name             = coalesce(nullif(trim(p_patch->>'name'), ''), name),
    summary          = case when p_patch ? 'summary' then coalesce(trim(p_patch->>'summary'), '') else summary end,
    duties           = case when p_patch ? 'duties' then array(select trim(x) from jsonb_array_elements_text(p_patch->'duties') x where trim(x) <> '') else duties end,
    needs            = case when p_patch ? 'needs' then array(select trim(x) from jsonb_array_elements_text(p_patch->'needs') x where trim(x) <> '') else needs end,
    seats            = coalesce((p_patch->>'seats')::integer, seats),
    opens_with       = case when p_patch ? 'opens_with' then nullif(p_patch->>'opens_with', '') else opens_with end,
    recruiting       = coalesce((p_patch->>'recruiting')::boolean, recruiting),
    invite_only      = coalesce((p_patch->>'invite_only')::boolean, invite_only),
    paused_note      = case when p_patch ? 'paused_note' then nullif(trim(coalesce(p_patch->>'paused_note', '')), '') else paused_note end,
    min_account_days = coalesce((p_patch->>'min_account_days')::integer, min_account_days),
    adults_only      = coalesce((p_patch->>'adults_only')::boolean, adults_only),
    clean_record     = coalesce((p_patch->>'clean_record')::boolean, clean_record)
  where key = p_key
  returning * into g;
  perform public.woi_team_log('settings', p_key, null, left(p_patch::text, 300));
  return g;
end $$;

create function public.add_team_committee(p_name text, p_summary text default '', p_seats integer default 5)
returns text language plpgsql security definer set search_path = public as $$
declare v_base text; v_key text; n integer := 1;
begin
  perform public.woi_team_require_admin();
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Give the committee a name.'; end if;
  v_base := left(trim(both '_' from regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '_', 'g')), 34);
  if v_base !~ '^[a-z]' then v_base := 'c_' || v_base; end if;
  if char_length(v_base) < 2 then v_base := 'committee'; end if;
  v_key := v_base;
  while exists (select 1 from public.team_groups where key = v_key) loop
    n := n + 1; v_key := v_base || '_' || n;
  end loop;
  insert into public.team_groups (key, kind, name, summary, seats, recruiting, min_account_days, adults_only, sort)
  values (v_key, 'committee', trim(p_name), left(trim(coalesce(p_summary, '')), 300), coalesce(p_seats, 5), false, 14, true,
          (select coalesce(max(sort), 100) + 10 from public.team_groups));
  perform public.woi_team_log('committee_added', v_key, null, trim(p_name));
  return v_key;
end $$;

create function public.remove_team_committee(p_key text)
returns void language plpgsql security definer set search_path = public as $$
declare g public.team_groups;
begin
  perform public.woi_team_require_admin();
  select * into g from public.team_groups where key = p_key for update;
  if not found then raise exception 'That team does not exist.'; end if;
  if g.kind <> 'committee' then raise exception 'Only committees can be removed.'; end if;
  if exists (select 1 from public.team_members where group_key = p_key)
     or exists (select 1 from public.team_applications where group_key = p_key and status in ('new', 'talking', 'trial')) then
    raise exception 'Answer its open offers and move its members first.';
  end if;
  delete from public.team_groups where key = p_key;
  perform public.woi_team_log('committee_removed', p_key, null, g.name);
end $$;

-- -----------------------------------------------------------------------------
-- 7. Founder home snapshot: the same as before, plus a team line
-- -----------------------------------------------------------------------------
create or replace function public.founder_home_snapshot()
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
    'controls', (select to_jsonb(c) from public.site_controls c where id = 1),
    'team', jsonb_build_object(
            'new', (select count(*) from public.team_applications where status = 'new'),
            'open', (select count(*) from public.team_applications where status in ('new', 'talking', 'trial')),
            'helpers', (select count(distinct user_id) from public.team_members),
            'trials_ending', (select count(*) from public.team_members where role = 'trial' and trial_ends_at < now() + interval '7 days'),
            'open_seats', (select coalesce(sum(greatest(g.seats - (select count(*) from public.team_members m where m.group_key = g.key), 0)), 0)
                           from public.team_groups g where g.recruiting)),
    'checks_due', (select count(*) from public.oversight_checks
                   where not paused and (last_done_at is null or last_done_at + make_interval(days => every_days) < now()))
  );
end $$;

-- -----------------------------------------------------------------------------
-- 8. Oversight: the founder's checklist of contingencies, who holds staff
--    tools and what they did, and the sign-up funnel
-- -----------------------------------------------------------------------------
create table public.oversight_checks (
  key          text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  area         text not null check (area in ('security', 'safety', 'people', 'tech', 'money', 'legal')),
  label        text not null check (char_length(label) between 2 and 80),
  how          text not null default '' check (char_length(how) <= 300),
  every_days   integer not null default 30 check (every_days between 1 and 366),
  paused       boolean not null default false,
  paused_note  text check (char_length(paused_note) <= 200),
  last_done_at timestamptz,
  last_done_by uuid references public.profiles(id) on delete set null,
  last_note    text check (char_length(last_note) <= 500),
  sort         integer not null default 100
);
alter table public.oversight_checks enable row level security;
create policy oversight_checks_admin_read on public.oversight_checks for select to authenticated using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.oversight_checks from anon, authenticated;

insert into public.oversight_checks (key, area, label, how, every_days, paused, paused_note, sort) values
  ('staff_access', 'security', 'Review who has staff tools',
   'Open Oversight, read the staff list, and take tools from anyone who no longer needs them.', 30, false, null, 10),
  ('two_step', 'security', 'Two-step sign-in on every admin account',
   'GitHub, Supabase, Vercel, the domain registrar and the email that owns them.', 90, false, null, 20),
  ('github_settings', 'security', 'Check GitHub protection',
   'Branch protection on main, Dependabot alerts and secret scanning switched on.', 30, false, null, 30),
  ('rotate_secrets', 'security', 'Rotate keys and secrets',
   'Supabase service key, the Anthropic key in Supabase secrets, Vercel and GitHub tokens.', 90, false, null, 40),
  ('backup_restore', 'tech', 'Test a backup restore',
   'Restore the latest backup into a scratch project and open a few pages.', 30, false, null, 50),
  ('domain_dns', 'tech', 'Domain and DNS',
   'worldofideas.earth set to auto-renew, DNS records as expected, HTTPS working.', 180, false, null, 60),
  ('emergency_drill', 'safety', 'Practice the emergency switches',
   'On a quiet night, turn on read-only for one minute from Launch, then turn it off.', 90, false, null, 70),
  ('rules_review', 'safety', 'Review the community rules',
   'With the Safety committee: what was hard to decide this quarter, and what to change.', 90, false, null, 80),
  ('team_review', 'people', 'Check in with every team',
   'Open Team: trials ending, quiet helpers, open seats, and leads who need help.', 30, false, null, 90),
  ('money_reconcile', 'money', 'Reconcile the money',
   'Match the public ledger against the bank and fiscal sponsor statements.', 30, true,
   'Paused with all money work until its wave.', 100),
  ('legal_review', 'legal', 'Review the legal documents',
   'Terms, privacy, IP notices and the DMCA agent, with a lawyer.', 180, true,
   'Paused with all legal work until its wave.', 110);

create function public.mark_oversight_check(p_key text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_team_require_admin();
  update public.oversight_checks
     set last_done_at = now(), last_done_by = auth.uid(), last_note = nullif(left(trim(coalesce(p_note, '')), 500), '')
   where key = p_key;
  if not found then raise exception 'That check does not exist.'; end if;
end $$;

create function public.set_oversight_check(p_key text, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_team_require_admin();
  update public.oversight_checks set
    every_days  = coalesce((p_patch->>'every_days')::integer, every_days),
    paused      = coalesce((p_patch->>'paused')::boolean, paused),
    paused_note = case when p_patch ? 'paused_note' then nullif(trim(coalesce(p_patch->>'paused_note', '')), '') else paused_note end,
    how         = case when p_patch ? 'how' then left(trim(coalesce(p_patch->>'how', '')), 300) else how end,
    label       = coalesce(nullif(trim(p_patch->>'label'), ''), label)
  where key = p_key;
  if not found then raise exception 'That check does not exist.'; end if;
end $$;

create function public.add_oversight_check(p_label text, p_area text, p_every_days integer default 30, p_how text default '')
returns text language plpgsql security definer set search_path = public as $$
declare v_base text; v_key text; n integer := 1;
begin
  perform public.woi_team_require_admin();
  if char_length(trim(coalesce(p_label, ''))) < 2 then raise exception 'Name the check.'; end if;
  v_base := left(trim(both '_' from regexp_replace(lower(trim(p_label)), '[^a-z0-9]+', '_', 'g')), 34);
  if v_base !~ '^[a-z]' then v_base := 'c_' || v_base; end if;
  v_key := v_base;
  while exists (select 1 from public.oversight_checks where key = v_key) loop n := n + 1; v_key := v_base || '_' || n; end loop;
  insert into public.oversight_checks (key, area, label, how, every_days, sort)
  values (v_key, p_area, left(trim(p_label), 80), left(trim(coalesce(p_how, '')), 300), coalesce(p_every_days, 30),
          (select coalesce(max(sort), 100) + 10 from public.oversight_checks));
  return v_key;
end $$;

create function public.remove_oversight_check(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_team_require_admin();
  delete from public.oversight_checks where key = p_key;
end $$;

-- Every staff action the database records, newest first: reports decided,
-- automatic flags reviewed, strikes, appeals, Claude's suggestions, switches,
-- emergency controls and team changes.
create function public.woi_staff_actions(p_since timestamptz)
returns table (actor_id uuid, what text, at timestamptz)
language sql stable security definer set search_path = public as $$
  select reviewed_by, 'decided a report', reviewed_at from public.reports where reviewed_by is not null and reviewed_at > p_since
  union all select reviewed_by, 'reviewed an automatic flag', reviewed_at from public.content_flags where reviewed_by is not null and reviewed_at > p_since
  union all select issued_by, 'gave a ' || replace(outcome, '_', ' ') || ' strike', created_at from public.user_strikes where issued_by is not null and created_at > p_since
  union all select revoked_by, 'removed a strike', revoked_at from public.user_strikes where revoked_by is not null and revoked_at > p_since
  union all select reviewer_id, case status when 'overturned' then 'overturned a strike on appeal' else 'upheld a strike on appeal' end, decided_at
    from public.appeals where reviewer_id is not null and decided_at > p_since
  union all select decided_by, case status when 'applied' then 'approved a Claude suggestion' else 'dismissed a Claude suggestion' end, decided_at
    from public.ai_suggestions where decided_by is not null and decided_at > p_since
  union all select actor_id, 'changed the emergency switches: ' || left(change, 80), created_at from public.site_control_log where created_at > p_since
  union all select updated_by, 'set ' || label || ' to ' || state, updated_at from public.feature_flags where updated_by is not null and updated_at > p_since
  union all select l.actor_id,
      case l.action
        when 'talking' then 'started talking with ' || coalesce(p.display_name, 'someone') || ' about ' || coalesce(g.name, l.group_key)
        when 'trial' then 'started a 30-day trial for ' || coalesce(p.display_name, 'someone') || ' on ' || coalesce(g.name, l.group_key)
        when 'accepted' then 'accepted ' || coalesce(p.display_name, 'someone') || ' onto ' || coalesce(g.name, l.group_key)
        when 'declined' then 'declined ' || coalesce(p.display_name, 'someone') || ' for ' || coalesce(g.name, l.group_key)
        when 'added' then 'added ' || coalesce(p.display_name, 'someone') || ' to ' || coalesce(g.name, l.group_key)
        when 'removed' then 'removed ' || coalesce(p.display_name, 'someone') || ' from ' || coalesce(g.name, l.group_key)
        when 'role_lead' then 'made ' || coalesce(p.display_name, 'someone') || ' lead of ' || coalesce(g.name, l.group_key)
        when 'role_member' then 'made ' || coalesce(p.display_name, 'someone') || ' a member of ' || coalesce(g.name, l.group_key)
        when 'role_trial' then 'put ' || coalesce(p.display_name, 'someone') || ' on trial in ' || coalesce(g.name, l.group_key)
        when 'tools_on' then 'gave ' || coalesce(p.display_name, 'someone') || ' ' || coalesce(l.detail, 'staff') || ' tools'
        when 'tools_off' then 'took ' || coalesce(l.detail, 'staff') || ' tools from ' || coalesce(p.display_name, 'someone')
        when 'settings' then 'changed the settings of ' || coalesce(g.name, l.group_key)
        when 'committee_added' then 'added a committee: ' || coalesce(l.detail, l.group_key)
        when 'committee_removed' then 'removed a committee: ' || coalesce(l.detail, l.group_key)
        else replace(l.action, '_', ' ') || coalesce(' ' || g.name, '')
      end, l.created_at
    from public.team_log l
    left join public.profiles p on p.id = l.user_id
    left join public.team_groups g on g.key = l.group_key
    where l.actor_id is not null and l.created_at > p_since and l.action not in ('applied', 'withdrew');
$$;

create function public.founder_oversight()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare v_safety jsonb; v_funnel jsonb; v_staff jsonb; v_checks jsonb; v_actions jsonb; v_content jsonb;
begin
  perform public.woi_team_require_admin();

  v_safety := jsonb_build_object(
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'oldest_report_at', (select min(created_at) from public.reports where status = 'open'),
    'open_flags', (select count(*) from public.content_flags where status = 'open'),
    'appeals_pending', (select count(*) from public.appeals where status = 'pending'),
    'open_brigades', (select count(*) from public.report_brigades where status = 'open'),
    'strikes_7d', (select count(*) from public.user_strikes where created_at > now() - interval '7 days'),
    'reports_7d', (select count(*) from public.reports where created_at > now() - interval '7 days'));

  v_content := jsonb_build_object(
    'ideas_7d', (select count(*) from public.ideas where not is_seed and created_at > now() - interval '7 days'),
    'comments_7d', (select count(*) from public.idea_comments c join public.profiles p on p.id = c.user_id
                    where not p.is_seed and c.created_at > now() - interval '7 days'),
    'new_members_7d', (select count(*) from public.profiles where not is_seed and created_at > now() - interval '7 days'),
    'new_members_prev_7d', (select count(*) from public.profiles where not is_seed
                            and created_at between now() - interval '14 days' and now() - interval '7 days'));

  -- People who joined 14 to 44 days ago, so their second week is over.
  with cohort as (
    select p.id, p.created_at from public.profiles p join auth.users u on u.id = p.id
    where not p.is_seed and p.created_at between now() - interval '44 days' and now() - interval '14 days'
  ), acts as (
    select author_id uid, created_at at, true posted from public.ideas
    union all select user_id, created_at, true from public.idea_comments
    union all select user_id, created_at, false from public.idea_votes
    union all select user_id, created_at, false from public.user_action_events
  ), per as (
    select c.id,
           bool_or(a.at < c.created_at + interval '7 days') as did_something,
           bool_or(a.posted and a.at < c.created_at + interval '7 days') as posted,
           bool_or(a.at >= c.created_at + interval '7 days' and a.at < c.created_at + interval '14 days') as back_week2
    from cohort c left join acts a on a.uid = c.id and a.at >= c.created_at
    group by c.id
  )
  select jsonb_build_object('joined', count(*), 'did_something', count(*) filter (where did_something),
                            'posted', count(*) filter (where posted), 'back_week2', count(*) filter (where back_week2))
    into v_funnel from per;

  with acts as (select * from public.woi_staff_actions(now() - interval '90 days'))
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', p.id, 'name', p.display_name, 'avatar_url', p.avatar_url, 'role', p.role, 'since', p.created_at,
           'adult', case public.woi_age_band(p.id) when '18+' then true when '13-17' then false end,
           'teams', (select coalesce(jsonb_agg(g.name order by g.sort), '[]'::jsonb) from public.team_members m
                     join public.team_groups g on g.key = m.group_key where m.user_id = p.id),
           'tool_team', exists (select 1 from public.team_members m join public.team_groups g on g.key = m.group_key
                                where m.user_id = p.id and g.grants_role = p.role),
           'actions_30d', (select count(*) from acts a where a.actor_id = p.id and a.at > now() - interval '30 days'),
           'last_action_at', (select max(a.at) from acts a where a.actor_id = p.id))
         order by case p.role when 'admin' then 0 else 1 end, p.created_at), '[]'::jsonb)
    into v_staff
  from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned;

  select coalesce(jsonb_agg(jsonb_build_object(
           'key', c.key, 'area', c.area, 'label', c.label, 'how', c.how, 'every_days', c.every_days, 'paused', c.paused,
           'paused_note', c.paused_note, 'last_done_at', c.last_done_at, 'last_note', c.last_note, 'by', p.display_name,
           'due_at', c.last_done_at + make_interval(days => c.every_days),
           'state', case when c.paused then 'paused'
                         when c.last_done_at is null then 'never'
                         when c.last_done_at + make_interval(days => c.every_days) < now() then 'overdue'
                         when c.last_done_at + make_interval(days => c.every_days) < now() + interval '7 days' then 'soon'
                         else 'ok' end)
         order by c.sort, c.label), '[]'::jsonb)
    into v_checks
  from public.oversight_checks c left join public.profiles p on p.id = c.last_done_by;

  select coalesce(jsonb_agg(jsonb_build_object('who', p.display_name, 'what', a.what, 'at', a.at) order by a.at desc), '[]'::jsonb)
    into v_actions
  from (select * from public.woi_staff_actions(now() - interval '30 days') order by at desc limit 40) a
  left join public.profiles p on p.id = a.actor_id;

  return jsonb_build_object('safety', v_safety, 'content', v_content, 'funnel', v_funnel, 'staff', v_staff,
                            'checks', v_checks, 'actions', v_actions);
end $$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function
  public.woi_team_block_reason(uuid, text), public.woi_team_drop_tools(uuid, text), public.woi_team_log(text, text, uuid, text),
  public.woi_team_notify(uuid, text, text), public.woi_team_require_admin(), public.woi_staff_actions(timestamptz)
from public, anon, authenticated;

revoke execute on function
  public.team_apply(text, text, text, integer, text, text), public.team_withdraw(uuid), public.my_team_applications(),
  public.team_admin_overview(), public.team_decide(uuid, text, text), public.team_set_member(text, uuid, text),
  public.team_invite(text, text, text), public.team_give_tools(text, uuid, boolean), public.set_team_group(text, jsonb),
  public.add_team_committee(text, text, integer), public.remove_team_committee(text),
  public.mark_oversight_check(text, text), public.set_oversight_check(text, jsonb), public.add_oversight_check(text, text, integer, text),
  public.remove_oversight_check(text), public.founder_oversight()
from public, anon;
grant execute on function
  public.team_apply(text, text, text, integer, text, text), public.team_withdraw(uuid), public.my_team_applications(),
  public.team_admin_overview(), public.team_decide(uuid, text, text), public.team_set_member(text, uuid, text),
  public.team_invite(text, text, text), public.team_give_tools(text, uuid, boolean), public.set_team_group(text, jsonb),
  public.add_team_committee(text, text, integer), public.remove_team_committee(text),
  public.mark_oversight_check(text, text), public.set_oversight_check(text, jsonb), public.add_oversight_check(text, text, integer, text),
  public.remove_oversight_check(text), public.founder_oversight()
to authenticated, service_role;
grant execute on function public.team_open_groups() to anon, authenticated, service_role;
