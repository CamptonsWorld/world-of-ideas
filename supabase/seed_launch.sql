-- World of Ideas: demo data for launch season.
--
-- Run after seed_flagship.sql (and the launch_season migration). Gives the
-- every-state board, the three new big days, the daily question and the
-- starter challenges something to show next to real activity. Everything here
-- is is_seed and labelled Example on the site; real totals leave it out, and
-- remove_seed.sql deletes it. The 90-question bank is real content, not demo:
-- this file only adds example answers to today's question. Safe to run more
-- than once.

-- 1. Demo "I'm in" rows get the state of their city, so the board has example shading.
update public.flagship_joins fj set state_code = m.st
from (values ('Phoenix', 'AZ'), ('Tempe', 'AZ'), ('Chicago', 'IL'), ('Seattle', 'WA'), ('Portland', 'OR'),
             ('Miami', 'FL'), ('New York', 'NY'), ('Austin', 'TX'), ('Denver', 'CO'), ('Boston', 'MA')) m(city, st)
where fj.is_seed and fj.state_code is null and split_part(fj.city, ',', 1) = m.city;

-- 2. Example crews for the three new big days, hosted by demo idea authors in their cities.
with spec (slug, city_key, n, title, description, category, effort, place_name, slots, remote, dlat, dlng) as (
  values
  ('idea-jam',          'Phoenix',  1, 'Idea Jam team: shade for bus stops', 'Online team. Day 1 we each photograph the bus stops near us at 3 pm, day 2 we write the plan, day 3 we post it.', 'design', 'day', null, 5, true, 0.0, 0.0),
  ('idea-jam',          'Chicago',  1, 'Idea Jam team: safer school crossings', 'Online team mapping the crossings kids use on the way to school, then one plan for the worst one.', 'design', 'day', null, 6, true, 0.0, 0.0),
  ('big-meetup',        'Phoenix',  1, 'The Big Meetup: Phoenix, library room', 'Two hours, name stickers, one local idea, one next date. Indoors with air conditioning.', 'outreach', 'hour', 'Central library, meeting room B', 25, false, 0.01, -0.01),
  ('big-meetup',        'Seattle',  1, 'The Big Meetup: Seattle, park picnic', 'Picnic tables by the playground. Bring a snack to share if you like.', 'outreach', 'hour', 'Neighborhood park, picnic shelter', 30, false, -0.01, 0.02),
  ('big-meetup',        'New York', 1, 'The Big Meetup: New York, café back room', 'The café said yes to 25 people in the back room from 6 to 8.', 'outreach', 'hour', 'Corner café, back room', 25, false, 0.02, 0.01),
  ('thank-you-weekend', 'Portland', 1, 'Thank-You Weekend potluck', 'Bring a dish and a photo from the year. We write cards to the library and the parks team.', 'outreach', 'hour', 'Community center, front room', 30, false, 0.01, 0.01),
  ('thank-you-weekend', 'Miami',    1, 'Thank-You Weekend: beach crew thank-you', 'A thank-you picnic for everyone who did a beach cleanup this year.', 'outreach', 'hour', 'Public beach, picnic area', 30, false, -0.02, 0.02)
),
src as (
  select distinct on (s.slug, s.city_key, s.n) i.id as idea_id, i.author_id, i.city, i.lat, i.lng, s.*, f.ends_on
  from spec s
  join public.flagship_missions f on f.slug = s.slug
  join public.ideas i on i.is_seed and i.author_id is not null and i.lat is not null
                     and split_part(i.city, ',', 1) = s.city_key
  order by s.slug, s.city_key, s.n, i.created_at, i.id
)
insert into public.missions (id, creator_id, idea_id, title, description, kind, category, effort, proof_hint,
  is_remote, city, place_name, lat, lng, slots, deadline, status, is_seed, flagship_slug)
select md5('seed-launch-' || s.slug || '-' || s.city_key || '-' || s.n)::uuid, s.author_id, s.idea_id, s.title, s.description,
       'volunteer', s.category, s.effort, 'A photo and how many people came, or a link to the idea.',
       s.remote, s.city, s.place_name,
       case when s.remote then null else public.woi_round_coord(s.lat + s.dlat) end,
       case when s.remote then null else public.woi_round_coord(s.lng + s.dlng) end,
       s.slots, (s.ends_on + 1)::timestamptz + interval '23 hours 59 minutes', 'open', true, s.slug
from src s
on conflict (id) do update set flagship_slug = excluded.flagship_slug;

insert into public.flagship_joins (slug, user_id, way, city, is_seed)
select distinct on (m.flagship_slug, m.creator_id) m.flagship_slug, m.creator_id, 'host', split_part(m.city, ',', 1), true
from public.missions m
where m.is_seed and m.flagship_slug in ('idea-jam', 'big-meetup', 'thank-you-weekend')
order by m.flagship_slug, m.creator_id, m.created_at
on conflict (slug, user_id) do update set way = 'host';

-- Hosts get their state too (run the city mapping again for the rows just added).
update public.flagship_joins fj set state_code = m.st
from (values ('Phoenix', 'AZ'), ('Chicago', 'IL'), ('Seattle', 'WA'), ('Portland', 'OR'),
             ('Miami', 'FL'), ('New York', 'NY'), ('Austin', 'TX')) m(city, st)
where fj.is_seed and fj.state_code is null and split_part(fj.city, ',', 1) = m.city;

-- 3. Example answers to today's question, so the results card has a shape before real answers come in.
do $$
declare v_q uuid := public.woi_daily_for(public.woi_utc_today()); v_n integer;
begin
  if v_q is null then return; end if;
  select cardinality(choices) into v_n from public.daily_questions where id = v_q;
  insert into public.daily_answers (question_id, user_id, choice, state_code, is_seed)
  select v_q, p.id, abs(hashtext(p.id::text || v_q::text)) % v_n,
         (array['AZ', 'IL', 'WA', 'OR', 'FL', 'NY', 'TX'])[1 + abs(hashtext(p.id::text)) % 7], true
  from public.profiles p where p.is_seed
  on conflict do nothing;
end $$;

-- 4. Demo people working through a few challenges.
insert into public.challenge_joins (slug, user_id, done_steps, started_at, finished_at, is_seed)
select c.slug, p.id,
       (select coalesce(array_agg(g::smallint order by g), '{}') from generate_series(1, least(c.steps, 1 + abs(hashtext(c.slug || p.id::text)) % (c.steps + 1))) g),
       now() - interval '3 days', null, true
from public.challenges c cross join public.profiles p
where p.is_seed and c.slug in ('good-start', 'meet-five', 'plastic-light', 'walk-your-block', 'fix-one-thing')
  and abs(hashtext(c.slug || p.id::text)) % 3 <> 0
on conflict do nothing;
update public.challenge_joins cj set finished_at = now() - interval '1 day'
from public.challenges c
where cj.is_seed and c.slug = cj.slug and cardinality(cj.done_steps) >= c.steps and cj.finished_at is null;
