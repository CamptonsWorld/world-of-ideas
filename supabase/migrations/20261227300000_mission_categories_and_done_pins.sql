-- World of Ideas: more mission types, and a "done" layer on the globe.
--
-- 1. Six more mission types so common local work has a home: water (rivers,
--    creeks, rain gardens), wildlife (counts, habitat), animals (shelters),
--    health (blood drives, first aid), civic (town halls, public comment,
--    nonpartisan) and energy (energy checks, solar workshops).
-- 2. globe_pins gains a 'done' pin type: in-person missions with confirmed work
--    and finished volunteer days with people checked in, from the last year.
--    They show what has already happened in a place. Same rounding and privacy
--    as live pins: about 1 km, never an address, and no names.

alter table public.missions drop constraint if exists missions_category_check;
alter table public.missions add constraint missions_category_check check (category in (
  'cleanup', 'planting', 'water', 'wildlife', 'food', 'repair', 'build', 'energy', 'teach', 'care',
  'health', 'animals', 'civic', 'outreach', 'research', 'design', 'translate', 'other'));

-- Ask for 'done' by name: a call with no types (the default) still returns only
-- live pins, so the existing page is unchanged until it asks for the new layer.
create or replace function public.globe_pins(p_types text[] default null, p_limit integer default 800)
returns table (
  pin_type text, id uuid, title text, subtitle text, category text, kind text,
  lat double precision, lng double precision, city text, starts_at timestamptz, deadline timestamptz,
  reward text, spots_left integer, is_seed boolean
) language sql stable security definer set search_path = public as $$
  with pins as (
    select 'idea'::text as pin_type, i.id, i.title, left(coalesce(i.description, ''), 180) as subtitle, i.category,
           null::text as kind, i.lat, i.lng, i.city, null::timestamptz as starts_at, null::timestamptz as deadline,
           null::text as reward, null::integer as spots_left, i.is_seed, i.created_at as sort_at
    from public.ideas i
    join public.profiles p on p.id = i.author_id and not p.is_banned
    where i.lat is not null and i.lng is not null
      and (p_types is null or 'idea' = any(p_types))
    union all
    select 'event', e.id, e.title, coalesce(e.place_name, '') , i.category, e.kind,
           e.lat, e.lng, e.city, e.starts_at, e.ends_at, null, greatest(e.spots - public.woi_event_going(e.id), 0), e.is_seed, e.starts_at
    from public.volunteer_events e
    join public.profiles p on p.id = e.organizer_id and not p.is_banned
    left join public.ideas i on i.id = e.idea_id
    left join public.groups g on g.id = e.group_id
    where e.status = 'scheduled' and e.ends_at > now() and not e.is_online and e.lat is not null
      and (g.id is null or g.is_public)
      and (p_types is null or 'event' = any(p_types))
    union all
    select 'mission', m.id, m.title, coalesce(m.place_name, ''), m.category, m.kind,
           m.lat, m.lng, m.city, null, m.deadline,
           case m.kind
             when 'volunteer' then '+' || public.woi_mission_points(m.effort) || ' points'
             when 'reward' then m.reward_coins || ' coins'
             else 'Paid' end,
           greatest(m.slots - public.woi_mission_taken(m.id), 0), m.is_seed, m.created_at
    from public.missions m
    join public.profiles p on p.id = m.creator_id and not p.is_banned
    left join public.groups g on g.id = m.group_id
    where m.status in ('open', 'full') and m.deadline > now() and not m.is_remote and m.lat is not null
      and (g.id is null or g.is_public)
      and (p_types is null or 'mission' = any(p_types))
    union all
    -- Done: missions with confirmed work. kind says where it came from; reward
    -- carries the headcount; starts_at is when the last work was confirmed.
    select 'done', m.id, m.title, coalesce(m.place_name, ''), m.category, 'mission',
           m.lat, m.lng, m.city, d.last_at, null,
           d.people || case when d.people = 1 then ' person' else ' people' end, null, m.is_seed, d.last_at
    from public.missions m
    join public.profiles p on p.id = m.creator_id and not p.is_banned
    left join public.groups g on g.id = m.group_id
    cross join lateral (
      select count(*)::integer as people, max(c.decided_at) as last_at
      from public.mission_claims c where c.mission_id = m.id and c.status = 'approved'
    ) d
    where p_types is not null and 'done' = any(p_types)
      and d.people > 0 and d.last_at > now() - interval '365 days'
      and m.status not in ('removed', 'review') and not m.is_remote and m.lat is not null
      and (g.id is null or g.is_public)
    union all
    -- Done: volunteer days that happened, with people checked in.
    select 'done', e.id, e.title, coalesce(e.place_name, ''), i.category, 'event',
           e.lat, e.lng, e.city, e.ends_at, null,
           d.people || case when d.people = 1 then ' person' else ' people' end, null, e.is_seed, e.ends_at
    from public.volunteer_events e
    join public.profiles p on p.id = e.organizer_id and not p.is_banned
    left join public.ideas i on i.id = e.idea_id
    left join public.groups g on g.id = e.group_id
    cross join lateral (
      select count(*)::integer as people from public.event_signups s where s.event_id = e.id and s.status = 'attended'
    ) d
    where p_types is not null and 'done' = any(p_types)
      and e.status <> 'cancelled' and e.ends_at < now() and e.ends_at > now() - interval '365 days'
      and not e.is_online and e.lat is not null and d.people > 0
      and (g.id is null or g.is_public)
  )
  select pin_type, id, title, subtitle, category, kind, lat, lng, city, starts_at, deadline, reward, spots_left, is_seed
  from pins
  order by sort_at desc
  limit least(greatest(coalesce(p_limit, 800), 1), 2000);
$$;

revoke execute on function public.globe_pins(text[], integer) from public;
grant execute on function public.globe_pins(text[], integer) to anon, authenticated;
