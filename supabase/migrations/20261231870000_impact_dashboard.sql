-- =============================================================================
-- World of Ideas: the public impact dashboard
-- =============================================================================
-- One read-only function, impact_dashboard(), gives the public totals that the
-- Impact page shows: tasks done, hours given, missions completed, events held,
-- people helping, places, a 12-month trend, top themes and recent wins.
--
-- Privacy rules:
--   * Only totals and titles of things that are already public (ideas,
--     missions, events). No names, no exact places, no per-person numbers.
--   * A city is listed only once 3 or more different people have done
--     something there, so a single volunteer can't be picked out.
--   * Private clubs never show up in a club's numbers for outsiders.
--
-- Demo content (is_seed rows and demo accounts) is left out unless the caller
-- asks for examples (p_examples => true). The page asks for examples only while
-- the real totals are still empty, and labels them "Example numbers".
--
-- Hours: "volunteer hours" are the hours organizers checked people in for at
-- volunteer events. "Task hours" are an estimate from each finished task's and
-- mission's size (an hour = 1, a day = 6, a week = 20), and the page says so.
--
-- The answer is kept for 10 minutes in impact_snapshots so a busy page doesn't
-- recount everything on every visit.
-- =============================================================================

create table public.impact_snapshots (
  key         text primary key,
  data        jsonb not null,
  computed_at timestamptz not null default now()
);
alter table public.impact_snapshots enable row level security;
revoke all on public.impact_snapshots from anon, authenticated;

create function public.woi_effort_hours(p_size text)
returns numeric language sql immutable as $$
  select case p_size when 'hour' then 1 when 'day' then 6 when 'week' then 20 else 1 end::numeric;
$$;

-- Counts everything from scratch. Called by impact_dashboard() when its cached
-- copy is older than 10 minutes.
create function public.woi_impact_compute(p_group_id uuid, p_examples boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_since timestamptz := date_trunc('month', now()) - interval '11 months';
  v jsonb;
begin
  with
  -- Finished plan tasks on ideas. Club view: ideas the club tagged, or tasks done by its members.
  tasks as (
    select t.id, t.done_at as at, t.size, i.category, coalesce(t.city, i.city) as city, t.claimed_by as person,
           i.title as idea_title, i.id as idea_id
    from public.plan_tasks t
    join public.ideas i on i.id = t.idea_id
    left join public.profiles p on p.id = t.claimed_by
    where t.status = 'done' and t.done_at is not null
      and (p_examples or (not t.is_seed and not i.is_seed and not coalesce(p.is_seed, false)))
      and (p_group_id is null or exists (
            select 1 from public.impact_events ie where ie.source_id = t.id and ie.group_id = p_group_id and ie.reversed_at is null)
          or exists (select 1 from public.group_members gm where gm.group_id = p_group_id and gm.user_id = t.claimed_by))
  ),
  -- Missions whose work was approved.
  claims as (
    select c.id, coalesce(c.decided_at, c.updated_at) as at, m.effort as size, m.category, m.city, c.user_id as person,
           m.id as mission_id, m.title as mission_title, m.kind
    from public.mission_claims c
    join public.missions m on m.id = c.mission_id
    left join public.profiles p on p.id = c.user_id
    where c.status = 'approved' and m.status <> 'removed'
      and (p_examples or (not m.is_seed and not coalesce(p.is_seed, false)))
      and (p_group_id is null or m.group_id = p_group_id)
  ),
  missions_done as (
    select m.id, m.updated_at as at, m.title, m.city
    from public.missions m
    where m.status = 'done' and (p_examples or not m.is_seed)
      and (p_group_id is null or m.group_id = p_group_id)
  ),
  -- Checked-in volunteer hours.
  hours as (
    select s.event_id, s.user_id as person, s.hours, coalesce(s.checked_in_at, e.ends_at) as at, e.city, e.kind
    from public.event_signups s
    join public.volunteer_events e on e.id = s.event_id
    left join public.profiles p on p.id = s.user_id
    where s.status = 'attended' and s.hours is not null and e.status <> 'cancelled'
      and (p_examples or (not e.is_seed and not coalesce(p.is_seed, false)))
      and (p_group_id is null or e.group_id = p_group_id)
  ),
  events_held as (
    select e.id, e.ends_at as at, e.title, e.city
    from public.volunteer_events e
    where e.status <> 'cancelled' and e.ends_at <= now()
      and exists (select 1 from public.event_signups s where s.event_id = e.id and s.status = 'attended')
      and (p_examples or not e.is_seed)
      and (p_group_id is null or e.group_id = p_group_id)
  ),
  roles_done as (
    select a.id, a.updated_at as at, a.applicant_id as person
    from public.role_applications a
    join public.roles r on r.id = a.role_id
    left join public.profiles p on p.id = a.applicant_id
    where a.status = 'completed' and r.status <> 'removed'
      and (p_examples or not coalesce(p.is_seed, false))
      and (p_group_id is null or r.group_id = p_group_id)
  ),
  people as (
    select person, city from tasks
    union all select person, city from claims
    union all select person, city from hours
    union all select person, null from roles_done
  ),
  cities as (
    select initcap(trim(city)) as city, count(distinct person) as people
    from people where person is not null and nullif(trim(coalesce(city, '')), '') is not null
    group by 1
  ),
  months as (
    select generate_series(v_since, date_trunc('month', now()), interval '1 month') as m
  ),
  wins as (
    select 'task' as kind, at, idea_title as title, idea_id as ref_id, city from tasks
    union all select 'mission', at, title, id, city from missions_done
    union all select 'event', at, title, id, city from events_held
  )
  select jsonb_build_object(
    'tasks_done', (select count(*) from tasks),
    'missions_completed', (select count(*) from missions_done),
    'mission_jobs_approved', (select count(*) from claims),
    'volunteer_hours', (select coalesce(sum(hours), 0) from hours),
    'task_hours_estimate', (select coalesce(sum(public.woi_effort_hours(size)), 0) from tasks)
                           + (select coalesce(sum(public.woi_effort_hours(size)), 0) from claims),
    'events_held', (select count(*) from events_held),
    'roles_completed', (select count(*) from roles_done),
    'people_helping', (select count(distinct person) from people where person is not null),
    'ideas_moving', (select count(distinct idea_id) from tasks),
    'places', (select count(*) from cities where people >= 3),
    'top_places', coalesce((select jsonb_agg(jsonb_build_object('city', city, 'people', people) order by people desc, city)
                            from (select * from cities where people >= 3 order by people desc, city limit 8) c), '[]'::jsonb),
    'by_month', (select jsonb_agg(jsonb_build_object(
                    'month', to_char(mo.m, 'YYYY-MM'),
                    'tasks', (select count(*) from tasks t where date_trunc('month', t.at) = mo.m)
                             + (select count(*) from claims c where date_trunc('month', c.at) = mo.m),
                    'hours', (select coalesce(sum(h.hours), 0) from hours h where date_trunc('month', h.at) = mo.m),
                    'missions', (select count(*) from missions_done d where date_trunc('month', d.at) = mo.m)
                  ) order by mo.m) from months mo),
    'by_theme', coalesce((select jsonb_agg(jsonb_build_object('category', category, 'count', n) order by n desc, category)
                          from (select category, count(*) n from tasks group by 1 order by 2 desc, 1 limit 8) x), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'at', at, 'title', title, 'ref_id', ref_id) order by at desc)
                        from (select * from wins where at is not null order by at desc limit 10) w), '[]'::jsonb),
    'examples', p_examples,
    'computed_at', now()
  ) into v;
  return v;
end $$;

-- The page's one call. p_group_id narrows it to one club's work.
create function public.impact_dashboard(p_group_id uuid default null, p_examples boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := coalesce(p_group_id::text, 'all') || ':' || case when coalesce(p_examples, false) then 'ex' else 'real' end;
  v_snap public.impact_snapshots;
  v jsonb;
begin
  if p_group_id is not null and not exists (
       select 1 from public.groups g where g.id = p_group_id
         and (g.is_public or public.is_group_member(g.id, auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()))) then
    raise exception 'this club is private';
  end if;
  select * into v_snap from public.impact_snapshots where key = v_key;
  if v_snap.key is not null and v_snap.computed_at > now() - interval '10 minutes' then
    return v_snap.data;
  end if;
  v := public.woi_impact_compute(p_group_id, coalesce(p_examples, false));
  insert into public.impact_snapshots (key, data, computed_at) values (v_key, v, now())
  on conflict (key) do update set data = excluded.data, computed_at = excluded.computed_at;
  return v;
end $$;

revoke execute on function public.woi_impact_compute(uuid, boolean) from public, anon, authenticated;
grant execute on function public.impact_dashboard(uuid, boolean) to anon, authenticated;

-- Feature switch: hidden until its wave (src/features.jsx). Opens with Founding members.
insert into public.feature_flags (key, label, description, state, sort) values
  ('impact_dashboard', 'Impact dashboard', 'Public totals: tasks done, hours given, missions completed.', 'off', 35)
on conflict (key) do nothing;
insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m1', 'impact_dashboard', 'on', '')
on conflict do nothing;
