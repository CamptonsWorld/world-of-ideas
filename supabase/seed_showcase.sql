-- World of Ideas: demo links, work and badges for the four demo people.
--
-- Run after seed_impact.sql (and seed_events.sql / seed_roles.sql if you use
-- them). Proofs are real where they can be: work linked to a demo idea is
-- proven because the person really has confirmed work there, and two demo
-- teammates confirm one piece each. The personal sites use reserved
-- example.org addresses, so no real stranger's page is ever claimed.
--
-- Safe to run more than once. Every row is is_seed (or hangs off a demo
-- person), so remove_seed.sql removes it all with them.

-- 1. Links ------------------------------------------------------------------------
insert into public.profile_links (user_id, url, label, position, is_seed)
select v.uid::uuid, v.url, v.label, v.pos, true
from (values
  ('5eed0000-0000-4000-8000-000000000001', 'https://nova-scout.example.org', 'Field notes', 1),
  ('5eed0000-0000-4000-8000-000000000001', 'https://www.linkedin.com/in/woi-demo-nova-scout', null, 2),
  ('5eed0000-0000-4000-8000-000000000001', 'https://www.youtube.com/@woi-demo-nova', 'Rooftop farm videos', 3),
  ('5eed0000-0000-4000-8000-000000000002', 'https://github.com/woi-demo-atlas', null, 1),
  ('5eed0000-0000-4000-8000-000000000002', 'https://atlas-coder.example.org', 'Blog', 2),
  ('5eed0000-0000-4000-8000-000000000002', 'https://www.linkedin.com/in/woi-demo-atlas-coder', null, 3),
  ('5eed0000-0000-4000-8000-000000000002', 'https://huggingface.co/woi-demo-atlas', null, 4),
  ('5eed0000-0000-4000-8000-000000000003', 'https://www.linkedin.com/in/woi-demo-luna-legal', null, 1),
  ('5eed0000-0000-4000-8000-000000000003', 'https://luna-legal.example.org/open-licenses', 'Open license notes', 2),
  ('5eed0000-0000-4000-8000-000000000003', 'https://orcid.org/0000-0000-0000-0000', 'Papers', 3),
  ('5eed0000-0000-4000-8000-000000000004', 'https://sol-invictus.example.org', 'Solar build log', 1),
  ('5eed0000-0000-4000-8000-000000000004', 'https://github.com/woi-demo-sol', null, 2),
  ('5eed0000-0000-4000-8000-000000000004', 'https://www.behance.net/woi-demo-sol', 'Sketches', 3)
) as v(uid, url, label, pos)
join public.profiles p on p.id = v.uid::uuid and p.is_seed
on conflict (user_id, url) do nothing;

-- The example.org sites "link back" to their profiles.
update public.profile_links set proof_status = 'proven', proof_method = 'link_back',
  proof_detail = 'The page links back to this profile', proven_at = now() - interval '20 days', checked_at = now() - interval '20 days'
where is_seed and url like 'https://%.example.org%' and proof_status <> 'proven';

-- 2. Work ---------------------------------------------------------------------------
-- Each person's first piece is the demo idea they did the most confirmed work on.
with best as (
  select distinct on (e.user_id) e.user_id, e.idea_id, i.title
  from public.impact_events e
  join public.ideas i on i.id = e.idea_id and i.is_seed
  join public.profiles p on p.id = e.user_id and p.is_seed
  where e.reversed_at is null
  group by e.user_id, e.idea_id, i.title
  order by e.user_id, sum(e.points) desc, e.idea_id
)
insert into public.portfolio_items (id, user_id, kind, title, summary, role, skills, idea_id, featured, position, started_on, is_seed)
select md5('seed-work-idea-' || b.user_id::text)::uuid, b.user_id, 'project', left(b.title, 90),
       'Took on tasks from the plan here and saw them through until the founder confirmed them.',
       'Crew member', array['Planning', 'Follow-through'], b.idea_id, true, 0,
       (current_date - interval '60 days')::date, true
from best b
on conflict (id) do nothing;

insert into public.portfolio_items (id, user_id, kind, title, summary, url, image_url, role, skills, started_on, ended_on, featured, position, is_seed)
select md5('seed-work-' || v.n)::uuid, v.uid::uuid, v.kind, v.title, v.summary, v.url, v.img, v.role,
       v.skills, v.started::date, v.ended::date, v.featured, v.pos, true
from (values
  (1, '5eed0000-0000-4000-8000-000000000001', 'project', 'Rooftop farm on a 1960s parking garage',
   'Turned 1,200 square metres of empty roof into raised beds and a drip system. It feeds a weekly market for 40 families.',
   'https://nova-scout.example.org/rooftop', 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=900&q=70',
   'Lead designer', array['Hydroponics', 'Urban Planning'], '2025-03-01', '2026-06-30', true, 1),
  (2, '5eed0000-0000-4000-8000-000000000001', 'talk', 'Green roofs for renters',
   'A 20 minute talk at a city council work session on letting renters start roof gardens.',
   'https://www.youtube.com/@woi-demo-nova', null, 'Speaker', array['Public speaking'], '2026-02-12', null, false, 2),
  (3, '5eed0000-0000-4000-8000-000000000002', 'code', 'quorum-kit: votes for small groups',
   'A tiny library for one-person-one-vote polls with quorum and time limits, used by three neighbourhood groups.',
   'https://github.com/woi-demo-atlas/quorum-kit', 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=70',
   'Maintainer', array['Rust', 'DAO Governance'], '2024-09-01', null, true, 1),
  (4, '5eed0000-0000-4000-8000-000000000002', 'writing', 'What we learned running a co-op on a shared spreadsheet',
   'A long write-up on keeping a 30 person co-op honest without fancy tools.',
   'https://atlas-coder.example.org/co-op-spreadsheet', null, 'Author', array['Writing'], '2026-01-20', null, false, 2),
  (5, '5eed0000-0000-4000-8000-000000000003', 'research', 'Open licenses for community hardware',
   'A plain-language comparison of CERN-OHL, CC BY-SA and MIT for groups sharing hardware designs.',
   'https://luna-legal.example.org/open-licenses', null, 'Author', array['IP Law', 'Contracts'], '2025-11-01', '2026-01-15', true, 1),
  (6, '5eed0000-0000-4000-8000-000000000004', 'project', 'Solar kits for twelve Phoenix bus shelters',
   'Designed a bolt-on panel and battery kit that keeps shelter lights and fans running through summer nights.',
   'https://sol-invictus.example.org/bus-shelters', 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=900&q=70',
   'Energy engineer', array['Photovoltaics', 'Battery Storage'], '2025-05-01', '2026-04-01', true, 1),
  (7, '5eed0000-0000-4000-8000-000000000004', 'award', 'Community Energy Prize, runner-up',
   'For the bus shelter kits, from a regional clean energy fund.',
   null, null, null, array['Grid Systems'], '2026-05-20', null, false, 2)
) as v(n, uid, kind, title, summary, url, img, role, skills, started, ended, featured, pos)
join public.profiles p on p.id = v.uid::uuid and p.is_seed
on conflict (id) do nothing;

-- The personal-site pieces link back too.
update public.portfolio_items set proof_status = 'proven', proof_method = 'link_back',
  proof_detail = 'The page links back to this profile', proven_at = now() - interval '18 days', checked_at = now() - interval '18 days'
where is_seed and url like 'https://%.example.org%' and proof_status <> 'proven'
  and id in (md5('seed-work-1')::uuid, md5('seed-work-6')::uuid);

-- 3. Teammates confirm --------------------------------------------------------------
insert into public.portfolio_confirmations (item_id, confirmer_id, status, note, is_seed, created_at, responded_at)
select md5('seed-work-' || v.n)::uuid, v.who::uuid, v.status, v.note, true, now() - interval '12 days', case when v.status <> 'asked' then now() - interval '11 days' end
from (values
  (3, '5eed0000-0000-4000-8000-000000000004', 'confirmed', 'We used it for our shelter votes.'),
  (3, '5eed0000-0000-4000-8000-000000000001', 'confirmed', null),
  (5, '5eed0000-0000-4000-8000-000000000002', 'confirmed', 'Luna wrote the whole comparison.'),
  (5, '5eed0000-0000-4000-8000-000000000004', 'confirmed', null),
  (5, '5eed0000-0000-4000-8000-000000000001', 'asked', null),
  (2, '5eed0000-0000-4000-8000-000000000003', 'asked', null)
) as v(n, who, status, note)
where exists (select 1 from public.portfolio_items i where i.id = md5('seed-work-' || v.n)::uuid)
on conflict (item_id, confirmer_id) do nothing;
select public.woi_recount_confirmations(id) from public.portfolio_items where is_seed;

-- 4. Badges ---------------------------------------------------------------------------
-- Team badges a few demo people were "given", then everything earned is worked out.
insert into public.badge_awards (user_id, badge_key, tier, progress, note, earned_at, tier_at)
select v.uid::uuid, v.key, 1, 1, v.note, now() - interval '30 days', now() - interval '30 days'
from (values
  ('5eed0000-0000-4000-8000-000000000001', 'launch_crew', 'Tested the first plans and tasks.'),
  ('5eed0000-0000-4000-8000-000000000002', 'bug_hunter', 'Found a vote counting bug.'),
  ('5eed0000-0000-4000-8000-000000000003', 'guide_author', 'Wrote the licenses chapter.'),
  ('5eed0000-0000-4000-8000-000000000004', 'hub_lead', 'Phoenix Local Hub.')
) as v(uid, key, note)
join public.profiles p on p.id = v.uid::uuid and p.is_seed
on conflict (user_id, badge_key) do nothing;

select public.woi_refresh_all_badges();

-- Pin up to three, best first, for anyone who hasn't picked yet.
update public.profiles p set showcase_badges = coalesce((
  select array_agg(x.badge_key order by x.rn) from (
    select a.badge_key, row_number() over (order by c.staff_only desc, a.tier desc, c.sort) rn
    from public.badge_awards a join public.badge_catalog c on c.key = a.badge_key
    where a.user_id = p.id) x where x.rn <= 3), '{}')
where p.is_seed and cardinality(p.showcase_badges) = 0;
