-- =============================================================================
-- World of Ideas: volunteer events, sign-ups and check-in
-- =============================================================================
-- An event belongs to an idea or a club. People sign up for a spot (or the
-- waitlist), the organizer checks them in afterwards, and checked-in hours pay
-- impact points (10 an hour, up to 8 hours). The organizer earns 20 when at
-- least 3 people were checked in.
--
-- Safety rules, enforced here rather than in the app:
--   * Hosting needs stewardship of the idea (or leading the club). Hosting an
--     in-person event also needs Helper Trust (50 points) and an 18+ age band.
--   * In-person events are for adults (18+). Online events are open to 13+.
--   * The exact address or meeting link lives in volunteer_event_private and is
--     readable only by the organizer, people with a spot, and moderators. The
--     public listing shows a place name and city ("Hermann Park, Houston").
--   * Every write goes through the functions below.
-- =============================================================================

create table public.volunteer_events (
  id            uuid primary key default gen_random_uuid(),
  idea_id       uuid references public.ideas(id) on delete cascade,
  group_id      uuid references public.groups(id) on delete cascade,
  organizer_id  uuid not null references public.profiles(id) on delete cascade,
  title         text not null check (length(title) between 3 and 120),
  description   text not null default '' check (length(description) <= 4000),
  kind          text not null default 'other'
                check (kind in ('cleanup', 'planting', 'food', 'repair', 'build', 'teach', 'care', 'outreach', 'other')),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  is_online     boolean not null default false,
  city          text check (city is null or length(city) <= 80),
  place_name    text check (place_name is null or length(place_name) <= 120),
  spots         integer not null default 20 check (spots between 1 and 500),
  bring         text not null default '' check (length(bring) <= 1000),
  safety_notes  text not null default '' check (length(safety_notes) <= 1000),
  status        text not null default 'scheduled' check (status in ('scheduled', 'cancelled', 'completed')),
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (idea_id is not null or group_id is not null),
  check (ends_at > starts_at and ends_at <= starts_at + interval '12 hours'),
  check (is_online or city is not null)
);
create index idx_volunteer_events_upcoming on public.volunteer_events (starts_at) where status = 'scheduled';
create index idx_volunteer_events_idea on public.volunteer_events (idea_id, starts_at);
create index idx_volunteer_events_group on public.volunteer_events (group_id, starts_at);
create index idx_volunteer_events_organizer on public.volunteer_events (organizer_id, starts_at desc);

create table public.volunteer_event_private (
  event_id     uuid primary key references public.volunteer_events(id) on delete cascade,
  address      text check (address is null or length(address) <= 300),
  meeting_link text check (meeting_link is null or meeting_link ~* '^https://'),
  contact_note text check (contact_note is null or length(contact_note) <= 300)
);

create table public.event_signups (
  event_id      uuid not null references public.volunteer_events(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'going' check (status in ('going', 'waitlist', 'cancelled', 'attended', 'no_show')),
  hours         numeric(4, 1) check (hours is null or hours between 0.5 and 8),
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index idx_event_signups_user on public.event_signups (user_id, created_at desc);

-- --- Helpers ------------------------------------------------------------------------
create function public.woi_can_host(p_idea_id uuid, p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    (p_idea_id is not null and public.woi_can_edit_plan(p_idea_id, p_user_id))
    or (p_group_id is not null and exists (
          select 1 from public.group_members gm
          where gm.group_id = p_group_id and gm.user_id = p_user_id and gm.role in ('leader', 'co_lead', 'moderator')))
    or public.woi_is_admin_or_moderator(p_user_id)
  );
$$;

create function public.woi_event_is_mine(p_event_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.volunteer_events e where e.id = p_event_id and e.organizer_id = p_user_id)
      or exists (select 1 from public.event_signups s where s.event_id = p_event_id and s.user_id = p_user_id
                 and s.status in ('going', 'attended'))
      or public.woi_is_admin_or_moderator(p_user_id);
$$;

create function public.woi_event_going(p_event_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.event_signups where event_id = p_event_id and status in ('going', 'attended');
$$;

-- --- Hosting -------------------------------------------------------------------------
create function public.create_event(
  p_idea_id uuid, p_group_id uuid, p_title text, p_description text, p_kind text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_is_online boolean, p_city text, p_place_name text,
  p_spots integer, p_bring text, p_safety_notes text,
  p_address text default null, p_meeting_link text default null, p_contact_note text default null
) returns public.volunteer_events language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_event public.volunteer_events;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null or not public.woi_can_post() then raise exception 'sign in to host an event'; end if;
  if not public.woi_can_host(p_idea_id, p_group_id, auth.uid()) then
    raise exception 'only the stewards of an idea or the leaders of a club can host its events';
  end if;
  if p_starts_at < now() then raise exception 'pick a start time in the future'; end if;
  if (select count(*) from public.volunteer_events where organizer_id = auth.uid()
      and created_at > now() - interval '1 day') >= 5 then
    raise exception 'you can create up to 5 events a day';
  end if;
  if not coalesce(p_is_online, false) then
    if coalesce(public.woi_age_band(auth.uid()), '') <> '18+' then raise exception 'in-person events are hosted by adults (18+)'; end if;
    if public.woi_trust_score(auth.uid()) < 50 and not public.woi_is_admin_or_moderator(auth.uid()) then
      raise exception 'hosting an in-person event needs Helper Trust (50 points). Finish a few confirmed tasks first, or host it online';
    end if;
    if nullif(trim(coalesce(p_city, '')), '') is null then raise exception 'in-person events need a city'; end if;
    if nullif(trim(coalesce(p_place_name, '')), '') is null then
      raise exception 'name a public meeting place, like a park or library';
    end if;
  end if;

  insert into public.volunteer_events (idea_id, group_id, organizer_id, title, description, kind, starts_at, ends_at,
    is_online, city, place_name, spots, bring, safety_notes)
  values (p_idea_id, p_group_id, auth.uid(), trim(p_title), coalesce(trim(p_description), ''), coalesce(p_kind, 'other'),
    p_starts_at, p_ends_at, coalesce(p_is_online, false), nullif(trim(coalesce(p_city, '')), ''),
    nullif(trim(coalesce(p_place_name, '')), ''), coalesce(p_spots, 20), coalesce(trim(p_bring), ''),
    coalesce(trim(p_safety_notes), ''))
  returning * into v_event;

  insert into public.volunteer_event_private (event_id, address, meeting_link, contact_note)
  values (v_event.id, nullif(trim(coalesce(p_address, '')), ''), nullif(trim(coalesce(p_meeting_link, '')), ''),
          nullif(trim(coalesce(p_contact_note, '')), ''));

  -- The organizer is on the list from the start.
  insert into public.event_signups (event_id, user_id, status) values (v_event.id, auth.uid(), 'going');
  return v_event;
end $$;

create function public.update_event(
  p_event_id uuid, p_title text, p_description text, p_starts_at timestamptz, p_ends_at timestamptz,
  p_place_name text, p_spots integer, p_bring text, p_safety_notes text,
  p_address text default null, p_meeting_link text default null, p_contact_note text default null
) returns public.volunteer_events language plpgsql security definer set search_path = public as $$
declare v_event public.volunteer_events; v_old public.volunteer_events;
begin
  select * into v_old from public.volunteer_events where id = p_event_id for update;
  if v_old.id is null then raise exception 'event not found'; end if;
  if v_old.organizer_id <> auth.uid() and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'only the organizer can edit this event';
  end if;
  if v_old.status <> 'scheduled' then raise exception 'this event is %', v_old.status; end if;
  if not v_old.is_online and nullif(trim(coalesce(p_place_name, '')), '') is null then
    raise exception 'name a public meeting place';
  end if;
  update public.volunteer_events set
    title = trim(p_title), description = coalesce(trim(p_description), ''),
    starts_at = p_starts_at, ends_at = p_ends_at,
    place_name = case when is_online then nullif(trim(coalesce(p_place_name, '')), '') else trim(p_place_name) end,
    spots = greatest(coalesce(p_spots, spots), 1), bring = coalesce(trim(p_bring), ''),
    safety_notes = coalesce(trim(p_safety_notes), ''), updated_at = now()
  where id = p_event_id returning * into v_event;
  update public.volunteer_event_private set
    address = nullif(trim(coalesce(p_address, '')), ''), meeting_link = nullif(trim(coalesce(p_meeting_link, '')), ''),
    contact_note = nullif(trim(coalesce(p_contact_note, '')), '')
  where event_id = p_event_id;
  if v_old.starts_at <> v_event.starts_at or v_old.place_name is distinct from v_event.place_name then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select s.user_id, auth.uid(), 'event_changed', 'Event details changed: "' || v_event.title || '". Check the new time and place.', '/?event=' || v_event.id
    from public.event_signups s where s.event_id = p_event_id and s.status in ('going', 'waitlist') and s.user_id <> auth.uid();
  end if;
  return v_event;
end $$;

create function public.cancel_event(p_event_id uuid, p_reason text default null)
returns public.volunteer_events language plpgsql security definer set search_path = public as $$
declare v_event public.volunteer_events;
begin
  select * into v_event from public.volunteer_events where id = p_event_id for update;
  if v_event.id is null then raise exception 'event not found'; end if;
  if v_event.organizer_id <> auth.uid() and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'only the organizer can cancel this event';
  end if;
  if v_event.status <> 'scheduled' then raise exception 'this event is already %', v_event.status; end if;
  update public.volunteer_events set status = 'cancelled', updated_at = now() where id = p_event_id returning * into v_event;
  insert into public.notifications (user_id, actor_id, type, message, link)
  select s.user_id, auth.uid(), 'event_cancelled',
         'Cancelled: "' || v_event.title || '"' || coalesce('. ' || nullif(trim(p_reason), ''), ''), '/?event=' || v_event.id
  from public.event_signups s where s.event_id = p_event_id and s.status in ('going', 'waitlist') and s.user_id <> auth.uid();
  return v_event;
end $$;

-- --- Signing up ------------------------------------------------------------------------
create function public.sign_up_event(p_event_id uuid)
returns public.event_signups language plpgsql security definer set search_path = public as $$
declare
  v_event public.volunteer_events;
  v_row public.event_signups;
  v_age text;
  v_status text;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to sign up'; end if;
  select * into v_event from public.volunteer_events where id = p_event_id for update;
  if v_event.id is null then raise exception 'event not found'; end if;
  if v_event.status <> 'scheduled' or v_event.ends_at < now() then raise exception 'sign-up for this event has closed'; end if;
  if public.woi_is_blocked(v_event.organizer_id, auth.uid()) or public.woi_is_blocked(auth.uid(), v_event.organizer_id) then raise exception 'you can''t join this event'; end if;
  v_age := public.woi_age_band(auth.uid());
  if not v_event.is_online then
    if v_age is null then raise exception 'confirm your age to sign up for in-person events'; end if;
    if v_age <> '18+' then raise exception 'in-person events are for adults (18+). Try an online one'; end if;
  end if;

  select * into v_row from public.event_signups where event_id = p_event_id and user_id = auth.uid();
  if v_row.status in ('going', 'waitlist', 'attended') then return v_row; end if;
  v_status := case when public.woi_event_going(p_event_id) < v_event.spots then 'going' else 'waitlist' end;

  insert into public.event_signups (event_id, user_id, status) values (p_event_id, auth.uid(), v_status)
  on conflict (event_id, user_id) do update set status = excluded.status, updated_at = now()
  returning * into v_row;

  if v_event.idea_id is not null then
    perform public.woi_upsert_commitment(auth.uid(), 'idea', v_event.idea_id, 'support', null);
  end if;
  if v_status = 'going' then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_event.organizer_id, auth.uid(), 'event_signup', 'signed up for "' || v_event.title || '"', '/?event=' || v_event.id);
  end if;
  return v_row;
end $$;

create function public.cancel_signup(p_event_id uuid)
returns public.event_signups language plpgsql security definer set search_path = public as $$
declare
  v_event public.volunteer_events;
  v_row public.event_signups;
  v_next uuid;
begin
  select * into v_event from public.volunteer_events where id = p_event_id for update;
  if v_event.id is null then raise exception 'event not found'; end if;
  if v_event.organizer_id = auth.uid() then raise exception 'organizers cancel the event instead'; end if;
  update public.event_signups set status = 'cancelled', updated_at = now()
  where event_id = p_event_id and user_id = auth.uid() and status in ('going', 'waitlist')
  returning * into v_row;
  if v_row.user_id is null then raise exception 'you are not signed up'; end if;

  -- Hand the spot to the first person waiting.
  if v_event.status = 'scheduled' and public.woi_event_going(p_event_id) < v_event.spots then
    select user_id into v_next from public.event_signups
    where event_id = p_event_id and status = 'waitlist' order by created_at limit 1 for update;
    if v_next is not null then
      update public.event_signups set status = 'going', updated_at = now() where event_id = p_event_id and user_id = v_next;
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (v_next, v_event.organizer_id, 'event_spot', 'A spot opened up. You''re going to "' || v_event.title || '"', '/?event=' || v_event.id);
    end if;
  end if;
  return v_row;
end $$;

-- --- After the event -----------------------------------------------------------------------
-- The organizer checks people in once the event has started, up to 14 days
-- after it ends. Hours default to the event's length.
create function public.check_in_volunteer(p_event_id uuid, p_user_id uuid, p_hours numeric default null)
returns public.event_signups language plpgsql security definer set search_path = public as $$
declare
  v_event public.volunteer_events;
  v_row public.event_signups;
  v_hours numeric;
begin
  select * into v_event from public.volunteer_events where id = p_event_id;
  if v_event.id is null then raise exception 'event not found'; end if;
  if v_event.organizer_id <> auth.uid() then raise exception 'only the organizer can check people in'; end if;
  if p_user_id = auth.uid() then raise exception 'organizers are credited when the event is completed'; end if;
  if v_event.status = 'cancelled' then raise exception 'this event was cancelled'; end if;
  if now() < v_event.starts_at - interval '1 hour' then raise exception 'check-in opens when the event starts'; end if;
  if now() > v_event.ends_at + interval '14 days' then raise exception 'check-in closed 14 days after the event'; end if;

  v_hours := least(8, greatest(0.5, round(coalesce(p_hours,
               extract(epoch from (v_event.ends_at - v_event.starts_at)) / 3600.0)::numeric * 2) / 2));
  update public.event_signups set status = 'attended', hours = v_hours, checked_in_at = now(),
         checked_in_by = auth.uid(), updated_at = now()
  where event_id = p_event_id and user_id = p_user_id and status in ('going', 'attended', 'no_show', 'waitlist')
  returning * into v_row;
  if v_row.user_id is null then raise exception 'they did not sign up for this event'; end if;

  perform public.woi_award_impact(p_user_id, 'volunteer_hours', (v_hours * 10)::integer, 'event', p_event_id,
    auth.uid(), v_event.idea_id, v_event.group_id, case when v_event.is_online then null else v_event.city end,
    v_event.title);
  return v_row;
end $$;

create function public.mark_no_show(p_event_id uuid, p_user_id uuid)
returns public.event_signups language plpgsql security definer set search_path = public as $$
declare v_row public.event_signups;
begin
  if not exists (select 1 from public.volunteer_events where id = p_event_id and organizer_id = auth.uid()) then
    raise exception 'only the organizer can do that';
  end if;
  if exists (select 1 from public.impact_events where user_id = p_user_id and kind = 'volunteer_hours'
             and source_type = 'event' and source_id = p_event_id and reversed_at is null) then
    raise exception 'they were already checked in';
  end if;
  update public.event_signups set status = 'no_show', updated_at = now()
  where event_id = p_event_id and user_id = p_user_id and status in ('going', 'waitlist')
  returning * into v_row;
  if v_row.user_id is null then raise exception 'they are not on the list'; end if;
  return v_row;
end $$;

create function public.complete_event(p_event_id uuid)
returns public.volunteer_events language plpgsql security definer set search_path = public as $$
declare v_event public.volunteer_events; v_attended integer;
begin
  select * into v_event from public.volunteer_events where id = p_event_id for update;
  if v_event.id is null then raise exception 'event not found'; end if;
  if v_event.organizer_id <> auth.uid() then raise exception 'only the organizer can complete the event'; end if;
  if v_event.status <> 'scheduled' then raise exception 'this event is already %', v_event.status; end if;
  if now() < v_event.ends_at - interval '30 minutes' then raise exception 'you can complete it once it has ended'; end if;
  update public.volunteer_events set status = 'completed', updated_at = now() where id = p_event_id returning * into v_event;
  update public.event_signups set status = 'attended', hours = coalesce(hours,
           least(8, greatest(0.5, round(extract(epoch from (v_event.ends_at - v_event.starts_at)) / 1800.0) / 2))),
         checked_in_at = coalesce(checked_in_at, now()), checked_in_by = auth.uid(), updated_at = now()
  where event_id = p_event_id and user_id = auth.uid();
  select count(*) into v_attended from public.event_signups
  where event_id = p_event_id and status = 'attended' and user_id <> auth.uid();
  if v_attended >= 3 then
    perform public.woi_award_impact(auth.uid(), 'event_organized', 20, 'event', p_event_id, null,
      v_event.idea_id, v_event.group_id, case when v_event.is_online then null else v_event.city end, v_event.title);
  end if;
  return v_event;
end $$;

-- --- Reading -------------------------------------------------------------------------------
-- Upcoming (or recent) events with counts and the caller's own status. Pass p_event_id
-- to read one event whatever its scope (for links from notifications).
create function public.list_events(
  p_scope text default 'upcoming', p_city text default null, p_online boolean default null,
  p_idea_id uuid default null, p_group_id uuid default null, p_limit integer default 50,
  p_event_id uuid default null
) returns table (
  id uuid, idea_id uuid, idea_title text, group_id uuid, group_name text,
  organizer_id uuid, organizer_name text, organizer_avatar text, organizer_trust integer,
  title text, description text, kind text, starts_at timestamptz, ends_at timestamptz,
  is_online boolean, city text, place_name text, spots integer, going integer, waitlist integer,
  bring text, safety_notes text, status text, my_status text
) language sql stable security definer set search_path = public as $$
  select e.id, e.idea_id, i.title, e.group_id, g.name,
         e.organizer_id, p.display_name, p.avatar_url, public.woi_trust_score(e.organizer_id),
         e.title, e.description, e.kind, e.starts_at, e.ends_at,
         e.is_online, e.city, e.place_name, e.spots,
         public.woi_event_going(e.id),
         (select count(*)::integer from public.event_signups s where s.event_id = e.id and s.status = 'waitlist'),
         e.bring, e.safety_notes, e.status,
         (select s.status from public.event_signups s where s.event_id = e.id and s.user_id = auth.uid())
  from public.volunteer_events e
  join public.profiles p on p.id = e.organizer_id and not p.is_banned
  left join public.ideas i on i.id = e.idea_id
  left join public.groups g on g.id = e.group_id
  where (p_idea_id is null or e.idea_id = p_idea_id)
    and (p_group_id is null or e.group_id = p_group_id)
    and (p_online is null or e.is_online = p_online)
    and (p_city is null or e.city ilike '%' || p_city || '%')
    and (p_event_id is null or e.id = p_event_id)
    and (p_event_id is not null or case p_scope
          when 'upcoming' then e.status = 'scheduled' and e.ends_at > now()
          when 'mine' then e.organizer_id = auth.uid()
                           or exists (select 1 from public.event_signups s where s.event_id = e.id and s.user_id = auth.uid()
                                      and s.status in ('going', 'waitlist', 'attended'))
          when 'past' then e.ends_at <= now() or e.status = 'completed'
          else true end)
    and (g.id is null or g.is_public or exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = auth.uid()))
  -- Soonest first; finished events after them, most recent first.
  order by (e.ends_at <= now()) asc, case when e.ends_at <= now() then null else e.starts_at end asc nulls last, e.starts_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

-- The address or link, only for the organizer, people with a spot, and moderators.
create function public.get_event_private(p_event_id uuid)
returns public.volunteer_event_private language sql stable security definer set search_path = public as $$
  select v.* from public.volunteer_event_private v
  where v.event_id = p_event_id and public.woi_event_is_mine(p_event_id, auth.uid());
$$;

-- The organizer's roster.
create function public.get_event_roster(p_event_id uuid)
returns table (user_id uuid, display_name text, avatar_url text, status text, hours numeric,
               checked_in_at timestamptz, signed_up_at timestamptz, trust integer)
language sql stable security definer set search_path = public as $$
  select s.user_id, p.display_name, p.avatar_url, s.status, s.hours, s.checked_in_at, s.created_at,
         public.woi_trust_score(s.user_id)
  from public.event_signups s join public.profiles p on p.id = s.user_id
  join public.volunteer_events e on e.id = s.event_id
  where s.event_id = p_event_id
    and (e.organizer_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()))
  order by case s.status when 'going' then 0 when 'attended' then 1 when 'waitlist' then 2 else 3 end, s.created_at;
$$;

-- Ideas and clubs the caller can host events for (author or steward of an idea, leader of a club).
create function public.list_hostable_spaces()
returns table (kind text, id uuid, title text, city text)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'idea'::text, i.id, i.title, i.city from public.ideas i
    where auth.uid() is not null and (i.author_id = auth.uid() or exists (
      select 1 from public.commitments c where c.space_type = 'idea' and c.space_id = i.id
        and c.user_id = auth.uid() and c.level = 'steward'))
    union all
    select 'club'::text, g.id, g.name, null::text from public.groups g
    join public.group_members gm on gm.group_id = g.id and gm.user_id = auth.uid() and gm.role in ('leader', 'co_lead', 'moderator')
  ) s order by 1 desc, 3
  limit 200;
$$;

-- --- Security --------------------------------------------------------------------------------
alter table public.volunteer_events enable row level security;
alter table public.volunteer_event_private enable row level security;
alter table public.event_signups enable row level security;
create policy volunteer_events_select on public.volunteer_events for select using (true);
create policy volunteer_event_private_select on public.volunteer_event_private for select
  using (public.woi_event_is_mine(event_id, auth.uid()));
-- People can see their own sign-ups; the organizer sees the roster through get_event_roster.
create policy event_signups_select on public.event_signups for select
  using (user_id = auth.uid() or exists (select 1 from public.volunteer_events e where e.id = event_id and e.organizer_id = auth.uid()));

revoke all on public.volunteer_events, public.volunteer_event_private, public.event_signups from anon, authenticated;
grant select on public.volunteer_events to anon, authenticated;
grant select on public.volunteer_event_private, public.event_signups to authenticated;
grant all on public.volunteer_events, public.volunteer_event_private, public.event_signups to service_role;

revoke execute on function
  public.woi_can_host(uuid, uuid, uuid), public.woi_event_is_mine(uuid, uuid), public.woi_event_going(uuid),
  public.create_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, integer, text, text, text, text, text),
  public.update_event(uuid, text, text, timestamptz, timestamptz, text, integer, text, text, text, text, text),
  public.cancel_event(uuid, text), public.sign_up_event(uuid), public.cancel_signup(uuid),
  public.check_in_volunteer(uuid, uuid, numeric), public.mark_no_show(uuid, uuid), public.complete_event(uuid),
  public.list_events(text, text, boolean, uuid, uuid, integer, uuid), public.get_event_private(uuid), public.get_event_roster(uuid),
  public.list_hostable_spaces()
  from public, anon, authenticated;

grant execute on function
  public.woi_can_host(uuid, uuid, uuid), public.woi_event_going(uuid),
  public.list_events(text, text, boolean, uuid, uuid, integer, uuid)
  to anon, authenticated;
grant execute on function
  public.woi_event_is_mine(uuid, uuid),
  public.create_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, integer, text, text, text, text, text),
  public.update_event(uuid, text, text, timestamptz, timestamptz, text, integer, text, text, text, text, text),
  public.cancel_event(uuid, text), public.sign_up_event(uuid), public.cancel_signup(uuid),
  public.check_in_volunteer(uuid, uuid, numeric), public.mark_no_show(uuid, uuid), public.complete_event(uuid),
  public.get_event_private(uuid), public.get_event_roster(uuid), public.list_hostable_spaces()
  to authenticated;
