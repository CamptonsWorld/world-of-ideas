-- =============================================================================
-- Earth Corps, wave 1: the site's default volunteer program.
--
-- Plan: the "Earth Corps, apprenticeships and mentorship plan" doc. This wave
-- is staff-only behind the volunteer_program switch (m1 = staff, m2 = everyone,
-- which is the program's public launch).
--
--   1. The volunteer_program switch.
--   2. Six tracks (Green, Neighbors, Learn and Teach, Build, Civic, Ready).
--   3. Joining: a one-screen form and a pledge. Only what matching needs: no
--      legal name, address, school, ID or bank details.
--   4. The ladder, worked out from the Work Record (Open Work), never stored,
--      so there is no score to fake: Seedling (3 deeds), Sprout (10 deeds or
--      20 hours, 1 vouch, in a crew), Corps Member (40 hours, 3 vouches, led a
--      deed for others, a short reflection), Earth Fellow (a Corps Member who
--      captains a crew).
--   5. Crews of up to 8 people on the same track in the same town (or online),
--      after a first confirmed deed. A Corps Member or Fellow can captain one.
--   6. Service-hour letters with a check code anyone can look up.
--   7. Staff stats.
--
-- Code names stay neutral (program_*, volunteer_program) so the public name
-- (src/program/name.js) can change in one place after the legal name check.
-- Members aged 13 to 17 keep the site's existing rule: online deeds only.
-- Nothing here moves money; stipends and bounties wait for the money wave.
-- Needs Open Work (20270102000000_open_work.sql) for work_completions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Switch
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('volunteer_program', 'Earth Corps',
   'The default volunteer program: sign-up, starter kit, good deeds, crews, the ladder from Seedling to Earth Fellow, and service-hour letters.',
   'off', 33)
on conflict (key) do nothing;
insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m1', 'volunteer_program', 'staff', 'Staff and founding builders try Earth Corps first'),
  ('m2', 'volunteer_program', 'on', 'Public launch of Earth Corps')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 2. Tracks
-- -----------------------------------------------------------------------------
create table public.program_tracks (
  id     text primary key check (id ~ '^[a-z_]{2,20}$'),
  label  text not null,
  blurb  text not null,
  themes text[] not null default '{}',
  sort   integer not null default 0
);
alter table public.program_tracks enable row level security;
create policy program_tracks_read on public.program_tracks for select to anon, authenticated using (true);
revoke insert, update, delete on public.program_tracks from anon, authenticated;

insert into public.program_tracks (id, label, blurb, themes, sort) values
  ('green', 'Green', 'Cleanups, tree care, gardens, litter and tree counts', array['planet'], 1),
  ('neighbors', 'Neighbors', 'Food drives, elder check-ins, shelter meals, cooling kits', array['community', 'health'], 2),
  ('learn', 'Learn and Teach', 'Tutoring in groups, reading buddies, digital help for seniors', array['learning'], 3),
  ('build', 'Build', 'Sites for small nonprofits, open-source fixes, maps', array['tech', 'cities'], 4),
  ('civic', 'Civic', 'Nonpartisan voter info, public meetings, local research', array['civic'], 5),
  ('ready', 'Ready', 'First aid and CPR, disaster prep, heat safety', array['health', 'community'], 6)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 3. Joining
-- -----------------------------------------------------------------------------
create function public.woi_program_tracks_ok(p_tracks text[])
returns boolean language sql stable security definer set search_path = public as $$
  select cardinality(coalesce(p_tracks, '{}')) between 1 and 2
     and not exists (select 1 from unnest(p_tracks) t where t not in (select id from public.program_tracks));
$$;

create function public.woi_short_list(p_items text[], p_max integer)
returns text[] language sql immutable as $$
  select coalesce(array_agg(distinct x), '{}')
  from (select left(trim(i), 40) x from unnest(coalesce(p_items, '{}')) i where length(trim(i)) >= 2 limit p_max) s;
$$;

create table public.program_enrollments (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  tracks          text[] not null,
  goals           text[] not null default '{}'
                  check (goals <@ array['help', 'experience', 'earn', 'mentor', 'school_hours']),
  hours_band      text not null check (hours_band in ('1', '2-4', '5-10', '10+')),
  town            text check (town is null or length(town) between 2 and 80),
  online_only     boolean not null default false,
  free_times      text[] not null default '{}' check (free_times <@ array['weekday', 'evening', 'weekend']),
  getting_around  text[] not null default '{}' check (getting_around <@ array['walk', 'bike', 'transit', 'car']),
  wants_mentor    boolean not null default false,
  wants_to_mentor boolean not null default false,
  skills_have     text[] not null default '{}' check (cardinality(skills_have) <= 10),
  skills_want     text[] not null default '{}' check (cardinality(skills_want) <= 10),
  reflection      text check (reflection is null or length(reflection) between 40 and 2000),
  reflected_at    timestamptz,
  first_crew_at   timestamptz,           -- once in a crew, the ladder keeps counting it
  cohort          date not null default date_trunc('month', now())::date,
  status          text not null default 'active' check (status in ('active', 'paused', 'left')),
  pledged_at      timestamptz not null default now(),
  joined_at       timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  is_seed         boolean not null default false,
  check (online_only or town is not null)
);
create index idx_program_enrollments_status on public.program_enrollments (status, cohort);

alter table public.program_enrollments enable row level security;
create policy program_enrollments_read on public.program_enrollments for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.program_enrollments from anon, authenticated;

-- Joins (or updates the answers). The pledge is the safety card and the
-- content rules; without it nothing is saved.
create function public.program_join(
  p_tracks text[], p_goals text[], p_hours_band text, p_town text, p_online_only boolean,
  p_free_times text[] default '{}', p_getting_around text[] default '{}',
  p_wants_mentor boolean default false, p_wants_to_mentor boolean default false,
  p_skills_have text[] default '{}', p_skills_want text[] default '{}', p_pledge boolean default false
) returns public.program_enrollments language plpgsql security definer set search_path = public as $$
declare
  v_town text := nullif(left(regexp_replace(trim(coalesce(p_town, '')), '\s+', ' ', 'g'), 80), '');
  v_row public.program_enrollments;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to join'; end if;
  if not public.woi_feature_on('volunteer_program') then raise exception 'the volunteer program is not open yet'; end if;
  if not coalesce(p_pledge, false) then raise exception 'please agree to the pledge to join'; end if;
  if not public.woi_program_tracks_ok(p_tracks) then raise exception 'pick one or two tracks'; end if;
  if not coalesce(p_online_only, false) and v_town is null then raise exception 'add your town, or choose online only'; end if;
  insert into public.program_enrollments as e (user_id, tracks, goals, hours_band, town, online_only, free_times, getting_around,
    wants_mentor, wants_to_mentor, skills_have, skills_want)
  values (auth.uid(), p_tracks, coalesce(p_goals, '{}'), p_hours_band, case when coalesce(p_online_only, false) then null else v_town end,
    coalesce(p_online_only, false), coalesce(p_free_times, '{}'), coalesce(p_getting_around, '{}'),
    coalesce(p_wants_mentor, false), coalesce(p_wants_to_mentor, false),
    public.woi_short_list(p_skills_have, 10), public.woi_short_list(p_skills_want, 10))
  on conflict (user_id) do update set
    tracks = excluded.tracks, goals = excluded.goals, hours_band = excluded.hours_band, town = excluded.town,
    online_only = excluded.online_only, free_times = excluded.free_times, getting_around = excluded.getting_around,
    wants_mentor = excluded.wants_mentor, wants_to_mentor = excluded.wants_to_mentor,
    skills_have = excluded.skills_have, skills_want = excluded.skills_want,
    status = 'active', updated_at = now()
  returning * into v_row;
  return v_row;
end $$;

create function public.program_pause(p_paused boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.program_enrollments set status = case when p_paused then 'paused' else 'active' end, updated_at = now()
  where user_id = auth.uid() and status <> 'left';
  if not found then raise exception 'you have not joined'; end if;
end $$;

create function public.program_save_reflection(p_text text)
returns void language plpgsql security definer set search_path = public as $$
declare v_text text := trim(coalesce(p_text, ''));
begin
  if length(v_text) < 40 then raise exception 'write a few sentences (at least 40 characters)'; end if;
  update public.program_enrollments set reflection = left(v_text, 2000), reflected_at = now(), updated_at = now()
  where user_id = auth.uid() and status <> 'left';
  if not found then raise exception 'you have not joined'; end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5 (tables first). Crews
-- -----------------------------------------------------------------------------
create table public.program_crews (
  id          uuid primary key default gen_random_uuid(),
  track       text not null references public.program_tracks(id),
  place_key   text not null,             -- 'online' or the town in lower case
  place_label text not null,
  cohort      date not null default date_trunc('month', now())::date,
  captain_id  uuid references public.profiles(id) on delete set null,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index idx_program_crews_match on public.program_crews (track, place_key, created_at desc);

create table public.program_crew_members (
  crew_id   uuid not null references public.program_crews(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  is_seed   boolean not null default false,
  primary key (crew_id, user_id),
  unique (user_id)
);

create function public.woi_program_crew_of(p_user uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select crew_id from public.program_crew_members where user_id = p_user;
$$;

alter table public.program_crews enable row level security;
alter table public.program_crew_members enable row level security;
create policy program_crews_read on public.program_crews for select to authenticated
  using (id = public.woi_program_crew_of(auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()));
create policy program_crew_members_read on public.program_crew_members for select to authenticated
  using (crew_id = public.woi_program_crew_of(auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.program_crews, public.program_crew_members from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. The ladder
-- -----------------------------------------------------------------------------
-- The counts behind the ladder. Deeds and hours are confirmed Work Record rows
-- (a row without hours counts as 1 hour). Vouches are different people who
-- vouched for a skill. A crew counts once joined, even after leaving it.
-- "Led" is confirmed work that others did on something
-- this person posted or organized.
create function public.woi_program_counts(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'deeds', (select count(*) from public.work_completions w where w.worker_id = p_user and w.status = 'confirmed'),
    'hours', (select coalesce(sum(coalesce(w.hours, 1)), 0) from public.work_completions w where w.worker_id = p_user and w.status = 'confirmed'),
    'first_deed_at', (select min(w.done_at) from public.work_completions w where w.worker_id = p_user and w.status = 'confirmed'),
    'vouches', (select count(distinct v.voucher_id) from public.skill_vouches v where v.user_id = p_user),
    'led', (select count(*) from public.work_completions w where w.poster_id = p_user and w.worker_id <> p_user and w.status = 'confirmed'),
    'in_crew', exists (select 1 from public.program_crew_members m where m.user_id = p_user)
               or exists (select 1 from public.program_enrollments e where e.user_id = p_user and e.first_crew_at is not null),
    'captain', exists (select 1 from public.program_crews c where c.captain_id = p_user),
    'reflected', exists (select 1 from public.program_enrollments e where e.user_id = p_user and e.reflection is not null)
  );
$$;

-- Level from the counts: joined < seedling < sprout < member < fellow.
create function public.woi_program_level_from(c jsonb)
returns text language sql immutable as $$
  select case
    when not ((c->>'deeds')::numeric >= 3) then 'joined'
    when not ((((c->>'deeds')::numeric >= 10) or ((c->>'hours')::numeric >= 20))
              and (c->>'vouches')::numeric >= 1 and (c->>'in_crew')::boolean) then 'seedling'
    when not ((c->>'hours')::numeric >= 40 and (c->>'vouches')::numeric >= 3
              and (c->>'led')::numeric >= 1 and (c->>'reflected')::boolean) then 'sprout'
    when not (c->>'captain')::boolean then 'member'
    else 'fellow'
  end;
$$;

create function public.woi_program_level(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.program_enrollments e where e.user_id = p_user and e.status <> 'left')
              then public.woi_program_level_from(public.woi_program_counts(p_user)) end;
$$;

-- What's left to reach the next step, in words the page shows.
create function public.woi_program_next(p_level text, c jsonb)
returns jsonb language sql immutable as $$
  select case p_level
    when 'joined' then jsonb_build_object('level', 'seedling', 'needs', jsonb_build_array(
      jsonb_build_object('label', 'Confirmed deeds', 'have', (c->>'deeds')::numeric, 'need', 3)))
    when 'seedling' then jsonb_build_object('level', 'sprout', 'needs', jsonb_build_array(
      jsonb_build_object('label', 'Confirmed hours (or 10 deeds)', 'have', greatest((c->>'hours')::numeric, (c->>'deeds')::numeric * 2), 'need', 20),
      jsonb_build_object('label', 'People who vouched for a skill', 'have', (c->>'vouches')::numeric, 'need', 1),
      jsonb_build_object('label', 'In a crew', 'have', case when (c->>'in_crew')::boolean then 1 else 0 end, 'need', 1)))
    when 'sprout' then jsonb_build_object('level', 'member', 'needs', jsonb_build_array(
      jsonb_build_object('label', 'Confirmed hours', 'have', (c->>'hours')::numeric, 'need', 40),
      jsonb_build_object('label', 'People who vouched for a skill', 'have', (c->>'vouches')::numeric, 'need', 3),
      jsonb_build_object('label', 'Deeds you led that others finished', 'have', (c->>'led')::numeric, 'need', 1),
      jsonb_build_object('label', 'A short reflection', 'have', case when (c->>'reflected')::boolean then 1 else 0 end, 'need', 1)))
    when 'member' then jsonb_build_object('level', 'fellow', 'needs', jsonb_build_array(
      jsonb_build_object('label', 'Captain a crew', 'have', case when (c->>'captain')::boolean then 1 else 0 end, 'need', 1)))
    else null
  end;
$$;

-- The member's own page (or staff looking at someone).
create function public.program_progress(p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := coalesce(p_user, auth.uid());
  v_e public.program_enrollments;
  v_c jsonb;
  v_level text;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if v_uid <> auth.uid() and not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'not allowed'; end if;
  select * into v_e from public.program_enrollments where user_id = v_uid;
  if v_e.user_id is null or v_e.status = 'left' then return jsonb_build_object('joined', false); end if;
  v_c := public.woi_program_counts(v_uid);
  v_level := public.woi_program_level_from(v_c);
  return jsonb_build_object(
    'joined', true, 'status', v_e.status, 'tracks', to_jsonb(v_e.tracks), 'goals', to_jsonb(v_e.goals),
    'hours_band', v_e.hours_band, 'town', v_e.town, 'online_only', v_e.online_only,
    'free_times', to_jsonb(v_e.free_times), 'getting_around', to_jsonb(v_e.getting_around),
    'wants_mentor', v_e.wants_mentor, 'wants_to_mentor', v_e.wants_to_mentor,
    'skills_have', to_jsonb(v_e.skills_have), 'skills_want', to_jsonb(v_e.skills_want),
    'reflection', v_e.reflection, 'cohort', v_e.cohort, 'joined_at', v_e.joined_at,
    'counts', v_c, 'level', v_level, 'next', public.woi_program_next(v_level, v_c));
end $$;

-- What anyone may see on a profile: tracks and level, only for active members.
create function public.program_card(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('tracks', to_jsonb(e.tracks), 'level', public.woi_program_level(e.user_id), 'cohort', e.cohort)
  from public.program_enrollments e where e.user_id = p_user and e.status = 'active';
$$;

-- -----------------------------------------------------------------------------
-- 5. Crews
-- -----------------------------------------------------------------------------
-- Puts the member in a crew: an open crew on their first track in the same
-- place (fullest first, started in the last 90 days), or a new one.
create function public.program_join_crew()
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_e public.program_enrollments;
  v_key text;
  v_label text;
  v_crew uuid;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in first'; end if;
  select * into v_e from public.program_enrollments where user_id = auth.uid() and status = 'active';
  if v_e.user_id is null then raise exception 'join the program first'; end if;
  if exists (select 1 from public.program_crew_members where user_id = auth.uid()) then raise exception 'you are already in a crew'; end if;
  if not exists (select 1 from public.work_completions w where w.worker_id = auth.uid() and w.status = 'confirmed')
     and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'crews open after your first confirmed deed';
  end if;
  v_key := case when v_e.online_only then 'online' else lower(v_e.town) end;
  v_label := case when v_e.online_only then 'Online' else v_e.town end;
  select c.id into v_crew from public.program_crews c
  where c.track = v_e.tracks[1] and c.place_key = v_key and c.created_at > now() - interval '90 days' and not c.is_seed
    and (select count(*) from public.program_crew_members m where m.crew_id = c.id) < 8
  order by (select count(*) from public.program_crew_members m where m.crew_id = c.id) desc, c.created_at
  limit 1
  for update skip locked;
  if v_crew is null then
    insert into public.program_crews (track, place_key, place_label) values (v_e.tracks[1], v_key, v_label) returning id into v_crew;
  end if;
  insert into public.program_crew_members (crew_id, user_id) values (v_crew, auth.uid());
  update public.program_enrollments set first_crew_at = coalesce(first_crew_at, now()) where user_id = auth.uid();
  return v_crew;
end $$;

create function public.program_leave_crew()
returns void language plpgsql security definer set search_path = public as $$
declare v_crew uuid := public.woi_program_crew_of(auth.uid());
begin
  if v_crew is null then return; end if;
  delete from public.program_crew_members where user_id = auth.uid();
  update public.program_crews set captain_id = null where id = v_crew and captain_id = auth.uid();
end $$;

-- A Corps Member or Earth Fellow can captain their crew when it has none.
create function public.program_captain_crew()
returns void language plpgsql security definer set search_path = public as $$
declare v_crew uuid := public.woi_program_crew_of(auth.uid());
begin
  if v_crew is null then raise exception 'join a crew first'; end if;
  if public.woi_program_level_from(public.woi_program_counts(auth.uid()) || '{"captain": true}'::jsonb) not in ('member', 'fellow') then
    raise exception 'captains are Corps Members (40 hours, 3 vouches, a deed you led, and a reflection)';
  end if;
  update public.program_crews set captain_id = auth.uid() where id = v_crew and captain_id is null;
  if not found then raise exception 'this crew already has a captain'; end if;
end $$;

-- Staff can name or clear a captain.
create function public.program_set_captain(p_crew uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  if p_user is not null and not exists (select 1 from public.program_crew_members where crew_id = p_crew and user_id = p_user) then
    raise exception 'the captain must be in the crew';
  end if;
  update public.program_crews set captain_id = p_user where id = p_crew;
end $$;

create function public.program_my_crew()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when c.id is null then null else jsonb_build_object(
    'id', c.id, 'track', c.track, 'place', c.place_label, 'cohort', c.cohort, 'captain_id', c.captain_id, 'is_seed', c.is_seed,
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.username, 'Member'), 'avatar_url', p.avatar_url,
        'level', public.woi_program_level(p.id), 'is_captain', p.id = c.captain_id, 'joined_at', m.joined_at) order by m.joined_at), '[]'::jsonb)
      from public.program_crew_members m join public.profiles p on p.id = m.user_id where m.crew_id = c.id)) end
  from (select 1) x
  left join public.program_crews c on c.id = public.woi_program_crew_of(auth.uid());
$$;

-- -----------------------------------------------------------------------------
-- 6. Service-hour letters
-- -----------------------------------------------------------------------------
create table public.program_hour_letters (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  code       text not null unique check (code ~ '^[A-F0-9]{12}$'),
  name       text not null,
  hours      numeric(7, 1) not null,
  deeds      integer not null,
  first_at   timestamptz,
  last_at    timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null
);
create index idx_program_hour_letters_user on public.program_hour_letters (user_id, created_at desc);
alter table public.program_hour_letters enable row level security;
create policy program_hour_letters_read on public.program_hour_letters for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.program_hour_letters from anon, authenticated;

-- A snapshot of confirmed hours so far, with a code a school can check.
create function public.program_make_letter()
returns public.program_hour_letters language plpgsql security definer set search_path = public as $$
declare
  v_row public.program_hour_letters;
  v_hours numeric;
  v_deeds integer;
  v_first timestamptz;
  v_last timestamptz;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in first'; end if;
  if not exists (select 1 from public.program_enrollments where user_id = auth.uid() and status <> 'left') then
    raise exception 'join the program first';
  end if;
  if (select count(*) from public.program_hour_letters where user_id = auth.uid() and created_at > now() - interval '1 day') >= 3 then
    raise exception 'you can make 3 letters a day';
  end if;
  select coalesce(sum(coalesce(hours, 1)), 0), count(*), min(done_at), max(done_at) into v_hours, v_deeds, v_first, v_last
  from public.work_completions where worker_id = auth.uid() and status = 'confirmed';
  if v_deeds = 0 then raise exception 'letters need at least one confirmed deed'; end if;
  insert into public.program_hour_letters (user_id, code, name, hours, deeds, first_at, last_at)
  values (auth.uid(), upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    (select coalesce(nullif(p.display_name, ''), p.username, 'Member') from public.profiles p where p.id = auth.uid()),
    v_hours, v_deeds, v_first, v_last)
  returning * into v_row;
  return v_row;
end $$;

-- Anyone with the code can check a letter. Shows only what the letter says.
create function public.program_check_letter(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object('valid', l.revoked_at is null, 'revoked', l.revoked_at is not null, 'name', l.name,
      'hours', l.hours, 'deeds', l.deeds, 'first_at', l.first_at, 'last_at', l.last_at, 'issued_at', l.created_at)
    from public.program_hour_letters l
    where l.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Fa-f0-9]', '', 'g'))
  ), jsonb_build_object('valid', false, 'found', false));
$$;
grant execute on function public.program_check_letter(text) to anon, authenticated;

create function public.program_revoke_letter(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  update public.program_hour_letters set revoked_at = now(), revoked_by = auth.uid() where id = p_id and revoked_at is null;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Staff stats
-- -----------------------------------------------------------------------------
create function public.program_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  with e as (
    select x.*, public.woi_program_counts(x.user_id) c from public.program_enrollments x where x.status <> 'left' and not x.is_seed
  ), lv as (select e.*, public.woi_program_level_from(e.c) level from e)
  select jsonb_build_object(
    'members', (select count(*) from lv where status = 'active'),
    'paused', (select count(*) from lv where status = 'paused'),
    'joined_30d', (select count(*) from lv where joined_at > now() - interval '30 days'),
    'by_level', coalesce((select jsonb_object_agg(level, n) from (select level, count(*) n from lv group by level) s), '{}'::jsonb),
    'by_track', coalesce((select jsonb_object_agg(t, n) from (select t, count(*) n from lv, unnest(lv.tracks) t group by t) s), '{}'::jsonb),
    'by_goal', coalesce((select jsonb_object_agg(g, n) from (select g, count(*) n from lv, unnest(lv.goals) g group by g) s), '{}'::jsonb),
    'first_deed_7d', (select count(*) from lv where (c->>'first_deed_at') is not null
                        and (c->>'first_deed_at')::timestamptz <= joined_at + interval '7 days'
                        and (c->>'first_deed_at')::timestamptz >= joined_at - interval '1 day'),
    'wants_mentor', (select count(*) from lv where wants_mentor),
    'wants_to_mentor', (select count(*) from lv where wants_to_mentor),
    'crews', (select count(*) from public.program_crews where not is_seed),
    'crews_without_captain', (select count(*) from public.program_crews where not is_seed and captain_id is null),
    'avg_crew_size', (select round(avg(n), 1) from (select count(*) n from public.program_crew_members m
                       join public.program_crews c on c.id = m.crew_id where not c.is_seed group by m.crew_id) s),
    'letters_30d', (select count(*) from public.program_hour_letters where created_at > now() - interval '30 days')
  ) into v;
  return v;
end $$;

-- The functions above are for signed-in members (and the letter check for anyone).
revoke execute on function public.program_join(text[], text[], text, text, boolean, text[], text[], boolean, boolean, text[], text[], boolean) from anon;
revoke execute on function public.program_pause(boolean) from anon;
revoke execute on function public.program_save_reflection(text) from anon;
revoke execute on function public.program_progress(uuid) from anon;
revoke execute on function public.program_join_crew() from anon;
revoke execute on function public.program_leave_crew() from anon;
revoke execute on function public.program_captain_crew() from anon;
revoke execute on function public.program_set_captain(uuid, uuid) from anon;
revoke execute on function public.program_my_crew() from anon;
revoke execute on function public.program_make_letter() from anon;
revoke execute on function public.program_revoke_letter(uuid) from anon;
revoke execute on function public.program_stats() from anon;
revoke execute on function public.woi_program_counts(uuid) from public, anon, authenticated;
revoke execute on function public.woi_program_crew_of(uuid) from anon;
