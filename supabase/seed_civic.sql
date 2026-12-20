-- World of Ideas: demo content for mini ideas, polls, and laws and bills.
--
-- Run after seed.sql and seed_commons.sql. Every row is marked is_seed (or
-- hangs off one that is), so remove_seed.sql takes it all away. The bills are
-- made-up examples in "Example State" so nobody mistakes them for real ones.
-- Safe to run more than once.

-- Mini ideas from the demo accounts.
insert into public.mini_ideas (id, author_id, author_name, author_avatar, body, topic, sparks, grows, replies, ready_at, is_seed, created_at, updated_at)
select md5('woi-seed-mini-' || s.n)::uuid, p.id, p.display_name, p.avatar_url, s.body, s.topic, s.sparks, s.grows, s.replies,
       case when s.grows >= 5 then now() - (s.n * interval '5 hours') end, true,
       now() - (s.n * interval '9 hours'), now() - (s.n * interval '4 hours')
from (values
  (1, 1, 'Tool library lockers at bus stops: borrow a drill with your transit card, return it at any stop.', 'infrastructure', 41, 7, 3),
  (2, 2, 'A "fix it" hour at every public library once a week, with volunteers who repair lamps, bikes and phones.', 'education', 28, 4, 1),
  (3, 3, 'Shade maps for hot cities: walk the coolest route, not the shortest.', 'apps', 35, 6, 2),
  (4, 4, 'School gardens that sell their extra vegetables to the cafeteria, and students run the books.', 'education', 19, 2, 0),
  (5, 5, 'Rainwater barrels painted by local artists, given free to the first 100 homes on a block that sign up together.', 'ecology', 23, 3, 1),
  (6, 6, 'Swap the parking minimum for a "bike rack minimum" in new buildings.', 'policy', 31, 5, 2),
  (7, 1, 'A neighborhood "skills board": one card per person, what you can teach in an hour.', 'philanthropy', 12, 1, 0),
  (8, 3, 'Solar charging benches in parks that also log air quality.', 'infrastructure', 17, 2, 0)
) as s(n, author_n, body, topic, sparks, grows, replies)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
on conflict (id) do nothing;

insert into public.mini_idea_replies (id, mini_id, author_id, author_name, body, is_seed, created_at)
select md5('woi-seed-mini-reply-' || s.n)::uuid, md5('woi-seed-mini-' || s.mini)::uuid, p.id, p.display_name, s.body, true, now() - (s.n * interval '3 hours')
from (values
  (1, 1, 2, 'Yes, and a small deposit on the card so tools come back.'),
  (2, 1, 4, 'Our city has smart lockers for parcels already. Could share them.'),
  (3, 1, 5, 'Start with one line as a pilot and count returns.'),
  (4, 3, 6, 'Trees plus awnings. The map could also show water fountains.'),
  (5, 3, 1, 'Would love this for walking to school.'),
  (6, 6, 2, 'Pair it with secure bike rooms, not just racks.'),
  (7, 6, 3, 'Some cities already dropped parking minimums. Worth a wiki page.'),
  (8, 2, 5, 'Repair cafes do this. A library is a great home for one.'),
  (9, 5, 4, 'Painted barrels get people talking. Nice.')
) as s(n, mini, author_n, body)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
where exists (select 1 from public.mini_ideas m where m.id = md5('woi-seed-mini-' || s.mini)::uuid)
on conflict (id) do nothing;

-- Example bills. Clearly marked: "Example State", EX- numbers, example.org links.
insert into public.bills (id, title, official_title, bill_number, jurisdiction, level, country, topic, summary, key_points,
                          case_for, case_against, sources, official_url, contact_url, stage, status_note, next_step_at, status,
                          supports, opposes, unsures, voters_established, voters_local, followers, curated_by, published_at, is_seed, created_at, updated_at)
select md5('woi-seed-bill-' || s.n)::uuid, s.title, s.official_title, s.num, 'Example State', s.level, 'US', s.topic, s.summary,
       s.points::jsonb, s.pro::jsonb, s.con::jsonb,
       jsonb_build_array(jsonb_build_object('title', 'Example: bill text', 'url', 'https://example.org/bills/' || lower(s.num))),
       'https://example.org/bills/' || lower(s.num), 'https://example.org/find-your-representative',
       s.stage, s.note, (now() + (s.n * interval '6 days'))::date, 'published',
       s.sup, s.opp, s.uns, (s.sup + s.opp + s.uns) * 8 / 10, (s.sup + s.opp + s.uns) / 3, s.followers,
       '5eed0000-0000-4000-8000-000000000001'::uuid, now() - (s.n * interval '3 days'), true,
       now() - (s.n * interval '4 days'), now() - (s.n * interval '1 day')
from (values
  (1, 'Right to repair for farm equipment', 'An act relating to fair repair of agricultural equipment', 'EX-101', 'state', 'business',
   'Makers of tractors and other farm machines would have to sell parts, tools and repair manuals to owners and independent repair shops at fair prices.',
   '["Parts, tools and manuals at fair prices","Applies to new machines sold after next July","Does not require sharing trade secrets"]',
   '[{"text":"Farmers lose days waiting for a dealer during harvest.","source":"https://example.org/evidence/repair-delays"},{"text":"Independent shops keep money in rural towns."}]',
   '[{"text":"Makers say unofficial repairs can break safety and emissions systems.","source":"https://example.org/evidence/safety-concerns"},{"text":"Could raise prices for new machines."}]',
   'committee', 'Hearing in the Agriculture Committee', 214, 61, 37, 512),
  (2, 'Free school meals for every student', 'An act to provide universal school meals', 'EX-204', 'state', 'education',
   'Every public school student would get breakfast and lunch at no cost, paid for by the state instead of by families.',
   '["Breakfast and lunch for all public school students","No forms or income checks","State pays the cost difference"]',
   '[{"text":"Removes the stigma of free-lunch lines.","source":"https://example.org/evidence/meal-stigma"},{"text":"Hungry students learn less."}]',
   '[{"text":"Costs the state budget money each year.","source":"https://example.org/evidence/meal-costs"},{"text":"Some families could already pay."}]',
   'floor', 'Full vote expected this month', 388, 142, 51, 287),
  (3, 'Let cities set lower speed limits on side streets', 'An act relating to local speed limits', 'EX-317', 'local', 'infrastructure',
   'Cities and towns could set 20 mph limits on residential streets without a costly traffic study for each street.',
   '["Applies to residential streets only","Cities choose; nothing changes unless they act","Signs required at entry points"]',
   '[{"text":"Pedestrians are far more likely to survive a crash at 20 mph than at 30 mph.","source":"https://example.org/evidence/speed-survival"}]',
   '[{"text":"Drivers may ignore limits without enforcement.","source":"https://example.org/evidence/enforcement"},{"text":"Patchwork limits could confuse visitors."}]',
   'introduced', 'Waiting for its first hearing', 96, 74, 29, 133)
) as s(n, title, official_title, num, level, topic, summary, points, pro, con, stage, note, sup, opp, uns, followers)
on conflict (id) do nothing;

insert into public.bill_updates (id, bill_id, stage, note, created_at)
select md5('woi-seed-bill-update-' || s.n)::uuid, md5('woi-seed-bill-' || s.bill)::uuid, s.stage, s.note, now() - (s.days * interval '1 day')
from (values
  (1, 1, 'introduced', 'Filed by a group of members from rural districts.', 20),
  (2, 1, 'committee', 'Sent to the Agriculture Committee.', 9),
  (3, 2, 'introduced', 'Filed with sponsors from both parties.', 30),
  (4, 2, 'committee', 'Passed the Education Committee.', 14),
  (5, 2, 'floor', 'Scheduled for a full vote.', 3),
  (6, 3, 'introduced', 'Filed after a petition from several towns.', 6)
) as s(n, bill, stage, note, days)
where exists (select 1 from public.bills b where b.id = md5('woi-seed-bill-' || s.bill)::uuid)
on conflict (id) do nothing;

-- Polls. Option counts are starting numbers for the demo (no ballots behind them).
insert into public.polls (id, question, details, kind, max_choices, scope, topic, results_mode, status, closes_at, voters, voters_established,
                          shares, is_featured, featured_at, curated, bill_id, created_by, author_name, is_seed, created_at)
select md5('woi-seed-poll2-' || s.n)::uuid, s.q, s.details, s.kind, s.maxc, s.scope, s.topic, s.mode, s.status,
       case when s.status = 'closed' then now() - interval '2 days' else now() + (s.n * interval '3 days') end,
       s.voters, s.voters * 85 / 100, s.shares, s.featured, case when s.featured then now() - (s.n * interval '1 day') end,
       s.curated, case when s.bill > 0 then md5('woi-seed-bill-' || s.bill)::uuid end,
       p.id, p.display_name, true, now() - (s.n * interval '20 hours')
from (values
  (1, 'What would most improve your neighborhood this year?', 'Pick up to two.', 'multi', 2, 'community', 'infrastructure', 'after_vote', 'open', 1, 1260, 88, true, false, 0),
  (2, 'Should every city publish its budget as a simple, searchable website?', '', 'yes_no', 1, 'world', 'policy', 'after_vote', 'open', 2, 3410, 241, true, false, 0),
  (3, 'Climate change is the most important problem my country faces.', 'Agree or disagree, from where you live.', 'scale', 1, 'world', 'ecology', 'after_vote', 'open', 3, 5120, 402, true, false, 0),
  (4, 'Which skill do you wish your school had taught you?', '', 'choice', 1, 'community', 'education', 'live', 'open', 4, 842, 57, false, false, 0),
  (5, 'Which part of the right to repair bill matters most to you?', 'A curated poll on the example bill EX-101.', 'choice', 1, 'community', 'business', 'after_vote', 'open', 1, 318, 12, false, true, 1),
  (6, 'Would you use a shared tool library if one opened near you?', '', 'yes_no', 1, 'community', 'philanthropy', 'after_vote', 'closed', 2, 955, 34, false, false, 0)
) as s(n, q, details, kind, maxc, scope, topic, mode, status, author_n, voters, shares, featured, curated, bill)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
on conflict (id) do nothing;

insert into public.poll_options (id, poll_id, label, sort, votes, votes_established)
select md5('woi-seed-poll2-' || s.poll || '-' || s.sort)::uuid, md5('woi-seed-poll2-' || s.poll)::uuid, s.label, s.sort, s.votes, s.votes * 85 / 100
from (values
  (1, 0, 'Safer streets for walking and biking', 611), (1, 1, 'More trees and shade', 498), (1, 2, 'A community garden or fridge', 352),
  (1, 3, 'Better bus service', 540), (1, 4, 'A place for teens to hang out', 287),
  (2, 0, 'Yes', 2802), (2, 1, 'No', 301), (2, 2, 'Not sure', 307),
  (3, 0, 'Strongly disagree', 461), (3, 1, 'Disagree', 563), (3, 2, 'Not sure', 614), (3, 3, 'Agree', 1587), (3, 4, 'Strongly agree', 1895),
  (4, 0, 'Personal money and taxes', 352), (4, 1, 'Cooking', 121), (4, 2, 'Fixing things', 166), (4, 3, 'Speaking up at a public meeting', 203),
  (5, 0, 'Fair prices for parts', 101), (5, 1, 'Repair manuals', 79), (5, 2, 'Software tools to diagnose problems', 138),
  (6, 0, 'Yes', 701), (6, 1, 'No', 98), (6, 2, 'Not sure', 156)
) as s(poll, sort, label, votes)
where exists (select 1 from public.polls p where p.id = md5('woi-seed-poll2-' || s.poll)::uuid)
on conflict (id) do nothing;
