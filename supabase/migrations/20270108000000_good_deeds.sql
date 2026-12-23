-- =============================================================================
-- World of Ideas: Good deeds
-- =============================================================================
-- A town map that wakes up. Someone does a good deed, logs it with a photo, and
-- another member checks it. Then it counts: points for the person, and color for
-- that part of their town's map (src/deeds). It is free, no money is involved,
-- and it runs without staff.
--
-- The rules, enforced here rather than in the app:
--   * Adults (18+) log deeds. A log names a town, never an address, and its
--     point on the map is rounded to about 1 km.
--   * The photo has to be one the person uploaded here, used once. It is needed
--     for everything except work that would mean photographing the people helped.
--   * Up to 5 logs a day.
--   * Nobody checks their own. One member whose account is 3 days old or more is
--     enough, or two newer ones (a friend invited by link). One person can check
--     up to 20 a day, and up to 5 in 30 days for the same person.
--   * Three "not sure" answers hold it for a moderator. After 30 days without a
--     check it closes without points.
--   * 10 points for a checked deed, for up to 3 deeds a day. woi_award_impact()
--     still halves them when the same person keeps checking the same friend.
--     Checking earns nothing, so there is no reason to say yes to everything.
--   * These points show on the leaderboard but do NOT count toward Trust. Trust
--     unlocks hosting people in person without a check, and that has to come
--     from work an idea, a club or a mission host confirmed.
--   * Taking a deed down takes its points back.
-- =============================================================================

insert into public.feature_flags (key, label, description, state, sort) values
  ('good_deeds', 'Good deeds map', 'Log a good deed with a photo, another member checks it, and that part of the town map wakes up. Points and a leaderboard, no money.', 'on', 36)
on conflict (key) do nothing;

-- Which part of the map a deed wakes. The same list is in src/deeds/kinds.js;
-- supabase/tests/deeds.test.mjs keeps them equal.
create function public.woi_deed_place(p_kind text)
returns text language sql immutable as $$
  select case
    when p_kind in ('litter', 'drain') then 'water'
    when p_kind in ('tree', 'shade') then 'street'
    when p_kind in ('garden', 'native') then 'garden'
    when p_kind in ('pantry', 'kitchen') then 'store'
    when p_kind in ('fix', 'paint') then 'wall'
    when p_kind in ('teach', 'neighbor') then 'library' end;
$$;
-- The ones where a photo would show the people being helped.
create function public.woi_deed_photo_optional(p_kind text)
returns boolean language sql immutable as $$ select p_kind in ('kitchen', 'teach', 'neighbor') $$;

create table public.deeds (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references public.profiles(id) on delete cascade,
  kind         text not null check (public.woi_deed_place(kind) is not null),
  place        text not null check (place in ('water', 'street', 'garden', 'store', 'wall', 'library')),
  note         text check (length(note) between 3 and 140),
  photo_path   text unique check (photo_path ~ '^posts/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,100}$'),
  city         text not null check (length(city) between 2 and 80),
  city_key     text not null generated always as (lower(city)) stored,
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  status       text not null default 'open' check (status in ('open', 'confirmed', 'removed')),
  points       integer not null default 0,
  confirmed_at timestamptz,
  held_at      timestamptz,
  held_reason  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((status = 'open') = (confirmed_at is null) or status = 'removed')
);
create index idx_deeds_town on public.deeds (city_key, confirmed_at desc) where status = 'confirmed';
create index idx_deeds_open on public.deeds (created_at desc) where status = 'open';
create index idx_deeds_creator on public.deeds (creator_id, created_at desc);
create index idx_deeds_board on public.deeds (confirmed_at desc) where status = 'confirmed';

create table public.deed_checks (
  deed_id    uuid not null references public.deeds(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  answer     text not null check (answer in ('yes', 'unsure')),
  weight     integer not null check (weight in (1, 2)),
  created_at timestamptz not null default now(),
  primary key (deed_id, user_id)
);
create index idx_deed_checks_user on public.deed_checks (user_id, created_at desc);

alter table public.deeds enable row level security;
create policy deeds_read on public.deeds for select using (
  status <> 'removed' or creator_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
create policy deeds_hide_held on public.deeds as restrictive for select using (
  held_at is null or creator_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.deeds from anon, authenticated;
-- Who answered what stays private, so "not sure" costs nobody a friend.
alter table public.deed_checks enable row level security;
create policy deed_checks_own on public.deed_checks for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.deed_checks from anon, authenticated;

create trigger trg_deeds_safety_scan before insert or update of note, city on public.deeds
  for each row execute function public.woi_safety_scan('deed', 'creator_id', 'true', 'note', 'city');

-- --- Points ------------------------------------------------------------------------
alter table public.impact_events drop constraint if exists impact_events_kind_check;
alter table public.impact_events add constraint impact_events_kind_check check (kind in (
  'task_done', 'milestone_done', 'review', 'volunteer_hours',
  'event_organized', 'role_completed', 'mission_done', 'deed_done', 'adjustment'));

-- The same sum as before, without the points that strangers' one-tap checks gave.
create or replace function public.woi_trust_score(p_user_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(round(sum(
           case when e.created_at > now() - interval '12 months' then e.points else e.points / 2.0 end
         )), 0)::integer
  from public.impact_events e
  where e.user_id = p_user_id and e.reversed_at is null and e.kind <> 'deed_done';
$$;

create function public.woi_deed_take_back(p_deed uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare e public.impact_events;
begin
  update public.impact_events set reversed_at = now(), reversed_by = auth.uid(), reverse_reason = left(p_reason, 300)
   where kind = 'deed_done' and source_type = 'deed' and source_id = p_deed and reversed_at is null
  returning * into e;
  if e.id is not null then update public.profiles set impact_points = impact_points - e.points where id = e.user_id; end if;
end $$;

-- --- Logging a deed ----------------------------------------------------------------------
create function public.log_deed(
  p_kind text, p_city text, p_lat double precision, p_lng double precision,
  p_photo_path text default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_city text := nullif(trim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g')), '');
  v_note text := nullif(trim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), '');
  v_photo text := nullif(trim(coalesce(p_photo_path, '')), '');
  d public.deeds;
begin
  perform public.woi_require_feature('good_deeds');
  if v_uid is null or not public.woi_can_post() then raise exception 'sign in to log a good deed'; end if;
  if public.woi_age_band(v_uid) is null then raise exception 'confirm your age first'; end if;
  if public.woi_age_band(v_uid) <> '18+' then raise exception 'logging deeds is for adults (18+) for now. You can still check other people''s'; end if;
  if public.woi_deed_place(p_kind) is null then raise exception 'say what you did'; end if;
  if v_city is null or length(v_city) < 2 or p_lat is null or p_lng is null then raise exception 'say which town it was in'; end if;
  if v_note is not null and length(v_note) not between 3 and 140 then raise exception 'keep the note between 3 and 140 letters'; end if;
  if v_photo is null and not public.woi_deed_photo_optional(p_kind) then raise exception 'add a photo of what you did'; end if;
  if v_photo is null and v_note is null then raise exception 'add a photo or say what you did in a few words'; end if;
  if v_photo is not null and v_photo not like 'posts/' || v_uid::text || '/%' then raise exception 'add a photo you uploaded here'; end if;
  if v_photo is not null and exists (select 1 from public.deeds where photo_path = v_photo) then raise exception 'that photo was already used'; end if;
  perform pg_advisory_xact_lock(hashtext('deeds:' || v_uid::text));
  if (select count(*) from public.deeds where creator_id = v_uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'you can log up to 5 good deeds a day';
  end if;

  insert into public.deeds (creator_id, kind, place, note, photo_path, city, lat, lng)
  values (v_uid, p_kind, public.woi_deed_place(p_kind), v_note, v_photo, left(v_city, 80),
          public.woi_round_coord(p_lat), public.woi_round_coord(p_lng))
  returning * into d;
  if d.held_at is null and v_note is not null and public.woi_civic_spam_hold('deed', d.id, v_uid, v_note, public.woi_role_scan(v_note)) then
    update public.deeds set held_at = now(), held_reason = 'Automatic check: spam' where id = d.id returning * into d;
  end if;

  -- Ask up to three people active in the same town, at most once a day each.
  if d.held_at is null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select x.creator_id, v_uid, 'deed_check', 'logged a good deed in ' || d.city || '. Can you check it?', '/?deed=' || d.id
    from (select distinct o.creator_id from public.deeds o join public.profiles p on p.id = o.creator_id and not p.is_banned
          where o.city_key = d.city_key and o.creator_id <> v_uid and o.status <> 'removed' and o.held_at is null
            and o.created_at > now() - interval '60 days') x
    where not public.woi_is_blocked(x.creator_id, v_uid) and not public.woi_is_blocked(v_uid, x.creator_id)
      and not exists (select 1 from public.notifications n where n.user_id = x.creator_id and n.type = 'deed_check' and n.created_at > now() - interval '1 day')
    order by random() limit 3;
  end if;
  return jsonb_build_object('id', d.id, 'place', d.place, 'held', d.held_at is not null);
end $$;

-- --- Checking someone else's ----------------------------------------------------------------
create function public.check_deed(p_deed uuid, p_answer text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
  d public.deeds;
  v_sum integer;
  v_unsure integer;
  v_got integer := 0;
begin
  perform public.woi_require_feature('good_deeds');
  if v_uid is null or not public.woi_can_post() then raise exception 'sign in to check a deed'; end if;
  if public.woi_age_band(v_uid) is null then raise exception 'confirm your age first'; end if;
  if p_answer is null or p_answer not in ('yes', 'unsure') then raise exception 'answer yes or not sure'; end if;
  select * into d from public.deeds where id = p_deed for update;
  if d.id is null or d.status = 'removed' or d.held_at is not null then raise exception 'that deed isn''t here any more'; end if;
  if d.creator_id = v_uid then raise exception 'someone else has to check yours'; end if;
  if public.woi_is_blocked(d.creator_id, v_uid) or public.woi_is_blocked(v_uid, d.creator_id) then raise exception 'you can''t check this one'; end if;
  if d.status = 'confirmed' then raise exception 'this one is already checked. Thank you'; end if;
  if d.created_at < now() - interval '30 days' then raise exception 'this one closed after 30 days'; end if;
  if exists (select 1 from public.deed_checks where deed_id = d.id and user_id = v_uid) then raise exception 'you already answered this one'; end if;
  -- One at a time per person, so the limits below hold.
  perform pg_advisory_xact_lock(hashtext('deed_checks:' || v_uid::text));
  if not v_mod and (select count(*) from public.deed_checks where user_id = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'that''s a lot for one day. Try again tomorrow';
  end if;
  if not v_mod and p_answer = 'yes' and (select count(*) from public.deed_checks c join public.deeds o on o.id = c.deed_id
       where c.user_id = v_uid and c.answer = 'yes' and o.creator_id = d.creator_id and c.created_at > now() - interval '30 days') >= 5 then
    raise exception 'you''ve checked a lot for this person lately. Let someone else check this one';
  end if;

  insert into public.deed_checks (deed_id, user_id, answer, weight)
  values (d.id, v_uid, p_answer, case when v_mod or public.woi_account_age_hours(v_uid) >= 72 then 2 else 1 end);

  if p_answer = 'unsure' then
    select count(*) into v_unsure from public.deed_checks where deed_id = d.id and answer = 'unsure';
    -- Exactly three: if a moderator puts it back, a fourth doesn't hold it again.
    if v_unsure = 3 then
      perform public.woi_hold_target('deed', d.id::text, 'Three people weren''t sure about this one', 'spam', null);
    end if;
    return jsonb_build_object('status', d.status, 'held', v_unsure = 3);
  end if;

  select coalesce(sum(weight), 0) into v_sum from public.deed_checks where deed_id = d.id and answer = 'yes';
  if v_sum < 2 then return jsonb_build_object('status', d.status, 'needs', 2 - v_sum); end if;

  perform pg_advisory_xact_lock(hashtext('deeds:' || d.creator_id::text));
  if (select count(*) from public.impact_events where user_id = d.creator_id and kind = 'deed_done' and created_at > now() - interval '1 day') < 3 then
    v_got := public.woi_award_impact(d.creator_id, 'deed_done', 10, 'deed', d.id, v_uid, null, null, d.city, coalesce(d.note, d.kind));
  end if;
  update public.deeds set status = 'confirmed', confirmed_at = now(), points = v_got, updated_at = now() where id = d.id returning * into d;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (d.creator_id, v_uid, 'deed_confirmed',
          'checked your good deed in ' || d.city || case when v_got > 0 then '. +' || v_got || ' points' else '. It counts for your town (points stop at 3 a day)' end,
          '/?deed=' || d.id);
  return jsonb_build_object('status', d.status, 'points', v_got);
end $$;

create function public.delete_deed(p_deed uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.deeds where id = p_deed and creator_id = auth.uid() and status <> 'removed' for update;
  if not found then raise exception 'only the person who logged it can take it down'; end if;
  perform public.woi_deed_take_back(p_deed, 'Taken down by its author');
  -- Kept as removed, so its photo can't be logged again and it still counts toward 5 a day.
  update public.deeds set status = 'removed', note = null, updated_at = now() where id = p_deed;
end $$;

-- --- Reading ---------------------------------------------------------------------------------
-- Runs as definer to show names, so it repeats the policies: no removed ones,
-- held ones only for their author and moderators, nobody banned or blocked.
--   town    checked deeds in one town, newest first
--   check   waiting for a check and not answered by you, nearest first
--   mine    everything you logged
--   one     the one in p_deed
create function public.list_deeds(
  p_scope text default 'town', p_city text default null, p_deed uuid default null,
  p_lat double precision default null, p_lng double precision default null, p_limit integer default 12
) returns table (
  id uuid, creator_id uuid, creator_name text, creator_avatar text, kind text, place text, note text, photo_path text,
  city text, status text, held boolean, points integer, created_at timestamptz, confirmed_at timestamptz,
  mine boolean, my_answer text, needs integer
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid, public.woi_is_admin_or_moderator(auth.uid()) as is_mod)
  select d.id, d.creator_id, p.display_name, p.avatar_url, d.kind, d.place, d.note, d.photo_path,
         d.city, case when d.status = 'open' and d.created_at < now() - interval '30 days' then 'closed' else d.status end,
         d.held_at is not null, d.points, d.created_at, d.confirmed_at,
         coalesce(d.creator_id = me.uid, false), k.answer,
         case when d.status = 'open' then greatest(1, 2 - coalesce((select sum(c.weight) from public.deed_checks c where c.deed_id = d.id and c.answer = 'yes'), 0))::integer else 0 end
  from public.deeds d
  cross join me
  join public.profiles p on p.id = d.creator_id and not p.is_banned
  left join public.deed_checks k on k.deed_id = d.id and k.user_id = me.uid
  where public.woi_feature_on('good_deeds', me.uid)
    and d.status <> 'removed'
    and (d.held_at is null or d.creator_id = me.uid or me.is_mod)
    and (me.uid is null or not (public.woi_is_blocked(d.creator_id, me.uid) or public.woi_is_blocked(me.uid, d.creator_id)))
    and case p_scope
      when 'one' then d.id = p_deed
      when 'mine' then d.creator_id = me.uid
      when 'check' then d.status = 'open' and d.held_at is null and d.created_at > now() - interval '30 days'
                        and d.creator_id is distinct from me.uid and k.answer is null
      when 'town' then d.status = 'confirmed' and d.held_at is null and d.city_key = lower(trim(coalesce(p_city, '')))
      else false end
  order by case when p_scope = 'check' and p_lat is not null and p_lng is not null
                then abs(d.lat - p_lat) + abs(d.lng - p_lng) * cos(radians(least(abs(p_lat), 85))) end nulls last,
           coalesce(d.confirmed_at, d.created_at) desc
  limit least(greatest(coalesce(p_limit, 12), 1), 50);
$$;

-- How awake one town is: checked deeds in the last 90 days, by part of the map.
-- Five wake a part fully. Parts doze off again when nothing happens there.
create function public.deed_town(p_city text)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (
    select x.* from public.deeds x join public.profiles p on p.id = x.creator_id and not p.is_banned
    where public.woi_feature_on('good_deeds', auth.uid())
      and x.city_key = lower(trim(coalesce(p_city, ''))) and x.status = 'confirmed' and x.held_at is null
      and x.confirmed_at > now() - interval '90 days'
  )
  select jsonb_build_object(
    'places', coalesce((select jsonb_object_agg(place, n) from (select place, count(*) n from d group by place) g), '{}'::jsonb),
    'deeds', (select count(*) from d), 'people', (select count(distinct creator_id) from d), 'to_wake', 5);
$$;

-- People, or towns, by points from good deeds only. A town needs three people
-- before it is listed, so one person can't be a town.
create function public.deed_board(
  p_period text default 'week', p_scope text default 'people', p_city text default null, p_limit integer default 20
) returns table (rank integer, id text, name text, avatar text, points integer, deeds integer, people integer, me boolean)
language sql stable security definer set search_path = public as $$
  with d as (
    select x.*, p.display_name, p.avatar_url from public.deeds x join public.profiles p on p.id = x.creator_id and not p.is_banned
    where public.woi_feature_on('good_deeds', auth.uid()) and x.status = 'confirmed' and x.held_at is null
      and x.confirmed_at > case p_period when 'week' then now() - interval '7 days' when 'month' then now() - interval '30 days'
                                         else '-infinity'::timestamptz end
      and (nullif(trim(p_city), '') is null or x.city_key = lower(trim(p_city)))
  ), board as (
    select creator_id::text as id, max(display_name) as name, max(avatar_url) as avatar, sum(points)::integer as points,
           count(*)::integer as deeds, 1 as people, coalesce(creator_id = auth.uid(), false) as me
    from d where p_scope = 'people' group by creator_id
    union all
    select city_key, max(city), null, sum(points)::integer, count(*)::integer, count(distinct creator_id)::integer, false
    from d where p_scope = 'towns' group by city_key having count(distinct creator_id) >= 3
  )
  select (row_number() over (order by b.points desc, b.deeds desc, b.name))::integer, b.* from board b
  order by b.points desc, b.deeds desc, b.name
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

-- --- Moderation ---------------------------------------------------------------------------------
create function public.woi_mod_remove_deed(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_deed_take_back(p_id, coalesce(nullif(trim(p_note), ''), 'Removed by a moderator'));
  update public.deeds set status = 'removed', updated_at = now() where id = p_id;
end $$;
insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn, in_safety_queue) values
  ('deed', 'deeds', 'creator_id', true, 'good deed', 'kind', 'note', 'public.woi_mod_remove_deed', true)
on conflict (target_type) do nothing;

-- --- Who can call what ------------------------------------------------------------------------------
revoke execute on function public.woi_deed_take_back(uuid, text), public.woi_mod_remove_deed(uuid, text) from public, anon, authenticated;
revoke execute on function
  public.log_deed(text, text, double precision, double precision, text, text),
  public.check_deed(uuid, text), public.delete_deed(uuid)
from public, anon;
grant execute on function
  public.log_deed(text, text, double precision, double precision, text, text),
  public.check_deed(uuid, text), public.delete_deed(uuid)
to authenticated;
grant execute on function public.woi_deed_place(text), public.woi_deed_photo_optional(text) to anon, authenticated;
grant execute on function
  public.list_deeds(text, text, uuid, double precision, double precision, integer),
  public.deed_town(text), public.deed_board(text, text, text, integer)
to anon, authenticated;

notify pgrst, 'reload schema';
