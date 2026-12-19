-- World of Ideas: demo plans for the solarpunk starter set.
--
-- Run after seed_solarpunk.sql. Each starter idea's text already has a
-- numbered "THE PLAN" section, a "FIRST 90 DAYS" list and a "HOW WE KNOW IT'S
-- WORKING" paragraph. This turns them into a real plan: the plan steps become
-- milestones and the first-90-day items become claimable tasks, so the Plan
-- tab, the Join button and the "Needs you" feed have something to show.
--
-- Safe to run more than once. Everything here is is_seed and hangs off the
-- demo ideas, so remove_seed.sql removes it with them.

with src as (
  select i.id, i.author_id, i.city, i.description,
         substring(i.markdown_body from 'THE PLAN\n(.*?)\n\nWHERE AI HELPS') as plan_txt,
         substring(i.markdown_body from E'HOW WE KNOW IT''S WORKING\n(.*?)\n\nHOW IT''S FUNDED') as measure
  from public.ideas i
  where i.is_seed and i.idea_data ->> 'starterSet' = 'solarpunk'
)
insert into public.plans (idea_id, goal, success_measure, template, created_by, is_seed)
select id, coalesce(description, ''), coalesce(trim(measure), ''), 'starter', author_id, true
from src
where plan_txt is not null
on conflict (idea_id) do update set
  goal = excluded.goal, success_measure = excluded.success_measure
where public.plans.is_seed;

with src as (
  select i.id, i.author_id,
         substring(i.markdown_body from 'THE PLAN\n(.*?)\n\nWHERE AI HELPS') as plan_txt
  from public.ideas i
  where i.is_seed and i.idea_data ->> 'starterSet' = 'solarpunk'
),
lines as (
  select s.id as idea_id, s.author_id, l.n,
         regexp_replace(trim(l.line), '^[0-9]+\.\s*', '') as line
  from src s,
       lateral regexp_split_to_table(s.plan_txt, '\n') with ordinality as l(line, n)
  where trim(l.line) <> ''
)
insert into public.plan_milestones (id, idea_id, title, done_when, position, created_by, is_seed)
select md5('woi-plan-ms-' || idea_id || '-' || n)::uuid, idea_id,
       case when position(':' in line) between 2 and 60 then split_part(line, ':', 1) else left(line, 60) end,
       case when position(':' in line) between 2 and 60 then trim(substr(line, position(':' in line) + 1)) else line end,
       n, author_id, true
from lines
on conflict (id) do update set title = excluded.title, done_when = excluded.done_when, position = excluded.position
where public.plan_milestones.is_seed;

with src as (
  select i.id, i.author_id, i.city,
         substring(i.markdown_body from 'FIRST 90 DAYS\n(.*?)\n\nHOW WE KNOW') as first90
  from public.ideas i
  where i.is_seed and i.idea_data ->> 'starterSet' = 'solarpunk'
),
lines as (
  select s.id as idea_id, s.author_id, s.city, l.n,
         regexp_replace(regexp_replace(trim(l.line), '^[•*-]\s*', ''), '\.$', '') as line
  from src s,
       lateral regexp_split_to_table(s.first90, '\n') with ordinality as l(line, n)
  where trim(l.line) <> ''
)
insert into public.plan_tasks (id, idea_id, milestone_id, title, details, size, is_remote, city, position, created_by, is_seed)
select md5('woi-plan-task-' || idea_id || '-' || n)::uuid, idea_id,
       md5('woi-plan-ms-' || idea_id || '-1')::uuid,
       left(line, 200), 'Part of the first 90 days.', 'week',
       city is null, city, n, author_id, true
from lines
where exists (select 1 from public.plan_milestones m where m.id = md5('woi-plan-ms-' || idea_id || '-1')::uuid)
on conflict (id) do update set title = excluded.title, position = excluded.position
where public.plan_tasks.is_seed;
