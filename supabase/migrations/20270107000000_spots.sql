-- =============================================================================
-- World of Ideas: Spot something
-- =============================================================================
-- The smallest first step: a photo, a place and one line about something that
-- needs fixing nearby. What happens next depends on who can fix it:
--
--   the city   a pothole, a dark streetlight, dumping. The page links to that
--              city's own report form (src/data/cityReports.js). We never file a
--              report for anyone: a city needs to hear it from the person, on
--              its own page. Here people can say "I see it too" and "I told the
--              city", so neighbors know it isn't forgotten.
--   neighbors  litter, a blocked drain, a garden. It becomes a small volunteer
--              mission: about an hour, five people, with a day picked.
--
-- Safety, enforced here rather than in the app:
--   * The mission keeps every in-person rule: posted by adults (18+), and a
--     person checks it first when the poster has less than Helper Trust (50).
--     create_mission() turns those posters away. Here their mission is saved as
--     "review" instead, flagged first_in_person like any new account's first
--     in-person listing, and opens when staff or two Listing Stewards say yes.
--     A teenager can spot things, and an adult neighbor can start the mission.
--   * Pins are rounded to about 1 km. The place is a public spot in words.
--   * The photo has to be one the person uploaded here. Only its path is
--     stored, so a spot can't load a picture from another site. The app strips
--     the camera's GPS data before uploading.
--   * Every spot runs the safety check. A held one shows only to its author and
--     moderators, and makes no mission until it's cleared. Reports and Remove
--     work through moderation_targets.
--   * 10 spots a day, and missions still count toward 5 a day.
--   * Spotting earns no points. Reputation only comes from confirmed work.
-- =============================================================================

insert into public.feature_flags (key, label, description, state, sort) values
  ('spots', 'Spot something', 'A photo, a place and one line about something that needs fixing. City repairs link to the city''s own report page; things neighbors can fix become a small mission.', 'on', 35)
on conflict (key) do nothing;

-- Who fixes what. The same list is in src/spots/kinds.js; the test keeps them equal.
create function public.woi_spot_lane(p_kind text)
returns text language sql immutable as $$
  select case
    when p_kind in ('pothole', 'streetlight', 'sidewalk', 'sign', 'dumping', 'graffiti', 'leak') then 'city'
    when p_kind in ('litter', 'drain', 'garden', 'other') then 'neighbors' end;
$$;

create table public.spots (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (public.woi_spot_lane(kind) is not null),
  lane        text not null check (lane in ('city', 'neighbors')),
  line        text not null check (length(line) between 3 and 100),
  photo_path  text check (photo_path ~ '^posts/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,100}$'),
  city        text not null check (length(city) between 2 and 80),
  place_name  text check (length(place_name) between 2 and 120),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  mission_id  uuid references public.missions(id) on delete set null,
  status      text not null default 'open' check (status in ('open', 'fixed', 'removed')),
  fixed_at    timestamptz,
  held_at     timestamptz,
  held_reason text,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index idx_spots_open on public.spots (created_at desc) where status = 'open';
create index idx_spots_creator on public.spots (creator_id, created_at desc);
create index idx_spots_mission on public.spots (mission_id) where mission_id is not null;

-- What other people add with one tap. "told" = I told the city.
create table public.spot_marks (
  spot_id    uuid not null references public.spots(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  mark       text not null check (mark in ('seen', 'told', 'fixed')),
  created_at timestamptz not null default now(),
  primary key (spot_id, user_id, mark)
);
create index idx_spot_marks_user on public.spot_marks (user_id, created_at desc);

alter table public.spots enable row level security;
create policy spots_read on public.spots for select using (
  status <> 'removed' or creator_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
create policy spots_hide_held on public.spots as restrictive for select using (
  held_at is null or creator_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.spots from anon, authenticated;
alter table public.spot_marks enable row level security;
create policy spot_marks_own on public.spot_marks for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.spot_marks from anon, authenticated;

create trigger trg_spots_safety_scan before insert or update of line, place_name on public.spots
  for each row execute function public.woi_safety_scan('spot', 'creator_id', 'true', 'line', 'place_name');

-- --- The small mission ---------------------------------------------------------------
-- Used when a spot is posted and when an adult neighbor starts one later. The
-- caller has checked who may do this; the rules about the mission live here.
create function public.woi_spot_mission(p_spot public.spots, p_user uuid, p_ask text, p_until timestamptz)
returns public.missions language plpgsql security definer set search_path = public as $$
declare
  m public.missions;
  v_mod boolean := public.woi_is_admin_or_moderator(p_user);
  v_until timestamptz := coalesce(p_until, now() + interval '14 days');
  v_ask text := left(trim(coalesce(p_ask, '')), 600);
  v_flags text[];
begin
  if coalesce(public.woi_age_band(p_user), '') <> '18+' then raise exception 'in-person missions are posted by adults (18+)'; end if;
  if v_until < now() + interval '1 hour' then raise exception 'pick a day that hasn''t passed'; end if;
  if v_until > now() + interval '31 days' then raise exception 'pick a day in the next month'; end if;
  if not v_mod and (select count(*) from public.missions where creator_id = p_user and created_at > now() - interval '1 day') >= 5 then
    raise exception 'you can post up to 5 missions a day';
  end if;
  v_flags := public.woi_role_scan(concat_ws(' ', p_spot.line, p_spot.place_name, v_ask));
  if not v_mod and public.woi_trust_score(p_user) < 50 then v_flags := v_flags || 'first_in_person'::text; end if;
  insert into public.missions (creator_id, title, description, kind, category, effort, is_remote, city, place_name,
    lat, lng, slots, deadline, status, scan_flags)
  values (p_user, p_spot.line, v_ask, 'volunteer',
    case p_spot.kind when 'garden' then 'planting' when 'other' then 'repair' else 'cleanup' end,
    'hour', false, p_spot.city, p_spot.place_name, p_spot.lat, p_spot.lng, 5, v_until,
    case when not v_mod and cardinality(v_flags) > 0 then 'review' else 'open' end, case when v_mod then '{}' else v_flags end)
  returning * into m;
  update public.spots set mission_id = m.id, updated_at = now() where id = p_spot.id;
  return m;
end $$;

-- --- Posting ---------------------------------------------------------------------------
create function public.create_spot(
  p_kind text, p_line text, p_city text, p_place_name text, p_lat double precision, p_lng double precision,
  p_photo_path text default null, p_ask text default '', p_until timestamptz default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_line text := trim(regexp_replace(coalesce(p_line, ''), '\s+', ' ', 'g'));
  v_place text := nullif(trim(regexp_replace(coalesce(p_place_name, ''), '\s+', ' ', 'g')), '');
  v_city text := nullif(trim(coalesce(p_city, '')), '');
  v_photo text := nullif(trim(coalesce(p_photo_path, '')), '');
  v_band text;
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
  s public.spots;
  m public.missions;
begin
  perform public.woi_require_feature('spots');
  if v_uid is null or not public.woi_can_post() then raise exception 'sign in to post what you spotted'; end if;
  v_band := public.woi_age_band(v_uid);
  if v_band is null then raise exception 'confirm your age first'; end if;
  if public.woi_spot_lane(p_kind) is null then raise exception 'say what kind of thing it is'; end if;
  if length(v_line) not between 3 and 100 then raise exception 'say what you spotted in one line, up to 100 letters'; end if;
  if v_city is null or p_lat is null or p_lng is null then raise exception 'say which town it''s in'; end if;
  if v_place is not null and length(v_place) not between 2 and 120 then raise exception 'keep the place short, up to 120 letters'; end if;
  if v_photo is not null and v_photo not like 'posts/' || v_uid::text || '/%' then raise exception 'add a photo you uploaded here'; end if;
  if not v_mod and (select count(*) from public.spots where creator_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'you can post up to 10 spots a day';
  end if;
  if exists (select 1 from public.spots where creator_id = v_uid and lower(line) = lower(v_line) and status = 'open'
             and created_at > now() - interval '7 days') then
    raise exception 'you already posted this one';
  end if;

  insert into public.spots (creator_id, kind, lane, line, photo_path, city, place_name, lat, lng)
  values (v_uid, p_kind, public.woi_spot_lane(p_kind), v_line, v_photo, left(v_city, 80), v_place,
          public.woi_round_coord(p_lat), public.woi_round_coord(p_lng))
  returning * into s;
  -- Spam signs and scam signs wait for a moderator, and the author is told.
  if s.held_at is null and public.woi_civic_spam_hold('spot', s.id, v_uid, concat_ws(' ', v_line, v_place),
       public.woi_role_scan(concat_ws(' ', v_line, v_place))) then
    update public.spots set held_at = now(), held_reason = 'Automatic check: spam' where id = s.id returning * into s;
  end if;

  if s.lane = 'neighbors' and s.held_at is null and v_band = '18+' then
    m := public.woi_spot_mission(s, v_uid, p_ask, p_until);
  end if;
  return jsonb_build_object('id', s.id, 'lane', s.lane, 'held', s.held_at is not null,
                            'mission_id', m.id, 'mission_status', m.status);
end $$;

-- An adult neighbor turns a spot into a mission: one a teenager spotted, or one
-- whose day passed without anyone going.
create function public.start_spot_mission(p_spot uuid, p_ask text default '', p_until timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.spots; m public.missions;
begin
  perform public.woi_require_feature('spots');
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to start this'; end if;
  select * into s from public.spots where id = p_spot for update;
  if s.id is null or s.status = 'removed' or s.held_at is not null then raise exception 'that spot isn''t here any more'; end if;
  if s.status = 'fixed' then raise exception 'someone already fixed this one'; end if;
  if s.lane <> 'neighbors' then raise exception 'the city fixes this one. Report it on the city''s page'; end if;
  if s.is_seed then raise exception 'this one is an example'; end if;
  if public.woi_is_blocked(s.creator_id, auth.uid()) or public.woi_is_blocked(auth.uid(), s.creator_id) then
    raise exception 'you can''t start this one';
  end if;
  select * into m from public.missions where id = s.mission_id;
  if m.status in ('open', 'full', 'review') and m.deadline > now() then raise exception 'there''s already a mission for this one'; end if;
  if m.status = 'removed' then raise exception 'a moderator took down the mission for this one'; end if;
  m := public.woi_spot_mission(s, auth.uid(), p_ask, p_until);
  if s.creator_id <> auth.uid() then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (s.creator_id, auth.uid(), 'spot_mission', 'wants to fix what you spotted: "' || s.line || '"', '/?spot=' || s.id);
  end if;
  return jsonb_build_object('id', s.id, 'mission_id', m.id, 'mission_status', m.status);
end $$;

-- --- One-tap answers -------------------------------------------------------------------
-- seen: I see it too. told: I told the city. fixed: it's fixed. The person who
-- spotted it can close it alone; otherwise it takes two people.
create function public.mark_spot(p_spot uuid, p_mark text, p_on boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  s public.spots;
  v_fixed integer;
begin
  perform public.woi_require_feature('spots');
  if v_uid is null or not public.woi_can_post() then raise exception 'sign in first'; end if;
  if p_mark is null or p_mark not in ('seen', 'told', 'fixed') then raise exception 'unknown mark'; end if;
  select * into s from public.spots where id = p_spot for update;
  if s.id is null or s.status = 'removed' or (s.held_at is not null and s.creator_id <> v_uid) then
    raise exception 'that spot isn''t here any more';
  end if;
  if public.woi_is_blocked(s.creator_id, v_uid) or public.woi_is_blocked(v_uid, s.creator_id) then raise exception 'you can''t do that here'; end if;
  if p_mark = 'seen' and s.creator_id = v_uid then raise exception 'you spotted this one'; end if;
  if p_mark = 'told' and s.lane <> 'city' then raise exception 'neighbors can fix this one'; end if;

  if not coalesce(p_on, true) then
    delete from public.spot_marks where spot_id = s.id and user_id = v_uid and mark = p_mark;
    if p_mark = 'fixed' and s.status = 'fixed' and s.creator_id = v_uid then
      update public.spots set status = 'open', fixed_at = null, updated_at = now() where id = s.id returning * into s;
    end if;
    return jsonb_build_object('status', s.status);
  end if;

  if (select count(*) from public.spot_marks where user_id = v_uid and created_at > now() - interval '1 day') >= 60 then
    raise exception 'that''s a lot for one day. Try again tomorrow';
  end if;
  insert into public.spot_marks (spot_id, user_id, mark) values (s.id, v_uid, p_mark) on conflict do nothing;
  if p_mark = 'fixed' and s.status = 'open' then
    select count(*) into v_fixed from public.spot_marks where spot_id = s.id and mark = 'fixed';
    if s.creator_id = v_uid or public.woi_is_admin_or_moderator(v_uid) or v_fixed >= 2 then
      update public.spots set status = 'fixed', fixed_at = now(), updated_at = now() where id = s.id returning * into s;
      if s.creator_id <> v_uid then
        insert into public.notifications (user_id, actor_id, type, message, link)
        values (s.creator_id, null, 'spot_fixed', 'Fixed: "' || s.line || '". Thank you for spotting it.', '/?spot=' || s.id);
      end if;
    end if;
  end if;
  return jsonb_build_object('status', s.status);
end $$;

-- The author takes a spot down, and with it their own mission if it's still running.
create function public.delete_spot(p_spot uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.spots;
begin
  select * into s from public.spots where id = p_spot and creator_id = auth.uid() for update;
  if s.id is null then raise exception 'only the person who spotted it can take it down'; end if;
  if exists (select 1 from public.missions where id = s.mission_id and creator_id = auth.uid() and status in ('open', 'full', 'review')) then
    perform public.cancel_mission(s.mission_id, null);
  end if;
  delete from public.spots where id = s.id;
end $$;

-- When every place on the mission is done and confirmed, the spot is fixed.
create function public.woi_spot_mission_done()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.spots set status = 'fixed', fixed_at = now(), updated_at = now() where mission_id = new.id and status = 'open';
  return null;
end $$;
create trigger trg_missions_spot_fixed after update of status on public.missions
  for each row when (new.status = 'done' and old.status is distinct from 'done')
  execute function public.woi_spot_mission_done();

-- --- Reading -----------------------------------------------------------------------------
-- Runs as definer to show counts and names, so it repeats the rules the
-- policies set: no removed ones, held ones only for their author and
-- moderators, nobody banned or blocked. Near = within about 50 km.
create function public.list_spots(
  p_lat double precision default null, p_lng double precision default null,
  p_spot uuid default null, p_mine boolean default false, p_limit integer default 30
) returns table (
  id uuid, creator_id uuid, creator_name text, creator_avatar text, kind text, lane text, line text, photo_path text,
  city text, place_name text, lat double precision, lng double precision, status text, held boolean,
  created_at timestamptz, fixed_at timestamptz, is_seed boolean,
  mission_id uuid, mission_status text, mission_ends timestamptz, mission_taken integer, mission_slots integer, my_mission boolean,
  seen integer, told integer, my_marks text[], mine boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid, public.woi_is_admin_or_moderator(auth.uid()) as is_mod)
  select s.id, s.creator_id, p.display_name, p.avatar_url, s.kind, s.lane, s.line, s.photo_path,
         s.city, s.place_name, s.lat, s.lng, s.status, s.held_at is not null, s.created_at, s.fixed_at, s.is_seed,
         m.id, m.status, m.deadline, case when m.id is not null then public.woi_mission_taken(m.id) end, m.slots,
         m.id is not null and (m.creator_id = me.uid or exists (
           select 1 from public.mission_claims c where c.mission_id = m.id and c.user_id = me.uid and c.status in ('claimed', 'submitted', 'approved'))),
         (select count(*)::integer from public.spot_marks k where k.spot_id = s.id and k.mark = 'seen'),
         (select count(*)::integer from public.spot_marks k where k.spot_id = s.id and k.mark = 'told'),
         coalesce((select array_agg(k.mark order by k.mark) from public.spot_marks k where k.spot_id = s.id and k.user_id = me.uid), '{}'),
         coalesce(s.creator_id = me.uid, false)
  from public.spots s
  cross join me
  join public.profiles p on p.id = s.creator_id and not p.is_banned
  left join public.missions m on m.id = s.mission_id
    and (m.status in ('open', 'full', 'done') or (m.status = 'review' and m.deadline > now()))
  where public.woi_feature_on('spots', me.uid)
    and s.status <> 'removed'
    and (s.held_at is null or s.creator_id = me.uid or me.is_mod)
    and (me.uid is null or not (public.woi_is_blocked(s.creator_id, me.uid) or public.woi_is_blocked(me.uid, s.creator_id)))
    and (p_spot is null or s.id = p_spot)
    and (not coalesce(p_mine, false) or s.creator_id = me.uid)
    and (p_spot is not null or p_mine or s.status = 'open' or s.fixed_at > now() - interval '30 days')
    and (p_spot is not null or p_mine or p_lat is null or p_lng is null
         or (abs(s.lat - p_lat) < 0.45 and abs(s.lng - p_lng) * cos(radians(least(abs(p_lat), 85))) < 0.45))
  order by (s.status = 'open') desc, s.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

-- --- Moderation ------------------------------------------------------------------------------
-- Taking a spot down takes its mission down too, through the mission's own review.
create function public.woi_mod_remove_spot(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_mission uuid;
begin
  update public.spots set status = 'removed', updated_at = now() where id = p_id returning mission_id into v_mission;
  if v_mission is not null then perform public.woi_mod_remove_mission(v_mission, p_note); end if;
end $$;
insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn, in_safety_queue) values
  ('spot', 'spots', 'creator_id', true, 'spot', 'line', 'place_name', 'public.woi_mod_remove_spot', true)
on conflict (target_type) do nothing;

-- --- Who can call what --------------------------------------------------------------------------
revoke execute on function
  public.woi_spot_mission(public.spots, uuid, text, timestamptz), public.woi_spot_mission_done(),
  public.woi_mod_remove_spot(uuid, text)
from public, anon, authenticated;
revoke execute on function
  public.create_spot(text, text, text, text, double precision, double precision, text, text, timestamptz),
  public.start_spot_mission(uuid, text, timestamptz), public.mark_spot(uuid, text, boolean), public.delete_spot(uuid)
from public, anon;
grant execute on function
  public.create_spot(text, text, text, text, double precision, double precision, text, text, timestamptz),
  public.start_spot_mission(uuid, text, timestamptz), public.mark_spot(uuid, text, boolean), public.delete_spot(uuid)
to authenticated;
grant execute on function public.woi_spot_lane(text) to anon, authenticated;
grant execute on function public.list_spots(double precision, double precision, uuid, boolean, integer) to anon, authenticated;

notify pgrst, 'reload schema';
