-- World of Ideas: demo Idea Fund figures.
--
-- Every row is is_seed = true, labelled "Demo" on the page, and left out of the
-- real totals. The Idea Fund page shows them only while no real entry exists
-- (and fund_settings.show_demo is on). supabase/remove_seed.sql deletes them.
-- Safe to run more than once. Needs seed_solarpunk.sql for the idea names.

with idea as (
  select title, (array_agg(id))[1] id from public.ideas
  where is_seed and title in ('Zero Hunger Grid', 'Clean Water Commons', 'Library of Things and Repair Cafés on Every Block',
                              'Trillion Trees, Counted Honestly')
  group by title
)
insert into public.fund_grants (idea_id, idea_title, title, purpose, budget, amount_cents, status, approvals_needed,
                                decided_at, paid_at, is_seed, created_at, updated_at)
select i.id, g.idea_title, g.title, g.purpose, g.budget::jsonb, g.amount_cents, g.status, 2,
       case when g.status in ('approved', 'paid') then now() - make_interval(days => g.days_ago - 5) end,
       case when g.status = 'paid' then now() - make_interval(days => g.days_ago - 9) end,
       true, now() - make_interval(days => g.days_ago), now() - make_interval(days => g.days_ago)
from (values
  ('Zero Hunger Grid', 'Fridges for three community pantries',
   'Buy and install three used commercial fridges so pantries can take rescued fresh food, not just cans. (Demo grant.)',
   '[{"item":"3 used fridges","cents":90000},{"item":"Delivery and wiring","cents":30000}]', 120000, 'paid', 70),
  ('Library of Things and Repair Cafés on Every Block', 'Tool kits for the first repair café',
   'Starter tool kits, a soldering station and safety gear for a monthly repair café at the public library. (Demo grant.)',
   '[{"item":"Tool kits","cents":35000},{"item":"Safety gear","cents":15000}]', 50000, 'paid', 40),
  ('Clean Water Commons', 'Water test kits for 40 school taps',
   'Lab-grade lead and bacteria test kits for 40 school drinking taps, with results published on the idea page. (Demo grant.)',
   '[{"item":"40 test kits","cents":80000}]', 80000, 'approved', 12),
  ('Trillion Trees, Counted Honestly', 'Saplings and stakes for a schoolyard grove',
   'Native saplings, stakes and mulch for a 60-tree schoolyard planting day run by students. (Demo grant.)',
   '[{"item":"60 saplings","cents":36000},{"item":"Stakes and mulch","cents":9000}]', 45000, 'community_vote', 4)
) g(idea_title, title, purpose, budget, amount_cents, status, days_ago)
left join idea i on i.title = g.idea_title
where not exists (select 1 from public.fund_grants x where x.is_seed and x.title = g.title);

with idea as (
  select title, (array_agg(id))[1] id from public.ideas
  where is_seed and title in ('Zero Hunger Grid', 'Clean Water Commons', 'Trillion Trees, Counted Honestly')
  group by title
)
insert into public.fund_entries (occurred_on, direction, amount_cents, category, counterparty, idea_id, idea_title,
                                 grant_id, source, external_ref, memo, is_seed)
select current_date - e.days_ago, e.direction, e.amount_cents, e.category, e.counterparty, i.id, e.idea_title,
       (select id from public.fund_grants g where g.is_seed and g.title = e.grant_title),
       e.source, 'demo:' || e.ref, e.memo, true
from (values
  ('d01', 150, 'in',  50000, 'platform_contribution', 'World of Ideas (demo)', null, null, 'manual', 'Opening contribution from the site (demo)'),
  ('d02', 132, 'in',   2500, 'donation', 'Anonymous', null, null, 'fiscal_sponsor', 'Demo donation'),
  ('d03', 120, 'in',  10000, 'donation', 'Demo Donor A', 'Zero Hunger Grid', null, 'fiscal_sponsor', 'Demo donation, earmarked'),
  ('d04', 118, 'out',   700, 'sponsor_fee', 'Fiscal sponsor (demo)', null, null, 'fiscal_sponsor', 'Sponsor fee on donations (demo)'),
  ('d05', 101, 'in', 100000, 'sponsorship', 'Sample Sponsor Co. (demo)', null, null, 'fiscal_sponsor', 'Demo brand sponsorship for local missions'),
  ('d06',  90, 'in',   5000, 'donation', 'Anonymous', null, null, 'fiscal_sponsor', 'Demo donation'),
  ('d07',  80, 'in',  75000, 'grant_received', 'Demo Community Foundation', null, null, 'fiscal_sponsor', 'Demo grant to the fund'),
  ('d08',  61, 'out', 120000, 'grant_paid', 'Team behind Zero Hunger Grid', 'Zero Hunger Grid', 'Fridges for three community pantries', 'fiscal_sponsor', 'Grant: fridges for three community pantries (demo)'),
  ('d09',  45, 'in',   2000, 'donation', 'Anonymous', 'Clean Water Commons', null, 'fiscal_sponsor', 'Demo donation, earmarked'),
  ('d10',  31, 'out',  50000, 'grant_paid', 'Team behind Library of Things', null, 'Tool kits for the first repair café', 'fiscal_sponsor', 'Grant: repair café tool kits (demo)'),
  ('d11',  20, 'in',  25000, 'donation', 'Demo Donor B', null, null, 'fiscal_sponsor', 'Demo donation'),
  ('d12',  18, 'out',  1750, 'sponsor_fee', 'Fiscal sponsor (demo)', null, null, 'fiscal_sponsor', 'Sponsor fee on donations (demo)'),
  ('d13',   6, 'in',   1500, 'donation', 'Anonymous', 'Trillion Trees, Counted Honestly', null, 'fiscal_sponsor', 'Demo donation, earmarked')
) e(ref, days_ago, direction, amount_cents, category, counterparty, idea_title, grant_title, source, memo)
left join idea i on i.title = e.idea_title
on conflict (external_ref) do nothing;

-- Two demo council approvals on the demo grants that were approved or paid,
-- so the page shows how decisions read. Removed with the demo accounts.
insert into public.fund_grant_decisions (grant_id, user_id, decision, note, created_at)
select g.id, p.id, 'approve', 'Clear budget and a way to show it worked. (Demo)', g.created_at + interval '3 days'
from public.fund_grants g
cross join public.profiles p
where g.is_seed and g.status in ('approved', 'paid')
  and p.id in ('5eed0000-0000-4000-8000-000000000002', '5eed0000-0000-4000-8000-000000000003')
on conflict (grant_id, user_id) do nothing;
