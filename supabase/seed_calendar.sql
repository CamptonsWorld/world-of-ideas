-- World of Ideas: demo entries for the shared events calendar.
--
-- Run after seed.sql, seed_team_spaces.sql and seed_missions.sql. Gives the
-- three demo clubs a weekly or every-2-weeks call, a workshop, a social in a
-- public place and a launch, and gives a few demo missions a kickoff call, so
-- the Calendar page has something to show next to volunteer days and mission
-- deadlines. Addresses and links are placeholders.
--
-- Everything hangs off demo clubs, missions and accounts (is_seed), so
-- remove_seed.sql removes it with them. Safe to run more than once.

insert into public.calendar_events (id, group_id, mission_id, idea_id, host_id, title, description, kind,
  starts_at, ends_at, all_day, time_zone, is_online, city, place_name, spots, repeat_rule, repeat_until, is_seed)
select v.id, v.group_id, null, null, g.leader_id, v.title, v.description, v.kind,
       v.starts_at, v.starts_at + v.length, false, v.tz, v.is_online, v.city, v.place_name, v.spots,
       v.repeat_rule, case when v.repeat_rule = 'none' then null else (v.starts_at + interval '120 days')::date end, true
from (values
  (md5('seed-cal-1')::uuid, md5('woi-seed-group-1')::uuid, 'Weekly build call',
   'What shipped, what''s stuck, and who can pair on it. Cameras optional.', 'call',
   date_trunc('day', now()) + interval '2 days 17 hours', interval '1 hour', 'America/Phoenix', true, null, null, null::int, 'weekly'),
  (md5('seed-cal-2')::uuid, md5('woi-seed-group-1')::uuid, 'Workshop: your first open-source pull request',
   'A hands-on hour for anyone who has never sent a pull request. Bring a laptop and a GitHub account.', 'workshop',
   date_trunc('day', now()) + interval '9 days 18 hours', interval '90 minutes', 'America/Phoenix', true, null, null, 40, 'none'),
  (md5('seed-cal-3')::uuid, md5('woi-seed-group-2')::uuid, 'Garden planning circle',
   'Pick next month''s planting days and split up the seed orders.', 'meeting',
   date_trunc('day', now()) + interval '4 days 16 hours', interval '1 hour', 'America/Chicago', true, null, null, null::int, 'biweekly'),
  (md5('seed-cal-4')::uuid, md5('woi-seed-group-2')::uuid, 'Seed swap and picnic',
   'Bring seeds, cuttings or snacks to share. Meet by the main pavilion.', 'social',
   date_trunc('day', now()) + interval '13 days 15 hours', interval '2 hours', 'America/Chicago', false, 'Houston', 'Hermann Park, main pavilion', 60, 'none'),
  (md5('seed-cal-5')::uuid, md5('woi-seed-group-3')::uuid, 'Monthly sky and sea talk',
   'One member presents a project for 20 minutes, then open questions.', 'call',
   date_trunc('day', now()) + interval '6 days 19 hours', interval '1 hour', 'America/New_York', true, null, null, null::int, 'monthly'),
  (md5('seed-cal-6')::uuid, md5('woi-seed-group-3')::uuid, 'Launch: open deep-sea camera plans',
   'We publish the build plans and parts list. Join the stream and ask questions.', 'launch',
   date_trunc('day', now()) + interval '20 days 18 hours', interval '1 hour', 'America/New_York', true, null, null, null::int, 'none')
) as v(id, group_id, title, description, kind, starts_at, length, tz, is_online, city, place_name, spots, repeat_rule)
join public.groups g on g.id = v.group_id and g.is_seed
on conflict (id) do nothing;

-- Kickoff calls for three demo missions.
insert into public.calendar_events (id, mission_id, host_id, title, description, kind, starts_at, ends_at,
  is_online, is_seed)
select md5('seed-cal-mission-' || m.id::text)::uuid, m.id, m.creator_id, 'Kickoff call: ' || left(m.title, 100),
       'Meet the people who claimed this mission, agree who does what, and ask questions.', 'call',
       date_trunc('day', now()) + make_interval(days => 1 + (row_number() over (order by m.id))::int * 2, hours => 18),
       date_trunc('day', now()) + make_interval(days => 1 + (row_number() over (order by m.id))::int * 2, hours => 18, mins => 30),
       true, true
from (select * from public.missions where is_seed and status = 'open' order by id limit 3) m
on conflict (id) do nothing;

insert into public.calendar_event_private (event_id, address, meeting_link)
select e.id,
       case when e.is_online then null else 'Placeholder address for the demo' end,
       case when e.is_online then 'https://meet.example.org/woi-demo' else null end
from public.calendar_events e where e.is_seed
on conflict (event_id) do nothing;

-- Hosts are going, and a few demo members said yes or maybe.
insert into public.calendar_rsvps (event_id, user_id, status)
select e.id, e.host_id, 'going' from public.calendar_events e where e.is_seed
on conflict do nothing;
insert into public.calendar_rsvps (event_id, user_id, status)
select e.id, gm.user_id, case when (hashtext(e.id::text || gm.user_id::text) & 1) = 0 then 'going' else 'maybe' end
from public.calendar_events e
join public.group_members gm on gm.group_id = e.group_id and gm.user_id <> e.host_id
where e.is_seed
on conflict do nothing;
