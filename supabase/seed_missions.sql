-- World of Ideas: demo missions and globe pins.
--
-- Run after seed_events.sql. Places the demo in-person events on the globe,
-- gives the demo ideas that have a city a few local missions (beach and
-- lakefront cleanups where there's water, planting, repair, mapping), adds a
-- few remote missions, and has demo people take, finish and get credit for
-- some of them, so the map, the list and the review screens all have
-- something to show next to real posts.
--
-- Reward bounties come out of the demo authors' own welcome coins, so the
-- coin ledger stays balanced. Places are generic ("public beach, north
-- access"). Safe to run more than once. Missions hang off demo ideas, so
-- remove_seed.sql removes them with the ideas.

-- 0. Demo in-person events take their idea's spot on the globe.
update public.volunteer_events e set lat = public.woi_round_coord(i.lat), lng = public.woi_round_coord(i.lng)
from public.ideas i
where i.id = e.idea_id and e.is_seed and e.lat is null and not e.is_online and i.lat is not null;

-- 1. Local missions, matched to demo ideas by city. Pins sit a little away
--    from the idea's own pin so both can be clicked.
with spec (city_key, n, title, description, kind, category, effort, place_name, slots, reward_coins, pay_amount, proof_hint, dlat, dlng, days) as (
  values
  ('Miami',      1, 'Beach cleanup: one bag, one hour', 'Walk the tide line and fill one bag with plastic, cans and fishing line. Count what you find: we log it for the city.', 'volunteer', 'cleanup', 'hour', 'Public beach, north access', 25, null::bigint, null::numeric, 'A photo of your full bag next to the beach sign, and a rough count of items.', 0.03, 0.04, 21),
  ('Miami',      2, 'Map every shady bus stop on one route', 'Ride or walk one bus route and mark which stops have shade. Used to pick where the first solar shade canopies go.', 'reward', 'research', 'day', 'Downtown bus routes', 3, 20, null, 'A link to your filled-in map or spreadsheet.', -0.02, 0.01, 30),
  ('San Juan',   1, 'Beach cleanup at the shoreline', 'Join a morning pick-up along the public beach. Gloves and bags at the lifeguard stand.', 'volunteer', 'cleanup', 'hour', 'Public beach, lifeguard stand 3', 30, null, null, 'A photo of your bag or the clean stretch.', 0.01, 0.03, 14),
  ('San Juan',   2, 'Photograph rooftops ready for solar', 'Photograph flat, unshaded roofs on two blocks (from the street only, no people in shot). Helps size the first microgrid.', 'paid', 'research', 'day', 'Two blocks near the community center', 2, null, 150, 'A shared album link with at least 20 rooftop photos.', -0.02, -0.02, 30),
  ('Seattle',    1, 'Shoreline litter pick', 'An hour on the public shoreline picking up plastic before it reaches the Sound.', 'volunteer', 'cleanup', 'hour', 'Waterfront park, south lawn', 20, null, null, 'A photo of your bag and the spot.', 0.02, -0.03, 21),
  ('Seattle',    2, 'Interview three neighbors about clinic wait times', 'Short, friendly chats using our five-question script. No names or health details recorded.', 'volunteer', 'research', 'day', 'Your own neighborhood', 6, null, null, 'The five answers from each chat, typed up without names.', -0.03, 0.02, 45),
  ('Chicago',    1, 'Lakefront cleanup', 'Pick up litter along the lakefront path. We meet at the field house and split into pairs.', 'volunteer', 'cleanup', 'hour', 'Lakefront park, field house', 30, null, null, 'A photo of your bag at the field house.', 0.03, 0.03, 18),
  ('Chicago',    2, 'Sample soil at three vacant lots', 'Collect soil from three public vacant lots with the kit from the library. Results pick the first mushroom beds.', 'reward', 'research', 'day', 'Vacant lots on the south side', 3, 25, null, 'Photos of the three labelled bags and where you took them.', -0.03, -0.02, 30),
  ('Amsterdam',  1, 'Canal-side litter pick', 'An hour picking litter along the canal path near the bike parking.', 'volunteer', 'cleanup', 'hour', 'Canal path by the central bike parking', 15, null, null, 'A photo of your bag.', 0.01, 0.02, 21),
  ('Amsterdam',  2, 'Count cargo bikes on one street', 'Stand on one shopping street for an hour and count cargo bikes. Tells us where the first shared bikes go.', 'volunteer', 'research', 'hour', 'A shopping street of your choice', 8, null, null, 'Your tally and the street name.', -0.02, 0.01, 30),
  ('Portland',   1, 'Fix one thing at the repair café', 'Bring a fixer skill (sewing, small electronics, bikes) and help a neighbor fix one thing.', 'volunteer', 'repair', 'hour', 'Community center, front room', 10, null, null, 'A photo of the fixed item (with the owner''s OK).', 0.02, 0.02, 25),
  ('Portland',   2, 'Catalog 20 items for the tool library', 'Photograph and describe 20 donated tools so people can borrow them online.', 'reward', 'other', 'day', 'Tool library shelf, community center', 2, 15, null, 'A link to the 20 catalog entries.', -0.02, -0.02, 30),
  ('Phoenix',    1, 'Plant a shade tree with the block crew', 'Dig, plant and water one shade tree on a public strip. Utility lines are marked first.', 'volunteer', 'planting', 'day', 'Neighborhood park, east entrance', 12, null, null, 'Before and after photos of your tree.', 0.02, 0.03, 30),
  ('Phoenix',    2, 'Measure street heat at noon', 'Use a cheap thermometer to log the temperature on five streets at noon. Builds the heat map.', 'volunteer', 'research', 'hour', 'Five streets near you', 10, null, null, 'Your five readings with street names and times.', -0.03, -0.01, 21),
  ('Sacramento', 1, 'Clear brush around a trailhead', 'Rake and bag dry brush along a public trailhead with the fire crew. Gloves and tools provided.', 'volunteer', 'cleanup', 'day', 'River trailhead parking lot', 15, null, null, 'A photo of the cleared stretch.', 0.02, -0.02, 28),
  ('Houston',    1, 'Pack move-in kits', 'Pack kitchen and bedding kits for people moving into new homes.', 'volunteer', 'care', 'hour', 'Community center, back hall', 20, null, null, 'A photo of the kits you packed.', 0.02, 0.02, 21),
  ('Austin',     1, 'Taste-test day: rate three dishes', 'Try three dishes from the co-op food truck and fill in a short rating card.', 'reward', 'research', 'hour', 'Food truck lot by the park', 5, 10, null, 'Your filled-in rating card.', 0.01, -0.02, 20),
  ('Berlin',     1, 'Paint a mural panel', 'Help paint one panel of the residency''s public mural. No experience needed.', 'volunteer', 'build', 'day', 'Community garden wall', 8, null, null, 'A photo of your finished panel.', -0.01, 0.02, 30),
  ('Paris',      1, 'Walk your 15 minutes', 'Walk 15 minutes from your door and note every shop, park and clinic you pass. Feeds the neighborhood kit.', 'volunteer', 'research', 'hour', 'Your own neighborhood', 20, null, null, 'Your list or a photo of your route.', 0.02, -0.02, 30)
),
src as (
  select i.id as idea_id, i.author_id, i.city, i.lat, i.lng, s.*
  from spec s
  join public.ideas i on i.is_seed and i.author_id is not null and i.lat is not null
                     and split_part(i.city, ',', 1) = s.city_key
),
ins as (
  insert into public.missions (id, creator_id, idea_id, title, description, kind, category, effort, proof_hint,
    is_remote, city, place_name, lat, lng, slots, reward_coins, pay_amount, pay_currency, pay_note, deadline, status, is_seed)
  select md5('seed-mission-' || s.idea_id::text || '-' || s.n)::uuid, s.author_id, s.idea_id, s.title, s.description,
         s.kind, s.category, s.effort, s.proof_hint, false, s.city, s.place_name,
         public.woi_round_coord(s.lat + s.dlat), public.woi_round_coord(s.lng + s.dlng),
         s.slots, s.reward_coins, s.pay_amount, case when s.pay_amount is not null then 'USD' end,
         case when s.pay_amount is not null then 'Paid by the idea team on delivery, by bank transfer or check. Never pay to take part.' end,
         date_trunc('day', now()) + (s.days || ' days')::interval, 'open', true
  from src s
  on conflict (id) do nothing
  returning id
)
select count(*) from ins;

-- Bounties for new demo reward missions. A demo author short of coins gets the
-- difference minted first (kind demo_grant), so the ledger still balances.
with need as (
  select m.creator_id, sum(m.reward_coins * m.slots)::bigint as total
  from public.missions m
  where m.is_seed and m.kind = 'reward'
    and not exists (select 1 from public.ledger_entries le where le.account_id = 'mission:' || m.id::text)
  group by m.creator_id
)
select public.woi_transfer('system:mint', public.woi_user_account(n.creator_id), n.total - p.coins, 'demo_grant',
         'Demo coins for mission bounties')
from need n join public.profiles p on p.id = n.creator_id
where p.coins < n.total;

select public.woi_transfer(public.woi_user_account(m.creator_id), public.woi_mission_account(m.id),
         m.reward_coins * m.slots, 'mission_bounty', 'Bounty for: ' || m.title, jsonb_build_object('mission_id', m.id))
from public.missions m
where m.is_seed and m.kind = 'reward'
  and not exists (select 1 from public.ledger_entries le where le.account_id = 'mission:' || m.id::text);

-- 2. Remote missions anyone can do from home, on demo ideas without a city.
with src as (
  select i.id, i.author_id, i.title, row_number() over (order by md5('remote-' || i.id::text)) as n
  from public.ideas i
  where i.is_seed and i.author_id is not null and i.lat is null
)
insert into public.missions (id, creator_id, idea_id, title, description, kind, category, effort, proof_hint,
  is_remote, slots, deadline, status, is_seed)
select md5('seed-remote-mission-' || s.id::text)::uuid, s.author_id, s.id,
       case s.n % 3 when 0 then 'Translate the one-page summary'
                    when 1 then 'Find three groups already doing this'
                    else 'Turn the plan into a five-slide deck' end,
       case s.n % 3 when 0 then 'Translate the idea''s one-page summary into a language you speak well.'
                    when 1 then 'Search for three groups or projects already working on this, anywhere in the world, and write two lines on each.'
                    else 'Make a short deck from the plan so the team can pitch it to partners.' end,
       'volunteer',
       case s.n % 3 when 0 then 'translate' when 1 then 'research' else 'design' end,
       case s.n % 3 when 2 then 'day' else 'hour' end,
       'A link to your doc, list or slides.',
       true, 3, date_trunc('day', now()) + interval '45 days', 'open', true
from src s
where s.n <= 6
on conflict (id) do nothing;

-- 3. Demo people take some missions; a few are finished and credited.
insert into public.mission_claims (mission_id, user_id, status, created_at)
select m.id, p.id, 'claimed', now() - interval '2 days'
from public.missions m
join public.profiles p on p.is_seed and p.id <> m.creator_id
join public.profile_private pp on pp.user_id = p.id and pp.age_band = '18+'
where m.is_seed and m.status = 'open' and m.kind <> 'paid'
  and abs(hashtext(m.id::text || p.id::text)) % 3 = 0
on conflict do nothing;

-- Keep every mission within its slots.
delete from public.mission_claims c
using (select id, row_number() over (partition by mission_id order by user_id) rn, mission_id from public.mission_claims) r,
      public.missions m
where c.id = r.id and m.id = r.mission_id and m.is_seed and r.rn > m.slots;

-- One in three claims has proof waiting for the poster, one in three was confirmed.
update public.mission_claims c set status = 'submitted', submitted_at = now() - interval '1 day',
       proof_note = 'Done! Filled two bags and logged the count.', updated_at = now()
from public.missions m
where m.id = c.mission_id and m.is_seed and c.status = 'claimed' and abs(hashtext(c.id::text)) % 3 = 1;

with approved as (
  update public.mission_claims c set status = 'approved', submitted_at = now() - interval '3 days',
         proof_note = 'All done. Photo in the link.', proof_url = 'https://example.org/demo-proof',
         decided_by = m.creator_id, decided_at = now() - interval '2 days', updated_at = now()
  from public.missions m
  where m.id = c.mission_id and m.is_seed and c.status = 'claimed' and abs(hashtext(c.id::text)) % 3 = 2
  returning c.id, c.user_id, m.id as mission_id, m.creator_id, m.kind, m.effort, m.reward_coins, m.idea_id, m.city, m.is_remote, m.title
)
select case a.kind
         when 'volunteer' then public.woi_award_impact(a.user_id, 'mission_done', public.woi_mission_points(a.effort), 'mission_claim', a.id,
                                 a.creator_id, a.idea_id, null, case when a.is_remote then null else a.city end, a.title)
         else (select 0 from (select public.woi_transfer(public.woi_mission_account(a.mission_id), public.woi_user_account(a.user_id),
                 a.reward_coins, 'mission_reward', 'Reward for: ' || a.title,
                 jsonb_build_object('mission_id', a.mission_id, 'claim_id', a.id))) t) end
from approved a;

update public.missions m set status = case when public.woi_mission_taken(m.id) >= m.slots then 'full' else 'open' end
where m.is_seed and m.status in ('open', 'full');
