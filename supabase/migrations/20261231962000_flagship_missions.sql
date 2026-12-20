-- World of Ideas: flagship missions.
--
-- A few big days a year when everyone on the site does the same kind of good
-- thing in their own town, on the same weekend: a day of service, a tree day,
-- an Earth Week cleanup, an oceans weekend, a world cleanup weekend and a
-- repair day. Each rides a real global day so crews also count there.
--
-- The words, kits and lessons live in src/data/flagshipMissions.js (the share
-- cards read them on the server). This migration adds:
--   * flagship_missions: one row per day (slug, dates, what gets counted).
--   * missions.flagship_slug: a normal mission can be a crew for one of them.
--     Crews are ordinary missions, so every mission rule still applies
--     (in person = adult host with Helper Trust 50, public place, scam scan).
--   * flagship_joins: "I'm in", one row per person per day, with how they
--     take part (join a crew, host one, or go with their own people) and,
--     afterwards, a self-reported count (bags, trees, things fixed, hours).
--     Counts are labelled self-reported and never give points or coins.
--   * flagship_overview(): public totals. Real numbers leave out is_seed rows
--     and demo accounts; example numbers come from the demo set only, and the
--     page labels them. A city is named only once 3 real people are in there.
--   * feature switch flagship_missions (off; on at m0, the first 50 members).

create table public.flagship_missions (
  slug        text primary key check (slug ~ '^[a-z0-9-]{3,40}$'),
  title       text not null check (length(title) between 3 and 80),
  starts_on   date not null,
  ends_on     date not null,
  unit        text not null default 'bags' check (unit in ('bags', 'trees', 'items', 'hours')),
  is_listed   boolean not null default true,
  sort        integer not null default 0,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);

insert into public.flagship_missions (slug, title, starts_on, ends_on, unit, sort) values
  ('day-of-service',  'Neighbor Day of Service',      '2027-01-16', '2027-01-18', 'hours', 10),
  ('forest-day',      'Plant and Care for Trees',     '2027-03-20', '2027-03-21', 'trees', 20),
  ('earth-day',       'Clean Your Block',             '2027-04-17', '2027-04-25', 'bags',  30),
  ('oceans-day',      'Every Drain Leads to the Sea', '2027-06-05', '2027-06-08', 'bags',  40),
  ('cleanup-weekend', 'World Cleanup Weekend',        '2027-09-18', '2027-09-20', 'bags',  50),
  ('repair-day',      'Fix It, Don’t Toss It',        '2027-10-16', '2027-10-16', 'items', 60)
on conflict (slug) do nothing;

alter table public.missions
  add column flagship_slug text references public.flagship_missions(slug) on delete set null;
create index missions_flagship_idx on public.missions (flagship_slug) where flagship_slug is not null;

create table public.flagship_joins (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null references public.flagship_missions(slug) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  way         text not null check (way in ('crew', 'host', 'own')),
  city        text check (city is null or length(city) between 2 and 80),
  did_it      boolean not null default false,
  tally       integer check (tally is null or tally between 0 and 500),
  done_at     timestamptz,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (slug, user_id)
);
create index flagship_joins_slug_idx on public.flagship_joins (slug);

alter table public.flagship_missions enable row level security;
alter table public.flagship_joins enable row level security;
create policy flagship_missions_select on public.flagship_missions for select using (true);
-- People see only their own row; everyone else sees totals through flagship_overview().
create policy flagship_joins_select on public.flagship_joins for select using (user_id = auth.uid());

revoke all on public.flagship_missions, public.flagship_joins from anon, authenticated;
grant select on public.flagship_missions to anon, authenticated;
grant select on public.flagship_joins to authenticated;
grant all on public.flagship_missions, public.flagship_joins to service_role;

-- A demo person never counts as real, whatever their rows say.
create function public.woi_flagship_is_demo(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_seed from public.profiles p where p.id = p_user_id), true);
$$;

-- "I'm in": join, or change how you take part. Open until a week after the day.
create function public.flagship_join(p_slug text, p_way text, p_city text default null)
returns public.flagship_joins language plpgsql security definer set search_path = public as $$
declare
  v_f public.flagship_missions;
  v_city text := nullif(trim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g')), '');
  v_row public.flagship_joins;
begin
  if not public.woi_can_post() then raise exception 'sign in to join'; end if;
  select * into v_f from public.flagship_missions where slug = p_slug and is_listed;
  if v_f.slug is null then raise exception 'that flagship mission is not open'; end if;
  if current_date > v_f.ends_on + 7 then raise exception 'this one is over. Pick the next one'; end if;
  if p_way not in ('crew', 'host', 'own') then raise exception 'pick how you will take part'; end if;
  if v_city is not null and length(v_city) not between 2 and 80 then raise exception 'type a town or city name'; end if;
  insert into public.flagship_joins (slug, user_id, way, city)
  values (p_slug, auth.uid(), p_way, v_city)
  on conflict (slug, user_id) do update
    set way = excluded.way, city = coalesce(excluded.city, public.flagship_joins.city), updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

create function public.flagship_leave(p_slug text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  delete from public.flagship_joins where slug = p_slug and user_id = auth.uid() and not did_it;
end;
$$;

-- "We did it": a self-reported count, from the day before it starts until two weeks after.
create function public.flagship_done(p_slug text, p_tally integer)
returns public.flagship_joins language plpgsql security definer set search_path = public as $$
declare
  v_f public.flagship_missions;
  v_row public.flagship_joins;
begin
  if not public.woi_can_post() then raise exception 'sign in first'; end if;
  select * into v_f from public.flagship_missions where slug = p_slug;
  if v_f.slug is null then raise exception 'that flagship mission does not exist'; end if;
  if current_date < v_f.starts_on - 1 then raise exception 'you can log this from % on', to_char(v_f.starts_on - 1, 'FMMonth FMDD'); end if;
  if current_date > v_f.ends_on + 14 then raise exception 'logging closed two weeks after the day'; end if;
  if p_tally is null or p_tally not between 0 and 500 then raise exception 'use a number from 0 to 500'; end if;
  update public.flagship_joins set did_it = true, tally = p_tally, done_at = now(), updated_at = now()
  where slug = p_slug and user_id = auth.uid()
  returning * into v_row;
  if v_row.id is null then raise exception 'say you are in first'; end if;
  return v_row;
end;
$$;

-- Make one of your missions a crew for a flagship day (or pass null to unlink).
-- The crew must still be running on the day.
create function public.link_mission_to_flagship(p_mission_id uuid, p_slug text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_m public.missions;
  v_f public.flagship_missions;
begin
  if not public.woi_can_post() then raise exception 'sign in first'; end if;
  select * into v_m from public.missions where id = p_mission_id;
  if v_m.id is null then raise exception 'mission not found'; end if;
  if not (v_m.creator_id = auth.uid() or public.woi_can_manage_mission(v_m.id, auth.uid())
          or public.woi_is_admin_or_moderator(auth.uid())) then
    raise exception 'only the person running this mission can link it';
  end if;
  if p_slug is null then
    update public.missions set flagship_slug = null, updated_at = now() where id = v_m.id;
    return;
  end if;
  select * into v_f from public.flagship_missions where slug = p_slug and is_listed;
  if v_f.slug is null then raise exception 'that flagship mission is not open'; end if;
  if v_m.status not in ('review', 'open', 'full') then raise exception 'only a running mission can become a crew'; end if;
  if v_m.deadline < v_f.starts_on::timestamptz then
    raise exception 'set the mission''s end date on or after % so the crew runs on the day', to_char(v_f.starts_on, 'FMMonth FMDD');
  end if;
  if v_m.deadline > (v_f.ends_on + 30)::timestamptz then
    raise exception 'set the mission''s end date within a month of the day';
  end if;
  update public.missions set flagship_slug = v_f.slug, updated_at = now() where id = v_m.id;
  -- The host is in, as a host.
  insert into public.flagship_joins (slug, user_id, way, city)
  values (v_f.slug, v_m.creator_id, 'host', v_m.city)
  on conflict (slug, user_id) do update set way = 'host', city = coalesce(public.flagship_joins.city, excluded.city), updated_at = now();
end;
$$;

-- Public totals for every listed flagship day (or one), plus the caller's own row.
create function public.flagship_overview(p_slug text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with f as (
    select * from public.flagship_missions where is_listed and (p_slug is null or slug = p_slug)
  ), j as (
    select fj.*, (fj.is_seed or public.woi_flagship_is_demo(fj.user_id)) as demo,
           lower(fj.city) as city_key
    from public.flagship_joins fj join f on f.slug = fj.slug
  ), c as (
    select m.flagship_slug as slug, m.is_seed or public.woi_flagship_is_demo(m.creator_id) as demo, m.city
    from public.missions m join f on f.slug = m.flagship_slug
    join public.profiles p on p.id = m.creator_id and not p.is_banned
    where m.status in ('open', 'full', 'done')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', f.slug, 'title', f.title, 'starts_on', f.starts_on, 'ends_on', f.ends_on, 'unit', f.unit,
    'real', jsonb_build_object(
      'people', (select count(*) from j where j.slug = f.slug and not j.demo),
      'crews', (select count(*) from c where c.slug = f.slug and not c.demo),
      'cities', (select count(distinct j.city_key) from j where j.slug = f.slug and not j.demo and j.city_key is not null),
      'done', (select count(*) from j where j.slug = f.slug and not j.demo and j.did_it),
      'tally', (select coalesce(sum(j.tally), 0) from j where j.slug = f.slug and not j.demo and j.did_it),
      'top_cities', coalesce((select jsonb_agg(x.city order by x.n desc, x.city) from (
          select min(j.city) as city, count(*) as n from j
          where j.slug = f.slug and not j.demo and j.city_key is not null
          group by j.city_key having count(*) >= 3 order by count(*) desc limit 8) x), '[]'::jsonb)),
    'example', jsonb_build_object(
      'people', (select count(*) from j where j.slug = f.slug and j.demo),
      'crews', (select count(*) from c where c.slug = f.slug and c.demo),
      'cities', (select count(distinct j.city_key) from j where j.slug = f.slug and j.demo and j.city_key is not null),
      'done', (select count(*) from j where j.slug = f.slug and j.demo and j.did_it),
      'tally', (select coalesce(sum(j.tally), 0) from j where j.slug = f.slug and j.demo and j.did_it),
      'top_cities', coalesce((select jsonb_agg(x.city order by x.n desc, x.city) from (
          select min(j.city) as city, count(*) as n from j
          where j.slug = f.slug and j.demo and j.city_key is not null
          group by j.city_key order by count(*) desc limit 8) x), '[]'::jsonb)),
    'mine', (select jsonb_build_object('way', mj.way, 'city', mj.city, 'did_it', mj.did_it, 'tally', mj.tally)
             from public.flagship_joins mj where mj.slug = f.slug and mj.user_id = auth.uid())
  ) order by f.sort), '[]'::jsonb)
  from f;
$$;

-- Crews for one flagship day, in the same shape as list_missions().
create function public.flagship_crews(p_slug text, p_limit integer default 60)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(l) order by (l.status in ('open', 'full')) desc, l.is_seed, l.deadline), '[]'::jsonb)
  from (
    select m.id from public.missions m
    where m.flagship_slug = p_slug and m.status in ('open', 'full', 'done')
    order by m.is_seed, m.deadline
    limit least(greatest(coalesce(p_limit, 60), 1), 200)
  ) ids
  cross join lateral public.list_missions(p_mission_id => ids.id, p_limit => 1) l;
$$;

revoke execute on function public.woi_flagship_is_demo(uuid) from public, anon, authenticated;
revoke execute on function public.flagship_join(text, text, text) from public, anon;
revoke execute on function public.flagship_leave(text) from public, anon;
revoke execute on function public.flagship_done(text, integer) from public, anon;
revoke execute on function public.link_mission_to_flagship(uuid, text) from public, anon;
grant execute on function public.flagship_join(text, text, text), public.flagship_leave(text),
  public.flagship_done(text, integer), public.link_mission_to_flagship(uuid, text) to authenticated;
grant execute on function public.flagship_overview(text), public.flagship_crews(text, integer) to anon, authenticated;

-- Feature switch: hidden until its wave (src/features.jsx). Opens with the first 50 members,
-- so the Day of Service in January can run with founding builders.
insert into public.feature_flags (key, label, description, state, sort) values
  ('flagship_missions', 'Flagship missions', 'Six big days a year when crews everywhere do the same good thing: cleanups, trees, repair.', 'off', 32)
on conflict (key) do nothing;
insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m0', 'flagship_missions', 'on', 'Day of Service is January 18')
on conflict do nothing;
