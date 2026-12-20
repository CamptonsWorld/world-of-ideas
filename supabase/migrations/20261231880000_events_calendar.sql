-- =============================================================================
-- World of Ideas: the shared events calendar
-- =============================================================================
-- One calendar for clubs and missions. calendar_feed() lists, for any date
-- range, three kinds of things side by side:
--   * calendar_events: club meetings, calls, workshops, socials, launches and
--     deadlines, made by club leads, idea stewards or a mission's runners. They
--     can repeat weekly, every 2 weeks or monthly.
--   * volunteer_events: the existing volunteer days (20261222000000).
--   * mission deadlines: open missions, on the day they close (20261227100000).
--
-- Safety rules, enforced here rather than in the app (same as volunteer days):
--   * Only club leads (leader, co-lead, moderator), idea stewards and the people
--     who run a mission can put things on its calendar.
--   * In person: hosted by adults (18+) with Helper Trust (50), at a named public
--     place in a city. Going to an in-person event is for adults (18+); online
--     ones are open to everyone 13+.
--   * The exact address and meeting link live in calendar_event_private, which
--     only the host, people who said "going" or "maybe", the club's leads and
--     moderators can read. The public listing shows a place name and city.
--   * Text that looks like a scam (fees, gift cards, "text me on WhatsApp") is
--     held for a moderator before anyone sees it. 3 reports from accounts older
--     than 3 days pause an event until a moderator looks.
--   * Up to 10 new calendar entries a day per person.
--   * Private clubs' entries are visible only to their members.
-- =============================================================================

create table public.calendar_events (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid references public.groups(id) on delete cascade,
  mission_id    uuid references public.missions(id) on delete cascade,
  idea_id       uuid references public.ideas(id) on delete cascade,
  host_id       uuid not null references public.profiles(id) on delete cascade,
  title         text not null check (length(title) between 3 and 120),
  description   text not null default '' check (length(description) <= 2000),
  kind          text not null default 'meeting'
                check (kind in ('meeting', 'call', 'workshop', 'social', 'launch', 'deadline', 'other')),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  all_day       boolean not null default false,
  time_zone     text check (time_zone is null or (length(time_zone) <= 60 and time_zone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$')),
  is_online     boolean not null default true,
  city          text check (city is null or length(city) <= 80),
  place_name    text check (place_name is null or length(place_name) <= 120),
  spots         integer check (spots is null or spots between 1 and 1000),
  repeat_rule   text not null default 'none' check (repeat_rule in ('none', 'weekly', 'biweekly', 'monthly')),
  repeat_until  date,
  status        text not null default 'scheduled' check (status in ('scheduled', 'review', 'cancelled', 'removed')),
  scan_flags    text[] not null default '{}',
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (group_id is not null or mission_id is not null or idea_id is not null),
  check (ends_at >= starts_at and ends_at <= starts_at + interval '24 hours'),
  check (is_online or (city is not null and place_name is not null)),
  check (repeat_rule = 'none' or repeat_until is not null),
  check (repeat_until is null or repeat_until <= (starts_at at time zone 'UTC')::date + 190)
);
create index idx_calendar_events_starts on public.calendar_events (starts_at) where status = 'scheduled';
create index idx_calendar_events_group on public.calendar_events (group_id, starts_at);
create index idx_calendar_events_mission on public.calendar_events (mission_id, starts_at);
create index idx_calendar_events_idea on public.calendar_events (idea_id, starts_at);
create index idx_calendar_events_host on public.calendar_events (host_id, created_at desc);

create table public.calendar_event_private (
  event_id     uuid primary key references public.calendar_events(id) on delete cascade,
  address      text check (address is null or length(address) <= 300),
  meeting_link text check (meeting_link is null or (meeting_link ~* '^https://[^\s/@]+\.[^\s]+$' and length(meeting_link) <= 500))
);

create table public.calendar_rsvps (
  event_id    uuid not null references public.calendar_events(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  status      text not null check (status in ('going', 'maybe', 'no')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index idx_calendar_rsvps_user on public.calendar_rsvps (user_id, updated_at desc);

create table public.calendar_reports (
  event_id    uuid not null references public.calendar_events(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  reason      text not null default '' check (length(reason) <= 500),
  created_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- Every write goes through the functions below.
alter table public.calendar_events enable row level security;
alter table public.calendar_event_private enable row level security;
alter table public.calendar_rsvps enable row level security;
alter table public.calendar_reports enable row level security;
revoke insert, update, delete on public.calendar_events, public.calendar_event_private,
  public.calendar_rsvps, public.calendar_reports from anon, authenticated;
revoke all on public.calendar_event_private, public.calendar_rsvps, public.calendar_reports from anon;
revoke select on public.calendar_reports from authenticated;

-- --- Helpers -------------------------------------------------------------------------
-- Who may put things on (and manage) a club's, mission's or idea's calendar.
create function public.woi_can_schedule(p_group_id uuid, p_mission_id uuid, p_idea_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    public.woi_is_admin_or_moderator(p_user_id)
    or (p_group_id is not null and exists (
          select 1 from public.group_members gm where gm.group_id = p_group_id and gm.user_id = p_user_id
            and gm.role in ('leader', 'co_lead', 'moderator')))
    or (p_mission_id is not null and public.woi_can_manage_mission(p_mission_id, p_user_id))
    or (p_idea_id is not null and public.woi_can_edit_plan(p_idea_id, p_user_id))
  );
$$;

create function public.woi_can_see_calendar_event(p_event_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.calendar_events e
    left join public.groups g on g.id = e.group_id
    where e.id = p_event_id
      and (e.host_id = p_user_id or public.woi_is_admin_or_moderator(p_user_id)
           or (e.status = 'scheduled' and (g.id is null or g.is_public or public.is_group_member(g.id, p_user_id))))
  );
$$;

create function public.woi_calendar_going(p_event_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.calendar_rsvps where event_id = p_event_id and status = 'going';
$$;

-- Read policies: the public listing comes from calendar_feed(); these let people
-- read rows they may see. Private details: host, going/maybe, leads, moderators.
create policy calendar_events_read on public.calendar_events for select
  using (public.woi_can_see_calendar_event(id, auth.uid()));
create policy calendar_private_read on public.calendar_event_private for select to authenticated
  using (exists (select 1 from public.calendar_events e where e.id = event_id
                 and (e.host_id = auth.uid()
                      or public.woi_can_schedule(e.group_id, e.mission_id, e.idea_id, auth.uid())
                      or exists (select 1 from public.calendar_rsvps r where r.event_id = e.id and r.user_id = auth.uid()
                                 and r.status in ('going', 'maybe')))));
create policy calendar_rsvps_read on public.calendar_rsvps for select to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from public.calendar_events e where e.id = event_id
                    and (e.host_id = auth.uid() or public.woi_can_schedule(e.group_id, e.mission_id, e.idea_id, auth.uid()))));

-- Everyone a new or changed entry matters to: club members, a mission's runners
-- and people with a live claim, an idea's stewards; or, for a change, the RSVPs.
create function public.woi_calendar_notify(p_event public.calendar_events, p_message text, p_rsvps_only boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, actor_id, type, message, link)
  select distinct u.uid, auth.uid(), 'club_calendar', p_message, '/?cal=' || p_event.id::text
  from (
    select r.user_id uid from public.calendar_rsvps r where r.event_id = p_event.id and r.status in ('going', 'maybe')
    union
    select gm.user_id from public.group_members gm where not p_rsvps_only and gm.group_id = p_event.group_id
    union
    select c.user_id from public.mission_claims c where not p_rsvps_only and c.mission_id = p_event.mission_id
      and c.status in ('claimed', 'submitted')
    union
    select m.creator_id from public.missions m where not p_rsvps_only and m.id = p_event.mission_id
  ) u
  join public.profiles p on p.id = u.uid and not p.is_banned
  where u.uid is distinct from auth.uid()
  limit 2000;
end $$;

create function public.woi_calendar_check(
  p_title text, p_description text, p_starts_at timestamptz, p_ends_at timestamptz,
  p_is_online boolean, p_city text, p_place_name text, p_repeat_rule text, p_repeat_until date
) returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_starts_at is null or p_ends_at is null then raise exception 'pick a start and end time'; end if;
  if p_ends_at < p_starts_at then raise exception 'the end time is before the start time'; end if;
  if p_ends_at > p_starts_at + interval '24 hours' then raise exception 'an entry can last up to 24 hours'; end if;
  if p_starts_at > now() + interval '400 days' then raise exception 'pick a date within the next year'; end if;
  if coalesce(p_repeat_rule, 'none') <> 'none' then
    if p_repeat_until is null then raise exception 'pick when the repeats stop'; end if;
    if p_repeat_until > (p_starts_at at time zone 'UTC')::date + 190 then raise exception 'repeats can run for up to 6 months'; end if;
    if p_repeat_until < (p_starts_at at time zone 'UTC')::date then raise exception 'the repeats stop before the first one'; end if;
  end if;
  if not coalesce(p_is_online, true) then
    if coalesce(public.woi_age_band(auth.uid()), '') <> '18+' and not public.woi_is_admin_or_moderator(auth.uid()) then
      raise exception 'in-person events are hosted by adults (18+)';
    end if;
    if public.woi_trust_score(auth.uid()) < 50 and not public.woi_is_admin_or_moderator(auth.uid()) then
      raise exception 'hosting in person needs Helper Trust (50 points). Host it online, or finish a few confirmed tasks first';
    end if;
    if nullif(trim(coalesce(p_city, '')), '') is null then raise exception 'in-person events need a city'; end if;
    if nullif(trim(coalesce(p_place_name, '')), '') is null then
      raise exception 'name a public meeting place, like a park, library or cafe';
    end if;
  end if;
end $$;

-- --- Writing -------------------------------------------------------------------------
create function public.create_calendar_event(
  p_group_id uuid, p_mission_id uuid, p_idea_id uuid,
  p_title text, p_description text, p_kind text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_all_day boolean default false, p_time_zone text default null,
  p_is_online boolean default true, p_city text default null, p_place_name text default null, p_spots integer default null,
  p_repeat_rule text default 'none', p_repeat_until date default null,
  p_address text default null, p_meeting_link text default null
) returns public.calendar_events language plpgsql security definer set search_path = public as $$
declare
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
  v_flags text[];
  v_event public.calendar_events;
  v_where text;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to add to the calendar'; end if;
  if p_group_id is null and p_mission_id is null and p_idea_id is null then
    raise exception 'pick the club, mission or idea this is for';
  end if;
  if not public.woi_can_schedule(p_group_id, p_mission_id, p_idea_id, auth.uid()) then
    raise exception 'only club leads, idea stewards and the people running a mission can add to its calendar';
  end if;
  if p_starts_at < now() - interval '1 hour' then raise exception 'pick a start time in the future'; end if;
  perform public.woi_calendar_check(p_title, p_description, p_starts_at, p_ends_at, p_is_online, p_city, p_place_name,
                                    p_repeat_rule, p_repeat_until);
  if not v_mod and (select count(*) from public.calendar_events where host_id = auth.uid()
                    and created_at > now() - interval '1 day') >= 10 then
    raise exception 'you can add up to 10 calendar entries a day';
  end if;
  if p_meeting_link is not null and trim(p_meeting_link) <> '' and not (trim(p_meeting_link) ~* '^https://[^\s/@]+\.[^\s]+$') then
    raise exception 'meeting links must start with https://';
  end if;

  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_description));

  insert into public.calendar_events (group_id, mission_id, idea_id, host_id, title, description, kind,
    starts_at, ends_at, all_day, time_zone, is_online, city, place_name, spots, repeat_rule, repeat_until, status, scan_flags)
  values (p_group_id, p_mission_id, p_idea_id, auth.uid(), trim(p_title), coalesce(trim(p_description), ''),
    coalesce(p_kind, 'meeting'), p_starts_at, p_ends_at, coalesce(p_all_day, false), nullif(trim(coalesce(p_time_zone, '')), ''),
    coalesce(p_is_online, true),
    nullif(trim(coalesce(p_city, '')), ''), nullif(trim(coalesce(p_place_name, '')), ''), p_spots,
    coalesce(p_repeat_rule, 'none'), case when coalesce(p_repeat_rule, 'none') = 'none' then null else p_repeat_until end,
    case when cardinality(v_flags) > 0 and not v_mod then 'review' else 'scheduled' end, v_flags)
  returning * into v_event;

  insert into public.calendar_event_private (event_id, address, meeting_link)
  values (v_event.id, nullif(trim(coalesce(p_address, '')), ''), nullif(trim(coalesce(p_meeting_link, '')), ''));

  -- The host is going.
  insert into public.calendar_rsvps (event_id, user_id, status) values (v_event.id, auth.uid(), 'going');

  if v_event.status = 'review' then
    perform public.woi_notify_admins('safety_calendar_review',
      'A calendar entry is waiting for review: ' || v_event.title, '/?cal=' || v_event.id::text);
  else
    v_where := coalesce((select name from public.groups where id = v_event.group_id),
                        (select title from public.missions where id = v_event.mission_id),
                        (select title from public.ideas where id = v_event.idea_id));
    perform public.woi_calendar_notify(v_event, 'New on the calendar for ' || coalesce(v_where, 'your club') || ': ' || v_event.title, false);
  end if;
  return v_event;
end $$;

create function public.update_calendar_event(
  p_event_id uuid, p_title text, p_description text, p_kind text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_all_day boolean, p_time_zone text,
  p_is_online boolean, p_city text, p_place_name text, p_spots integer,
  p_repeat_rule text, p_repeat_until date,
  p_address text default null, p_meeting_link text default null
) returns public.calendar_events language plpgsql security definer set search_path = public as $$
declare
  v_old public.calendar_events;
  v_event public.calendar_events;
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
  v_flags text[];
begin
  select * into v_old from public.calendar_events where id = p_event_id for update;
  if v_old.id is null then raise exception 'calendar entry not found'; end if;
  if v_old.host_id <> auth.uid() and not public.woi_can_schedule(v_old.group_id, v_old.mission_id, v_old.idea_id, auth.uid()) then
    raise exception 'only the host or the club''s leads can change this';
  end if;
  if v_old.status in ('cancelled', 'removed') then raise exception 'this entry was cancelled'; end if;
  perform public.woi_calendar_check(p_title, p_description, p_starts_at, p_ends_at, p_is_online, p_city, p_place_name,
                                    p_repeat_rule, p_repeat_until);
  if p_meeting_link is not null and trim(p_meeting_link) <> '' and not (trim(p_meeting_link) ~* '^https://[^\s/@]+\.[^\s]+$') then
    raise exception 'meeting links must start with https://';
  end if;
  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_description));

  update public.calendar_events set
    title = trim(p_title), description = coalesce(trim(p_description), ''), kind = coalesce(p_kind, kind),
    starts_at = p_starts_at, ends_at = p_ends_at, all_day = coalesce(p_all_day, false),
    time_zone = nullif(trim(coalesce(p_time_zone, '')), ''), is_online = coalesce(p_is_online, true),
    city = nullif(trim(coalesce(p_city, '')), ''), place_name = nullif(trim(coalesce(p_place_name, '')), ''),
    spots = p_spots, repeat_rule = coalesce(p_repeat_rule, 'none'),
    repeat_until = case when coalesce(p_repeat_rule, 'none') = 'none' then null else p_repeat_until end,
    scan_flags = v_flags,
    status = case when cardinality(v_flags) > 0 and not v_mod then 'review' else status end,
    updated_at = now()
  where id = p_event_id returning * into v_event;

  update public.calendar_event_private set address = nullif(trim(coalesce(p_address, '')), ''),
    meeting_link = nullif(trim(coalesce(p_meeting_link, '')), '')
  where event_id = p_event_id;

  if v_event.status = 'scheduled' and (v_old.starts_at <> v_event.starts_at or v_old.is_online <> v_event.is_online
      or v_old.place_name is distinct from v_event.place_name) then
    perform public.woi_calendar_notify(v_event, 'Changed: ' || v_event.title || '. Check the new time and place.', true);
  end if;
  return v_event;
end $$;

create function public.cancel_calendar_event(p_event_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_event public.calendar_events;
begin
  select * into v_event from public.calendar_events where id = p_event_id for update;
  if v_event.id is null then raise exception 'calendar entry not found'; end if;
  if v_event.host_id <> auth.uid() and not public.woi_can_schedule(v_event.group_id, v_event.mission_id, v_event.idea_id, auth.uid()) then
    raise exception 'only the host or the club''s leads can cancel this';
  end if;
  if v_event.status in ('cancelled', 'removed') then return; end if;
  update public.calendar_events set status = 'cancelled', updated_at = now() where id = p_event_id;
  if v_event.status = 'scheduled' then
    perform public.woi_calendar_notify(v_event, 'Cancelled: ' || v_event.title
      || coalesce('. ' || nullif(left(trim(p_reason), 200), ''), ''), true);
  end if;
end $$;

create function public.rsvp_calendar_event(p_event_id uuid, p_status text)
returns text language plpgsql security definer set search_path = public as $$
declare v_event public.calendar_events;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to RSVP'; end if;
  if p_status not in ('going', 'maybe', 'no') then raise exception 'unknown answer %', p_status; end if;
  select * into v_event from public.calendar_events where id = p_event_id for update;
  if v_event.id is null or not public.woi_can_see_calendar_event(p_event_id, auth.uid()) then
    raise exception 'calendar entry not found';
  end if;
  if v_event.status <> 'scheduled' then raise exception 'this entry isn''t open for RSVPs'; end if;
  if p_status in ('going', 'maybe') and not v_event.is_online and coalesce(public.woi_age_band(auth.uid()), '') <> '18+' then
    raise exception 'in-person events are for adults (18+). Look for online ones';
  end if;
  if p_status = 'going' and v_event.spots is not null
     and public.woi_calendar_going(p_event_id) >= v_event.spots
     and not exists (select 1 from public.calendar_rsvps where event_id = p_event_id and user_id = auth.uid() and status = 'going') then
    raise exception 'this one is full';
  end if;
  if v_event.host_id = auth.uid() and p_status <> 'going' then
    raise exception 'you''re hosting. Cancel the entry instead';
  end if;
  insert into public.calendar_rsvps (event_id, user_id, status) values (p_event_id, auth.uid(), p_status)
  on conflict (event_id, user_id) do update set status = excluded.status, updated_at = now();
  return p_status;
end $$;

create function public.report_calendar_event(p_event_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_reporters integer;
begin
  if auth.uid() is null then raise exception 'sign in to report'; end if;
  if not public.woi_can_see_calendar_event(p_event_id, auth.uid()) then raise exception 'calendar entry not found'; end if;
  insert into public.calendar_reports (event_id, user_id, reason) values (p_event_id, auth.uid(), left(coalesce(trim(p_reason), ''), 500))
  on conflict do nothing;
  select count(*) into v_reporters from public.calendar_reports r join public.profiles p on p.id = r.user_id
  where r.event_id = p_event_id and p.created_at < now() - interval '3 days';
  if v_reporters >= 3 then
    update public.calendar_events set status = 'review', updated_at = now() where id = p_event_id and status = 'scheduled';
    if found then
      perform public.woi_notify_admins('safety_calendar_review', 'A reported calendar entry was paused for review.', '/?cal=' || p_event_id::text);
    end if;
  end if;
end $$;

-- Moderators: approve a held entry, or remove it.
create function public.review_calendar_event(p_event_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_event public.calendar_events;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: moderators only'; end if;
  update public.calendar_events set status = case when p_approve then 'scheduled' else 'removed' end,
         scan_flags = case when p_approve then '{}' else scan_flags end, updated_at = now()
  where id = p_event_id and status in ('review', 'scheduled') returning * into v_event;
  if v_event.id is null then raise exception 'calendar entry not found'; end if;
  if p_approve then delete from public.calendar_reports where event_id = p_event_id; end if;
end $$;

-- Private details (address, meeting link) for someone who may see them.
create function public.calendar_event_details(p_event_id uuid)
returns table (address text, meeting_link text) language sql stable security definer set search_path = public as $$
  select p.address, p.meeting_link from public.calendar_event_private p
  join public.calendar_events e on e.id = p.event_id
  where p.event_id = p_event_id and auth.uid() is not null
    and (e.host_id = auth.uid()
         or public.woi_can_schedule(e.group_id, e.mission_id, e.idea_id, auth.uid())
         or exists (select 1 from public.calendar_rsvps r where r.event_id = e.id and r.user_id = auth.uid()
                    and r.status in ('going', 'maybe')));
$$;

-- --- Reading: the shared calendar --------------------------------------------------
-- p_scope: 'all' (everything public), 'mine' (what I host, RSVP'd, signed up or
-- claimed, plus my clubs), or narrowed with p_group_id / p_mission_id / p_idea_id.
-- p_sources: any of 'calendar', 'volunteer', 'mission' (null = all three).
-- Ranges are capped at 100 days and 500 rows.
create function public.calendar_feed(
  p_from timestamptz, p_to timestamptz, p_scope text default 'all',
  p_group_id uuid default null, p_mission_id uuid default null, p_idea_id uuid default null,
  p_sources text[] default null, p_event_id uuid default null
) returns table (
  item_key text, source text, source_id uuid, starts_at timestamptz, ends_at timestamptz, all_day boolean,
  title text, description text, kind text, status text,
  group_id uuid, group_name text, group_color text, mission_id uuid, mission_title text, idea_id uuid, idea_title text,
  is_online boolean, city text, place_name text, time_zone text, repeat_rule text, repeat_until date,
  host_id uuid, host_name text, going integer, spots integer, my_status text, can_manage boolean
) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_from timestamptz := coalesce(p_from, now() - interval '1 day');
  v_to timestamptz := least(coalesce(p_to, now() + interval '31 days'), coalesce(p_from, now() - interval '1 day') + interval '100 days');
  v_mine boolean := coalesce(p_scope, 'all') = 'mine';
begin
  if v_mine and v_me is null then return; end if;
  return query
  with my_groups as (
    select gm.group_id as gid from public.group_members gm where gm.user_id = v_me
  ),
  cal as (
    select e.*, occ.o as occ_start
    from public.calendar_events e
    left join public.groups g on g.id = e.group_id
    cross join lateral (
      select gs as o from generate_series(
        e.starts_at,
        case when e.repeat_rule = 'none' then e.starts_at
             else least((e.repeat_until + 1)::timestamptz, v_to) end,
        case e.repeat_rule when 'weekly' then interval '7 days' when 'biweekly' then interval '14 days'
                           when 'monthly' then interval '1 month' else interval '1 day' end) gs
    ) occ
    where (p_sources is null or 'calendar' = any(p_sources))
      and (e.status = 'scheduled' or (e.status = 'review' and (e.host_id = v_me or public.woi_is_admin_or_moderator(v_me)))
           or (p_event_id is not null and e.status = 'cancelled'))
      and (p_event_id is null or e.id = p_event_id)
      and occ.o + (e.ends_at - e.starts_at) >= v_from and occ.o < v_to
      and (g.id is null or g.is_public or g.id in (select mg.gid from my_groups mg) or public.woi_is_admin_or_moderator(v_me))
      and (p_group_id is null or e.group_id = p_group_id)
      and (p_mission_id is null or e.mission_id = p_mission_id)
      and (p_idea_id is null or e.idea_id = p_idea_id)
      and (not v_mine or e.host_id = v_me or e.group_id in (select mg.gid from my_groups mg)
           or exists (select 1 from public.calendar_rsvps r where r.event_id = e.id and r.user_id = v_me and r.status in ('going', 'maybe'))
           or exists (select 1 from public.mission_claims c where c.mission_id = e.mission_id and c.user_id = v_me
                      and c.status in ('claimed', 'submitted')))
  )
  select 'cal:' || c.id::text || ':' || to_char(c.occ_start at time zone 'UTC', 'YYYYMMDD"T"HH24MI'),
         'calendar'::text, c.id, c.occ_start, c.occ_start + (c.ends_at - c.starts_at), c.all_day,
         c.title, c.description, c.kind, c.status,
         c.group_id, g.name, g.color, c.mission_id, m.title, c.idea_id, i.title,
         c.is_online, c.city, c.place_name, c.time_zone, c.repeat_rule, c.repeat_until,
         c.host_id, p.display_name, public.woi_calendar_going(c.id), c.spots,
         (select r.status from public.calendar_rsvps r where r.event_id = c.id and r.user_id = v_me),
         (v_me is not null and (c.host_id = v_me or public.woi_can_schedule(c.group_id, c.mission_id, c.idea_id, v_me)))
  from cal c
  join public.profiles p on p.id = c.host_id and not p.is_banned
  left join public.groups g on g.id = c.group_id
  left join public.missions m on m.id = c.mission_id
  left join public.ideas i on i.id = c.idea_id

  union all
  -- Volunteer days.
  select 'vol:' || e.id::text, 'volunteer'::text, e.id, e.starts_at, e.ends_at, false,
         e.title, e.description, e.kind, e.status,
         e.group_id, g.name, g.color, (select m2.id from public.missions m2 where m2.event_id = e.id limit 1),
         (select m2.title from public.missions m2 where m2.event_id = e.id limit 1), e.idea_id, i.title,
         e.is_online, e.city, e.place_name, null::text, 'none'::text, null::date,
         e.organizer_id, p.display_name, public.woi_event_going(e.id), e.spots,
         (select s.status from public.event_signups s where s.event_id = e.id and s.user_id = v_me),
         (v_me is not null and (e.organizer_id = v_me or public.woi_can_host(e.idea_id, e.group_id, v_me)))
  from public.volunteer_events e
  join public.profiles p on p.id = e.organizer_id and not p.is_banned
  left join public.groups g on g.id = e.group_id
  left join public.ideas i on i.id = e.idea_id
  where (p_sources is null or 'volunteer' = any(p_sources))
    and e.status <> 'cancelled'
    and (p_event_id is null or e.id = p_event_id)
    and e.ends_at >= v_from and e.starts_at < v_to
    and (g.id is null or g.is_public or g.id in (select mg.gid from my_groups mg) or public.woi_is_admin_or_moderator(v_me))
    and (p_group_id is null or e.group_id = p_group_id)
    and (p_idea_id is null or e.idea_id = p_idea_id)
    and (p_mission_id is null or exists (select 1 from public.missions m3 where m3.id = p_mission_id and m3.event_id = e.id))
    and (not v_mine or e.organizer_id = v_me or e.group_id in (select mg.gid from my_groups mg)
         or exists (select 1 from public.event_signups s where s.event_id = e.id and s.user_id = v_me
                    and s.status in ('going', 'waitlist', 'attended')))

  union all
  -- Mission deadlines, on the day an open mission closes.
  select 'mis:' || m.id::text, 'mission'::text, m.id, m.deadline, m.deadline, true,
         m.title, m.description, m.kind, m.status,
         m.group_id, g.name, g.color, m.id, m.title, m.idea_id, i.title,
         m.is_remote, m.city, m.place_name, null::text, 'none'::text, null::date,
         m.creator_id, p.display_name, public.woi_mission_taken(m.id), m.slots,
         (select c.status from public.mission_claims c where c.mission_id = m.id and c.user_id = v_me),
         (v_me is not null and public.woi_can_manage_mission(m.id, v_me))
  from public.missions m
  join public.profiles p on p.id = m.creator_id and not p.is_banned
  left join public.groups g on g.id = m.group_id
  left join public.ideas i on i.id = m.idea_id
  where (p_sources is null or 'mission' = any(p_sources))
    and m.status in ('open', 'full')
    and p_event_id is null
    and m.deadline >= v_from and m.deadline < v_to
    and (g.id is null or g.is_public or g.id in (select mg.gid from my_groups mg) or public.woi_is_admin_or_moderator(v_me))
    and (p_group_id is null or m.group_id = p_group_id)
    and (p_mission_id is null or m.id = p_mission_id)
    and (p_idea_id is null or m.idea_id = p_idea_id)
    and (not v_mine or m.creator_id = v_me or m.group_id in (select mg.gid from my_groups mg)
         or exists (select 1 from public.mission_claims c where c.mission_id = m.id and c.user_id = v_me
                    and c.status in ('claimed', 'submitted')))
  order by 4, 7
  limit 500;
end $$;

-- Where I can add entries: clubs I lead, missions I run, ideas I steward.
create function public.list_schedulable_spaces()
returns table (kind text, id uuid, title text, city text)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'club'::text, g.id, g.name, null::text from public.groups g
    join public.group_members gm on gm.group_id = g.id and gm.user_id = auth.uid() and gm.role in ('leader', 'co_lead', 'moderator')
    union all
    select 'mission'::text, m.id, m.title, m.city from public.missions m
    where auth.uid() is not null and m.status in ('open', 'full', 'review') and public.woi_can_manage_mission(m.id, auth.uid())
      and (m.creator_id = auth.uid() or m.group_id is not null or m.idea_id is not null)
    union all
    select 'idea'::text, i.id, i.title, i.city from public.ideas i
    where auth.uid() is not null and (i.author_id = auth.uid() or exists (
      select 1 from public.commitments c where c.space_type = 'idea' and c.space_id = i.id
        and c.user_id = auth.uid() and c.level = 'steward'))
  ) s order by 1, 3
  limit 300;
$$;

-- What the browser may call.
revoke execute on function public.woi_calendar_notify(public.calendar_events, text, boolean) from public, anon, authenticated;
revoke execute on function public.woi_calendar_check(text, text, timestamptz, timestamptz, boolean, text, text, text, date) from public, anon, authenticated;
grant execute on function public.calendar_feed(timestamptz, timestamptz, text, uuid, uuid, uuid, text[], uuid) to anon, authenticated;
grant execute on function public.calendar_event_details(uuid) to authenticated;
revoke execute on function public.list_schedulable_spaces() from anon;
revoke execute on function public.create_calendar_event(uuid, uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, boolean, text, text, integer, text, date, text, text) from anon;
revoke execute on function public.update_calendar_event(uuid, text, text, text, timestamptz, timestamptz, boolean, text, boolean, text, text, integer, text, date, text, text) from anon;
revoke execute on function public.cancel_calendar_event(uuid, text) from anon;
revoke execute on function public.rsvp_calendar_event(uuid, text) from anon;
revoke execute on function public.report_calendar_event(uuid, text) from anon;
revoke execute on function public.review_calendar_event(uuid, boolean) from anon;

-- Feature switch: hidden until its wave (src/features.jsx). Opens with Founding members.
insert into public.feature_flags (key, label, description, state, sort) values
  ('events_calendar', 'Events calendar', 'One calendar for club meetings, volunteer days and mission deadlines.', 'off', 36)
on conflict (key) do nothing;
insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m1', 'events_calendar', 'on', '')
on conflict do nothing;
