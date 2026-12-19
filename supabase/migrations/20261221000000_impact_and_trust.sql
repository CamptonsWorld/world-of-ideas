-- =============================================================================
-- World of Ideas: impact points, Trust and the do-good scoreboard
-- =============================================================================
-- People earn impact points only for good work that someone else confirmed:
-- a task or milestone confirmed done, careful reviewing, and (later) volunteer
-- hours and completed roles. Votes, coins and self-reports never count.
--
--   impact_events   append-only record of every point, with its evidence
--   skill_vouches   "I worked with them and they're good at X", teammates only
--   profiles.impact_points  cached all-time total (the events are the truth)
--
-- Trust is the last 12 months of points at full weight plus older points at
-- half weight. Levels: Newcomer 0, Helper 50, Builder 300, Pillar 1000,
-- Mentor 3000. Points can't be bought, sent or turned into coins.
--
-- Everything here is written only by the definer functions below, the same
-- pattern as the coin ledger and the plan tables.
-- =============================================================================

-- --- Events ------------------------------------------------------------------
create table public.impact_events (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  kind           text not null check (kind in (
                   'task_done', 'milestone_done', 'review', 'volunteer_hours',
                   'event_organized', 'role_completed', 'adjustment')),
  points         integer not null check (points <> 0),
  base_points    integer not null,
  source_type    text not null,
  source_id      uuid not null,
  confirmed_by   uuid references public.profiles(id) on delete set null,
  idea_id        uuid references public.ideas(id) on delete set null,
  group_id       uuid references public.groups(id) on delete set null,
  category       text,
  city           text,
  note           text,
  reversed_at    timestamptz,
  reversed_by    uuid,
  reverse_reason text,
  created_at     timestamptz not null default now(),
  unique (user_id, kind, source_type, source_id)
);
create index idx_impact_events_user on public.impact_events (user_id, created_at desc) where reversed_at is null;
create index idx_impact_events_recent on public.impact_events (created_at desc) where reversed_at is null;
create index idx_impact_events_pair on public.impact_events (user_id, confirmed_by, created_at desc);
create index idx_impact_events_idea on public.impact_events (idea_id);
create index idx_impact_events_group on public.impact_events (group_id);

alter table public.profiles add column impact_points integer not null default 0;
create index idx_profiles_impact on public.profiles (impact_points desc);

-- The browser can't write the cached total.
create function public.woi_protect_profile_impact()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.impact_points := 0;
    else
      new.impact_points := old.impact_points;
    end if;
  end if;
  return new;
end $$;
create trigger trg_profiles_protect_impact
  before insert or update on public.profiles
  for each row execute function public.woi_protect_profile_impact();

-- --- Point rules ---------------------------------------------------------------
create function public.woi_task_points(p_size text)
returns integer language sql immutable as $$
  select case p_size when 'week' then 100 when 'day' then 30 else 10 end;
$$;

create function public.woi_trust_level(p_score integer)
returns text language sql immutable as $$
  select case
    when p_score >= 3000 then 'mentor'
    when p_score >= 1000 then 'pillar'
    when p_score >= 300  then 'builder'
    when p_score >= 50   then 'helper'
    else 'newcomer'
  end;
$$;

create function public.woi_trust_score(p_user_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(round(sum(
           case when e.created_at > now() - interval '12 months' then e.points else e.points / 2.0 end
         )), 0)::integer
  from public.impact_events e
  where e.user_id = p_user_id and e.reversed_at is null;
$$;

-- Records one award. The same source can only pay the same person once for the
-- same kind. From one confirmer, points to the same person halve after the
-- third confirmation in 30 days, so two friends can't farm each other.
create function public.woi_award_impact(
  p_user_id uuid, p_kind text, p_points integer, p_source_type text, p_source_id uuid,
  p_confirmed_by uuid default null, p_idea_id uuid default null, p_group_id uuid default null,
  p_city text default null, p_note text default null
) returns integer language plpgsql security definer set search_path = public as $$
declare
  v_points integer := p_points;
  v_pairs integer;
  v_category text;
  v_city text := nullif(trim(coalesce(p_city, '')), '');
  v_inserted integer;
begin
  if p_user_id is null or coalesce(p_points, 0) <= 0 then return 0; end if;
  if p_confirmed_by is not null and p_confirmed_by <> p_user_id then
    select count(*) into v_pairs from public.impact_events
    where user_id = p_user_id and confirmed_by = p_confirmed_by
      and reversed_at is null and created_at > now() - interval '30 days';
    if v_pairs >= 3 then v_points := greatest(1, ceil(p_points / 2.0)::integer); end if;
  end if;
  if p_idea_id is not null then
    select i.category into v_category from public.ideas i where i.id = p_idea_id;
  end if;

  insert into public.impact_events (user_id, kind, points, base_points, source_type, source_id,
                                    confirmed_by, idea_id, group_id, category, city, note)
  values (p_user_id, p_kind, v_points, p_points, p_source_type, p_source_id,
          p_confirmed_by, p_idea_id, p_group_id, v_category, v_city, left(p_note, 200))
  on conflict (user_id, kind, source_type, source_id) do nothing
  returning points into v_inserted;

  if v_inserted is null then return 0; end if;
  update public.profiles set impact_points = impact_points + v_inserted where id = p_user_id;
  return v_inserted;
end $$;

-- --- Confirmed proof pays out ------------------------------------------------------
-- Task: the person who did it gets 10/30/100 by size. Milestone: everyone who
-- finished a task on it, and whoever sent the milestone proof, gets 50. The
-- reviewer gets 2, up to 20 a day.
create function public.woi_impact_on_proof()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_task public.plan_tasks;
  v_title text;
  v_user uuid;
  v_today integer;
begin
  if new.status <> 'confirmed' or old.status = 'confirmed' then return new; end if;

  if new.task_id is not null then
    select * into v_task from public.plan_tasks where id = new.task_id;
    perform public.woi_award_impact(new.submitted_by, 'task_done', public.woi_task_points(v_task.size),
      'proof', new.id, new.reviewed_by, new.idea_id, null,
      case when v_task.is_remote then null else v_task.city end, v_task.title);
  else
    select title into v_title from public.plan_milestones where id = new.milestone_id;
    for v_user in
      select t.claimed_by from public.plan_tasks t
      where t.milestone_id = new.milestone_id and t.status = 'done' and t.claimed_by is not null
      union
      select new.submitted_by
    loop
      perform public.woi_award_impact(v_user, 'milestone_done', 50, 'milestone', new.milestone_id,
        new.reviewed_by, new.idea_id, null, null, v_title);
    end loop;
  end if;

  if new.reviewed_by is not null then
    select coalesce(sum(points), 0) into v_today from public.impact_events
    where user_id = new.reviewed_by and kind = 'review' and created_at > now() - interval '1 day';
    if v_today < 20 then
      perform public.woi_award_impact(new.reviewed_by, 'review', 2, 'proof', new.id,
        null, new.idea_id, null, null, coalesce(v_task.title, v_title));
    end if;
  end if;
  return new;
end $$;
create trigger trg_proofs_impact
  after update of status on public.proofs
  for each row execute function public.woi_impact_on_proof();

-- --- Staff can take points back -----------------------------------------------------
create function public.reverse_impact(p_event_id uuid, p_reason text)
returns public.impact_events language plpgsql security definer set search_path = public as $$
declare v_event public.impact_events;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'only moderators can reverse points';
  end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'say why'; end if;
  update public.impact_events
     set reversed_at = now(), reversed_by = auth.uid(), reverse_reason = left(trim(p_reason), 300)
   where id = p_event_id and reversed_at is null
  returning * into v_event;
  if not found then raise exception 'nothing to reverse'; end if;
  update public.profiles set impact_points = impact_points - v_event.points where id = v_event.user_id;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_event.user_id, auth.uid(), 'impact_reversed',
          'A moderator removed ' || v_event.points || ' impact points: ' || left(trim(p_reason), 120), null);
  return v_event;
end $$;

-- --- Skill vouches -------------------------------------------------------------------
create table public.skill_vouches (
  id         uuid primary key default gen_random_uuid(),
  voucher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  skill      text not null check (length(skill) between 2 and 40),
  idea_id    uuid references public.ideas(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (voucher_id, user_id, skill),
  check (voucher_id <> user_id)
);
create index idx_skill_vouches_user on public.skill_vouches (user_id, skill);

-- Someone "worked on" an idea if they finished a task there, confirmed work
-- there, or are on its crew. Two people worked together if that's true of both
-- on the same idea. Returns that idea, most recent first.
create function public.woi_worked_together(p_a uuid, p_b uuid)
returns uuid language sql stable security definer set search_path = public as $$
  with worked as (
    select t.idea_id, t.claimed_by as user_id, t.done_at as at from public.plan_tasks t where t.status = 'done'
    union all
    select p.idea_id, p.reviewed_by, p.reviewed_at from public.proofs p where p.status = 'confirmed'
    union all
    select c.space_id, c.user_id, c.updated_at from public.commitments c
    where c.space_type = 'idea' and c.level in ('crew', 'steward')
  )
  select a.idea_id from worked a join worked b on b.idea_id = a.idea_id
  where a.user_id = p_a and b.user_id = p_b
  order by greatest(a.at, b.at) desc nulls last
  limit 1;
$$;

create function public.vouch_skill(p_user_id uuid, p_skill text)
returns public.skill_vouches language plpgsql security definer set search_path = public as $$
declare
  v_skill text := lower(regexp_replace(trim(coalesce(p_skill, '')), '\s+', ' ', 'g'));
  v_idea uuid;
  v_row public.skill_vouches;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to vouch'; end if;
  if p_user_id = auth.uid() then raise exception 'you can''t vouch for yourself'; end if;
  if length(v_skill) < 2 or length(v_skill) > 40 then raise exception 'name a skill in 2 to 40 characters'; end if;
  v_idea := public.woi_worked_together(auth.uid(), p_user_id);
  if v_idea is null then
    raise exception 'you can vouch for people you have worked with on an idea';
  end if;
  if (select count(*) from public.skill_vouches where voucher_id = auth.uid() and user_id = p_user_id) >= 5 then
    raise exception 'you can vouch for up to 5 skills per person';
  end if;
  if (select count(*) from public.skill_vouches
      where voucher_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'that''s a lot of vouching for one day, try again tomorrow';
  end if;
  insert into public.skill_vouches (voucher_id, user_id, skill, idea_id)
  values (auth.uid(), p_user_id, v_skill, v_idea)
  on conflict (voucher_id, user_id, skill) do update set idea_id = excluded.idea_id
  returning * into v_row;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_user_id, auth.uid(), 'skill_vouch', 'A teammate vouched for your ' || v_skill || ' skills.', null);
  return v_row;
end $$;

create function public.unvouch_skill(p_user_id uuid, p_skill text)
returns void language sql security definer set search_path = public as $$
  delete from public.skill_vouches
  where voucher_id = auth.uid() and user_id = p_user_id
    and skill = lower(regexp_replace(trim(coalesce(p_skill, '')), '\s+', ' ', 'g'));
$$;

-- --- Reading Trust --------------------------------------------------------------------
-- One call for a profile's Trust panel: the score, the level, progress to the
-- next level, what the points came from, recent evidence, and skill vouches.
create function public.get_trust(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_score integer := public.woi_trust_score(p_user_id);
  v_level text := public.woi_trust_level(v_score);
  v_next text; v_next_at integer;
begin
  select l, a into v_next, v_next_at from (values ('helper', 50), ('builder', 300), ('pillar', 1000), ('mentor', 3000)) x(l, a)
  where a > v_score order by a limit 1;
  return jsonb_build_object(
    'score', v_score,
    'level', v_level,
    'next_level', v_next,
    'next_at', v_next_at,
    'points_all', (select coalesce(sum(points), 0) from public.impact_events where user_id = p_user_id and reversed_at is null),
    'points_30d', (select coalesce(sum(points), 0) from public.impact_events
                   where user_id = p_user_id and reversed_at is null and created_at > now() - interval '30 days'),
    'counts', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (
                 select kind, count(*) n from public.impact_events
                 where user_id = p_user_id and reversed_at is null group by kind) k),
    'recent', (select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) from (
                 select e.id, e.kind, e.points, e.note, e.created_at, e.idea_id, i.title as idea_title,
                        e.confirmed_by, cp.display_name as confirmed_by_name
                 from public.impact_events e
                 left join public.ideas i on i.id = e.idea_id
                 left join public.profiles cp on cp.id = e.confirmed_by
                 where e.user_id = p_user_id and e.reversed_at is null
                 order by e.created_at desc limit 15) r),
    'skills', (select coalesce(jsonb_agg(s order by s.n desc, s.skill), '[]'::jsonb) from (
                 select v.skill, count(*) n,
                        bool_or(v.voucher_id = auth.uid()) as mine
                 from public.skill_vouches v where v.user_id = p_user_id group by v.skill) s),
    'can_vouch', (auth.uid() is not null and auth.uid() <> p_user_id
                  and public.woi_worked_together(auth.uid(), p_user_id) is not null)
  );
end $$;

-- --- Scoreboard --------------------------------------------------------------------------
-- People, clubs or cities ranked by impact points in a period, optionally for
-- one cause (idea category). A club's score is what its members earned.
create function public.get_scoreboard(
  p_period text default 'week', p_scope text default 'people',
  p_category text default null, p_limit integer default 50
) returns table (
  rank integer, id text, name text, avatar text, points integer, actions integer, people integer
) language sql stable security definer set search_path = public as $$
  with ev as (
    select e.* from public.impact_events e
    join public.profiles p on p.id = e.user_id and not p.is_banned
    where e.reversed_at is null
      and e.created_at > case p_period when 'week' then now() - interval '7 days'
                                       when 'month' then now() - interval '30 days'
                                       else '-infinity'::timestamptz end
      and (p_category is null or e.category = p_category)
  ),
  board as (
    select ev.user_id::text as id, max(p.display_name) as name, max(p.avatar_url) as avatar,
           sum(ev.points)::integer as points, count(*)::integer as actions, 1 as people
    from ev join public.profiles p on p.id = ev.user_id
    where p_scope = 'people'
    group by ev.user_id
    union all
    select g.id::text, max(g.name), max(coalesce(g.banner_url, g.badge)),
           sum(ev.points)::integer, count(*)::integer, count(distinct ev.user_id)::integer
    from ev join public.group_members gm on gm.user_id = ev.user_id
    join public.groups g on g.id = gm.group_id and g.is_public
    where p_scope = 'clubs'
    group by g.id
    union all
    select lower(ev.city), max(ev.city), null,
           sum(ev.points)::integer, count(*)::integer, count(distinct ev.user_id)::integer
    from ev
    where p_scope = 'cities' and ev.city is not null
    group by lower(ev.city)
  )
  select (row_number() over (order by b.points desc, b.actions desc, b.name))::integer, b.id, b.name, b.avatar,
         b.points, b.actions, b.people
  from board b
  order by b.points desc, b.actions desc, b.name
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

-- Where the signed-in person stands on the people board.
create function public.get_my_impact(p_period text default 'week')
returns jsonb language sql stable security definer set search_path = public as $$
  with totals as (
    select e.user_id, sum(e.points)::integer as points
    from public.impact_events e
    join public.profiles p on p.id = e.user_id and not p.is_banned
    where e.reversed_at is null
      and e.created_at > case p_period when 'week' then now() - interval '7 days'
                                       when 'month' then now() - interval '30 days'
                                       else '-infinity'::timestamptz end
    group by e.user_id
  )
  select jsonb_build_object(
    'points', coalesce((select points from totals where user_id = auth.uid()), 0),
    'rank', (select 1 + count(*) from totals
             where points > coalesce((select points from totals where user_id = auth.uid()), 0)),
    'ranked', (select count(*) from totals)
  );
$$;

-- --- Backfill: work confirmed before this migration ----------------------------------------
do $$
declare r record; v_user uuid; v_title text;
begin
  for r in
    select p.*, t.size, t.is_remote, t.city as task_city, t.title as task_title
    from public.proofs p left join public.plan_tasks t on t.id = p.task_id
    where p.status = 'confirmed' order by p.reviewed_at nulls first
  loop
    if r.task_id is not null then
      perform public.woi_award_impact(r.submitted_by, 'task_done', public.woi_task_points(r.size),
        'proof', r.id, r.reviewed_by, r.idea_id, null, case when r.is_remote then null else r.task_city end, r.task_title);
    else
      select title into v_title from public.plan_milestones where id = r.milestone_id;
      for v_user in
        select t.claimed_by from public.plan_tasks t
        where t.milestone_id = r.milestone_id and t.status = 'done' and t.claimed_by is not null
        union select r.submitted_by
      loop
        perform public.woi_award_impact(v_user, 'milestone_done', 50, 'milestone', r.milestone_id,
          r.reviewed_by, r.idea_id, null, null, v_title);
      end loop;
    end if;
    if r.reviewed_by is not null then
      perform public.woi_award_impact(r.reviewed_by, 'review', 2, 'proof', r.id, null, r.idea_id, null, null, null);
    end if;
  end loop;
end $$;

-- --- Security -------------------------------------------------------------------------------
alter table public.impact_events enable row level security;
alter table public.skill_vouches enable row level security;
-- Evidence is public on purpose: anyone can check how a score was earned.
create policy impact_events_select on public.impact_events for select using (reversed_at is null);
create policy skill_vouches_select on public.skill_vouches for select using (true);

revoke all on public.impact_events, public.skill_vouches from anon, authenticated;
grant select on public.impact_events, public.skill_vouches to anon, authenticated;
grant all on public.impact_events, public.skill_vouches to service_role;

revoke execute on function
  public.woi_protect_profile_impact(), public.woi_task_points(text), public.woi_trust_level(integer),
  public.woi_trust_score(uuid),
  public.woi_award_impact(uuid, text, integer, text, uuid, uuid, uuid, uuid, text, text),
  public.woi_impact_on_proof(), public.reverse_impact(uuid, text),
  public.woi_worked_together(uuid, uuid), public.vouch_skill(uuid, text), public.unvouch_skill(uuid, text),
  public.get_trust(uuid), public.get_scoreboard(text, text, text, integer), public.get_my_impact(text)
  from public, anon, authenticated;

grant execute on function
  public.woi_task_points(text), public.woi_trust_level(integer), public.woi_trust_score(uuid),
  public.get_trust(uuid), public.get_scoreboard(text, text, text, integer), public.get_my_impact(text)
  to anon, authenticated;
grant execute on function
  public.reverse_impact(uuid, text), public.vouch_skill(uuid, text), public.unvouch_skill(uuid, text)
  to authenticated;
