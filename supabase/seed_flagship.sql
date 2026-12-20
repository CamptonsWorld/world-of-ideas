-- World of Ideas: demo crews for the flagship missions.
--
-- Run after seed_missions.sql (and the flagship_missions migration). Gives each
-- flagship day a few example crews in the demo cities, hosted by the demo idea
-- authors there, and has the demo people say they're in, so the flagship pages
-- have something to show next to real crews. Everything here is is_seed and
-- labelled Example on the site; real totals leave it out.
--
-- Crews hang off demo ideas, so remove_seed.sql removes them with the ideas;
-- it also deletes the demo flagship_joins. Safe to run more than once.

with spec (slug, city_key, n, title, description, category, effort, place_name, slots, dlat, dlng) as (
  values
  ('day-of-service',  'Chicago',  1, 'MLK Day: sort and pack at the food bank', 'A two-hour shift sorting donations with the food bank team. We signed up with them already; just come.', 'food', 'hour', 'Food bank front door', 12, 0.02, -0.02),
  ('day-of-service',  'Seattle',  1, 'MLK Day: warm-clothes drive', 'Collect coats, socks and blankets at the library and drop them at the shelter by 3 pm. Their list: socks, gloves, adult coats.', 'care', 'day', 'Central library entrance', 8, -0.02, 0.02),
  ('day-of-service',  'Phoenix',  1, 'MLK Day: park cleanup before lunch', 'Two hours on the park paths in pairs. Bags and gloves from the city.', 'cleanup', 'hour', 'Neighborhood park, east entrance', 15, 0.01, 0.02),
  ('forest-day',      'Phoenix',  1, 'Plant shade trees on the canal path', 'Plant desert-adapted shade trees where the city marked spots. March is planting season here.', 'planting', 'day', 'Canal path trailhead', 15, 0.03, -0.01),
  ('forest-day',      'Portland', 1, 'Mulch and water young street trees', 'Care day: mulch rings, water and pull weeds around trees planted in the last two years.', 'planting', 'hour', 'Community center lawn', 12, 0.02, 0.01),
  ('forest-day',      'Berlin',   1, 'Tree care day in the park', 'Water and mulch young trees with the park team. No digging.', 'planting', 'hour', 'Park main gate', 10, 0.01, -0.02),
  ('earth-day',       'Miami',    1, 'Clean Your Block: Little River streets', 'Earth Week: two hours on our blocks, one picker and one counter per pair. Bring a dish from leftovers for the food act.', 'cleanup', 'hour', 'Corner park by the bus stop', 30, -0.01, 0.02),
  ('earth-day',       'Chicago',  1, 'Clean Your Block: the 606 and side streets', 'Earth Week cleanup along the trail and the streets off it. Registered on the Great Global Cleanup map too.', 'cleanup', 'hour', 'Trail access at the park', 30, 0.01, 0.03),
  ('earth-day',       'New York', 1, 'Clean Your Block: around the community garden', 'Clean the blocks around the garden, then plant herb pots for anyone who wants one.', 'cleanup', 'hour', 'Community garden gate', 25, -0.02, -0.01),
  ('earth-day',       'Austin',   1, 'Clean Your Block: creek trail', 'Earth Week: litter along the creek trail, from dry land only.', 'cleanup', 'hour', 'Creek trailhead parking', 20, 0.02, -0.02),
  ('earth-day',       'Phoenix',  2, 'Clean Your Block: before the heat', 'Saturday 7 to 9 am, before it gets hot. Water and shade at the start point.', 'cleanup', 'hour', 'Library parking lot', 25, -0.02, 0.03),
  ('oceans-day',      'Miami',    2, 'Tide line cleanup for World Oceans Day', 'One bag, one hour on the tide line. Log every item in Clean Swell.', 'cleanup', 'hour', 'Public beach, north access', 40, 0.03, 0.04),
  ('oceans-day',      'Seattle',  2, 'Shoreline cleanup, Sound side', 'Pick up plastic on the public shoreline before it reaches the Sound.', 'cleanup', 'hour', 'Waterfront park, south lawn', 30, 0.02, -0.03),
  ('oceans-day',      'Phoenix',  3, 'Clean the wash before monsoon season', 'Inland crew: clear litter from a dry wash and around the storm drains on two streets, so the first storms carry less downstream.', 'water', 'hour', 'Wash trail access', 20, -0.03, -0.02),
  ('oceans-day',      'Chicago',  2, 'Every drain: lakefront streets', 'Clean around storm drains on the streets that drain to the lake. We never go inside drains.', 'water', 'hour', 'Lakefront park, field house', 20, 0.03, 0.03),
  ('cleanup-weekend', 'Miami',    3, 'World Cleanup Weekend: beach crew', 'International Coastal Cleanup Saturday. Data cards and Clean Swell, bags from the city.', 'cleanup', 'hour', 'Public beach, south access', 50, -0.03, 0.03),
  ('cleanup-weekend', 'Seattle',  3, 'World Cleanup Weekend: creek and park', 'Creek bank from dry land, then the park paths.', 'cleanup', 'hour', 'Park main entrance', 30, -0.01, -0.02),
  ('cleanup-weekend', 'Berlin',   2, 'World Cleanup Weekend: canal path', 'An hour on the canal path for World Cleanup Day.', 'cleanup', 'hour', 'Canal bridge', 25, 0.02, 0.02),
  ('cleanup-weekend', 'Portland', 2, 'World Cleanup Weekend: riverfront', 'Riverfront path cleanup, one picker and one counter per pair.', 'cleanup', 'hour', 'Riverfront park, north lawn', 30, -0.02, 0.02),
  ('repair-day',      'Portland', 3, 'Repair Day pop-up: bring something broken', 'Fixers for sewing, bikes and small electronics. Owners stay and learn.', 'repair', 'day', 'Community center, front room', 8, 0.02, 0.02),
  ('repair-day',      'Berlin',   3, 'Repair Day café at the library', 'Lamps, zips, bikes and toys. Nothing that plugs in gets opened without a qualified fixer.', 'repair', 'day', 'Library meeting room', 6, -0.01, 0.01),
  ('repair-day',      'New York', 2, 'Fix It, Don''t Toss It: school gym', 'A big repair café with a kids'' table for taking apart (unplugged) old gadgets.', 'repair', 'day', 'School gym, side door', 10, 0.01, 0.02)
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
select md5('seed-flagship-' || s.slug || '-' || s.city_key || '-' || s.n)::uuid, s.author_id, s.idea_id, s.title, s.description,
       'volunteer', s.category, s.effort, 'A photo of your bags, trees or fixed things, and the count.',
       false, s.city, s.place_name,
       public.woi_round_coord(s.lat + s.dlat), public.woi_round_coord(s.lng + s.dlng),
       s.slots, (s.ends_on + 1)::timestamptz + interval '23 hours 59 minutes', 'open', true, s.slug
from src s
on conflict (id) do update set flagship_slug = excluded.flagship_slug;

-- Crew hosts are in, as hosts.
insert into public.flagship_joins (slug, user_id, way, city, is_seed)
select distinct on (m.flagship_slug, m.creator_id) m.flagship_slug, m.creator_id, 'host', split_part(m.city, ',', 1), true
from public.missions m
where m.is_seed and m.flagship_slug is not null
order by m.flagship_slug, m.creator_id, m.created_at
on conflict (slug, user_id) do nothing;

-- Every other demo person is in for every day, in a crew city of that day.
insert into public.flagship_joins (slug, user_id, way, city, is_seed)
select f.slug, p.id,
       case when abs(hashtext(f.slug || p.id::text)) % 4 = 0 then 'own' else 'crew' end,
       (select split_part(m.city, ',', 1) from public.missions m
        where m.is_seed and m.flagship_slug = f.slug
        order by abs(hashtext(m.id::text || p.id::text)) limit 1),
       true
from public.flagship_missions f
cross join public.profiles p
where p.is_seed
on conflict (slug, user_id) do nothing;

-- A few demo people take a spot in a crew.
insert into public.mission_claims (mission_id, user_id, status, created_at)
select m.id, p.id, 'claimed', now() - interval '1 day'
from public.missions m
join public.profiles p on p.is_seed and p.id <> m.creator_id and public.woi_age_band(p.id) = '18+'
where m.is_seed and m.flagship_slug is not null and m.status = 'open'
  and abs(hashtext(m.id::text || p.id::text)) % 2 = 0
on conflict do nothing;
