-- Hours That Count: volunteer hours a nonprofit, church, school or public
-- agency can log and confirm, and a monthly record the volunteer can show.
-- Runbook: docs/HOURS_THAT_COUNT.md. Tests: npm run test:hours.
--
-- Why: from 2027 many Medicaid members must show 80 hours a month of work,
-- school or community service. The federal rule (CMS-2454-IFC) counts service
-- only through a public or nonprofit organization that tracks the kind of
-- activity, dates and hours, and names a contact who can confirm them. The
-- same record works for schools, courts and employers.
--
--   hours_groups        one organization; staff check it before its records count
--   hours_coordinators  the people who may confirm its hours
--   hours_volunteers    a name and a card code. Volunteers need no account
--   hours_entries       one visit: open -> waiting -> confirmed, or void
--   hours_records       a month's confirmed hours, frozen, with a check code
--   hours_misses        wrong codes by network, so codes cannot be guessed
--
-- Privacy: the tables have no direct access for anyone; everything goes through
-- the functions below. Nothing asks why someone needs a record, and no function
-- tells a coordinator that a volunteer made one.

-- =============================================================================
-- 1. Tables
-- =============================================================================
create table public.hours_groups (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 3 and 120),
  kind          text not null check (kind in ('nonprofit', 'faith', 'school', 'public')),
  city          text not null check (char_length(city) between 2 and 80),
  state         text not null check (state ~ '^[A-Z]{2}$'),
  timezone      text not null default 'America/Phoenix',
  about         text not null default '' check (char_length(about) <= 400),
  contact_name  text not null check (char_length(contact_name) between 2 and 80),
  contact_role  text not null default '' check (char_length(contact_role) <= 80),
  contact_email text not null default '' check (char_length(contact_email) <= 160),
  contact_phone text not null default '' check (char_length(contact_phone) <= 40),
  listed        boolean not null default false,
  door_code     text not null unique,
  status        text not null default 'pending' check (status in ('pending', 'active', 'paused')),
  staff_note    text not null default '' check (char_length(staff_note) <= 500),
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (contact_email <> '' or contact_phone <> '')
);
create index idx_hours_groups_status on public.hours_groups (status, created_at);

create table public.hours_coordinators (
  group_id   uuid not null references public.hours_groups(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index idx_hours_coordinators_user on public.hours_coordinators (user_id);

create table public.hours_volunteers (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.hours_groups(id) on delete cascade,
  name       text not null check (char_length(name) between 2 and 80),
  card       text not null unique,
  created_at timestamptz not null default now()
);
create index idx_hours_volunteers_group on public.hours_volunteers (group_id, name);

create table public.hours_entries (
  id           uuid primary key default gen_random_uuid(),
  volunteer_id uuid not null references public.hours_volunteers(id) on delete cascade,
  group_id     uuid not null references public.hours_groups(id) on delete cascade,
  activity     text not null check (char_length(activity) between 2 and 120),
  work_date    date not null,
  started_at   timestamptz,
  ended_at     timestamptz,
  minutes      integer check (minutes between 1 and 960),
  source       text not null check (source in ('door', 'paper')),
  status       text not null default 'waiting' check (status in ('open', 'waiting', 'confirmed', 'void')),
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_name text,
  confirmed_at timestamptz,
  void_reason  text check (char_length(void_reason) <= 300),
  created_at   timestamptz not null default now(),
  check (status in ('open', 'void') or minutes is not null)
);
create unique index idx_hours_one_open on public.hours_entries (volunteer_id) where status = 'open';
create index idx_hours_entries_group on public.hours_entries (group_id, status, work_date);
create index idx_hours_entries_volunteer on public.hours_entries (volunteer_id, work_date);

create table public.hours_records (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[A-F0-9]{12}$'),
  volunteer_id uuid not null references public.hours_volunteers(id) on delete cascade,
  month        date not null check (extract(day from month) = 1),
  minutes      integer not null,
  body         jsonb not null,
  created_at   timestamptz not null default now()
);
create index idx_hours_records_volunteer on public.hours_records (volunteer_id, month, created_at desc);

create table public.hours_misses (
  id      bigint generated always as identity primary key,
  network text not null,
  at      timestamptz not null default now()
);
create index idx_hours_misses on public.hours_misses (network, at);

alter table public.hours_groups enable row level security;
alter table public.hours_coordinators enable row level security;
alter table public.hours_volunteers enable row level security;
alter table public.hours_entries enable row level security;
alter table public.hours_records enable row level security;
alter table public.hours_misses enable row level security;
revoke all on public.hours_groups, public.hours_coordinators, public.hours_volunteers,
  public.hours_entries, public.hours_records, public.hours_misses from anon, authenticated;

-- =============================================================================
-- 2. Helpers
-- =============================================================================
-- Random code with no look-alike characters (no 0, O, 1, I or L).
create function public.woi_hours_code(p_len integer)
returns text language plpgsql volatile set search_path = public as $$
declare
  a constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  h text;
  o text := '';
  i integer;
begin
  -- The first 12 hex digits of a v4 uuid are all random.
  while char_length(o) < p_len loop
    h := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    for i in 0..2 loop
      o := o || substr(a, 1 + (('x' || substr(h, 1 + i * 4, 4))::bit(16)::integer % 31), 1);
    end loop;
  end loop;
  return substr(o, 1, p_len);
end $$;

create function public.woi_hours_clean_code(p text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create function public.woi_hours_network()
returns text language sql stable security definer set search_path = public as $$
  select md5('hours:' || coalesce(public.woi_client_ip(), 'unknown'));
$$;

-- True once a network has tried 40 wrong codes in an hour.
create function public.woi_hours_blocked()
returns boolean language sql stable security definer set search_path = public as $$
  select count(*) >= 40 from public.hours_misses
  where network = public.woi_hours_network() and at > now() - interval '1 hour';
$$;

create function public.woi_hours_miss()
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  delete from public.hours_misses where at < now() - interval '1 day';
  insert into public.hours_misses (network) values (public.woi_hours_network());
end $$;

create function public.woi_hours_is_coordinator(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.hours_coordinators c where c.group_id = p_group and c.user_id = auth.uid());
$$;

create function public.woi_hours_need_coordinator(p_group uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in first'; end if;
  if p_group is null or not public.woi_hours_is_coordinator(p_group) then
    raise exception 'only this group''s coordinators can do that';
  end if;
end $$;

create function public.woi_hours_today(p_group uuid)
returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone g.timezone)::date from public.hours_groups g where g.id = p_group;
$$;

-- Nobody can log more than 16 hours on one day.
create function public.woi_hours_check_day(p_volunteer uuid, p_date date, p_minutes integer, p_except uuid default null)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_minutes is null or p_minutes < 1 or p_minutes > 960 then
    raise exception 'one visit can be up to 16 hours';
  end if;
  if p_minutes + coalesce((select sum(e.minutes) from public.hours_entries e
      where e.volunteer_id = p_volunteer and e.work_date = p_date and e.status in ('waiting', 'confirmed')
        and e.id is distinct from p_except), 0) > 960 then
    raise exception 'that would be more than 16 hours on one day';
  end if;
end $$;

create function public.woi_hours_clean_name(p text)
returns text language plpgsql immutable as $$
declare v text := trim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) < 2 or char_length(v) > 80 then raise exception 'write a first and last name'; end if;
  return v;
end $$;

revoke execute on function public.woi_hours_code(integer), public.woi_hours_network(), public.woi_hours_blocked(),
  public.woi_hours_miss(), public.woi_hours_need_coordinator(uuid), public.woi_hours_is_coordinator(uuid),
  public.woi_hours_today(uuid), public.woi_hours_check_day(uuid, date, integer, uuid)
  from public, anon, authenticated;

-- =============================================================================
-- 3. Groups and coordinators (signed in)
-- =============================================================================
create function public.hours_group_save(p_id uuid, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id   uuid := p_id;
  v_tz   text := coalesce(nullif(trim(p->>'timezone'), ''), 'America/Phoenix');
  v_mail text := trim(coalesce(p->>'contact_email', ''));
  v_tel  text := trim(coalesce(p->>'contact_phone', ''));
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in first'; end if;
  if not exists (select 1 from pg_timezone_names where name = v_tz) then raise exception 'pick a time zone'; end if;
  if v_mail = '' and v_tel = '' then raise exception 'add an email or phone number that can confirm hours'; end if;
  if v_mail <> '' and v_mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'check the email address'; end if;
  if coalesce(p->>'kind', '') not in ('nonprofit', 'faith', 'school', 'public') then raise exception 'pick what kind of group this is'; end if;

  if v_id is null then
    if not public.woi_feature_on('hours_that_count') then raise exception 'Hours That Count is not open yet'; end if;
    if coalesce(public.woi_age_band(auth.uid()), '') <> '18+' then raise exception 'coordinators must be 18 or older'; end if;
    if (select count(*) from public.hours_groups where created_by = auth.uid() and created_at > now() - interval '1 day') >= 3 then
      raise exception 'you can add 3 groups a day';
    end if;
    insert into public.hours_groups (name, kind, city, state, timezone, about, contact_name, contact_role,
      contact_email, contact_phone, listed, door_code, created_by)
    values (trim(p->>'name'), p->>'kind', trim(p->>'city'), upper(trim(p->>'state')), v_tz, trim(coalesce(p->>'about', '')),
      trim(p->>'contact_name'), trim(coalesce(p->>'contact_role', '')), v_mail, v_tel,
      coalesce((p->>'listed')::boolean, false), public.woi_hours_code(10), auth.uid())
    returning id into v_id;
    insert into public.hours_coordinators (group_id, user_id) values (v_id, auth.uid());
    perform public.woi_notify_admins('hours', 'New volunteer group to check: ' || left(trim(p->>'name'), 90), '/?founder=hours');
  else
    perform public.woi_hours_need_coordinator(v_id);
    -- A new name or kind is a different claim, so staff look again.
    update public.hours_groups g set
      status = case when g.status = 'active' and (g.name <> trim(p->>'name') or g.kind <> p->>'kind') then 'pending' else g.status end,
      name = trim(p->>'name'), kind = p->>'kind', city = trim(p->>'city'), state = upper(trim(p->>'state')), timezone = v_tz,
      about = trim(coalesce(p->>'about', '')), contact_name = trim(p->>'contact_name'),
      contact_role = trim(coalesce(p->>'contact_role', '')), contact_email = v_mail, contact_phone = v_tel,
      listed = coalesce((p->>'listed')::boolean, false)
    where g.id = v_id;
  end if;
  return v_id;
end $$;

create function public.hours_my_groups()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', g.city, 'state', g.state, 'status', g.status,
      'waiting', (select count(*) from public.hours_entries e where e.group_id = g.id and e.status = 'waiting'))
    order by g.name), '[]'::jsonb)
  from public.hours_groups g
  where auth.uid() is not null and public.woi_hours_is_coordinator(g.id);
$$;

-- Everything a coordinator's screen needs for one month.
create function public.hours_group_board(p_group uuid, p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_from date;
  v_to   date;
begin
  perform public.woi_hours_need_coordinator(p_group);
  v_from := date_trunc('month', coalesce(p_month, public.woi_hours_today(p_group)))::date;
  v_to := (v_from + interval '1 month')::date;
  return (select jsonb_build_object(
    'group', to_jsonb(g) - 'decided_by' - 'created_by',
    'month', v_from,
    'today', public.woi_hours_today(p_group),
    'coordinators', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'handle', p.handle,
        'name', coalesce(nullif(p.display_name, ''), p.username)) order by c.created_at), '[]'::jsonb)
      from public.hours_coordinators c join public.profiles p on p.id = c.user_id where c.group_id = g.id),
    'open', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', v.name, 'activity', e.activity,
        'work_date', e.work_date, 'started_at', e.started_at) order by e.started_at), '[]'::jsonb)
      from public.hours_entries e join public.hours_volunteers v on v.id = e.volunteer_id
      where e.group_id = g.id and e.status = 'open'),
    'waiting', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', v.name, 'activity', e.activity,
        'work_date', e.work_date, 'minutes', e.minutes, 'source', e.source, 'started_at', e.started_at, 'ended_at', e.ended_at)
        order by e.work_date, v.name), '[]'::jsonb)
      from public.hours_entries e join public.hours_volunteers v on v.id = e.volunteer_id
      where e.group_id = g.id and e.status = 'waiting'),
    'confirmed', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', v.name, 'activity', e.activity,
        'work_date', e.work_date, 'minutes', e.minutes, 'source', e.source, 'by', e.confirmed_name)
        order by e.work_date desc, v.name), '[]'::jsonb)
      from public.hours_entries e join public.hours_volunteers v on v.id = e.volunteer_id
      where e.group_id = g.id and e.status = 'confirmed' and e.work_date >= v_from and e.work_date < v_to),
    'volunteers', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name,
        'minutes', (select coalesce(sum(e.minutes), 0) from public.hours_entries e
          where e.volunteer_id = v.id and e.status = 'confirmed' and e.work_date >= v_from and e.work_date < v_to))
        order by v.name), '[]'::jsonb)
      from public.hours_volunteers v where v.group_id = g.id))
  from public.hours_groups g where g.id = p_group);
end $$;

create function public.hours_add_coordinator(p_group uuid, p_handle text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_user uuid;
begin
  perform public.woi_hours_need_coordinator(p_group);
  select id into v_user from public.profiles
  where lower(handle) = lower(ltrim(trim(coalesce(p_handle, '')), '@')) and not is_banned;
  if v_user is null then raise exception 'no member has that handle'; end if;
  if coalesce(public.woi_age_band(v_user), '') <> '18+' then raise exception 'coordinators must be 18 or older'; end if;
  if (select count(*) from public.hours_coordinators where group_id = p_group) >= 20 then
    raise exception 'a group can have 20 coordinators';
  end if;
  insert into public.hours_coordinators (group_id, user_id) values (p_group, v_user) on conflict do nothing;
end $$;

create function public.hours_remove_coordinator(p_group uuid, p_user uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.woi_hours_need_coordinator(p_group);
  perform 1 from public.hours_groups where id = p_group for update;
  if (select count(*) from public.hours_coordinators where group_id = p_group) <= 1 then
    raise exception 'a group needs at least one coordinator';
  end if;
  delete from public.hours_coordinators where group_id = p_group and user_id = p_user;
end $$;

create function public.hours_new_door_code(p_group uuid)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v text := public.woi_hours_code(10);
begin
  perform public.woi_hours_need_coordinator(p_group);
  update public.hours_groups set door_code = v where id = p_group;
  return v;
end $$;

-- =============================================================================
-- 4. Hours, as a coordinator
-- =============================================================================
create function public.woi_hours_add_volunteer(p_group uuid, p_name text)
returns public.hours_volunteers language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.hours_volunteers;
  v_status text;
begin
  select status into v_status from public.hours_groups where id = p_group for update;
  if (select count(*) from public.hours_volunteers where group_id = p_group and created_at > now() - interval '1 day') >= 150 then
    raise exception 'this group has added a lot of people today. Try again tomorrow';
  end if;
  if v_status = 'pending' and (select count(*) from public.hours_volunteers where group_id = p_group) >= 25 then
    raise exception 'this group can add more people once our team has checked it';
  end if;
  insert into public.hours_volunteers (group_id, name, card)
  values (p_group, public.woi_hours_clean_name(p_name), public.woi_hours_code(8)) returning * into v_row;
  return v_row;
end $$;
revoke execute on function public.woi_hours_add_volunteer(uuid, text) from public, anon, authenticated;

create function public.hours_add_volunteer(p_group uuid, p_name text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v public.hours_volunteers;
begin
  perform public.woi_hours_need_coordinator(p_group);
  v := public.woi_hours_add_volunteer(p_group, p_name);
  return jsonb_build_object('id', v.id, 'name', v.name, 'card', v.card);
end $$;

-- A lost card: the old code stops working and the hours stay.
create function public.hours_new_card(p_volunteer uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v public.hours_volunteers;
begin
  perform public.woi_hours_need_coordinator((select group_id from public.hours_volunteers where id = p_volunteer));
  update public.hours_volunteers set card = public.woi_hours_code(8) where id = p_volunteer returning * into v;
  return jsonb_build_object('id', v.id, 'name', v.name, 'card', v.card);
end $$;

-- Hours from a paper sheet.
create function public.hours_add_entry(p_volunteer uuid, p_date date, p_minutes integer, p_activity text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_group uuid;
  v_today date;
  v_id    uuid;
begin
  select group_id into v_group from public.hours_volunteers where id = p_volunteer for update;
  perform public.woi_hours_need_coordinator(v_group);
  v_today := public.woi_hours_today(v_group);
  if p_date is null or p_date > v_today then raise exception 'the date can''t be in the future'; end if;
  if p_date < v_today - 92 then raise exception 'paper hours can go back 3 months'; end if;
  if char_length(trim(coalesce(p_activity, ''))) < 2 then raise exception 'say what they did'; end if;
  perform public.woi_hours_check_day(p_volunteer, p_date, p_minutes);
  insert into public.hours_entries (volunteer_id, group_id, activity, work_date, minutes, source)
  values (p_volunteer, v_group, left(trim(p_activity), 120), p_date, p_minutes, 'paper') returning id into v_id;
  return v_id;
end $$;

-- Fix the time on a visit before it is confirmed (or when someone forgot to sign out).
create function public.hours_set_minutes(p_entry uuid, p_minutes integer)
returns void language plpgsql volatile security definer set search_path = public as $$
declare e public.hours_entries;
begin
  select * into e from public.hours_entries where id = p_entry for update;
  perform public.woi_hours_need_coordinator(e.group_id);
  if e.status not in ('open', 'waiting') then raise exception 'confirmed hours can''t be changed. Remove them and add them again'; end if;
  perform 1 from public.hours_volunteers where id = e.volunteer_id for update;
  perform public.woi_hours_check_day(e.volunteer_id, e.work_date, p_minutes, e.id);
  if e.started_at is not null and e.started_at + make_interval(mins => p_minutes) > now() + interval '1 minute' then
    raise exception 'that would end in the future';
  end if;
  update public.hours_entries set minutes = p_minutes, status = 'waiting',
    ended_at = case when started_at is null then null else started_at + make_interval(mins => p_minutes) end
  where id = p_entry;
end $$;

create function public.hours_confirm(p_entries uuid[], p_saw boolean)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_group uuid;
  n integer;
begin
  if not coalesce(p_saw, false) then raise exception 'tick the box to say this work happened'; end if;
  if coalesce(array_length(p_entries, 1), 0) not between 1 and 200 then raise exception 'pick up to 200 visits'; end if;
  for v_group in select distinct group_id from public.hours_entries where id = any (p_entries) loop
    perform public.woi_hours_need_coordinator(v_group);
  end loop;
  -- Someone else has to vouch for a coordinator's own visits.
  if exists (select 1 from public.hours_entries e join public.hours_volunteers v on v.id = e.volunteer_id
      join public.profiles p on p.id = auth.uid()
      where e.id = any (p_entries) and lower(v.name) = lower(coalesce(nullif(trim(p.display_name), ''), p.username))) then
    raise exception 'ask another coordinator to confirm your own hours';
  end if;
  update public.hours_entries set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now(),
    confirmed_name = (select coalesce(nullif(p.display_name, ''), p.username) from public.profiles p where p.id = auth.uid())
  where id = any (p_entries) and status = 'waiting';
  get diagnostics n = row_count;
  return n;
end $$;

create function public.hours_void(p_entry uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare e public.hours_entries;
begin
  select * into e from public.hours_entries where id = p_entry for update;
  perform public.woi_hours_need_coordinator(e.group_id);
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why, so the volunteer can see it'; end if;
  update public.hours_entries set status = 'void', void_reason = left(trim(p_reason), 300) where id = p_entry and status <> 'void';
end $$;

-- =============================================================================
-- 5. The door (no account). Wrong codes come back as {ok: false}, not an
--    error, so the miss is still counted.
-- =============================================================================
create function public.hours_door(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare g public.hours_groups;
begin
  if public.woi_hours_blocked() then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  select * into g from public.hours_groups where door_code = public.woi_hours_clean_code(p_code);
  if g.id is null then perform public.woi_hours_miss(); return jsonb_build_object('ok', false, 'error', 'no_door'); end if;
  if g.status = 'paused' then return jsonb_build_object('ok', false, 'error', 'paused'); end if;
  return jsonb_build_object('ok', true, 'name', g.name, 'city', g.city, 'state', g.state,
    'activities', (select coalesce(jsonb_agg(a), '[]'::jsonb) from (select e.activity a from public.hours_entries e
      where e.group_id = g.id and e.status = 'confirmed' group by e.activity order by count(*) desc, e.activity limit 6) x));
end $$;

create function public.hours_door_join(p_code text, p_name text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  d jsonb := public.hours_door(p_code);
  v public.hours_volunteers;
begin
  if not (d->>'ok')::boolean then return d; end if;
  v := public.woi_hours_add_volunteer((select id from public.hours_groups where door_code = public.woi_hours_clean_code(p_code)), p_name);
  return jsonb_build_object('ok', true, 'name', v.name, 'card', v.card);
end $$;

-- One button: signs in, or signs out if they are already in.
create function public.hours_door_tap(p_code text, p_card text, p_activity text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  d jsonb := public.hours_door(p_code);
  g public.hours_groups;
  v public.hours_volunteers;
  e public.hours_entries;
  m integer;
begin
  if not (d->>'ok')::boolean then return d; end if;
  select * into g from public.hours_groups where door_code = public.woi_hours_clean_code(p_code);
  select * into v from public.hours_volunteers where card = public.woi_hours_clean_code(p_card) and group_id = g.id for update;
  if v.id is null then perform public.woi_hours_miss(); return jsonb_build_object('ok', false, 'error', 'no_card'); end if;

  select * into e from public.hours_entries where volunteer_id = v.id and status = 'open';
  if e.id is not null then
    m := floor(extract(epoch from now() - e.started_at) / 60);
    if m < 1 then return jsonb_build_object('ok', true, 'did', 'in', 'name', v.name, 'started_at', e.started_at); end if;
    -- Forgot to sign out: leave the time for the coordinator to fill in.
    if m > 960 then return jsonb_build_object('ok', false, 'error', 'forgot', 'name', v.name, 'work_date', e.work_date); end if;
    begin
      perform public.woi_hours_check_day(v.id, e.work_date, m, e.id);
    exception when raise_exception then
      return jsonb_build_object('ok', false, 'error', 'forgot', 'name', v.name, 'work_date', e.work_date);
    end;
    update public.hours_entries set ended_at = now(), minutes = m, status = 'waiting' where id = e.id;
    return jsonb_build_object('ok', true, 'did', 'out', 'name', v.name, 'minutes', m);
  end if;

  if char_length(trim(coalesce(p_activity, ''))) < 2 then return jsonb_build_object('ok', false, 'error', 'need_activity', 'name', v.name); end if;
  insert into public.hours_entries (volunteer_id, group_id, activity, work_date, started_at, source, status)
  values (v.id, g.id, left(trim(p_activity), 120), (now() at time zone g.timezone)::date, now(), 'door', 'open');
  return jsonb_build_object('ok', true, 'did', 'in', 'name', v.name, 'started_at', now());
end $$;

-- =============================================================================
-- 6. The volunteer's card and monthly record (no account)
-- =============================================================================
create function public.woi_hours_card(p_card text)
returns public.hours_volunteers language plpgsql volatile security definer set search_path = public as $$
declare v public.hours_volunteers;
begin
  if public.woi_hours_blocked() then return null; end if;
  select * into v from public.hours_volunteers where card = public.woi_hours_clean_code(p_card);
  if v.id is null then perform public.woi_hours_miss(); end if;
  return v;
end $$;
revoke execute on function public.woi_hours_card(text) from public, anon, authenticated;

create function public.hours_card(p_card text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v public.hours_volunteers := public.woi_hours_card(p_card);
begin
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', case when public.woi_hours_blocked() then 'too_many' else 'no_card' end);
  end if;
  return (select jsonb_build_object('ok', true, 'name', v.name, 'group', g.name, 'city', g.city, 'state', g.state,
      'group_status', g.status, 'contact_name', g.contact_name, 'today', public.woi_hours_today(g.id),
      'entries', (select coalesce(jsonb_agg(jsonb_build_object('work_date', e.work_date, 'activity', e.activity,
          'minutes', e.minutes, 'status', e.status, 'void_reason', e.void_reason) order by e.work_date desc, e.created_at desc), '[]'::jsonb)
        from public.hours_entries e where e.volunteer_id = v.id and e.work_date > public.woi_hours_today(g.id) - 400))
    from public.hours_groups g where g.id = v.group_id);
end $$;

-- Freezes a month's confirmed hours. The same hours give the same code.
create function public.hours_make_record(p_card text, p_month date)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v public.hours_volunteers := public.woi_hours_card(p_card);
  g public.hours_groups;
  v_from date := date_trunc('month', p_month)::date;
  v_lines jsonb;
  v_minutes integer;
  v_body jsonb;
  v_code text;
begin
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'no_card'); end if;
  select * into g from public.hours_groups where id = v.group_id;
  if g.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'not_checked'); end if;
  select coalesce(sum(e.minutes), 0), jsonb_agg(jsonb_build_object('date', e.work_date, 'activity', e.activity,
      'minutes', e.minutes, 'by', e.confirmed_name) order by e.work_date, e.created_at, e.id)
    into v_minutes, v_lines
  from public.hours_entries e where e.volunteer_id = v.id and e.status = 'confirmed'
    and e.work_date >= v_from and e.work_date < v_from + interval '1 month';
  if v_minutes = 0 then return jsonb_build_object('ok', false, 'error', 'no_hours'); end if;
  v_body := jsonb_build_object('name', v.name, 'group', g.name, 'kind', g.kind, 'city', g.city, 'state', g.state,
    'contact_name', g.contact_name, 'contact_role', g.contact_role, 'contact_email', g.contact_email,
    'contact_phone', g.contact_phone, 'lines', v_lines);
  select code into v_code from public.hours_records where volunteer_id = v.id and month = v_from and body = v_body
  order by created_at desc limit 1;
  if v_code is null then
    if (select count(*) from public.hours_records where volunteer_id = v.id and created_at > now() - interval '1 day') >= 20 then
      return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
    insert into public.hours_records (code, volunteer_id, month, minutes, body) values (v_code, v.id, v_from, v_minutes, v_body);
  end if;
  return public.hours_check_record(v_code);
end $$;

-- Anyone holding the record can check it. Shows what the record says, and
-- whether the group has removed any of those hours since.
create function public.hours_check_record(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  r public.hours_records;
  v_now integer;
  v_status text;
begin
  if public.woi_hours_blocked() then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  select * into r from public.hours_records where code = public.woi_hours_clean_code(p_code);
  if r.id is null then perform public.woi_hours_miss(); return jsonb_build_object('ok', false, 'error', 'no_record'); end if;
  select coalesce(sum(e.minutes), 0) into v_now from public.hours_entries e
  where e.volunteer_id = r.volunteer_id and e.status = 'confirmed'
    and e.work_date >= r.month and e.work_date < r.month + interval '1 month';
  select g.status into v_status from public.hours_volunteers v join public.hours_groups g on g.id = v.group_id where v.id = r.volunteer_id;
  return r.body || jsonb_build_object('ok', true, 'code', r.code, 'month', r.month, 'minutes', r.minutes,
    'issued_at', r.created_at, 'reduced', v_now < r.minutes, 'group_paused', v_status = 'paused');
end $$;

-- The volunteer can erase their name, hours and records.
create function public.hours_forget_me(p_card text, p_sure boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v public.hours_volunteers := public.woi_hours_card(p_card);
begin
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'no_card'); end if;
  if not coalesce(p_sure, false) then return jsonb_build_object('ok', false, 'error', 'not_sure'); end if;
  delete from public.hours_volunteers where id = v.id;
  return jsonb_build_object('ok', true);
end $$;

-- Groups that asked to be listed, so people can find a place to help.
create function public.hours_places(p_state text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', g.name, 'kind', g.kind, 'city', g.city, 'state', g.state, 'about', g.about,
      'contact_name', g.contact_name, 'contact_email', g.contact_email, 'contact_phone', g.contact_phone) order by g.state, g.city, g.name), '[]'::jsonb)
  from (select * from public.hours_groups where listed and status = 'active'
        and (coalesce(p_state, '') = '' or state = upper(p_state)) order by state, city, name limit 200) g;
$$;

-- =============================================================================
-- 7. Staff
-- =============================================================================
create function public.hours_staff_groups()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return (select coalesce(jsonb_agg((to_jsonb(g) - 'door_code') || jsonb_build_object(
      'by', (select coalesce(nullif(p.display_name, ''), p.username) from public.profiles p where p.id = g.created_by),
      'volunteers', (select count(*) from public.hours_volunteers v where v.group_id = g.id),
      'minutes', (select coalesce(sum(e.minutes), 0) from public.hours_entries e where e.group_id = g.id and e.status = 'confirmed'),
      'records', (select count(distinct (r.volunteer_id, r.month)) from public.hours_records r
        join public.hours_volunteers v on v.id = r.volunteer_id where v.group_id = g.id))
    order by (g.status = 'pending') desc, g.created_at desc), '[]'::jsonb) from public.hours_groups g);
end $$;

create function public.hours_staff_decide(p_group uuid, p_status text, p_note text default '')
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_name text;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  if p_status not in ('active', 'paused') then raise exception 'choose active or paused'; end if;
  if p_status = 'paused' and char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say why, so the group can fix it'; end if;
  update public.hours_groups set status = p_status, staff_note = left(trim(coalesce(p_note, '')), 500),
    decided_by = auth.uid(), decided_at = now() where id = p_group returning name into v_name;
  if v_name is null then raise exception 'no such group'; end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  select c.user_id, null, 'hours', case when p_status = 'active' then v_name || ' is checked. Volunteers can now make records.'
    else v_name || ' is paused: ' || left(trim(p_note), 160) end, '/?page=hours'
  from public.hours_coordinators c where c.group_id = p_group;
end $$;

grant execute on function public.hours_door(text), public.hours_door_join(text, text), public.hours_door_tap(text, text, text),
  public.hours_card(text), public.hours_make_record(text, date), public.hours_check_record(text),
  public.hours_forget_me(text, boolean), public.hours_places(text) to anon, authenticated;

insert into public.feature_flags (key, label, description, state, sort) values
  ('hours_that_count', 'Hours That Count',
   'Nonprofits log and confirm volunteer hours, and volunteers get a monthly record. Off hides the page and stops new groups; doors, cards and records already in use keep working.',
   'off', 61)
on conflict (key) do nothing;
