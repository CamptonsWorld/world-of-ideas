-- =============================================================================
-- World of Ideas: ready-made club pages and a checked first event
-- =============================================================================
-- Groups that already exist (a church, a co-op, a run club, a cleanup crew) can
-- set up their page in a couple of minutes at /?start=<kind>. The page itself is
-- an ordinary local club made by the ordinary insert, so every club rule
-- (names, impersonation, daily limits) already applies.
--
-- What was missing is the first event. create_event() turns away anyone with
-- less than Helper Trust (50), so a run club that has met every Saturday for ten
-- years could not post its own Saturday. Here the rule stays and a person
-- decides, the same way first in-person missions already work:
--
--   host_event()          posts the event right away when create_event() would,
--                         and otherwise saves it as an event check.
--   review_event_check()  staff say yes (the event opens, hosted by the person
--                         who sent it) or no, with a reason they can act on.
--   withdraw_event_check() the sender takes it back.
--
-- Safety, enforced here rather than in the app:
--   * Still adults only (18+), still a city and a public place, and still only
--     stewards of the idea or leaders of the club. All of it is checked when
--     it's sent and again when it's approved.
--   * A waiting event is not an event yet. It lives in its own table, which only
--     the sender and staff can read, so it can't leak into the calendar, search,
--     the globe or alerts, and nobody can sign up for it.
--   * The scam scan's flags are shown to staff. Machines flag, people decide.
--   * 3 waiting at a time, and approved events still count toward 5 a day.
--   * A yes gives no Helper Trust and no points. Those come from confirmed work.
-- =============================================================================

insert into public.feature_flags (key, label, description, state, sort) values
  ('ready_made_clubs', 'Ready-made club pages', 'Existing groups (churches, co-ops, run clubs, cleanup crews) set up a club page and a first event in one short form. A person checks a new host''s first in-person events.', 'on', 36)
on conflict (key) do nothing;

create table public.event_checks (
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
  city          text not null check (length(city) between 2 and 80),
  place_name    text not null check (length(place_name) between 2 and 120),
  spots         integer not null default 20 check (spots between 1 and 500),
  bring         text not null default '' check (length(bring) <= 1000),
  safety_notes  text not null default '' check (length(safety_notes) <= 1000),
  address       text check (length(address) <= 300),
  contact_note  text check (length(contact_note) <= 300),
  scan_flags    text[] not null default '{}',
  status        text not null default 'waiting' check (status in ('waiting', 'approved', 'declined', 'withdrawn')),
  note          text check (length(note) <= 500),
  reviewed_by   uuid references public.profiles(id) on delete set null,
  reviewed_at   timestamptz,
  event_id      uuid references public.volunteer_events(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (idea_id is not null or group_id is not null),
  check (ends_at > starts_at and ends_at <= starts_at + interval '12 hours')
);
create index idx_event_checks_waiting on public.event_checks (created_at) where status = 'waiting';
create index idx_event_checks_organizer on public.event_checks (organizer_id, created_at desc);
create index idx_event_checks_group on public.event_checks (group_id) where group_id is not null;

alter table public.event_checks enable row level security;
create policy event_checks_read on public.event_checks for select to authenticated using (
  organizer_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke all on public.event_checks from anon, authenticated;
grant select on public.event_checks to authenticated;

-- Hosting: straight away, or through a check. Returns {event_id} or {check_id}.
create function public.host_event(
  p_idea_id uuid, p_group_id uuid, p_title text, p_description text, p_kind text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_is_online boolean, p_city text, p_place_name text,
  p_spots integer, p_bring text, p_safety_notes text,
  p_address text default null, p_meeting_link text default null, p_contact_note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_event public.volunteer_events;
  v_check uuid;
begin
  if coalesce(p_is_online, false) or public.woi_is_admin_or_moderator(v_uid) or public.woi_trust_score(v_uid) >= 50 then
    v_event := public.create_event(p_idea_id, p_group_id, p_title, p_description, p_kind, p_starts_at, p_ends_at,
      p_is_online, p_city, p_place_name, p_spots, p_bring, p_safety_notes, p_address, p_meeting_link, p_contact_note);
    return jsonb_build_object('event_id', v_event.id);
  end if;

  if v_uid is null or not public.woi_can_post() then raise exception 'sign in to host an event'; end if;
  if not public.woi_can_host(p_idea_id, p_group_id, v_uid) then
    raise exception 'only the stewards of an idea or the leaders of a club can host its events';
  end if;
  if coalesce(public.woi_age_band(v_uid), '') <> '18+' then raise exception 'in-person events are hosted by adults (18+)'; end if;
  if p_starts_at is null or p_starts_at < now() then raise exception 'pick a start time in the future'; end if;
  if nullif(trim(coalesce(p_city, '')), '') is null then raise exception 'in-person events need a city'; end if;
  if nullif(trim(coalesce(p_place_name, '')), '') is null then
    raise exception 'name a public meeting place, like a park or library';
  end if;
  -- One at a time per person, so two quick presses can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtext('event_check:' || v_uid::text));
  if (select count(*) from public.event_checks where organizer_id = v_uid and status = 'waiting' and starts_at > now()) >= 3 then
    raise exception 'you have 3 events waiting for a check. You can add more once they''re looked at';
  end if;

  insert into public.event_checks (idea_id, group_id, organizer_id, title, description, kind, starts_at, ends_at,
    city, place_name, spots, bring, safety_notes, address, contact_note, scan_flags)
  values (p_idea_id, p_group_id, v_uid, trim(p_title), coalesce(trim(p_description), ''), coalesce(p_kind, 'other'),
    p_starts_at, p_ends_at, trim(p_city), trim(p_place_name), coalesce(p_spots, 20), coalesce(trim(p_bring), ''),
    coalesce(trim(p_safety_notes), ''), nullif(trim(coalesce(p_address, '')), ''), nullif(trim(coalesce(p_contact_note, '')), ''),
    public.woi_role_scan(concat_ws(' ', p_title, p_description, p_place_name, p_bring, p_safety_notes, p_address, p_contact_note)))
  returning id into v_check;

  insert into public.notifications (user_id, actor_id, type, message, link)
  select p.id, v_uid, 'event_check', 'asked to host "' || trim(p_title) || '". Their first in-person events need your check.', '/?page=volunteer'
  from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned limit 25;
  return jsonb_build_object('check_id', v_check);
end $$;

-- What's waiting: yours, or everything for staff (p_scope 'staff').
create function public.list_event_checks(p_scope text default 'mine', p_group_id uuid default null)
returns table (
  id uuid, idea_id uuid, idea_title text, group_id uuid, group_name text,
  organizer_id uuid, organizer_name text, organizer_avatar text, organizer_since timestamptz,
  title text, description text, kind text, starts_at timestamptz, ends_at timestamptz,
  city text, place_name text, address text, spots integer, bring text, safety_notes text, contact_note text,
  scan_flags text[], status text, note text, created_at timestamptz
) language sql stable security definer set search_path = public as $$
  select c.id, c.idea_id, i.title, c.group_id, g.name,
         c.organizer_id, p.display_name, p.avatar_url, p.created_at,
         c.title, c.description, c.kind, c.starts_at, c.ends_at,
         c.city, c.place_name, c.address, c.spots, c.bring, c.safety_notes, c.contact_note,
         -- The flags are for the people who check, not a hint for the sender.
         case when public.woi_is_admin_or_moderator(auth.uid()) then c.scan_flags else '{}' end,
         c.status, c.note, c.created_at
  from public.event_checks c
  join public.profiles p on p.id = c.organizer_id and not p.is_banned
  left join public.ideas i on i.id = c.idea_id
  left join public.groups g on g.id = c.group_id
  where auth.uid() is not null and c.starts_at > now()
    and (p_group_id is null or c.group_id = p_group_id)
    and case when p_scope = 'staff' then public.woi_is_admin_or_moderator(auth.uid()) and c.status = 'waiting'
             else c.organizer_id = auth.uid() and c.status in ('waiting', 'declined') end
  order by c.starts_at
  limit 100;
$$;

create function public.review_event_check(p_check_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.event_checks;
  v_event uuid;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only moderators check events'; end if;
  select * into c from public.event_checks where id = p_check_id for update;
  if c.id is null then raise exception 'event not found'; end if;
  if c.status <> 'waiting' then raise exception 'this one was already %', c.status; end if;
  if not coalesce(p_approve, false) and v_note is null then raise exception 'say why, so they can fix it'; end if;

  if coalesce(p_approve, false) then
    -- Things can change while it waits, so the rules are checked again.
    if c.starts_at < now() then raise exception 'its start time has passed. Send it back and ask for a new day'; end if;
    if exists (select 1 from public.profiles where id = c.organizer_id and is_banned)
       or not public.woi_can_host(c.idea_id, c.group_id, c.organizer_id)
       or coalesce(public.woi_age_band(c.organizer_id), '') <> '18+' then
      raise exception 'they can''t host this any more';
    end if;
    insert into public.volunteer_events (idea_id, group_id, organizer_id, title, description, kind, starts_at, ends_at,
      is_online, city, place_name, spots, bring, safety_notes)
    values (c.idea_id, c.group_id, c.organizer_id, c.title, c.description, c.kind, c.starts_at, c.ends_at,
      false, c.city, c.place_name, c.spots, c.bring, c.safety_notes)
    returning id into v_event;
    insert into public.volunteer_event_private (event_id, address, contact_note) values (v_event, c.address, c.contact_note);
    insert into public.event_signups (event_id, user_id, status) values (v_event, c.organizer_id, 'going');
  end if;

  update public.event_checks set status = case when v_event is null then 'declined' else 'approved' end,
    note = v_note, reviewed_by = auth.uid(), reviewed_at = now(), event_id = v_event
  where id = c.id;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (c.organizer_id, auth.uid(), case when v_event is null then 'event_declined' else 'event_approved' end,
    case when v_event is null then 'Your event "' || c.title || '" needs a change before it can open: ' || v_note
         else 'Your event "' || c.title || '" is open. Share it and ask each person to bring one friend.' end,
    case when v_event is null then '/?page=volunteer' else '/?event=' || v_event end);
  return jsonb_build_object('event_id', v_event);
end $$;

create function public.withdraw_event_check(p_check_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.event_checks set status = 'withdrawn'
  where id = p_check_id and organizer_id = auth.uid() and status in ('waiting', 'declined');
  if not found then raise exception 'event not found'; end if;
end $$;

revoke execute on function
  public.host_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, integer, text, text, text, text, text),
  public.list_event_checks(text, uuid), public.review_event_check(uuid, boolean, text), public.withdraw_event_check(uuid)
from public, anon;
grant execute on function
  public.host_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, integer, text, text, text, text, text),
  public.list_event_checks(text, uuid), public.review_event_check(uuid, boolean, text), public.withdraw_event_check(uuid)
to authenticated;

notify pgrst, 'reload schema';
