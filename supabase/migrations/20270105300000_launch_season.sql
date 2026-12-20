-- World of Ideas: launch season.
--
-- Builds on the flagship missions (20261231962000_flagship_missions.sql) so
-- there is always something big coming up, something to do today, and a
-- reason to bring friends. Words, kits and share lines live in
-- src/data/flagshipMissions.js, src/data/challenges.js and src/data/usStates.js
-- (the share cards read them on the server); the test checks the database
-- agrees with them.
--
--   1. us_states: the 50 states plus DC, for the every-state board and the
--      daily question's "your state" results.
--   2. Big days: three more (the Fix Your City Idea Jam online, The Big Meetup
--      and the Thank-You Weekend), kinds of day (service, meetup, online), a
--      "join online" way for meetups, an optional state on "I'm in", a live
--      link staff add on the day, and flagship_states(): which states are lit.
--      Hosts only count once they have a real crew linked to the day.
--   3. Daily question: one question a day from a bank of 90, one tap to
--      answer (final), then results for everyone and for your state. Members
--      suggest questions; staff approve them. Results are real answers only,
--      with labelled example numbers until the first real one.
--   4. Starter challenges: short self-run challenges with steps people tick
--      off. Self-reported, so no points or coins.
--   5. get_going_status(): the first-week checklist on the Start here page.
--   6. Switches daily_question, challenges and get_going (off; on at m0).
--
-- Privacy: a state's head count shows only from 3 people (under that it says
-- "a few"); state results on the daily question show only from 3 answers.
-- Nothing here names a person. Demo accounts never count as real.

-- -----------------------------------------------------------------------------
-- 1. US states
-- -----------------------------------------------------------------------------
create table public.us_states (
  code  text primary key check (code ~ '^[A-Z]{2}$'),
  name  text not null unique check (length(name) between 4 and 40),
  sort  integer not null
);
insert into public.us_states (code, name, sort) values
  ('AL', 'Alabama', 1), ('AK', 'Alaska', 2), ('AZ', 'Arizona', 3), ('AR', 'Arkansas', 4),
  ('CA', 'California', 5), ('CO', 'Colorado', 6), ('CT', 'Connecticut', 7), ('DE', 'Delaware', 8),
  ('DC', 'District of Columbia', 9), ('FL', 'Florida', 10), ('GA', 'Georgia', 11), ('HI', 'Hawaii', 12),
  ('ID', 'Idaho', 13), ('IL', 'Illinois', 14), ('IN', 'Indiana', 15), ('IA', 'Iowa', 16),
  ('KS', 'Kansas', 17), ('KY', 'Kentucky', 18), ('LA', 'Louisiana', 19), ('ME', 'Maine', 20),
  ('MD', 'Maryland', 21), ('MA', 'Massachusetts', 22), ('MI', 'Michigan', 23), ('MN', 'Minnesota', 24),
  ('MS', 'Mississippi', 25), ('MO', 'Missouri', 26), ('MT', 'Montana', 27), ('NE', 'Nebraska', 28),
  ('NV', 'Nevada', 29), ('NH', 'New Hampshire', 30), ('NJ', 'New Jersey', 31), ('NM', 'New Mexico', 32),
  ('NY', 'New York', 33), ('NC', 'North Carolina', 34), ('ND', 'North Dakota', 35), ('OH', 'Ohio', 36),
  ('OK', 'Oklahoma', 37), ('OR', 'Oregon', 38), ('PA', 'Pennsylvania', 39), ('RI', 'Rhode Island', 40),
  ('SC', 'South Carolina', 41), ('SD', 'South Dakota', 42), ('TN', 'Tennessee', 43), ('TX', 'Texas', 44),
  ('UT', 'Utah', 45), ('VT', 'Vermont', 46), ('VA', 'Virginia', 47), ('WA', 'Washington', 48),
  ('WV', 'West Virginia', 49), ('WI', 'Wisconsin', 50), ('WY', 'Wyoming', 51);

alter table public.us_states enable row level security;
create policy us_states_read on public.us_states for select using (true);
revoke all on public.us_states from anon, authenticated;
grant select on public.us_states to anon, authenticated;
grant all on public.us_states to service_role;

-- A two-letter code from the list, upper-cased, or null.
create function public.woi_state_code(p_state text)
returns text language sql stable security definer set search_path = public as $$
  select s.code from public.us_states s where s.code = upper(trim(coalesce(p_state, '')));
$$;

-- The day used for "today" on the server. Browsers send their own local date;
-- anything within a day of this is accepted, so every time zone gets its own
-- midnight.
create function public.woi_utc_today()
returns date language sql stable as $$
  select (now() at time zone 'UTC')::date;
$$;

-- -----------------------------------------------------------------------------
-- 2. Big days: kinds, units, ways, states, three new days
-- -----------------------------------------------------------------------------
alter table public.flagship_missions drop constraint flagship_missions_unit_check;
alter table public.flagship_missions add constraint flagship_missions_unit_check
  check (unit in ('bags', 'trees', 'items', 'hours', 'people', 'ideas'));
alter table public.flagship_missions
  add column kind text not null default 'service' check (kind in ('service', 'meetup', 'online')),
  -- The online room or livestream for meetups and online days. Staff add it
  -- on the day; the "Join online" button stays hidden until then.
  add column live_url text check (live_url is null or (length(live_url) between 12 and 300 and live_url ~ '^https://[^[:space:]<>"'']+$'));

insert into public.flagship_missions (slug, title, starts_on, ends_on, unit, sort, kind) values
  ('idea-jam',          'Fix Your City Idea Jam', '2027-04-19', '2027-04-21', 'ideas',  35, 'online'),
  ('big-meetup',        'The Big Meetup',         '2027-07-30', '2027-08-01', 'people', 45, 'meetup'),
  ('thank-you-weekend', 'Thank-You Weekend',      '2027-12-03', '2027-12-05', 'people', 70, 'meetup')
on conflict (slug) do nothing;

alter table public.flagship_joins drop constraint flagship_joins_way_check;
alter table public.flagship_joins add constraint flagship_joins_way_check
  check (way in ('crew', 'host', 'own', 'online'));
alter table public.flagship_joins add column state_code text references public.us_states(code);
create index flagship_joins_state_idx on public.flagship_joins (slug, state_code) where state_code is not null;

-- Which ways fit which kind of day (src/data/flagshipMissions.js FLAGSHIP_WAYS).
create function public.woi_flagship_way_ok(p_kind text, p_way text)
returns boolean language sql immutable as $$
  select case coalesce(p_kind, 'service')
    when 'meetup' then p_way in ('crew', 'host', 'online')
    when 'online' then p_way in ('crew', 'host', 'own')
    else p_way in ('crew', 'host', 'own') end;
$$;

-- Does this person run a crew for this day right now?
create function public.woi_flagship_has_crew(p_slug text, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.missions m
                 where m.flagship_slug = p_slug and m.creator_id = p_user and m.status in ('review', 'open', 'full', 'done'));
$$;

-- "I'm in", now with an optional US state. Hosting still happens by linking a
-- crew (link_mission_to_flagship); saying "host" here only works once you have one.
drop function public.flagship_join(text, text, text);
create function public.flagship_join(p_slug text, p_way text, p_city text default null, p_state text default null)
returns public.flagship_joins language plpgsql security definer set search_path = public as $$
declare
  v_f public.flagship_missions;
  v_city text := nullif(trim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g')), '');
  v_state text := nullif(trim(coalesce(p_state, '')), '');
  v_code text;
  v_row public.flagship_joins;
begin
  if not public.woi_can_post() then raise exception 'sign in to join'; end if;
  select * into v_f from public.flagship_missions where slug = p_slug and is_listed;
  if v_f.slug is null then raise exception 'that flagship mission is not open'; end if;
  if current_date > v_f.ends_on + 7 then raise exception 'this one is over. Pick the next one'; end if;
  if p_way is null or not public.woi_flagship_way_ok(v_f.kind, p_way) then raise exception 'pick how you will take part'; end if;
  if p_way = 'host' and not public.woi_flagship_has_crew(p_slug, auth.uid()) then
    raise exception 'post your crew first, then you are in as its host';
  end if;
  if v_city is not null and length(v_city) not between 2 and 80 then raise exception 'type a town or city name'; end if;
  if v_state is not null then
    v_code := public.woi_state_code(v_state);
    if v_code is null then raise exception 'pick a US state from the list, or leave it empty'; end if;
  end if;
  insert into public.flagship_joins (slug, user_id, way, city, state_code)
  values (p_slug, auth.uid(), p_way, v_city, v_code)
  on conflict (slug, user_id) do update
    set way = excluded.way,
        city = coalesce(excluded.city, public.flagship_joins.city),
        state_code = coalesce(excluded.state_code, public.flagship_joins.state_code),
        updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
revoke execute on function public.flagship_join(text, text, text, text) from public, anon;
grant execute on function public.flagship_join(text, text, text, text) to authenticated;

-- Staff set (or clear) the online room for a day.
create function public.flagship_set_live_url(p_slug text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text := nullif(trim(coalesce(p_url, '')), '');
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only staff can set the online room'; end if;
  if v_url is not null and (length(v_url) not between 12 and 300 or v_url !~ '^https://[^[:space:]<>"'']+$') then
    raise exception 'use a full https:// link';
  end if;
  update public.flagship_missions set live_url = v_url where slug = p_slug;
  if not found then raise exception 'that flagship mission does not exist'; end if;
end;
$$;
revoke execute on function public.flagship_set_live_url(text, text) from public, anon;
grant execute on function public.flagship_set_live_url(text, text) to authenticated;

-- The every-state board for one day. Real people only; while nobody real is
-- in yet, the demo set stands in and "example" is true. A state's head count
-- shows from 3 people; under that, "few" is true and people is null. A state
-- is "hosted" when a host there has a live crew linked to the day.
create function public.flagship_states(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  with f as (
    select * from public.flagship_missions where slug = p_slug and is_listed
  ), x as (
    select fj.state_code as code, (fj.is_seed or public.woi_flagship_is_demo(fj.user_id)) as demo,
           fj.way = 'host' and exists (
             select 1 from public.missions m join public.profiles p on p.id = m.creator_id and not p.is_banned
             where m.flagship_slug = fj.slug and m.creator_id = fj.user_id and m.status in ('open', 'full', 'done')) as host
    from public.flagship_joins fj join f on f.slug = fj.slug
    where fj.state_code is not null
  ), ex as (
    select (not exists (select 1 from x where not x.demo)) and exists (select 1 from x where x.demo) as v
  ), per as (
    select s.code, s.name, s.sort,
           (select count(*) from x where x.code = s.code and x.demo = ex.v)::int as people,
           (select count(*) from x where x.code = s.code and x.demo = ex.v and x.host)::int as hosts
    from public.us_states s cross join ex
  )
  select case when exists (select 1 from f) then jsonb_build_object(
    'slug', p_slug,
    'example', (select v from ex),
    'total', (select count(*) from per),
    'lit', (select count(*) from per where people > 0),
    'hosted', (select count(*) from per where hosts > 0),
    'states', (select jsonb_agg(jsonb_build_object(
        'code', code, 'name', name, 'lit', people > 0, 'hosts', hosts,
        'few', people between 1 and 2, 'people', case when people >= 3 then people end) order by sort) from per),
    'top', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'people', people) order by people desc, name)
                     from (select * from per where people >= 3 order by people desc, name limit 5) t), '[]'::jsonb)
  ) end;
$$;
grant execute on function public.flagship_states(text) to anon, authenticated;
revoke execute on function public.woi_flagship_way_ok(text, text) from public, anon;
revoke execute on function public.woi_flagship_has_crew(text, uuid) from public, anon, authenticated;
revoke execute on function public.woi_state_code(text) from public, anon, authenticated;

-- flagship_overview() also tells the page what kind of day it is and the online room.
create or replace function public.flagship_overview(p_slug text default null)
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
    'kind', f.kind, 'live_url', f.live_url,
    'real', jsonb_build_object(
      'people', (select count(*) from j where j.slug = f.slug and not j.demo),
      'crews', (select count(*) from c where c.slug = f.slug and not c.demo),
      'cities', (select count(distinct j.city_key) from j where j.slug = f.slug and not j.demo and j.city_key is not null),
      'states', (select count(distinct j.state_code) from j where j.slug = f.slug and not j.demo and j.state_code is not null),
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
      'states', (select count(distinct j.state_code) from j where j.slug = f.slug and j.demo and j.state_code is not null),
      'done', (select count(*) from j where j.slug = f.slug and j.demo and j.did_it),
      'tally', (select coalesce(sum(j.tally), 0) from j where j.slug = f.slug and j.demo and j.did_it),
      'top_cities', coalesce((select jsonb_agg(x.city order by x.n desc, x.city) from (
          select min(j.city) as city, count(*) as n from j
          where j.slug = f.slug and j.demo and j.city_key is not null
          group by j.city_key order by count(*) desc limit 8) x), '[]'::jsonb)),
    'mine', (select jsonb_build_object('way', mj.way, 'city', mj.city, 'state', mj.state_code, 'did_it', mj.did_it, 'tally', mj.tally)
             from public.flagship_joins mj where mj.slug = f.slug and mj.user_id = auth.uid())
  ) order by f.sort), '[]'::jsonb)
  from f;
$$;

-- -----------------------------------------------------------------------------
-- 3. The daily question
-- -----------------------------------------------------------------------------
create function public.woi_daily_choices_ok(p_choices text[])
returns boolean language sql immutable as $$
  select cardinality(p_choices) between 2 and 4
     and (select bool_and(length(trim(c)) between 1 and 60) from unnest(p_choices) c)
     and (select count(distinct lower(trim(c))) from unnest(p_choices) c) = cardinality(p_choices);
$$;

create table public.daily_questions (
  id              uuid primary key default gen_random_uuid(),
  question        text not null check (length(question) between 8 and 160),
  choices         text[] not null check (public.woi_daily_choices_ok(choices)),
  theme           text not null default 'fun'
                  check (theme in ('neighbors', 'planet', 'city', 'ideas', 'fun', 'learning', 'work', 'civic')),
  -- suggested (by a member, waiting for staff) -> ready (in the bank) -> used (has a day).
  status          text not null default 'ready' check (status in ('suggested', 'ready', 'used', 'declined')),
  ask_on          date unique,
  sort            integer not null default 1000,
  suggested_by    uuid references public.profiles(id) on delete set null,
  decline_reason  text check (decline_reason is null or length(decline_reason) <= 300),
  reviewed_by     uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  check ((status = 'used') = (ask_on is not null))
);
create index daily_questions_bank_idx on public.daily_questions (status, sort, created_at);

create table public.daily_answers (
  question_id  uuid not null references public.daily_questions(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  choice       smallint not null check (choice between 0 and 3),
  state_code   text references public.us_states(code),
  is_seed      boolean not null default false,
  created_at   timestamptz not null default now(),
  primary key (question_id, user_id)
);
create index daily_answers_user_idx on public.daily_answers (user_id, created_at desc);

alter table public.daily_questions enable row level security;
alter table public.daily_answers enable row level security;
-- Asked questions are public; suggestions only to their author and staff.
create policy daily_questions_read on public.daily_questions for select using (
  status = 'used' or suggested_by = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
-- Your own answers only. Totals come from daily_question().
create policy daily_answers_own on public.daily_answers for select to authenticated using (user_id = auth.uid());
revoke all on public.daily_questions, public.daily_answers from anon, authenticated;
grant select on public.daily_questions to anon, authenticated;
grant select on public.daily_answers to authenticated;
grant all on public.daily_questions, public.daily_answers to service_role;

-- The question for a day. Days near today that have none yet take the next
-- one from the bank (lowest sort first) and keep it.
create function public.woi_daily_for(p_day date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; v_today date := public.woi_utc_today();
begin
  select id into v from public.daily_questions where ask_on = p_day;
  if v is not null or p_day is null or p_day < v_today - 1 or p_day > v_today + 1 then return v; end if;
  select id into v from public.daily_questions where status = 'ready'
  order by sort, created_at, id limit 1 for update skip locked;
  if v is null then return null; end if;
  begin
    update public.daily_questions set status = 'used', ask_on = p_day where id = v;
  exception when unique_violation then
    select id into v from public.daily_questions where ask_on = p_day;
  end;
  return v;
end;
$$;

-- Counts per choice from a set of answers.
create function public.woi_daily_counts(p_question uuid, p_demo boolean, p_state text default null)
returns jsonb language sql volatile security definer set search_path = public as $$
  with a as (
    select a.choice from public.daily_answers a join public.profiles p on p.id = a.user_id
    where a.question_id = p_question and (a.is_seed or p.is_seed) = p_demo and not p.is_banned
      and (p_state is null or a.state_code = p_state)
  )
  select jsonb_build_object(
    'total', (select count(*) from a),
    'counts', (select jsonb_agg((select count(*) from a where a.choice = i) order by i)
               from generate_series(0, (select cardinality(q.choices) - 1 from public.daily_questions q where q.id = p_question)) i));
$$;

-- Everything the question card needs. Results show once you have answered,
-- once the question has closed (a day after its day, everywhere on Earth),
-- or to staff. Your state's split shows from 3 answers there.
-- Volatile on purpose: it must see a question or answer written earlier in the same call.
create function public.woi_daily_view(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  q public.daily_questions;
  v_uid uuid := auth.uid();
  v_today date := public.woi_utc_today();
  v_mine public.daily_answers;
  v_closed boolean;
  v_see boolean;
  v_real jsonb;
  v_demo jsonb;
  v_example boolean;
  v_state jsonb := null;
  v_state_counts jsonb;
begin
  select * into q from public.daily_questions where id = p_id and status = 'used';
  if q.id is null then return null; end if;
  if v_uid is not null then
    select * into v_mine from public.daily_answers where question_id = q.id and user_id = v_uid;
  end if;
  v_closed := v_today > q.ask_on + 1;
  v_see := v_mine.user_id is not null or v_closed or public.woi_is_admin_or_moderator(v_uid);
  if v_see then
    v_real := public.woi_daily_counts(q.id, false);
    v_example := (v_real->>'total')::int = 0;
    if v_example then
      v_demo := public.woi_daily_counts(q.id, true);
      v_example := (v_demo->>'total')::int > 0;
    end if;
    if v_mine.state_code is not null then
      v_state_counts := public.woi_daily_counts(q.id, v_example, v_mine.state_code);
      v_state := jsonb_build_object('code', v_mine.state_code,
        'name', (select name from public.us_states where code = v_mine.state_code),
        'total', (v_state_counts->>'total')::int,
        'counts', case when (v_state_counts->>'total')::int >= 3 then v_state_counts->'counts' end);
    end if;
  end if;
  return jsonb_build_object(
    'id', q.id, 'question', q.question, 'choices', to_jsonb(q.choices), 'theme', q.theme, 'ask_on', q.ask_on,
    'from_member', q.suggested_by is not null,
    'mine', case when v_mine.user_id is not null then v_mine.choice end,
    'can_answer', v_mine.user_id is null and not v_closed and v_today >= q.ask_on - 1,
    'closed', v_closed,
    'results', case when v_see then jsonb_build_object(
        'example', v_example,
        'total', ((case when v_example then v_demo else v_real end)->>'total')::int,
        'counts', (case when v_example then v_demo else v_real end)->'counts',
        'state', v_state) end
  );
end;
$$;

-- Today's question (pass your own local date; anything within a day of the
-- server's is fine).
create function public.daily_question(p_day date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_today date := public.woi_utc_today(); v_day date := coalesce(p_day, public.woi_utc_today());
begin
  perform public.woi_require_feature('daily_question');
  if v_day < v_today - 1 or v_day > v_today + 1 then v_day := v_today; end if;
  return public.woi_daily_view(public.woi_daily_for(v_day));
end;
$$;

-- One question by id, for share links (/q/<id>): the same view as today's.
create function public.daily_question_get(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_feature('daily_question');
  return public.woi_daily_view(p_id);
end;
$$;

-- One answer per person per question, and it is final.
create function public.daily_answer(p_question uuid, p_choice integer, p_state text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  q public.daily_questions;
  v_today date := public.woi_utc_today();
  v_state text := nullif(trim(coalesce(p_state, '')), '');
  v_code text;
begin
  perform public.woi_require_feature('daily_question');
  if not public.woi_can_post() then raise exception 'sign in to answer'; end if;
  select * into q from public.daily_questions where id = p_question and status = 'used';
  if q.id is null then raise exception 'that question was not found'; end if;
  if v_today > q.ask_on + 1 then raise exception 'this question has closed. Try today''s'; end if;
  if v_today < q.ask_on - 1 then raise exception 'this question is not open yet'; end if;
  if p_choice is null or p_choice < 0 or p_choice >= cardinality(q.choices) then raise exception 'pick one of the answers'; end if;
  if v_state is not null then
    v_code := public.woi_state_code(v_state);
    if v_code is null then raise exception 'pick a US state from the list, or leave it empty'; end if;
  end if;
  insert into public.daily_answers (question_id, user_id, choice, state_code)
  values (q.id, auth.uid(), p_choice, v_code)
  on conflict (question_id, user_id) do nothing;
  if not found then raise exception 'you already answered this one'; end if;
  return public.woi_daily_view(q.id);
end;
$$;

-- Past questions with their results (closed ones, newest first).
create function public.daily_archive(p_limit integer default 14)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_feature('daily_question');
  return coalesce((select jsonb_agg(public.woi_daily_view(q.id) order by q.ask_on desc)
    from (select id, ask_on from public.daily_questions
          where status = 'used' and ask_on < public.woi_utc_today() - 1
          order by ask_on desc limit least(greatest(coalesce(p_limit, 14), 1), 60)) q), '[]'::jsonb);
end;
$$;

-- For share cards (/q/<id>): the question, its choices and how many answered.
-- No percentages, so the card makes people want to answer. Nothing while the
-- switch is off or for a question that was never asked.
create function public.daily_question_card(p_id uuid)
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object('id', q.id, 'question', q.question, 'choices', to_jsonb(q.choices), 'theme', q.theme,
           'ask_on', q.ask_on, 'answers', (public.woi_daily_counts(q.id, false)->>'total')::int)
  from public.daily_questions q
  where q.id = p_id and q.status = 'used' and q.ask_on <= public.woi_utc_today() + 1
    and public.woi_feature_on('daily_question', null);
$$;

-- Members suggest questions; staff decide. Three a day.
create function public.daily_suggest(p_question text, p_choices text[], p_theme text default 'fun')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_q text := trim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')); v_choices text[]; v_id uuid; n integer;
begin
  perform public.woi_require_feature('daily_question');
  if not public.woi_can_post() then raise exception 'sign in to suggest a question'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and is_seed) then raise exception 'example accounts can''t suggest questions'; end if;
  select count(*) into n from public.daily_questions where suggested_by = auth.uid() and created_at > now() - interval '24 hours';
  if n >= 3 then raise exception 'you can suggest up to 3 questions a day'; end if;
  select array_agg(trim(c) order by i) into v_choices
  from unnest(coalesce(p_choices, '{}')) with ordinality t(c, i) where length(trim(c)) > 0;
  if length(v_q) not between 8 and 160 then raise exception 'write a question of 8 to 160 characters'; end if;
  if v_choices is null or not public.woi_daily_choices_ok(v_choices) then
    raise exception 'give 2 to 4 different answers of up to 60 characters each';
  end if;
  if coalesce(p_theme, 'fun') not in ('neighbors', 'planet', 'city', 'ideas', 'fun', 'learning', 'work', 'civic') then
    raise exception 'pick a topic from the list';
  end if;
  insert into public.daily_questions (question, choices, theme, status, suggested_by)
  values (v_q, v_choices, coalesce(p_theme, 'fun'), 'suggested', auth.uid())
  returning id into v_id;
  perform public.woi_notify_admins('daily_question', format('New daily question idea: "%s"', left(v_q, 120)), '/?page=admin');
  return v_id;
end;
$$;

-- Staff: approve a suggestion (it goes next in line, optionally edited) or decline it with a reason.
create function public.daily_review(p_id uuid, p_ok boolean, p_reason text default null,
  p_question text default null, p_choices text[] default null, p_theme text default null)
returns void language plpgsql security definer set search_path = public as $$
declare q public.daily_questions;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only staff can review questions'; end if;
  select * into q from public.daily_questions where id = p_id for update;
  if q.id is null then raise exception 'that question was not found'; end if;
  if q.status not in ('suggested', 'declined', 'ready') then raise exception 'that question was already asked'; end if;
  if p_ok then
    update public.daily_questions set
      status = 'ready',
      question = coalesce(nullif(trim(p_question), ''), question),
      choices = coalesce(p_choices, choices),
      theme = coalesce(p_theme, theme),
      sort = coalesce((select min(sort) from public.daily_questions where status = 'ready' and id <> q.id), 1) - 1,
      decline_reason = null, reviewed_by = auth.uid()
    where id = q.id;
    if q.suggested_by is not null and q.status = 'suggested' then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (q.suggested_by, auth.uid(), 'daily_question', 'Your daily question was picked. It goes up soon.', '/?page=start');
    end if;
  else
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why, so the person can try again'; end if;
    update public.daily_questions set status = 'declined', decline_reason = left(trim(p_reason), 300), reviewed_by = auth.uid()
    where id = q.id;
    if q.suggested_by is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (q.suggested_by, auth.uid(), 'daily_question', format('Your daily question idea was not picked: %s', left(trim(p_reason), 200)), '/?page=start');
    end if;
  end if;
end;
$$;

-- Staff: put a question from the bank on a day of your choosing.
create function public.daily_schedule(p_id uuid, p_day date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only staff can schedule questions'; end if;
  if p_day is null or p_day < public.woi_utc_today() + 2 then raise exception 'schedule from the day after tomorrow on'; end if;
  if exists (select 1 from public.daily_questions where ask_on = p_day) then raise exception 'that day already has a question'; end if;
  update public.daily_questions set status = 'used', ask_on = p_day where id = p_id and status = 'ready';
  if not found then raise exception 'only questions waiting in the bank can be scheduled'; end if;
end;
$$;

-- Staff: how full the bank is, what is coming up, and suggestions to review.
create function public.daily_bank_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return jsonb_build_object(
    'ready', (select count(*) from public.daily_questions where status = 'ready'),
    'asked', (select count(*) from public.daily_questions where status = 'used' and ask_on <= public.woi_utc_today()),
    'scheduled', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'ask_on', ask_on, 'question', question) order by ask_on)
                  from public.daily_questions where status = 'used' and ask_on > public.woi_utc_today()), '[]'::jsonb),
    'next', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'question', question, 'choices', to_jsonb(choices), 'theme', theme) order by sort, created_at)
             from (select * from public.daily_questions where status = 'ready' order by sort, created_at limit 7) n), '[]'::jsonb),
    'suggested', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'question', question, 'choices', to_jsonb(choices),
               'theme', theme, 'created_at', created_at) order by created_at)
             from public.daily_questions where status = 'suggested'), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.woi_daily_for(date) from public, anon, authenticated;
revoke execute on function public.woi_daily_counts(uuid, boolean, text) from public, anon, authenticated;
revoke execute on function public.woi_daily_view(uuid) from public, anon, authenticated;
revoke execute on function public.daily_answer(uuid, integer, text) from public, anon;
revoke execute on function public.daily_suggest(text, text[], text) from public, anon;
revoke execute on function public.daily_review(uuid, boolean, text, text, text[], text) from public, anon;
revoke execute on function public.daily_schedule(uuid, date) from public, anon;
revoke execute on function public.daily_bank_status() from public, anon;
grant execute on function public.daily_question(date), public.daily_question_get(uuid), public.daily_archive(integer), public.daily_question_card(uuid) to anon, authenticated;
grant execute on function public.daily_answer(uuid, integer, text), public.daily_suggest(text, text[], text),
  public.daily_review(uuid, boolean, text, text, text[], text), public.daily_schedule(uuid, date),
  public.daily_bank_status() to authenticated;

-- The bank: 90 questions, nonpartisan, about streets, the planet, ideas,
-- learning, work and fun. Official content, not demo: remove_seed.sql keeps it.
insert into public.daily_questions (question, choices, theme, sort) values
  ('How many of your neighbors do you know by name?', array['None yet', '1 or 2', '3 to 5', 'More than 5'], 'neighbors', 1),
  ('What would make your street better, fastest?', array['More trees and shade', 'Safer crossings', 'A place to sit', 'Less litter'], 'city', 2),
  ('Which swap would you make this month?', array['A reusable bottle', 'Walk or bike one trip a week', 'Compost food scraps', 'Buy one thing used'], 'planet', 3),
  ('What kind of idea do you most want to work on?', array['Fix something local', 'Build an app or tool', 'Start a group', 'Teach something'], 'ideas', 4),
  ('Best time for a neighborhood cleanup?', array['Saturday morning', 'Sunday afternoon', 'A weekday evening', 'A lunch break'], 'fun', 5),
  ('Which free skill would you most like to learn from a neighbor?', array['Fixing bikes', 'Cooking on a budget', 'Basic coding', 'Growing food'], 'learning', 6),
  ('How much time could you give to a good cause each month?', array['An hour', 'A few hours', 'A day', 'More than a day'], 'work', 7),
  ('Have you ever been to a city council or school board meeting?', array['Yes, in person', 'Yes, online', 'Not yet, but I would go', 'Not yet'], 'civic', 8),
  ('Where would you rather meet new people near you?', array['A park', 'A café', 'The library', 'A community garden'], 'neighbors', 9),
  ('What do you throw away most that could have been saved?', array['Food', 'Packaging', 'Clothes', 'Electronics'], 'planet', 10),
  ('What does your town need most?', array['Places for young people', 'Homes people can afford', 'Better buses', 'More green space'], 'city', 11),
  ('What stops most good ideas?', array['No time', 'No team', 'No money', 'Not knowing where to start'], 'ideas', 12),
  ('Pick a superpower for fixing your city:', array['Instant shade trees', 'Potholes vanish', 'Buses always on time', 'Everyone recycles right'], 'fun', 13),
  ('How do you like to learn something new?', array['Videos', 'Reading', 'Hands-on, with people', 'Trial and error'], 'learning', 14),
  ('On a team, you would rather...', array['Lead a small crew', 'Be a great crew member', 'Do the behind-the-scenes work', 'Spread the word'], 'work', 15),
  ('Has a neighbor ever helped you out of a jam?', array['Yes, often', 'Once or twice', 'Not yet', 'I am usually the helper'], 'neighbors', 16),
  ('Which would you rather plant?', array['A tree', 'A vegetable garden', 'Wildflowers for bees', 'A herb pot on a sill'], 'planet', 17),
  ('How do you mostly get around?', array['Car', 'Bus or train', 'Bike or scooter', 'On foot'], 'city', 18),
  ('What is the best way to change a local rule?', array['Talk to the council', 'Start a petition', 'Show a working example', 'Build a big group first'], 'civic', 19),
  ('Your idea needs one more person. Who do you want?', array['A builder', 'A designer', 'An organizer', 'Someone good with budgets'], 'ideas', 20),
  ('Best cleanup soundtrack?', array['Upbeat pop', 'Classic rock', 'Podcasts', 'Birds and quiet'], 'fun', 21),
  ('What should every school teach?', array['Fixing things', 'Money basics', 'First aid', 'How local government works'], 'learning', 22),
  ('What would make volunteering easier for you?', array['Shorter shifts', 'Closer to home', 'Bringing friends', 'Knowing exactly what to do'], 'work', 23),
  ('What would you share with your street?', array['Tools', 'Garden space', 'Rides', 'Skills'], 'neighbors', 24),
  ('What is the biggest planet worry where you live?', array['Heat', 'Water', 'Air', 'Litter'], 'planet', 25),
  ('Which spot near you needs a cleanup most?', array['A park', 'A creek or wash', 'A street or alley', 'A school yard'], 'city', 26),
  ('Small and done, or big and maybe?', array['Small and done', 'Big and maybe', 'Start small, grow big', 'Depends on the idea'], 'ideas', 27),
  ('Dream team day out?', array['Planting trees', 'Building a playground', 'Fixing bikes', 'Cooking for a shelter'], 'fun', 28),
  ('Where do you get local news?', array['A local paper or site', 'Social media', 'Neighbors', 'I mostly don’t'], 'civic', 29),
  ('What could you teach in one afternoon?', array['Something from my job', 'A hobby', 'A language', 'How to fix something'], 'learning', 30),
  ('Would you take a local job doing good over a better-paid one that doesn’t?', array['Yes', 'Maybe', 'No', 'I already have one'], 'work', 31),
  ('How often do you talk to a neighbor?', array['Every day', 'Every week', 'Every month', 'Hardly ever'], 'neighbors', 32),
  ('Which would you give up for a month?', array['Fast fashion', 'Takeout containers', 'Bottled water', 'Driving short trips'], 'planet', 33),
  ('What makes a park great?', array['Shade', 'Things to do', 'Feeling safe', 'Clean restrooms'], 'city', 34),
  ('Where do your best ideas come from?', array['Walking', 'Talking with people', 'Being annoyed by a problem', 'Late at night'], 'ideas', 35),
  ('If your block threw one party a year, what would it be?', array['A potluck', 'Movie night', 'Street games', 'A swap meet'], 'fun', 36),
  ('Would you serve on a local board or committee?', array['I already do', 'Yes, if asked', 'Maybe someday', 'Not for me'], 'civic', 37),
  ('Best way to share what a project learned?', array['A short video', 'A how-to guide', 'A talk at the library', 'A post on the site'], 'learning', 38),
  ('What should a good crew lead do first?', array['Learn everyone’s names', 'Explain the plan', 'Give the safety talk', 'Set the next date'], 'work', 39),
  ('Friendliest thing a new neighbor can do?', array['Say hi', 'Bring food', 'Join a local group', 'Offer help'], 'neighbors', 40),
  ('Do you know where your street’s storm drains lead?', array['Yes', 'I think so', 'No idea', 'I will look it up'], 'planet', 41),
  ('Which would you fund first in your town?', array['Trees', 'Sidewalks', 'Libraries', 'Youth programs'], 'city', 42),
  ('Copy a good idea from another city, or invent your own?', array['Copy and adapt', 'Invent', 'Both', 'Depends'], 'ideas', 43),
  ('Pick a mascot for your crew:', array['A raccoon', 'A bee', 'A turtle', 'A crow'], 'fun', 44),
  ('Most useful thing to bring to a public meeting?', array['Facts', 'A personal story', 'A group of neighbors', 'A clear ask'], 'civic', 45),
  ('How long can a free class be before you lose interest?', array['30 minutes', 'An hour', 'Two hours', 'A whole day if it is good'], 'learning', 46),
  ('What matters most in a volunteer role?', array['Learning skills', 'Meeting people', 'Seeing results', 'Flexible hours'], 'work', 47),
  ('Would you join a group chat for your block?', array['Already in one', 'Yes', 'Maybe', 'No thanks'], 'neighbors', 48),
  ('Which repair would you most like to learn?', array['Clothes', 'Bikes', 'Phones', 'Furniture'], 'planet', 49),
  ('What would you change about your commute?', array['Shorter', 'Safer', 'Cheaper', 'Greener'], 'city', 50),
  ('What makes you back someone’s idea?', array['A clear plan', 'People already working on it', 'It helps my area', 'The person behind it'], 'ideas', 51),
  ('Which would you rather win?', array['Best garden on the block', 'Most litter picked up', 'Best repair', 'Most neighbors met'], 'fun', 52),
  ('Who should decide what happens to an empty lot?', array['The city', 'The owner', 'Neighbors nearby', 'A mix of all three'], 'civic', 53),
  ('Kids learn most about community from...', array['Family', 'School', 'Sports and clubs', 'Doing real projects'], 'learning', 54),
  ('Best way to thank a volunteer?', array['Say it in public', 'A handwritten note', 'Food', 'Ask them to lead next time'], 'work', 55),
  ('Would you lend your ladder to a neighbor you just met?', array['Yes', 'Probably', 'Only once I know them', 'No'], 'neighbors', 56),
  ('On a heat day, what helps most where you live?', array['Shade trees', 'Cooling centers', 'Checking on neighbors', 'Water stations'], 'planet', 57),
  ('Most underused place in your town?', array['The library', 'Parks', 'School grounds after hours', 'Empty storefronts'], 'city', 58),
  ('Your idea flopped. What next?', array['Try again, smaller', 'Ask people why', 'Hand it to someone else', 'Move on'], 'ideas', 59),
  ('Choose your crew snack:', array['Fruit', 'Donuts', 'Tacos', 'Granola bars'], 'fun', 60),
  ('Would you sign a neighbor’s petition about a street fix?', array['Yes, if I agree', 'Only after I read it', 'If my neighbors do', 'Rarely'], 'civic', 61),
  ('Hardest part of starting a project?', array['Picking the first step', 'Finding people', 'Keeping going', 'Telling people about it'], 'learning', 62),
  ('Would you mentor someone for an hour a month?', array['Yes', 'Maybe', 'I would like a mentor first', 'Not right now'], 'work', 63),
  ('Best way to welcome someone new to your street?', array['A note', 'A visit', 'An invite to an event', 'Add them to the group chat'], 'neighbors', 64),
  ('Who do you trust most to cut waste?', array['People', 'Companies', 'Cities', 'All three together'], 'planet', 65),
  ('Where would a community fridge work best near you?', array['A library', 'A place of worship', 'A school', 'A corner store'], 'city', 66),
  ('Should good ideas be free for anyone to copy?', array['Yes, always', 'Yes, with credit', 'Sometimes', 'No'], 'ideas', 67),
  ('Pick your big-day outfit:', array['Matching crew shirts', 'Whatever is comfy', 'Bright colors for photos', 'Old clothes I can get dirty'], 'fun', 68),
  ('How do you find out what your city is planning?', array['The city website', 'The news', 'Neighbors', 'I usually don’t'], 'civic', 69),
  ('Which free class would fill up fastest in your town?', array['Fix-it basics', 'Starting a small business', 'Cooking', 'Phone and computer help'], 'learning', 70),
  ('What would bring you back after one big day?', array['A next date set before we leave', 'Friends going', 'A club to join', 'Seeing the results'], 'work', 71),
  ('How many people would you invite to a crew?', array['1 or 2', '3 to 5', '6 to 10', 'More'], 'neighbors', 72),
  ('Should cleanup counts be sent to the brands whose trash we find?', array['Yes, publicly', 'Yes, privately', 'Not worth it', 'Not sure'], 'planet', 73),
  ('What would you put on an empty lot?', array['A garden', 'A playground', 'A market', 'Seating and shade'], 'city', 74),
  ('Good first goal for a new idea?', array['5 people interested', 'A working sample', 'One small win', 'A clear plan'], 'ideas', 75),
  ('Rate your recycling skills:', array['Expert', 'Pretty good', 'I guess a lot', 'What goes where?'], 'fun', 76),
  ('Do you know who represents you on your city or town council?', array['Yes, by name', 'I could look it up', 'No', 'We don’t have one'], 'civic', 77),
  ('Best place to learn a trade?', array['On the job', 'A trade school', 'Online', 'From a mentor'], 'learning', 78),
  ('Would you try a weekend apprenticeship in a skill you like?', array['Yes', 'If it was nearby', 'If it led to work', 'Not now'], 'work', 79),
  ('Should every block have a go-to person in an emergency?', array['Yes', 'Yes, more than one', 'Not needed', 'I would volunteer'], 'neighbors', 80),
  ('What would get more people to fix instead of toss?', array['Repair cafés', 'Cheaper parts', 'Repair guides', 'Right-to-repair rules'], 'planet', 81),
  ('What should your city light up at night?', array['Paths', 'Parks', 'Bus stops', 'Public art'], 'city', 82),
  ('Do you prefer working on ideas online or in person?', array['Online', 'In person', 'A mix', 'Depends on the idea'], 'ideas', 83),
  ('Which big day are you most excited about?', array['Earth Day', 'The Big Meetup', 'Repair Day', 'World Cleanup Weekend'], 'fun', 84),
  ('What would get you to a public meeting?', array['Childcare', 'An evening time', 'An online option', 'Knowing my voice counts'], 'civic', 85),
  ('Who taught you the most useful thing you know?', array['A parent', 'A teacher', 'A friend', 'The internet'], 'learning', 86),
  ('What makes a team project fun?', array['Clear roles', 'Good people', 'Fast wins', 'Food'], 'work', 87),
  ('Would your street use a shared tool library?', array['Yes, I would help start it', 'Yes, I would borrow', 'Maybe', 'No'], 'neighbors', 88),
  ('Which change would make the biggest difference near you?', array['More trees', 'Less driving', 'Less food waste', 'Cleaner water'], 'planet', 89),
  ('One day as mayor, you would...', array['Plant trees everywhere', 'Fix every pothole', 'Open schools for evening classes', 'Throw a block party'], 'city', 90);

-- -----------------------------------------------------------------------------
-- 4. Starter challenges
-- -----------------------------------------------------------------------------
create table public.challenges (
  slug       text primary key check (slug ~ '^[a-z0-9-]{3,40}$'),
  title      text not null check (length(title) between 3 and 80),
  steps      integer not null check (steps between 2 and 30),
  days       integer not null check (days between 1 and 60),
  is_listed  boolean not null default true,
  sort       integer not null default 0
);
insert into public.challenges (slug, title, steps, days, sort) values
  ('good-start',        '7-Day Good Start',            7,  7, 10),
  ('meet-five',         'Meet 5 Neighbors',            5, 14, 20),
  ('plastic-light',     'Plastic-Light Week',          6,  7, 30),
  ('fix-one-thing',     'Fix One Thing',               5,  7, 40),
  ('walk-your-block',   'Walk Your Block',             5,  5, 50),
  ('teach-one',         'Teach One Skill',             5, 14, 60),
  ('small-good-30',     '30 Days of Small Good',      30, 30, 70),
  ('plant-something',   'Plant Something',             5, 14, 80),
  ('know-your-council', 'Know Your Local Government',  6,  7, 90),
  ('start-a-crew',      'Start a Crew',                6, 14, 100)
on conflict (slug) do nothing;

create table public.challenge_joins (
  slug         text not null references public.challenges(slug) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  done_steps   smallint[] not null default '{}',
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  is_seed      boolean not null default false,
  updated_at   timestamptz not null default now(),
  primary key (slug, user_id)
);
create index challenge_joins_user_idx on public.challenge_joins (user_id);

alter table public.challenges enable row level security;
alter table public.challenge_joins enable row level security;
create policy challenges_read on public.challenges for select using (true);
create policy challenge_joins_own on public.challenge_joins for select to authenticated using (user_id = auth.uid());
revoke all on public.challenges, public.challenge_joins from anon, authenticated;
grant select on public.challenges to anon, authenticated;
grant select on public.challenge_joins to authenticated;
grant all on public.challenges, public.challenge_joins to service_role;

-- Start one. Five going at once at most, so people finish what they start.
create function public.challenge_join(p_slug text)
returns public.challenge_joins language plpgsql security definer set search_path = public as $$
declare v_c public.challenges; v_row public.challenge_joins; n integer;
begin
  perform public.woi_require_feature('challenges');
  if not public.woi_can_post() then raise exception 'sign in to start a challenge'; end if;
  select * into v_c from public.challenges where slug = p_slug and is_listed;
  if v_c.slug is null then raise exception 'that challenge is not open'; end if;
  select * into v_row from public.challenge_joins where slug = p_slug and user_id = auth.uid();
  if v_row.slug is not null then return v_row; end if;
  select count(*) into n from public.challenge_joins where user_id = auth.uid() and finished_at is null;
  if n >= 5 then raise exception 'you have 5 challenges going. Finish or drop one first'; end if;
  insert into public.challenge_joins (slug, user_id) values (p_slug, auth.uid()) returning * into v_row;
  return v_row;
end;
$$;

-- Tick a step (1-based) on or off. All steps ticked = finished.
create function public.challenge_step(p_slug text, p_step integer, p_done boolean default true)
returns public.challenge_joins language plpgsql security definer set search_path = public as $$
declare v_c public.challenges; v_row public.challenge_joins; v_steps smallint[];
begin
  perform public.woi_require_feature('challenges');
  if not public.woi_can_post() then raise exception 'sign in first'; end if;
  select * into v_c from public.challenges where slug = p_slug;
  if v_c.slug is null then raise exception 'that challenge does not exist'; end if;
  if p_step is null or p_step < 1 or p_step > v_c.steps then raise exception 'that step is not part of this challenge'; end if;
  select * into v_row from public.challenge_joins where slug = p_slug and user_id = auth.uid() for update;
  if v_row.slug is null then raise exception 'start the challenge first'; end if;
  select coalesce(array_agg(s order by s), '{}') into v_steps from (
    select distinct s from unnest(v_row.done_steps) s where s <> p_step
    union select p_step::smallint where coalesce(p_done, true)
  ) x;
  update public.challenge_joins set
    done_steps = v_steps,
    finished_at = case when cardinality(v_steps) >= v_c.steps then coalesce(finished_at, now()) end,
    updated_at = now()
  where slug = p_slug and user_id = auth.uid()
  returning * into v_row;
  return v_row;
end;
$$;

create function public.challenge_leave(p_slug text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  delete from public.challenge_joins where slug = p_slug and user_id = auth.uid() and finished_at is null;
end;
$$;

-- Public totals per challenge (real, and demo as labelled examples), plus your own progress.
create function public.challenge_overview()
returns jsonb language sql stable security definer set search_path = public as $$
  with j as (
    select cj.*, (cj.is_seed or coalesce(p.is_seed, true)) as demo
    from public.challenge_joins cj left join public.profiles p on p.id = cj.user_id
    where not coalesce(p.is_banned, false)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', c.slug, 'title', c.title, 'steps', c.steps, 'days', c.days,
    'real', jsonb_build_object('people', (select count(*) from j where j.slug = c.slug and not j.demo),
                               'finished', (select count(*) from j where j.slug = c.slug and not j.demo and j.finished_at is not null)),
    'example', jsonb_build_object('people', (select count(*) from j where j.slug = c.slug and j.demo),
                                  'finished', (select count(*) from j where j.slug = c.slug and j.demo and j.finished_at is not null)),
    'mine', (select jsonb_build_object('done_steps', to_jsonb(mj.done_steps), 'started_at', mj.started_at, 'finished_at', mj.finished_at)
             from public.challenge_joins mj where mj.slug = c.slug and mj.user_id = auth.uid())
  ) order by c.sort), '[]'::jsonb)
  from public.challenges c where c.is_listed and public.woi_feature_on('challenges', auth.uid());
$$;

revoke execute on function public.challenge_join(text) from public, anon;
revoke execute on function public.challenge_step(text, integer, boolean) from public, anon;
revoke execute on function public.challenge_leave(text) from public, anon;
grant execute on function public.challenge_join(text), public.challenge_step(text, integer, boolean),
  public.challenge_leave(text) to authenticated;
grant execute on function public.challenge_overview() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Start here: the first-week checklist
-- -----------------------------------------------------------------------------
create function public.get_going_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'answered', exists (select 1 from public.daily_answers a join public.daily_questions q on q.id = a.question_id
                        where a.user_id = auth.uid() and q.ask_on >= public.woi_utc_today() - 1),
    'answered_ever', exists (select 1 from public.daily_answers where user_id = auth.uid()),
    'challenge', exists (select 1 from public.challenge_joins where user_id = auth.uid()),
    'step_done', exists (select 1 from public.challenge_joins where user_id = auth.uid() and cardinality(done_steps) > 0),
    'big_day', exists (select 1 from public.flagship_joins where user_id = auth.uid()),
    'idea', exists (select 1 from public.ideas where author_id = auth.uid()),
    'club', exists (select 1 from public.group_members where user_id = auth.uid()),
    'state', (select s from (
        select state_code s, created_at t from public.daily_answers where user_id = auth.uid() and state_code is not null
        union all
        select state_code, updated_at from public.flagship_joins where user_id = auth.uid() and state_code is not null
      ) x order by t desc limit 1)
  ) end;
$$;
grant execute on function public.get_going_status() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Switches: hidden until their wave, then open with the first 50 members.
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('daily_question', 'Daily question', 'One question a day: tap an answer, then see how your state and everyone answered.', 'off', 33),
  ('challenges', 'Starter challenges', 'Ten short challenges with simple steps: Meet 5 Neighbors, Plastic-Light Week, Fix One Thing and more.', 'off', 34),
  ('get_going', 'Start here page', 'A first-week checklist and things to do in under five minutes, for new members.', 'off', 35)
on conflict (key) do nothing;
insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m0', 'daily_question', 'on', 'A reason to come back every day'),
  ('m0', 'challenges', 'on', 'Something to do in the first minute'),
  ('m0', 'get_going', 'on', 'New members get going right away')
on conflict do nothing;
