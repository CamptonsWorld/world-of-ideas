-- World of Ideas: demo progress for the scoreboard and Trust panels.
--
-- Run after seed_plans.sql. The four demo people finish some of each other's
-- starter tasks, the idea's founder confirms the work, and one milestone gets
-- confirmed. That pays out impact points through the same trigger real work
-- uses, so the scoreboard, Trust levels and "Active"/"Proven" stages have
-- something to show. Dates are spread over the last two months.
--
-- Safe to run more than once. It only touches demo ideas and demo people, so
-- remove_seed.sql removes it all with them.

-- 0. The demo people have been around since before their first demo work, so
--    rules that wait for an account to be a week old (feed progress, Spread)
--    treat them like any other member.
update public.profiles set created_at = now() - interval '90 days'
where is_seed and created_at > now() - interval '90 days';

-- 1. Pick about 30 starter tasks and give each to a demo person who isn't the
--    idea's founder.
with demo as (
  select id, row_number() over (order by id) - 1 as n
  from public.profiles where is_seed
),
picked as (
  select t.id, t.idea_id, i.author_id,
         row_number() over (order by md5('impact-' || t.id::text)) as k
  from public.plan_tasks t
  join public.ideas i on i.id = t.idea_id and i.is_seed
  where t.is_seed and t.status = 'open'
    -- only on the first run, so running this again changes nothing
    and not exists (select 1 from public.proofs pr where pr.id = md5('seed-proof-' || t.id::text)::uuid)
    and not exists (select 1 from public.plan_tasks x join public.profiles px on px.id = x.claimed_by
                    where x.is_seed and x.status = 'done' and px.is_seed)
),
chosen as (
  select p.*, (select d.id from demo d
               where d.id <> p.author_id
               order by (d.n + p.k) % (select count(*) from demo) limit 1) as worker
  from picked p
  where p.k <= 30
)
update public.plan_tasks t
   set status = 'done', claimed_by = c.worker,
       claimed_at = now() - interval '10 days', done_at = now() - interval '2 days'
  from chosen c
 where t.id = c.id and c.worker is not null
   and not exists (select 1 from public.proofs pr where pr.task_id = t.id);

-- 2. Each finished task gets a proof, then its founder confirms it.
insert into public.proofs (id, idea_id, task_id, submitted_by, kind, note, status, created_at)
select md5('seed-proof-' || t.id::text)::uuid, t.idea_id, t.id, t.claimed_by, 'note',
       'Done. Notes and photos are in the idea''s wiki.', 'pending', now() - interval '3 days'
from public.plan_tasks t
join public.ideas i on i.id = t.idea_id and i.is_seed
join public.profiles p on p.id = t.claimed_by and p.is_seed
where t.is_seed and t.status = 'done'
on conflict (id) do nothing;

update public.proofs pr
   set status = 'confirmed', reviewed_by = i.author_id, reviewed_at = now() - interval '2 days'
  from public.ideas i
 where pr.idea_id = i.id and i.is_seed and pr.status = 'pending'
   and pr.id = md5('seed-proof-' || pr.task_id::text)::uuid;

-- The people who did the work count as contributors on those ideas.
select public.woi_upsert_commitment(t.claimed_by, 'idea', t.idea_id, 'contribute', null)
from public.plan_tasks t
join public.profiles p on p.id = t.claimed_by and p.is_seed
where t.is_seed and t.status = 'done';

-- 3. One idea finishes its first milestone: every remaining task on it is done
--    by a demo helper, then a milestone proof is confirmed.
with target as (
  select m.id as milestone_id, m.idea_id, i.author_id
  from public.plan_milestones m
  join public.ideas i on i.id = m.idea_id and i.is_seed
  where m.is_seed and m.position = (select min(position) from public.plan_milestones x where x.idea_id = m.idea_id)
    and exists (select 1 from public.plan_tasks t where t.milestone_id = m.id and t.status = 'done')
  order by md5('milestone-' || m.id::text)
  limit 1
),
helper as (
  select (select p.id from public.profiles p, target where p.is_seed and p.id <> target.author_id
          order by p.id limit 1) as id
)
update public.plan_tasks t
   set status = 'done', claimed_by = helper.id, claimed_at = now() - interval '9 days', done_at = now() - interval '1 day'
  from target, helper
 where t.milestone_id = target.milestone_id and t.status <> 'done';

insert into public.proofs (id, idea_id, task_id, submitted_by, kind, note, status, created_at)
select md5('seed-proof-' || t.id::text)::uuid, t.idea_id, t.id, t.claimed_by, 'note',
       'Done. Notes and photos are in the idea''s wiki.', 'pending', now() - interval '2 days'
from public.plan_tasks t
join public.profiles p on p.id = t.claimed_by and p.is_seed
where t.is_seed and t.status = 'done'
on conflict (id) do nothing;

update public.proofs pr
   set status = 'confirmed', reviewed_by = i.author_id, reviewed_at = now() - interval '1 day'
  from public.ideas i
 where pr.idea_id = i.id and i.is_seed and pr.status = 'pending'
   and pr.id = md5('seed-proof-' || pr.task_id::text)::uuid;

insert into public.proofs (id, idea_id, milestone_id, submitted_by, kind, note, status, created_at)
select md5('seed-milestone-' || m.id::text)::uuid, m.idea_id, m.id, i.author_id, 'note',
       'First milestone reached. Results are written up in the wiki.', 'pending', now() - interval '1 day'
from public.plan_milestones m
join public.ideas i on i.id = m.idea_id and i.is_seed
where m.is_seed and m.status = 'open'
  and not exists (select 1 from public.plan_tasks t where t.milestone_id = m.id and t.status <> 'done')
  and exists (select 1 from public.plan_tasks t where t.milestone_id = m.id)
on conflict (id) do nothing;

-- A helper (not the founder, who sent it) confirms the milestone.
update public.proofs pr
   set status = 'confirmed',
       reviewed_by = (select t.claimed_by from public.plan_tasks t where t.milestone_id = pr.milestone_id
                      and t.claimed_by <> pr.submitted_by limit 1),
       reviewed_at = now()
 where pr.milestone_id is not null and pr.status = 'pending'
   and pr.id = md5('seed-milestone-' || pr.milestone_id::text)::uuid;

update public.plan_milestones m set status = 'done', completed_at = now()
  from public.proofs pr
 where pr.milestone_id = m.id and pr.status = 'confirmed' and m.status = 'open' and m.is_seed;

-- 4. Spread the demo points over the last two months, more of them recent,
--    so "this week" and "this month" differ from "all time".
update public.impact_events e
   set created_at = now() - (power((abs(hashtext(e.id::text)) % 1000) / 1000.0, 2) * 60 * interval '1 day')
                          - ((abs(hashtext(e.source_id::text)) % 20) * interval '1 hour')
  from public.profiles p
 where p.id = e.user_id and p.is_seed and e.created_at > now() - interval '1 hour';

-- 5. Demo teammates vouch for each other's skills.
insert into public.skill_vouches (voucher_id, user_id, skill, idea_id)
select a.id, b.id, s.skill, public.woi_worked_together(a.id, b.id)
from public.profiles a
join public.profiles b on b.is_seed and b.id <> a.id
cross join lateral (values ('organizing'), ('research'), ('design')) s(skill)
where a.is_seed and public.woi_worked_together(a.id, b.id) is not null
  and abs(hashtext(a.id::text || b.id::text || s.skill)) % 3 <> 0
on conflict (voucher_id, user_id, skill) do nothing;
