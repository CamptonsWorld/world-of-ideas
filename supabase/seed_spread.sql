-- World of Ideas: demo Spread points, so the "Spreading ideas" board has
-- something to show at launch next to real people's scores.
--
-- Demo events only (is_seed = true): upvotes between the four demo people on
-- the demo comments, and some demo ideas they brought each other to. They are
-- not real votes or visits. Dates are spread over the last month.
--
-- Safe to run more than once. remove_seed.sql removes it with the demo people.

-- Only the four original demo people, and seed.sql's seven comments, count
-- here. The bigger demo crowd in seed_comments.sql would otherwise swamp the
-- board with demo scores.
-- 1. Upvotes on the demo comments from the other demo people.
insert into public.spread_events (user_id, kind, points, source_type, source_id, actor_id, idea_id, is_seed, created_at)
with original(id) as (values ('5eed0000-0000-4000-8000-000000000001'::uuid), ('5eed0000-0000-4000-8000-000000000002'::uuid),
                             ('5eed0000-0000-4000-8000-000000000003'::uuid), ('5eed0000-0000-4000-8000-000000000004'::uuid))
select c.user_id, 'comment_upvoted', 1, 'idea_comment', c.id, v.id, c.idea_id, true,
       now() - ((abs(hashtext(c.id::text || v.id::text)) % 28) * interval '1 day') - interval '2 hours'
from public.idea_comments c
join public.profiles a on a.id = c.user_id and a.is_seed
join public.profiles v on v.is_seed and v.id <> c.user_id
where c.id in (select md5('woi-seed-comment-' || g)::uuid from generate_series(1, 7) g) and v.id in (select id from original)
  and abs(hashtext(c.id::text || v.id::text || 'up')) % 3 <> 0
on conflict (user_id, kind, source_type, source_id, actor_id) do nothing;

-- 2. Demo ideas that one demo person brought another to, and they joined in.
insert into public.spread_events (user_id, kind, points, source_type, source_id, actor_id, idea_id, is_seed, created_at)
with original(id) as (values ('5eed0000-0000-4000-8000-000000000001'::uuid), ('5eed0000-0000-4000-8000-000000000002'::uuid),
                             ('5eed0000-0000-4000-8000-000000000003'::uuid), ('5eed0000-0000-4000-8000-000000000004'::uuid))
select s.id, 'share_engaged', 3, 'seed_share', i.id, v.id, i.id, true,
       now() - ((abs(hashtext(i.id::text || v.id::text)) % 30) * interval '1 day') - interval '5 hours'
from public.ideas i
join public.profiles s on s.is_seed and s.id = i.author_id
join public.profiles v on v.is_seed and v.id <> s.id
where i.is_seed and v.id in (select id from original) and abs(hashtext(i.id::text || v.id::text || 'share')) % 7 = 0
on conflict (user_id, kind, source_type, source_id, actor_id) do nothing;

-- 3. The cached totals.
update public.profiles p
set spread_points = coalesce((select sum(e.points) from public.spread_events e
                              where e.user_id = p.id and e.reversed_at is null), 0)
where p.is_seed;
