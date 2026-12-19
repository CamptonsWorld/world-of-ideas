-- World of Ideas: demo volunteer events.
--
-- Run after seed_impact.sql. Gives the demo ideas a few upcoming events (in
-- person in their cities, plus some online calls), demo people signed up for
-- each other's events, and two finished events whose volunteers were checked
-- in, so the Volunteer page, rosters and volunteer points have something to
-- show. Places are generic ("the main library") and addresses are placeholders.
--
-- Safe to run more than once. Events hang off demo ideas, so remove_seed.sql
-- removes them with the ideas.

-- 0. Demo people host and join in-person events, which are for adults.
insert into public.profile_private (user_id, age_band, age_confirmed_at)
select id, '18+', now() from public.profiles where is_seed
on conflict (user_id) do update set age_band = '18+', age_confirmed_at = coalesce(public.profile_private.age_confirmed_at, now())
where public.profile_private.age_band is null;

-- 1. Upcoming in-person events for demo ideas that have a city.
with src as (
  select i.id, i.author_id, i.city, i.category, i.title,
         row_number() over (order by md5('event-' || i.id::text)) as n
  from public.ideas i
  where i.is_seed and i.city is not null and i.author_id is not null
)
insert into public.volunteer_events (id, idea_id, organizer_id, title, description, kind, starts_at, ends_at,
  is_online, city, place_name, spots, bring, safety_notes, is_seed)
select md5('seed-event-' || s.id::text)::uuid, s.id, s.author_id,
       case k.kind
         when 'food' then 'Food rescue run'
         when 'planting' then 'Planting morning'
         when 'cleanup' then 'Neighborhood cleanup'
         when 'build' then 'Build day'
         when 'care' then 'Community care day'
         when 'teach' then 'Teach-in and workshop'
         else 'Door-knocking and outreach' end || ' for ' || split_part(s.title, ':', 1),
       'Hands-on work for ' || s.title || '. New people welcome: we pair everyone with someone who has done it before.',
       k.kind,
       date_trunc('day', now()) + ((s.n * 2 + 1) || ' days')::interval + interval '15 hours',
       date_trunc('day', now()) + ((s.n * 2 + 1) || ' days')::interval + interval '18 hours',
       false, s.city,
       case s.n % 3 when 0 then 'Main public library, community room'
                    when 1 then 'Central park, main pavilion'
                    else 'Community center, front entrance' end,
       10 + (s.n % 4) * 5,
       'Water, closed-toe shoes, and a hat. Gloves and tools are provided.',
       'We meet in a public place and work in pairs. Tell a friend where you''ll be.',
       true
from src s
cross join lateral (select case
    when s.category in ('food') then 'food'
    when s.category in ('ecology', 'offgrid') then case when s.n % 2 = 0 then 'planting' else 'cleanup' end
    when s.category in ('energy', 'infrastructure', 'invention') then 'build'
    when s.category in ('health', 'philanthropy') then 'care'
    when s.category in ('education') then 'teach'
    else 'outreach' end as kind) k
where s.n <= 8
on conflict (id) do nothing;

-- 2. Online planning calls for demo ideas without a city.
with src as (
  select i.id, i.author_id, i.title, row_number() over (order by md5('call-' || i.id::text)) as n
  from public.ideas i
  where i.is_seed and i.city is null and i.author_id is not null
    and exists (select 1 from public.plans p where p.idea_id = i.id)
)
insert into public.volunteer_events (id, idea_id, organizer_id, title, description, kind, starts_at, ends_at,
  is_online, city, place_name, spots, bring, safety_notes, is_seed)
select md5('seed-call-' || s.id::text)::uuid, s.id, s.author_id,
       'Online work session: ' || split_part(s.title, ':', 1),
       'An hour on video to split up the next tasks and get started together. Cameras optional.',
       'teach',
       date_trunc('day', now()) + ((s.n * 3) || ' days')::interval + interval '23 hours',
       date_trunc('day', now()) + ((s.n * 3) || ' days')::interval + interval '24 hours',
       true, null, null, 40, 'A laptop or phone.', 'Keep your contact details in the app until you know people.', true
from src s
where s.n <= 4
on conflict (id) do nothing;

insert into public.volunteer_event_private (event_id, address, meeting_link, contact_note)
select e.id,
       case when e.is_online then null else 'Placeholder address for the demo event' end,
       case when e.is_online then 'https://meet.example.org/' || left(e.id::text, 8) end,
       'Ask for the organizer at the sign-in table.'
from public.volunteer_events e where e.is_seed
on conflict (event_id) do nothing;

-- 3. Everyone organizing is on their own list, and demo people sign up for
--    each other's events.
insert into public.event_signups (event_id, user_id, status)
select e.id, e.organizer_id, 'going' from public.volunteer_events e where e.is_seed
on conflict do nothing;

insert into public.event_signups (event_id, user_id, status, created_at)
select e.id, p.id, 'going', now() - interval '1 day'
from public.volunteer_events e
join public.profiles p on p.is_seed and p.id <> e.organizer_id
where e.is_seed and e.status = 'scheduled' and abs(hashtext(e.id::text || p.id::text)) % 2 = 0
on conflict do nothing;

-- 4. Two finished events, with volunteers checked in and paid.
with src as (
  select i.id, i.author_id, i.city, i.title, row_number() over (order by md5('past-' || i.id::text)) as n
  from public.ideas i
  where i.is_seed and i.city is not null and i.author_id is not null
)
insert into public.volunteer_events (id, idea_id, organizer_id, title, description, kind, starts_at, ends_at,
  is_online, city, place_name, spots, bring, safety_notes, status, is_seed)
select md5('seed-past-' || s.id::text)::uuid, s.id, s.author_id,
       'Kickoff work day for ' || split_part(s.title, ':', 1),
       'Our first hands-on day.', 'cleanup',
       date_trunc('day', now()) - ((s.n * 9) || ' days')::interval + interval '15 hours',
       date_trunc('day', now()) - ((s.n * 9) || ' days')::interval + interval '18 hours',
       false, s.city, 'Central park, main pavilion', 20,
       'Water and closed-toe shoes.', 'We work in pairs in a public place.', 'completed', true
from src s
where s.n <= 2
on conflict (id) do nothing;

insert into public.event_signups (event_id, user_id, status, hours, checked_in_at, checked_in_by)
select e.id, p.id, 'attended', 3, e.ends_at, e.organizer_id
from public.volunteer_events e
join public.profiles p on p.is_seed
where e.is_seed and e.status = 'completed'
on conflict do nothing;

select public.woi_award_impact(s.user_id, 'volunteer_hours', 30, 'event', e.id, e.organizer_id,
         e.idea_id, null, e.city, e.title)
from public.event_signups s join public.volunteer_events e on e.id = s.event_id
where e.is_seed and e.status = 'completed' and s.status = 'attended' and s.user_id <> e.organizer_id;

select public.woi_award_impact(e.organizer_id, 'event_organized', 20, 'event', e.id, null, e.idea_id, null, e.city, e.title)
from public.volunteer_events e where e.is_seed and e.status = 'completed';

update public.impact_events ie set created_at = e.ends_at
  from public.volunteer_events e
 where ie.source_type = 'event' and ie.source_id = e.id and e.is_seed and ie.created_at > now() - interval '1 hour';
