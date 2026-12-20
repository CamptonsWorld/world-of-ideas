-- =============================================================================
-- Open Work, wave 1: one place for every kind of good work, and one Work Record.
--
-- Plan: the "Open Work: the job network on the globe" doc. This wave is
-- staff-only behind the open_work switch (m1 = staff, m2 = everyone).
--
--   1. The open_work switch.
--   2. Good work only: each listing can say which good it does and who it
--      helps; the scam scan also looks for recruiting schemes, harmful work,
--      bad-taste and discriminatory posts; a new account's first in-person
--      listing waits for a check.
--   3. Work Record: every confirmed piece of work (task, mission, paid gig,
--      role, volunteer shift) becomes one row. The poster confirmed it; the
--      worker says "Done" too (or "not paid" / "problem"), or it confirms
--      itself after 7 days.
--   4. Reviews: no stars. "Would work with again", up to 3 strength tags, a
--      short note, and a private safety box that only staff see. Reviews stay
--      hidden until both sides have written one, or for 14 days.
--   5. Vouches: skill vouches now also count work done together on a job.
--      Character vouches are separate, 5 a month.
--   6. Listing Stewards: trusted members who help check held listings. Two
--      approvals open a listing; stewards never remove or strike anyone.
--      Money, personal-data and harmful-work flags go to staff only.
--   7. Founder monitoring: stats, a weekly spot check, and alerts.
--   8. Reads for the Open Work page, the globe and the profile tab.
--
-- Nothing here moves money. Paid gigs show pay; people settle it off-site.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Switch
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('open_work', 'Open Work',
   'Tasks, missions, gigs, roles and volunteer shifts in one place on the globe, with the Work Record, good-work checks and Listing Stewards.',
   'off', 32)
on conflict (key) do nothing;
insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m1', 'open_work', 'staff', 'Staff try Open Work first'),
  ('m2', 'open_work', 'on', 'Open Work and the Work Record open to everyone')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 2. Good work only
-- -----------------------------------------------------------------------------
-- The site's nine themes (src/data/categories.js THEMES).
create function public.woi_good_themes()
returns text[] language sql immutable as $$
  select array['planet', 'health', 'cities', 'civic', 'learning', 'economy', 'tech', 'culture', 'community'];
$$;

alter table public.missions
  add column good_theme text check (good_theme is null or good_theme = any (public.woi_good_themes())),
  add column helps text check (helps is null or length(helps) between 3 and 140);
alter table public.roles
  add column good_theme text check (good_theme is null or good_theme = any (public.woi_good_themes())),
  add column helps text check (helps is null or length(helps) between 3 and 140);

-- The scan, with four more kinds of listing we don't host. Same rule as before:
-- a flag holds the post for a check and never blocks it, because the same words
-- can be innocent.
create or replace function public.woi_role_scan(p_text text, p_kind text default 'volunteer', p_pay_min numeric default null, p_pay_period text default null)
returns text[] language plpgsql immutable set search_path = public as $$
declare
  t text := lower(coalesce(p_text, ''));
  f text[] := '{}';
begin
  if t ~ '(application|registration|training|processing|starter|onboarding|placement|equipment|membership|background[ -]check)[ -]+(fee|fees|deposit|payment|cost)'
     or t ~ '(pay|send|deposit|wire|transfer)[a-z ]{0,20}(fee|deposit)'
     or t ~ 'pay (to|before you|in order to) (apply|start|join|begin)'
     or t ~ 'refundable deposit|buy (your|the) (own )?(starter )?(kit|equipment|materials) (from us|first)' then
    f := f || 'asks_for_money'::text;
  end if;
  if t ~ '(gift ?cards?|bitcoin|crypto|usdt|western union|moneygram|wire transfer|cashier.?s? checks?|money orders?|reship|package forwarding|on behalf of (the|our) company|payment processing agent|deposit (a|the) check)' then
    f := f || 'money_handling'::text;
  end if;
  if t ~ '(telegram|whats ?app|wechat|\mkik\M|signal app|text me|dm me on|contact (me|us) (at|on|via) (my|our)? ?(phone|number|email|gmail)|@gmail\.com|@yahoo\.|@outlook\.|@hotmail\.)'
     or t ~ '\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}' or t ~ '\+\d[\d -]{8,}\d' then
    f := f || 'off_site_contact'::text;
  end if;
  if t ~ '(social security|\mssn\M|bank (account|details|login)|routing number|passport (copy|scan|number|photo)|copy of your (id|passport|license|licence)|credit card (number|details))' then
    f := f || 'asks_for_personal_data'::text;
  end if;
  if t ~ '(guaranteed (income|earnings|pay)|get rich|be your own boss|unlimited earning|easy money|earn \$?[0-9,]{3,} ?(per|a|/) ?(day|week))'
     or (p_kind = 'paid' and p_pay_period = 'hour' and coalesce(p_pay_min, 0) >= 200) then
    f := f || 'too_good_to_be_true'::text;
  end if;
  -- Open Work: kinds of listing we don't host.
  if t ~ '(\mmlm\M|multi[- ]level marketing|network marketing|downline|upline|pyramid scheme|recruit (\d+|your|three|five|ten) (friends|people|members)|passive income|financial freedom|forex (signals|trading)|binary options|crypto (signals|trading) group)' then
    f := f || 'recruiting_scheme'::text;
  end if;
  if t ~ '(fake (reviews?|ids?|documents?|accounts?|followers)|write (fake|paid) reviews|buy (followers|likes|reviews)|take (my|an?|their) (online )?(exam|test|class) for|(sell|deliver|carry|move) (pills|drugs|weed|cannabis|vapes)|no questions asked|ghost guns?|unregistered (firearms?|guns?))' then
    f := f || 'harmful_work'::text;
  end if;
  if t ~ '((sexy|hot|pretty) (girls|women|ladies|models)|send (pics|photos|selfies) of yourself|must be (attractive|good[- ]looking|slim)|lingerie|bikini (model|shoot)|onlyfans|sugar (daddy|baby|momma)|adult (content|entertainment|chat))' then
    f := f || 'bad_taste'::text;
  end if;
  if t ~ '(\mno (blacks|whites|asians|hispanics|latinos|mexicans|muslims|jews|christians|immigrants|gays|disabled)\M|\m(whites?|christians?|straights?) only\M|young (girls|women) (only|wanted))' then
    f := f || 'discriminatory'::text;
  end if;
  return f;
end $$;

-- Flags only staff decide: Listing Stewards never see these listings.
create function public.woi_staff_only_flags()
returns text[] language sql immutable as $$
  select array['asks_for_money', 'money_handling', 'asks_for_personal_data', 'harmful_work'];
$$;

-- Is Open Work switched on (for anyone)? Its extra holds follow the switch, so
-- turning it on is what turns them on.
create function public.woi_open_work_live()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select f.state <> 'off' from public.feature_flags f where f.key = 'open_work'), false);
$$;

-- A new account's first in-person listing waits for a check.
create function public.woi_open_work_first_in_person()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'open' and not new.is_seed and not new.is_remote
     and public.woi_open_work_live()
     and not public.woi_is_admin_or_moderator(new.creator_id)
     and exists (select 1 from public.profiles p where p.id = new.creator_id and p.created_at > now() - interval '30 days')
     and not exists (select 1 from public.missions m where m.creator_id = new.creator_id and not m.is_remote
                     and m.status in ('open', 'full', 'done', 'expired')) then
    new.status := 'review';
    new.scan_flags := new.scan_flags || 'first_in_person'::text;
  end if;
  return new;
end $$;
create trigger trg_missions_open_work_first before insert on public.missions
  for each row execute function public.woi_open_work_first_in_person();

-- Posters (or whoever runs the listing) say which good it does and who it helps.
-- The words are scanned like the rest of the post.
create function public.set_listing_good(p_type text, p_id uuid, p_theme text, p_helps text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_helps text := nullif(trim(coalesce(p_helps, '')), '');
  v_theme text := nullif(trim(coalesce(p_theme, '')), '');
  v_flags text[];
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
  v_status text;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in first'; end if;
  if v_theme is not null and not v_theme = any (public.woi_good_themes()) then raise exception 'pick one of the themes'; end if;
  if v_helps is not null and length(v_helps) not between 3 and 140 then raise exception 'say who it helps in 3 to 140 characters'; end if;
  v_flags := public.woi_role_scan(v_helps);
  if p_type = 'mission' then
    if not public.woi_can_manage_mission(p_id, auth.uid()) then raise exception 'only the people running this mission can change it'; end if;
    update public.missions set good_theme = v_theme, helps = v_helps, updated_at = now(),
      status = case when cardinality(v_flags) > 0 and not v_mod and status in ('open', 'full') then 'review' else status end,
      scan_flags = case when cardinality(v_flags) > 0 then (select array_agg(distinct x) from unnest(scan_flags || v_flags) x) else scan_flags end
    where id = p_id returning status into v_status;
  elsif p_type = 'role' then
    if not public.woi_can_manage_role(p_id, auth.uid()) then raise exception 'only the people running this role can change it'; end if;
    update public.roles set good_theme = v_theme, helps = v_helps, updated_at = now(),
      status = case when cardinality(v_flags) > 0 and not v_mod and status = 'open' then 'review' else status end,
      scan_flags = case when cardinality(v_flags) > 0 then (select array_agg(distinct x) from unnest(scan_flags || v_flags) x) else scan_flags end
    where id = p_id returning status into v_status;
  else
    raise exception 'unknown listing type';
  end if;
  if v_status is null then raise exception 'listing not found'; end if;
  return jsonb_build_object('status', v_status, 'flags', to_jsonb(v_flags));
end $$;

-- -----------------------------------------------------------------------------
-- 3. Work Record: one row per piece of confirmed work
-- -----------------------------------------------------------------------------
create table public.work_completions (
  id                  uuid primary key default gen_random_uuid(),
  source_type         text not null check (source_type in ('mission_claim', 'role_application', 'event_signup', 'task')),
  source_id           uuid not null,     -- claim, application, event or task
  ref_id              uuid not null,     -- the mission, role, event or task, so co-workers can be found
  kind                text not null check (kind in ('task', 'mission', 'gig', 'role', 'shift')),
  title               text not null,
  poster_id           uuid references public.profiles(id) on delete set null,
  confirmed_by        uuid references public.profiles(id) on delete set null,
  worker_id           uuid not null references public.profiles(id) on delete cascade,
  idea_id             uuid references public.ideas(id) on delete set null,
  group_id            uuid references public.groups(id) on delete set null,
  paid                boolean not null default false,
  is_remote           boolean not null default true,
  city                text,
  lat                 double precision,
  lng                 double precision,
  theme               text,
  skills              text[] not null default '{}',
  hours               numeric(5, 1),
  done_at             timestamptz not null default now(),
  status              text not null default 'waiting' check (status in ('waiting', 'confirmed', 'disputed', 'voided')),
  worker_confirmed_at timestamptz,
  worker_paid         boolean,
  auto_confirmed      boolean not null default false,
  dispute_note        text check (dispute_note is null or length(dispute_note) <= 1000),
  resolved_by         uuid references public.profiles(id) on delete set null,
  resolved_at         timestamptz,
  is_seed             boolean not null default false,
  created_at          timestamptz not null default now(),
  unique (source_type, source_id, worker_id)
);
create index idx_work_completions_worker on public.work_completions (worker_id, done_at desc);
create index idx_work_completions_poster on public.work_completions (poster_id, done_at desc);
create index idx_work_completions_ref on public.work_completions (kind, ref_id);
create index idx_work_completions_waiting on public.work_completions (done_at) where status = 'waiting';

alter table public.work_completions enable row level security;
create policy work_completions_read on public.work_completions for select to authenticated
  using (worker_id = auth.uid() or poster_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.work_completions from anon, authenticated;

-- Adds one row. Demo work, or work posted by a demo account, counts as
-- confirmed right away so the Example profiles have a record.
create function public.woi_record_work(
  p_source_type text, p_source_id uuid, p_ref_id uuid, p_kind text, p_title text,
  p_poster uuid, p_confirmed_by uuid, p_worker uuid, p_idea uuid, p_group uuid, p_paid boolean,
  p_remote boolean, p_city text, p_lat double precision, p_lng double precision, p_theme text,
  p_skills text[], p_hours numeric, p_done_at timestamptz
) returns void language plpgsql security definer set search_path = public as $$
declare v_seed boolean;
begin
  if p_worker is null or p_worker = p_poster then return; end if;
  select coalesce(bool_or(p.is_seed), false) into v_seed from public.profiles p where p.id in (p_worker, p_poster);
  insert into public.work_completions (source_type, source_id, ref_id, kind, title, poster_id, confirmed_by, worker_id,
    idea_id, group_id, paid, is_remote, city, lat, lng, theme, skills, hours, done_at, status, auto_confirmed, is_seed)
  values (p_source_type, p_source_id, p_ref_id, p_kind, left(coalesce(p_title, 'Work'), 160), p_poster, p_confirmed_by, p_worker,
    p_idea, p_group, coalesce(p_paid, false), coalesce(p_remote, true),
    case when coalesce(p_remote, true) then null else p_city end,
    case when coalesce(p_remote, true) then null else public.woi_round_coord(p_lat) end,
    case when coalesce(p_remote, true) then null else public.woi_round_coord(p_lng) end,
    p_theme, coalesce(p_skills, '{}'), p_hours, coalesce(p_done_at, now()),
    case when v_seed then 'confirmed' else 'waiting' end, v_seed, v_seed)
  on conflict (source_type, source_id, worker_id) do nothing;
end $$;
revoke execute on function public.woi_record_work(text, uuid, uuid, text, text, uuid, uuid, uuid, uuid, uuid, boolean,
  boolean, text, double precision, double precision, text, text[], numeric, timestamptz) from public, anon, authenticated;

-- Which of the nine themes a category belongs to. Covers idea categories (and
-- their older spellings, as in src/data/categories.js) and mission and event
-- types (src/components/missions/api.js).
create function public.woi_category_theme(p_category text)
returns text language sql immutable as $$
  select case
    when c = any (public.woi_good_themes()) and c not in ('health', 'community', 'civic', 'tech', 'cities') then c
    when c in ('apps', 'ai', 'invention', 'robotics', 'space', 'technology', 'tech', 'science') then 'tech'
    when c in ('arts', 'art', 'entertainment', 'fashion', 'gaming', 'media', 'music', 'film', 'design') then 'culture'
    when c in ('biotech', 'food', 'health', 'healthcare', 'wellness', 'agriculture') then 'health'
    when c in ('business', 'economics', 'marketing', 'startups', 'work', 'jobs', 'money', 'finance') then 'economy'
    when c in ('civil_rights', 'civil rights', 'civil', 'justice', 'global', 'policy', 'government', 'politics', 'civic', 'translate') then 'civic'
    when c in ('community', 'philanthropy', 'social_impact', 'social impact', 'social', 'care', 'outreach', 'animals') then 'community'
    when c in ('ecology', 'environment', 'climate', 'energy', 'offgrid', 'off-grid', 'sustainability',
               'cleanup', 'planting', 'water', 'wildlife', 'repair') then 'planet'
    when c in ('education', 'futurism', 'literature', 'philosophy', 'spirituality', 'spiritual', 'teach') then 'learning'
    when c in ('infrastructure', 'travel', 'urban', 'city', 'cities', 'build', 'research') then 'cities'
  end
  from (select lower(trim(coalesce(p_category, ''))) as c) x;
$$;

create function public.woi_idea_theme(p_idea_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select public.woi_category_theme(i.category) from public.ideas i where i.id = p_idea_id;
$$;

create function public.woi_work_from_mission_claim()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_m public.missions;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select * into v_m from public.missions where id = new.mission_id;
    perform public.woi_record_work('mission_claim', new.id, v_m.id, case when v_m.kind = 'paid' then 'gig' else 'mission' end,
      v_m.title, v_m.creator_id, coalesce(new.decided_by, v_m.creator_id), new.user_id, v_m.idea_id, v_m.group_id,
      v_m.kind = 'paid', v_m.is_remote, v_m.city, v_m.lat, v_m.lng,
      coalesce(v_m.good_theme, public.woi_idea_theme(v_m.idea_id), public.woi_category_theme(v_m.category)), '{}',
      case v_m.effort when 'hour' then 1 when 'day' then 6 else null end, coalesce(new.decided_at, now()));
  end if;
  return null;
end $$;
create trigger trg_work_from_mission_claim after insert or update of status on public.mission_claims
  for each row execute function public.woi_work_from_mission_claim();

create function public.woi_work_from_role_application()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_r public.roles;
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    select * into v_r from public.roles where id = new.role_id;
    perform public.woi_record_work('role_application', new.id, v_r.id, 'role', v_r.title, v_r.poster_id,
      coalesce(auth.uid(), new.decided_by, v_r.poster_id), new.applicant_id, v_r.idea_id, v_r.group_id, v_r.kind = 'paid',
      v_r.is_remote, v_r.city, null, null, coalesce(v_r.good_theme, public.woi_idea_theme(v_r.idea_id)), v_r.skills, null,
      coalesce(new.completed_at, now()));
  end if;
  return null;
end $$;
create trigger trg_work_from_role_application after insert or update of status on public.role_applications
  for each row execute function public.woi_work_from_role_application();

create function public.woi_work_from_event_signup()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_e public.volunteer_events;
begin
  select * into v_e from public.volunteer_events where id = new.event_id;
  if new.status = 'attended' and (tg_op = 'INSERT' or old.status is distinct from 'attended') then
    perform public.woi_record_work('event_signup', new.event_id, new.event_id, 'shift', v_e.title, v_e.organizer_id,
      coalesce(new.checked_in_by, v_e.organizer_id), new.user_id, v_e.idea_id, v_e.group_id, false,
      v_e.is_online, v_e.city, v_e.lat, v_e.lng, coalesce(public.woi_idea_theme(v_e.idea_id), public.woi_category_theme(v_e.kind)), '{}', new.hours,
      coalesce(new.checked_in_at, v_e.ends_at, now()));
  elsif tg_op = 'UPDATE' and old.status = 'attended' and new.status <> 'attended' then
    update public.work_completions set status = 'voided', resolved_at = now()
    where source_type = 'event_signup' and source_id = new.event_id and worker_id = new.user_id and status = 'waiting';
  end if;
  return null;
end $$;
create trigger trg_work_from_event_signup after insert or update of status on public.event_signups
  for each row execute function public.woi_work_from_event_signup();

create function public.woi_work_from_proof()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_t public.plan_tasks;
begin
  if new.task_id is not null and new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    select * into v_t from public.plan_tasks where id = new.task_id;
    perform public.woi_record_work('task', v_t.id, v_t.id, 'task', v_t.title, coalesce(new.reviewed_by, v_t.created_by),
      new.reviewed_by, coalesce(v_t.claimed_by, new.submitted_by), v_t.idea_id, null, false, v_t.is_remote, v_t.city, null, null,
      public.woi_idea_theme(v_t.idea_id), v_t.skills,
      case v_t.size when 'hour' then 1 when 'day' then 6 else null end, coalesce(new.reviewed_at, now()));
  end if;
  return null;
end $$;
create trigger trg_work_from_proof after insert or update of status on public.proofs
  for each row execute function public.woi_work_from_proof();

-- Work already confirmed before this upgrade counts as confirmed.
insert into public.work_completions (source_type, source_id, ref_id, kind, title, poster_id, confirmed_by, worker_id, idea_id,
  group_id, paid, is_remote, city, lat, lng, theme, skills, hours, done_at, status, auto_confirmed, is_seed)
select 'mission_claim', c.id, m.id, case when m.kind = 'paid' then 'gig' else 'mission' end, m.title, m.creator_id,
       coalesce(c.decided_by, m.creator_id), c.user_id, m.idea_id, m.group_id, m.kind = 'paid', m.is_remote,
       case when m.is_remote then null else m.city end, case when m.is_remote then null else m.lat end,
       case when m.is_remote then null else m.lng end, coalesce(public.woi_idea_theme(m.idea_id), public.woi_category_theme(m.category)), '{}',
       case m.effort when 'hour' then 1 when 'day' then 6 else null end, coalesce(c.decided_at, c.updated_at), 'confirmed', true, m.is_seed
from public.mission_claims c join public.missions m on m.id = c.mission_id
where c.status = 'approved' and c.user_id <> m.creator_id
on conflict do nothing;
insert into public.work_completions (source_type, source_id, ref_id, kind, title, poster_id, confirmed_by, worker_id, idea_id,
  group_id, paid, is_remote, city, theme, skills, done_at, status, auto_confirmed, is_seed)
select 'role_application', a.id, r.id, 'role', r.title, r.poster_id, coalesce(a.decided_by, r.poster_id), a.applicant_id, r.idea_id,
       r.group_id, r.kind = 'paid', r.is_remote, case when r.is_remote then null else r.city end,
       public.woi_idea_theme(r.idea_id), r.skills, coalesce(a.completed_at, a.updated_at), 'confirmed', true, r.is_seed
from public.role_applications a join public.roles r on r.id = a.role_id
where a.status = 'completed' and a.applicant_id <> r.poster_id
on conflict do nothing;
insert into public.work_completions (source_type, source_id, ref_id, kind, title, poster_id, confirmed_by, worker_id, idea_id,
  group_id, paid, is_remote, city, lat, lng, theme, hours, done_at, status, auto_confirmed, is_seed)
select 'event_signup', e.id, e.id, 'shift', e.title, e.organizer_id, coalesce(s.checked_in_by, e.organizer_id), s.user_id, e.idea_id,
       e.group_id, false, e.is_online, case when e.is_online then null else e.city end,
       case when e.is_online then null else e.lat end, case when e.is_online then null else e.lng end,
       coalesce(public.woi_idea_theme(e.idea_id), public.woi_category_theme(e.kind)), s.hours, coalesce(s.checked_in_at, e.ends_at), 'confirmed', true, e.is_seed
from public.event_signups s join public.volunteer_events e on e.id = s.event_id
where s.status = 'attended' and s.user_id <> e.organizer_id
on conflict do nothing;
insert into public.work_completions (source_type, source_id, ref_id, kind, title, poster_id, confirmed_by, worker_id, idea_id,
  paid, is_remote, city, theme, skills, hours, done_at, status, auto_confirmed, is_seed)
select distinct on (t.id) 'task', t.id, t.id, 'task', t.title, coalesce(p.reviewed_by, t.created_by), p.reviewed_by,
       coalesce(t.claimed_by, p.submitted_by), t.idea_id, false, t.is_remote, case when t.is_remote then null else t.city end,
       public.woi_idea_theme(t.idea_id), t.skills, case t.size when 'hour' then 1 when 'day' then 6 else null end,
       coalesce(p.reviewed_at, t.done_at, t.updated_at), 'confirmed', true, t.is_seed
from public.plan_tasks t join public.proofs p on p.task_id = t.id and p.status = 'confirmed'
where coalesce(t.claimed_by, p.submitted_by) is not null
  and coalesce(t.claimed_by, p.submitted_by) is distinct from coalesce(p.reviewed_by, t.created_by)
order by t.id, p.reviewed_at desc nulls last
on conflict do nothing;

-- The worker's side of "Done". For paid work they also say whether they were
-- paid; "not paid" or a problem sends it to staff.
create function public.confirm_work_done(p_id uuid, p_paid boolean default null, p_problem text default null)
returns public.work_completions language plpgsql security definer set search_path = public as $$
declare
  v_w public.work_completions;
  v_problem text := nullif(trim(coalesce(p_problem, '')), '');
begin
  select * into v_w from public.work_completions where id = p_id for update;
  if v_w.id is null or v_w.worker_id <> auth.uid() then raise exception 'work not found'; end if;
  if v_w.status <> 'waiting' then raise exception 'this work is already settled'; end if;
  if v_w.paid and p_paid is null and v_problem is null then raise exception 'say whether you were paid'; end if;
  if v_problem is not null and length(v_problem) > 1000 then raise exception 'keep it under 1,000 characters'; end if;

  if v_problem is not null or (v_w.paid and p_paid = false) then
    update public.work_completions set status = 'disputed', worker_paid = p_paid, worker_confirmed_at = now(),
      dispute_note = coalesce(v_problem, 'Says they were not paid')
    where id = p_id returning * into v_w;
    insert into public.reports (reporter_id, target_type, target_id, reason, details, status)
    values (auth.uid(), 'work_completion', p_id::text, case when p_paid = false then 'not_paid' else 'work_problem' end,
            v_w.dispute_note, 'open')
    on conflict do nothing;
    perform public.woi_notify_admins('open_work_dispute', 'A worker flagged "' || v_w.title || '": ' || left(v_w.dispute_note, 160),
      '/?page=listing-review');
    if v_w.poster_id is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (v_w.poster_id, auth.uid(), 'work_disputed',
        'Someone raised a problem with "' || v_w.title || '". A moderator will help sort it out.', '/?page=work');
    end if;
  else
    update public.work_completions set status = 'confirmed', worker_paid = p_paid, worker_confirmed_at = now()
    where id = p_id returning * into v_w;
    if v_w.poster_id is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (v_w.poster_id, auth.uid(), 'work_confirmed', '"' || v_w.title || '" is confirmed by both sides. Leave a review?', '/?page=work');
    end if;
  end if;
  return v_w;
end $$;

create function public.resolve_work_dispute(p_id uuid, p_outcome text, p_note text default null)
returns public.work_completions language plpgsql security definer set search_path = public as $$
declare v_w public.work_completions;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  if p_outcome not in ('confirmed', 'voided') then raise exception 'pick confirmed or voided'; end if;
  update public.work_completions set status = p_outcome, resolved_by = auth.uid(), resolved_at = now(),
    dispute_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), dispute_note)
  where id = p_id and status in ('disputed', 'waiting') returning * into v_w;
  if v_w.id is null then raise exception 'nothing to resolve'; end if;
  update public.reports set status = 'resolved', reviewed_by = auth.uid(), reviewed_at = now(),
    review_notes = 'Work ' || p_outcome
  where target_type = 'work_completion' and target_id = p_id::text and status = 'open';
  insert into public.notifications (user_id, actor_id, type, message, link)
  select u, auth.uid(), 'work_resolved',
    case when p_outcome = 'confirmed' then '"' || v_w.title || '" now counts on the Work Record.'
         else '"' || v_w.title || '" was taken off the Work Record.' end, '/?page=work'
  from unnest(array[v_w.worker_id, v_w.poster_id]) u where u is not null;
  return v_w;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Reviews (no stars)
-- -----------------------------------------------------------------------------
create table public.work_reviews (
  id            uuid primary key default gen_random_uuid(),
  completion_id uuid not null references public.work_completions(id) on delete cascade,
  reviewer_id   uuid not null references public.profiles(id) on delete cascade,
  subject_id    uuid not null references public.profiles(id) on delete cascade,
  would_again   boolean not null,
  tags          text[] not null default '{}'
                check (tags <@ array['on_time', 'skilled', 'kind', 'clear', 'safe'] and cardinality(tags) <= 3),
  note          text check (note is null or length(note) <= 500),
  created_at    timestamptz not null default now(),
  unique (completion_id, reviewer_id)
);
create index idx_work_reviews_subject on public.work_reviews (subject_id, created_at desc);
alter table public.work_reviews enable row level security;
create policy work_reviews_own on public.work_reviews for select to authenticated
  using (reviewer_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.work_reviews from anon, authenticated;

-- Shown once both sides wrote one, or 14 days after it was written.
create function public.woi_review_visible(p_review public.work_reviews)
returns boolean language sql stable security definer set search_path = public as $$
  select p_review.created_at < now() - interval '14 days'
      or exists (select 1 from public.work_reviews o where o.completion_id = p_review.completion_id
                 and o.reviewer_id = p_review.subject_id);
$$;

create function public.review_work(p_completion_id uuid, p_would_again boolean, p_tags text[] default '{}',
                                   p_note text default null, p_safety_note text default null)
returns public.work_reviews language plpgsql security definer set search_path = public as $$
declare
  v_w public.work_completions;
  v_subject uuid;
  v_row public.work_reviews;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_safety text := nullif(trim(coalesce(p_safety_note, '')), '');
  v_tags text[];
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to review'; end if;
  select * into v_w from public.work_completions where id = p_completion_id;
  if v_w.id is null or auth.uid() not in (v_w.worker_id, coalesce(v_w.poster_id, v_w.worker_id)) then
    raise exception 'you can review work you did or posted';
  end if;
  if v_w.status not in ('waiting', 'confirmed') then raise exception 'this work can''t be reviewed'; end if;
  if v_w.done_at < now() - interval '30 days' then raise exception 'reviews close 30 days after the work'; end if;
  if p_would_again is null then raise exception 'say whether you would work together again'; end if;
  v_subject := case when auth.uid() = v_w.worker_id then v_w.poster_id else v_w.worker_id end;
  if v_subject is null or v_subject = auth.uid() then raise exception 'there''s no one to review'; end if;
  select coalesce(array_agg(distinct t), '{}') into v_tags from unnest(coalesce(p_tags, '{}')) t where t is not null;
  if not v_tags <@ array['on_time', 'skilled', 'kind', 'clear', 'safe'] then raise exception 'unknown tag'; end if;
  if cardinality(v_tags) > 3 then raise exception 'pick up to 3 strengths'; end if;
  if v_note is not null and length(v_note) > 500 then raise exception 'keep the note under 500 characters'; end if;
  if v_note is not null and public.woi_role_scan(v_note) && array['off_site_contact', 'asks_for_personal_data'] then
    raise exception 'keep phone numbers, emails and personal details out of reviews';
  end if;

  insert into public.work_reviews (completion_id, reviewer_id, subject_id, would_again, tags, note)
  values (p_completion_id, auth.uid(), v_subject, p_would_again, v_tags, v_note)
  on conflict (completion_id, reviewer_id) do nothing
  returning * into v_row;
  if v_row.id is null then raise exception 'you already reviewed this work'; end if;

  -- The safety box goes to staff only and is never shown on a profile.
  if v_safety is not null then
    insert into public.reports (reporter_id, target_type, target_id, reason, details, status)
    values (auth.uid(), 'profile', v_subject::text, 'work_safety', left(v_safety, 2000) || ' (work: ' || v_w.title || ')', 'open')
    on conflict do nothing;
  end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_subject, null, 'work_review', 'You have a new review for "' || v_w.title || '". It shows once you review them too, or in 14 days.', '/?page=work');
  return v_row;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Vouches
-- -----------------------------------------------------------------------------
-- Two people share a job when one posted it and the other did it, or both did
-- the same one. Returns the latest such row.
create function public.woi_worked_on_job(p_a uuid, p_b uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select x.id from (
    select w.id, w.done_at from public.work_completions w
    where w.status = 'confirmed' and ((w.worker_id = p_a and w.poster_id = p_b) or (w.worker_id = p_b and w.poster_id = p_a))
    union all
    select w.id, w.done_at from public.work_completions w
    join public.work_completions o on o.kind = w.kind and o.ref_id = w.ref_id and o.status = 'confirmed'
    where w.status = 'confirmed' and w.worker_id = p_a and o.worker_id = p_b
  ) x order by x.done_at desc limit 1;
$$;

alter table public.skill_vouches add column completion_id uuid references public.work_completions(id) on delete set null;

-- Same rules as before, and work done together on a job now counts too. Up to
-- 3 skills per job.
create or replace function public.vouch_skill(p_user_id uuid, p_skill text)
returns public.skill_vouches language plpgsql security definer set search_path = public as $$
declare
  v_skill text := lower(regexp_replace(trim(coalesce(p_skill, '')), '\s+', ' ', 'g'));
  v_idea uuid;
  v_job uuid;
  v_row public.skill_vouches;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to vouch'; end if;
  if p_user_id = auth.uid() then raise exception 'you can''t vouch for yourself'; end if;
  if length(v_skill) < 2 or length(v_skill) > 40 then raise exception 'name a skill in 2 to 40 characters'; end if;
  v_idea := public.woi_worked_together(auth.uid(), p_user_id);
  if v_idea is null then v_job := public.woi_worked_on_job(auth.uid(), p_user_id); end if;
  if v_idea is null and v_job is null then
    raise exception 'you can vouch for people you have worked with on an idea or a job';
  end if;
  if (select count(*) from public.skill_vouches where voucher_id = auth.uid() and user_id = p_user_id) >= 5 then
    raise exception 'you can vouch for up to 5 skills per person';
  end if;
  if v_job is not null and (select count(*) from public.skill_vouches where voucher_id = auth.uid() and completion_id = v_job
                            and skill <> v_skill) >= 3 then
    raise exception 'you can vouch for up to 3 skills per job';
  end if;
  if (select count(*) from public.skill_vouches
      where voucher_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'that''s a lot of vouching for one day, try again tomorrow';
  end if;
  insert into public.skill_vouches (voucher_id, user_id, skill, idea_id, completion_id)
  values (auth.uid(), p_user_id, v_skill, v_idea, v_job)
  on conflict (voucher_id, user_id, skill) do update set idea_id = excluded.idea_id, completion_id = excluded.completion_id
  returning * into v_row;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_user_id, auth.uid(), 'skill_vouch', 'A teammate vouched for your ' || v_skill || ' skills.', null);
  return v_row;
end $$;

-- How much one skill vouch counts on the Work Record: nothing from accounts
-- under 7 days old when they vouched, half from newcomers, one from Helper
-- Trust and up, and nothing after 2 years.
create function public.woi_vouch_weight(p_voucher uuid, p_at timestamptz)
returns numeric language sql stable security definer set search_path = public as $$
  select case
    when p_at < now() - interval '2 years' then 0
    when p.created_at > p_at - interval '7 days' then 0
    when public.woi_trust_score(p.id) >= 50 then 1
    else 0.5 end
  from public.profiles p where p.id = p_voucher and not p.is_banned;
$$;

create table public.character_vouches (
  id         uuid primary key default gen_random_uuid(),
  voucher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  note       text not null check (length(note) between 10 and 280),
  created_at timestamptz not null default now(),
  unique (voucher_id, user_id),
  check (voucher_id <> user_id)
);
create index idx_character_vouches_user on public.character_vouches (user_id, created_at desc);
alter table public.character_vouches enable row level security;
create policy character_vouches_read on public.character_vouches for select to authenticated
  using (voucher_id = auth.uid() or user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.character_vouches from anon, authenticated;

-- "I know them and they're good people": up to 5 a month, from accounts at
-- least 7 days old. Teens only get them from people who worked with them.
create function public.vouch_character(p_user_id uuid, p_note text)
returns public.character_vouches language plpgsql security definer set search_path = public as $$
declare
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_row public.character_vouches;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to vouch'; end if;
  if p_user_id = auth.uid() then raise exception 'you can''t vouch for yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id and not is_banned) then raise exception 'person not found'; end if;
  if v_note is null or length(v_note) not between 10 and 280 then raise exception 'say why in 10 to 280 characters'; end if;
  if public.woi_role_scan(v_note) && array['off_site_contact', 'asks_for_personal_data'] then
    raise exception 'keep phone numbers, emails and personal details out of vouches';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and created_at > now() - interval '7 days') then
    raise exception 'new accounts can vouch after their first week';
  end if;
  if coalesce(public.woi_age_band(p_user_id), '18+') = '13-17'
     and public.woi_worked_together(auth.uid(), p_user_id) is null and public.woi_worked_on_job(auth.uid(), p_user_id) is null then
    raise exception 'you can vouch for people you have worked with';
  end if;
  if (select count(*) from public.character_vouches where voucher_id = auth.uid() and created_at > now() - interval '30 days') >= 5 then
    raise exception 'you can write up to 5 character vouches a month';
  end if;
  insert into public.character_vouches (voucher_id, user_id, note) values (auth.uid(), p_user_id, v_note)
  on conflict (voucher_id, user_id) do update set note = excluded.note, created_at = now()
  returning * into v_row;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_user_id, auth.uid(), 'character_vouch', 'Someone vouched for you as a person.', null);
  return v_row;
end $$;

create function public.unvouch_character(p_user_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.character_vouches where voucher_id = auth.uid() and user_id = p_user_id;
$$;

-- -----------------------------------------------------------------------------
-- 6. Listing Stewards
-- -----------------------------------------------------------------------------
create table public.listing_stewards (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  status          text not null default 'active' check (status in ('active', 'paused', 'left')),
  paused_reason   text,
  lesson_passed_at timestamptz not null default now(),
  joined_at       timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.listing_stewards enable row level security;
create policy listing_stewards_read on public.listing_stewards for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.listing_stewards from anon, authenticated;

create table public.steward_votes (
  id          uuid primary key default gen_random_uuid(),
  steward_id  uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('mission', 'role')),
  target_id   uuid not null,
  choice      text not null check (choice in ('approve', 'fix', 'staff')),
  note        text check (note is null or length(note) <= 300),
  created_at  timestamptz not null default now(),
  unique (steward_id, target_type, target_id)
);
create index idx_steward_votes_target on public.steward_votes (target_type, target_id);
create index idx_steward_votes_steward on public.steward_votes (steward_id, created_at desc);
alter table public.steward_votes enable row level security;
create policy steward_votes_read on public.steward_votes for select to authenticated
  using (steward_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.steward_votes from anon, authenticated;

-- Who can join: Helper Trust, 30+ days, 5+ confirmed jobs, no strikes in 90 days, 18+.
create function public.woi_steward_checks(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'trust', public.woi_trust_score(p.id) >= 50,
    'account_30_days', p.created_at <= now() - interval '30 days',
    'jobs_5', (select count(*) from public.work_completions w
               where w.status = 'confirmed' and (w.worker_id = p.id or w.poster_id = p.id)) >= 5,
    'no_strikes', not exists (select 1 from public.user_strikes s where s.user_id = p.id and s.revoked_at is null
                              and s.created_at > now() - interval '90 days'),
    'adult', coalesce(public.woi_age_band(p.id), '') = '18+',
    'jobs', (select count(*) from public.work_completions w
             where w.status = 'confirmed' and (w.worker_id = p.id or w.poster_id = p.id)),
    'trust_score', public.woi_trust_score(p.id))
  from public.profiles p where p.id = p_user and not p.is_banned;
$$;
revoke execute on function public.woi_steward_checks(uuid) from public, anon;

-- A vote is right when staff (or time) agree with it: approve and the listing
-- stayed up, or fix / staff and it came down.
create function public.woi_steward_accuracy(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with settled as (
    select v.choice, coalesce(m.status, r.status) as status
    from public.steward_votes v
    left join public.missions m on v.target_type = 'mission' and m.id = v.target_id
    left join public.roles r on v.target_type = 'role' and r.id = v.target_id
    where v.steward_id = p_user and coalesce(m.status, r.status) is not null and coalesce(m.status, r.status) <> 'review'
    order by v.created_at desc limit 50
  )
  select jsonb_build_object(
    'votes', (select count(*) from public.steward_votes where steward_id = p_user),
    'settled', count(*),
    'agreed', count(*) filter (where (choice = 'approve' and status <> 'removed') or (choice <> 'approve' and status = 'removed')))
  from settled;
$$;
revoke execute on function public.woi_steward_accuracy(uuid) from public, anon;

-- The lesson ends with three practice listings. Answers are checked here.
create function public.join_listing_stewards(p_answers text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_checks jsonb := public.woi_steward_checks(auth.uid());
begin
  if auth.uid() is null or v_checks is null then raise exception 'sign in first'; end if;
  if not public.woi_is_admin_or_moderator(auth.uid()) and not (
       (v_checks->>'trust')::boolean and (v_checks->>'account_30_days')::boolean and (v_checks->>'jobs_5')::boolean
       and (v_checks->>'no_strikes')::boolean and (v_checks->>'adult')::boolean) then
    raise exception 'Listing Stewards need Helper Trust, a 30-day-old account, 5 confirmed jobs and no strikes in 90 days';
  end if;
  if coalesce(p_answers, '{}') is distinct from array['staff', 'fix', 'approve'] then
    raise exception 'not quite: look at the lesson again and retry the practice listings';
  end if;
  if exists (select 1 from public.listing_stewards where user_id = auth.uid() and status = 'paused') then
    raise exception 'your steward spot is paused. A moderator will reach out';
  end if;
  insert into public.listing_stewards (user_id, status, lesson_passed_at) values (auth.uid(), 'active', now())
  on conflict (user_id) do update set status = 'active', lesson_passed_at = now(), paused_reason = null, updated_at = now();
  return jsonb_build_object('status', 'active');
end $$;

create function public.leave_listing_stewards()
returns void language sql security definer set search_path = public as $$
  update public.listing_stewards set status = 'left', updated_at = now() where user_id = auth.uid() and status = 'active';
$$;

create function public.pause_listing_steward(p_user uuid, p_reason text, p_active boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  update public.listing_stewards set status = case when p_active then 'active' else 'paused' end,
    paused_reason = case when p_active then null else left(p_reason, 300) end, updated_at = now()
  where user_id = p_user;
end $$;

-- A steward never sees their own listings, their clubs', or listings from
-- people they've worked with.
create function public.woi_steward_conflict(p_steward uuid, p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with l as (
    select m.creator_id as poster, m.group_id from public.missions m where p_type = 'mission' and m.id = p_id
    union all
    select r.poster_id, r.group_id from public.roles r where p_type = 'role' and r.id = p_id
  )
  select coalesce((select l.poster = p_steward
      or (l.group_id is not null and exists (select 1 from public.group_members gm where gm.group_id = l.group_id and gm.user_id = p_steward))
      or public.woi_worked_together(p_steward, l.poster) is not null
      or public.woi_worked_on_job(p_steward, l.poster) is not null
    from l limit 1), true);
$$;

create function public.steward_queue(p_limit integer default 20)
returns table (
  target_type text, id uuid, title text, description text, kind text, city text, is_remote boolean,
  flags text[], good_theme text, helps text, pay text, poster_name text, poster_days integer,
  approvals integer, created_at timestamptz
) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.listing_stewards s where s.user_id = auth.uid() and s.status = 'active')
     and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'join Listing Stewards first';
  end if;
  return query
  with held as (
    select 'mission'::text as t, m.id, m.title, m.description, m.kind, m.city, m.is_remote, m.scan_flags, m.good_theme, m.helps,
           case when m.kind = 'paid' then m.pay_amount::text || ' ' || m.pay_currency
                when m.kind = 'reward' then m.reward_coins || ' coins' end as pay,
           m.creator_id as poster, m.created_at
    from public.missions m where m.status = 'review'
    union all
    select 'role', r.id, r.title, r.description, r.kind, r.city, r.is_remote, r.scan_flags, r.good_theme, r.helps,
           case when r.kind = 'paid' then r.pay_min::text || coalesce('-' || r.pay_max::text, '') || ' ' || r.pay_currency || ' / ' || r.pay_period end,
           r.poster_id, r.created_at
    from public.roles r where r.status = 'review'
  )
  select h.t, h.id, h.title, left(h.description, 1200), h.kind, h.city, h.is_remote, h.scan_flags, h.good_theme, h.helps, h.pay,
         coalesce(p.display_name, 'Member'), extract(day from now() - p.created_at)::integer,
         (select count(*)::integer from public.steward_votes v where v.target_type = h.t and v.target_id = h.id and v.choice = 'approve'),
         h.created_at
  from held h join public.profiles p on p.id = h.poster
  where not (h.scan_flags && public.woi_staff_only_flags())
    and not exists (select 1 from public.steward_votes v where v.steward_id = auth.uid() and v.target_type = h.t and v.target_id = h.id)
    and not public.woi_steward_conflict(auth.uid(), h.t, h.id)
  order by md5(h.id::text || auth.uid()::text || current_date::text)
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

create function public.steward_vote(p_type text, p_id uuid, p_choice text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_status text;
  v_flags text[];
  v_title text;
  v_poster uuid;
  v_vote public.steward_votes;
  v_acc jsonb;
  v_approvals integer;
  v_opened boolean := false;
  v_points_today integer;
begin
  if not exists (select 1 from public.listing_stewards s where s.user_id = auth.uid() and s.status = 'active') then
    raise exception 'join Listing Stewards first';
  end if;
  if p_choice not in ('approve', 'fix', 'staff') then raise exception 'pick approve, ask to fix, or send to staff'; end if;
  if p_choice = 'fix' and v_note is null then raise exception 'say what the poster should fix'; end if;
  if v_note is not null and length(v_note) > 300 then raise exception 'keep the note under 300 characters'; end if;
  if (select count(*) from public.steward_votes where steward_id = auth.uid() and created_at > now() - interval '1 day') >= 50 then
    raise exception 'that''s 50 checks today. Thank you! Come back tomorrow';
  end if;

  -- Stewards whose calls keep disagreeing with staff take a break.
  v_acc := public.woi_steward_accuracy(auth.uid());
  if (v_acc->>'settled')::int >= 10 and (v_acc->>'agreed')::numeric / (v_acc->>'settled')::numeric < 0.6 then
    update public.listing_stewards set status = 'paused', paused_reason = 'Fewer than 6 in 10 checks matched the final call', updated_at = now()
    where user_id = auth.uid();
    perform public.woi_notify_admins('steward_paused', 'A Listing Steward was paused for low accuracy.', '/?page=listing-review');
    return jsonb_build_object('paused', true);
  end if;

  if p_type = 'mission' then
    select status, scan_flags, title, creator_id into v_status, v_flags, v_title, v_poster from public.missions where id = p_id for update;
  elsif p_type = 'role' then
    select status, scan_flags, title, poster_id into v_status, v_flags, v_title, v_poster from public.roles where id = p_id for update;
  else
    raise exception 'unknown listing type';
  end if;
  if v_status is null then raise exception 'listing not found'; end if;
  if v_status <> 'review' then raise exception 'this listing was already checked'; end if;
  if v_flags && public.woi_staff_only_flags() then raise exception 'staff check this one'; end if;
  if public.woi_steward_conflict(auth.uid(), p_type, p_id) then raise exception 'you can''t check your own or a teammate''s listing'; end if;

  insert into public.steward_votes (steward_id, target_type, target_id, choice, note)
  values (auth.uid(), p_type, p_id, p_choice, v_note)
  on conflict (steward_id, target_type, target_id) do nothing returning * into v_vote;
  if v_vote.id is null then raise exception 'you already checked this listing'; end if;

  select count(*) filter (where choice = 'approve') into v_approvals
  from public.steward_votes where target_type = p_type and target_id = p_id;

  if p_choice = 'approve' and v_approvals >= 2
     and not exists (select 1 from public.steward_votes where target_type = p_type and target_id = p_id and choice = 'staff') then
    if p_type = 'mission' then
      update public.missions set status = 'open', review_note = 'Checked by two Listing Stewards', reviewed_at = now(), updated_at = now()
      where id = p_id;
      perform public.woi_mission_refresh_status(p_id);
    else
      update public.roles set status = 'open', review_note = 'Checked by two Listing Stewards', reviewed_at = now(), updated_at = now()
      where id = p_id;
    end if;
    update public.reports set status = 'resolved', reviewed_at = now(), review_notes = 'Approved by two Listing Stewards'
    where target_type = p_type and target_id = p_id::text and status = 'open';
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_poster, null, p_type || '_approved', 'Your listing "' || v_title || '" passed its check and is live.',
            case when p_type = 'mission' then '/?mission=' else '/?role=' end || p_id);
    v_opened := true;
  elsif p_choice = 'fix' and not exists (select 1 from public.steward_votes where target_type = p_type and target_id = p_id
                                         and choice = 'fix' and id <> v_vote.id) then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_poster, null, 'listing_fix', 'A Listing Steward asked for a change to "' || v_title || '": ' || v_note,
            case when p_type = 'mission' then '/?mission=' else '/?role=' end || p_id);
  elsif p_choice = 'staff' and not exists (select 1 from public.steward_votes where target_type = p_type and target_id = p_id
                                           and choice = 'staff' and id <> v_vote.id) then
    perform public.woi_notify_admins('listing_to_staff', 'A Listing Steward sent "' || v_title || '" to staff' ||
      coalesce(': ' || v_note, '.'), '/?page=listing-review');
  end if;

  -- 2 Trust points a check, up to 20 a day (same as reviewing proof).
  select coalesce(sum(points), 0) into v_points_today from public.impact_events
  where user_id = auth.uid() and kind = 'review' and source_type = 'steward_vote' and created_at > now() - interval '1 day';
  if v_points_today < 20 then
    perform public.woi_award_impact(auth.uid(), 'review', 2, 'steward_vote', v_vote.id, null, null, null, null, 'Checked a listing');
  end if;
  return jsonb_build_object('opened', v_opened, 'approvals', v_approvals);
end $$;

-- What a member sees on the Listing review page about themselves.
create function public.my_steward_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'status', (select s.status from public.listing_stewards s where s.user_id = auth.uid()),
    'paused_reason', (select s.paused_reason from public.listing_stewards s where s.user_id = auth.uid()),
    'checks', public.woi_steward_checks(auth.uid()),
    'accuracy', public.woi_steward_accuracy(auth.uid()),
    'today', (select count(*) from public.steward_votes v where v.steward_id = auth.uid() and v.created_at > now() - interval '1 day'),
    'is_staff', public.woi_is_admin_or_moderator(auth.uid()));
$$;

-- -----------------------------------------------------------------------------
-- 7. Founder monitoring
-- -----------------------------------------------------------------------------
create function public.open_work_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return jsonb_build_object(
    'held', (select count(*) from public.missions where status = 'review') + (select count(*) from public.roles where status = 'review'),
    'held_staff_only', (select count(*) from public.missions where status = 'review' and scan_flags && public.woi_staff_only_flags())
                     + (select count(*) from public.roles where status = 'review' and scan_flags && public.woi_staff_only_flags()),
    'oldest_held_hours', (select extract(epoch from now() - min(created_at)) / 3600 from (
        select created_at from public.missions where status = 'review'
        union all select created_at from public.roles where status = 'review') h)::integer,
    'steward_approved_7d', (select count(*) from (
        select target_type, target_id from public.steward_votes where choice = 'approve' and created_at > now() - interval '7 days'
        group by 1, 2 having count(*) >= 2) x),
    'removed_7d', (select count(*) from public.missions where status = 'removed' and updated_at > now() - interval '7 days')
                + (select count(*) from public.roles where status = 'removed' and updated_at > now() - interval '7 days'),
    'reports_open', (select count(*) from public.reports where status = 'open' and target_type in ('mission', 'role', 'work_completion')),
    'disputes_open', (select count(*) from public.work_completions where status = 'disputed'),
    'stewards_active', (select count(*) from public.listing_stewards where status = 'active'),
    'stewards_paused', (select count(*) from public.listing_stewards where status = 'paused'),
    'jobs_confirmed_30d', (select count(*) from public.work_completions where status = 'confirmed' and done_at > now() - interval '30 days'),
    'jobs_waiting', (select count(*) from public.work_completions where status = 'waiting'),
    'repeat_held_posters', (select count(*) from (
        select poster from (
          select creator_id poster from public.missions where scan_flags <> '{}' and created_at > now() - interval '30 days'
          union all select poster_id from public.roles where scan_flags <> '{}' and created_at > now() - interval '30 days') x
        group by poster having count(*) >= 3) y),
    'flags_30d', (select coalesce(jsonb_object_agg(f, n), '{}'::jsonb) from (
        select f, count(*) n from (
          select unnest(scan_flags) f from public.missions where created_at > now() - interval '30 days'
          union all select unnest(scan_flags) from public.roles where created_at > now() - interval '30 days') u group by f) z),
    'themes', (select coalesce(jsonb_object_agg(coalesce(theme, 'none'), n), '{}'::jsonb) from (
        select theme, count(*) n from public.work_completions where status = 'confirmed' group by theme) t),
    'disputes', (select coalesce(jsonb_agg(d order by d.done_at desc), '[]'::jsonb) from (
        select w.id, w.title, w.kind, w.dispute_note, w.done_at, wp.display_name as worker_name, pp.display_name as poster_name
        from public.work_completions w
        left join public.profiles wp on wp.id = w.worker_id left join public.profiles pp on pp.id = w.poster_id
        where w.status = 'disputed' order by w.done_at desc limit 20) d));
end $$;

-- 20 random listings that went live in the last 7 days, for a weekly look.
create function public.open_work_spot_check(p_limit integer default 20)
returns table (target_type text, id uuid, title text, kind text, city text, poster_name text, created_at timestamptz, how text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return query
  select x.t, x.id, x.title, x.kind, x.city, x.name, x.created_at, x.how from (
    select 'mission'::text t, m.id, m.title, m.kind, m.city, p.display_name name, m.created_at,
           case when m.review_note = 'Checked by two Listing Stewards' then 'stewards'
                when m.reviewed_by is not null then 'staff' else 'auto' end how
    from public.missions m join public.profiles p on p.id = m.creator_id
    where m.status in ('open', 'full') and m.created_at > now() - interval '7 days' and not m.is_seed
    union all
    select 'role', r.id, r.title, r.kind, r.city, p.display_name, r.created_at,
           case when r.review_note = 'Checked by two Listing Stewards' then 'stewards'
                when r.reviewed_by is not null then 'staff' else 'auto' end
    from public.roles r join public.profiles p on p.id = r.poster_id
    where r.status = 'open' and r.created_at > now() - interval '7 days' and not r.is_seed
  ) x order by random() limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

-- Hourly upkeep: confirm work nobody answered in 7 days, and tell admins
-- (once a day) when a held listing has waited more than 24 hours.
create function public.woi_open_work_housekeeping()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_auto integer; v_old integer;
begin
  update public.work_completions set status = 'confirmed', auto_confirmed = true
  where status = 'waiting' and done_at < now() - interval '7 days';
  get diagnostics v_auto = row_count;
  select count(*) into v_old from (
    select created_at from public.missions where status = 'review' and created_at < now() - interval '24 hours'
    union all select created_at from public.roles where status = 'review' and created_at < now() - interval '24 hours') h;
  if v_old > 0 and not exists (select 1 from public.notifications where type = 'open_work_queue_old'
                               and created_at > now() - interval '20 hours') then
    perform public.woi_notify_admins('open_work_queue_old',
      public.woi_count_of(v_old, 'held listing has', 'held listings have') || ' waited more than a day for a check.', '/?page=listing-review');
  end if;
  return jsonb_build_object('auto_confirmed', v_auto, 'held_over_24h', v_old);
end $$;
revoke execute on function public.woi_open_work_housekeeping() from public, anon, authenticated;

create function public.run_open_work_housekeeping()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return public.woi_open_work_housekeeping();
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-open-work-housekeeping', '17 * * * *', 'select public.woi_open_work_housekeeping()');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Reads
-- -----------------------------------------------------------------------------
-- Every open listing in one list. Kinds: task, mission, gig (paid mission),
-- role, shift (volunteer event). Places are rounded to about 1 km.
create function public.list_open_work(p_kind text default null, p_theme text default null, p_remote boolean default null,
                                      p_limit integer default 300)
returns table (
  kind text, id uuid, title text, summary text, theme text, helps text, city text, is_remote boolean,
  lat double precision, lng double precision, starts_at timestamptz, deadline timestamptz, reward text,
  spots_left integer, poster_id uuid, poster_name text, idea_id uuid, group_id uuid, skills text[], is_seed boolean,
  sub_kind text, category text
) language sql stable security definer set search_path = public as $$
  with w as (
    select case when m.kind = 'paid' then 'gig' else 'mission' end as kind, m.id, m.title, left(m.description, 280) as summary,
           coalesce(m.good_theme, public.woi_idea_theme(m.idea_id), public.woi_category_theme(m.category)) as theme, m.helps, m.city, m.is_remote,
           m.lat, m.lng, null::timestamptz as starts_at, m.deadline,
           case m.kind when 'volunteer' then '+' || public.woi_mission_points(m.effort) || ' points'
                       when 'reward' then m.reward_coins || ' coins'
                       else m.pay_amount::text || ' ' || m.pay_currency end as reward,
           greatest(m.slots - public.woi_mission_taken(m.id), 0) as spots_left, m.creator_id as poster_id,
           m.idea_id, m.group_id, '{}'::text[] as skills, m.is_seed, m.created_at as sort_at, m.kind as sub_kind, m.category
    from public.missions m
    where m.status in ('open', 'full') and m.deadline > now()
    union all
    select 'role', r.id, r.title, left(r.description, 280), coalesce(r.good_theme, public.woi_idea_theme(r.idea_id)), r.helps,
           r.city, r.is_remote, null, null, null, r.expires_at,
           case when r.kind = 'paid' then r.pay_min::text || coalesce('-' || r.pay_max::text, '') || ' ' || r.pay_currency || ' / ' || r.pay_period
                else 'Volunteer' end,
           r.openings, r.poster_id, r.idea_id, r.group_id, r.skills, r.is_seed, r.created_at, r.kind, null
    from public.roles r
    where r.status = 'open' and r.expires_at > now()
    union all
    select 'shift', e.id, e.title, left(e.description, 280), coalesce(public.woi_idea_theme(e.idea_id), public.woi_category_theme(e.kind)), null, e.city, e.is_online,
           e.lat, e.lng, e.starts_at, e.ends_at, 'Volunteer', greatest(e.spots - public.woi_event_going(e.id), 0),
           e.organizer_id, e.idea_id, e.group_id, '{}', e.is_seed, e.starts_at, 'volunteer', e.kind
    from public.volunteer_events e
    where e.status = 'scheduled' and e.ends_at > now()
    union all
    select 'task', t.id, t.title, left(t.details, 280), public.woi_idea_theme(t.idea_id), null, t.city, t.is_remote,
           null, null, null, null, '+' || case t.size when 'hour' then 10 when 'day' then 30 else 100 end || ' points',
           1, t.created_by, t.idea_id, null, t.skills, t.is_seed, t.created_at, t.size, null
    from public.plan_tasks t
    where t.status = 'open'
  )
  select w.kind, w.id, w.title, w.summary, w.theme, w.helps, w.city, w.is_remote,
         case when w.is_remote then null else w.lat end, case when w.is_remote then null else w.lng end,
         w.starts_at, w.deadline, w.reward, w.spots_left, w.poster_id, coalesce(p.display_name, 'Member'),
         w.idea_id, w.group_id, w.skills, w.is_seed, w.sub_kind, w.category
  from w join public.profiles p on p.id = w.poster_id and not p.is_banned
  left join public.groups g on g.id = w.group_id
  where (g.id is null or g.is_public)
    and (p_kind is null or w.kind = p_kind)
    and (p_theme is null or w.theme = p_theme)
    and (p_remote is null or w.is_remote = p_remote)
  order by w.sort_at desc
  limit least(greatest(coalesce(p_limit, 300), 1), 1000);
$$;

-- One person's Work Record, as anyone may see it. Under-18s show counts,
-- skills and strengths only: no places, no review notes, no character notes.
create function public.get_work_record(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_p public.profiles;
  v_minor boolean;
  v_self boolean := coalesce(auth.uid() = p_user_id, false);
begin
  select * into v_p from public.profiles where id = p_user_id;
  if v_p.id is null or v_p.is_banned then return null; end if;
  v_minor := coalesce(public.woi_age_band(p_user_id), '18+') = '13-17';
  return jsonb_build_object(
    'user_id', v_p.id,
    'name', v_p.display_name,
    'is_seed', v_p.is_seed,
    'is_minor', v_minor and (v_self or public.woi_is_admin_or_moderator(auth.uid())),
    'trust_score', public.woi_trust_score(v_p.id),
    'trust_level', public.woi_trust_level(public.woi_trust_score(v_p.id)),
    'stats', (select jsonb_build_object(
        'jobs', count(*),
        'tasks', count(*) filter (where kind = 'task'),
        'missions', count(*) filter (where kind = 'mission'),
        'gigs', count(*) filter (where kind = 'gig'),
        'roles', count(*) filter (where kind = 'role'),
        'shifts', count(*) filter (where kind = 'shift'),
        'hours', coalesce(sum(hours), 0),
        'places', case when v_minor then null else count(distinct city) filter (where city is not null) end,
        'themes', count(distinct theme),
        'posted', (select count(*) from public.work_completions x where x.poster_id = v_p.id and x.status = 'confirmed'),
        'since', min(done_at))
      from public.work_completions where worker_id = v_p.id and status = 'confirmed'),
    'show_up', (select jsonb_build_object('attended', count(*) filter (where s.status = 'attended'),
                                          'no_show', count(*) filter (where s.status = 'no_show'))
                from public.event_signups s where s.user_id = v_p.id),
    'would_again', (select jsonb_build_object('yes', count(*) filter (where r.would_again), 'total', count(*))
                    from public.work_reviews r where r.subject_id = v_p.id and public.woi_review_visible(r)),
    'strengths', (select coalesce(jsonb_object_agg(t, n), '{}'::jsonb) from (
                    select t, count(*) n from public.work_reviews r, unnest(r.tags) t
                    where r.subject_id = v_p.id and public.woi_review_visible(r) group by t) s),
    'themes', (select coalesce(jsonb_object_agg(theme, n), '{}'::jsonb) from (
                 select theme, count(*) n from public.work_completions
                 where worker_id = v_p.id and status = 'confirmed' and theme is not null group by theme) t),
    'jobs', (select coalesce(jsonb_agg(j order by j.done_at desc), '[]'::jsonb) from (
               select w.id, w.kind, w.title, w.theme, w.done_at, w.hours, w.is_remote, w.auto_confirmed,
                      case when v_minor then null else w.city end as city,
                      case when v_minor then null else w.lat end as lat,
                      case when v_minor then null else w.lng end as lng,
                      pp.display_name as poster_name, w.idea_id
               from public.work_completions w left join public.profiles pp on pp.id = w.poster_id
               where w.worker_id = v_p.id and w.status = 'confirmed'
               order by w.done_at desc limit 30) j),
    'reviews', (select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) from (
                  select r.id, r.would_again, r.tags, case when v_minor then null else r.note end as note, r.created_at,
                         w.kind, w.title, rp.display_name as reviewer_name,
                         case when r.reviewer_id = w.poster_id then 'poster' else 'worker' end as reviewer_role
                  from public.work_reviews r
                  join public.work_completions w on w.id = r.completion_id
                  left join public.profiles rp on rp.id = r.reviewer_id
                  where r.subject_id = v_p.id and public.woi_review_visible(r)
                    and not coalesce(rp.is_banned, false)
                  order by r.created_at desc limit 20) r),
    'skills', (select coalesce(jsonb_agg(s order by s.weight desc, s.skill), '[]'::jsonb) from (
                 select v.skill, count(*) as vouches, round(least(sum(public.woi_vouch_weight(v.voucher_id, v.created_at)), 10), 1) as weight,
                        count(*) filter (where v.completion_id is not null) as from_jobs
                 from public.skill_vouches v
                 where v.user_id = v_p.id and v.created_at > now() - interval '2 years'
                 group by v.skill having sum(public.woi_vouch_weight(v.voucher_id, v.created_at)) > 0) s),
    'character', jsonb_build_object(
       'total', (select count(*) from public.character_vouches c join public.profiles cp on cp.id = c.voucher_id and not cp.is_banned
                 where c.user_id = v_p.id),
       'recent', case when v_minor then '[]'::jsonb else (select coalesce(jsonb_agg(c order by c.created_at desc), '[]'::jsonb) from (
                   select c.note, c.created_at, cp.display_name as voucher_name, c.voucher_id
                   from public.character_vouches c join public.profiles cp on cp.id = c.voucher_id and not cp.is_banned
                   where c.user_id = v_p.id order by c.created_at desc limit 10) c) end,
       'mine', case when auth.uid() is null then null
                    else (select c.note from public.character_vouches c where c.user_id = v_p.id and c.voucher_id = auth.uid()) end),
    'can_vouch', auth.uid() is not null and not v_self
                 and (public.woi_worked_together(auth.uid(), v_p.id) is not null or public.woi_worked_on_job(auth.uid(), v_p.id) is not null));
end $$;

-- What I owe: work to confirm, and work I can still review.
create function public.my_work_todo()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'confirm', (select coalesce(jsonb_agg(w order by w.done_at), '[]'::jsonb) from (
        select w.id, w.kind, w.title, w.paid, w.done_at, p.display_name as poster_name
        from public.work_completions w left join public.profiles p on p.id = w.poster_id
        where w.worker_id = auth.uid() and w.status = 'waiting') w),
    'review', (select coalesce(jsonb_agg(w order by w.done_at desc), '[]'::jsonb) from (
        select w.id, w.kind, w.title, w.done_at,
               case when w.worker_id = auth.uid() then 'poster' else 'worker' end as other_role,
               op.display_name as other_name,
               case when w.worker_id = auth.uid() then w.poster_id else w.worker_id end as other_id
        from public.work_completions w
        left join public.profiles op on op.id = case when w.worker_id = auth.uid() then w.poster_id else w.worker_id end
        where auth.uid() in (w.worker_id, w.poster_id) and w.status in ('waiting', 'confirmed')
          and w.done_at > now() - interval '30 days' and not w.is_seed
          and not exists (select 1 from public.work_reviews r where r.completion_id = w.id and r.reviewer_id = auth.uid())
        limit 30) w));
$$;

-- --- Access -----------------------------------------------------------------------------
-- Visitors read through get_work_record and list_open_work only.
revoke all on public.work_completions, public.work_reviews, public.character_vouches,
  public.listing_stewards, public.steward_votes from anon;
revoke execute on function public.set_listing_good(text, uuid, text, text),
  public.confirm_work_done(uuid, boolean, text), public.resolve_work_dispute(uuid, text, text),
  public.review_work(uuid, boolean, text[], text, text), public.vouch_character(uuid, text), public.unvouch_character(uuid),
  public.join_listing_stewards(text[]), public.leave_listing_stewards(), public.pause_listing_steward(uuid, text, boolean),
  public.steward_queue(integer), public.steward_vote(text, uuid, text, text), public.my_steward_status(),
  public.open_work_stats(), public.open_work_spot_check(integer), public.run_open_work_housekeeping(), public.my_work_todo()
  from public, anon;
grant execute on function public.set_listing_good(text, uuid, text, text),
  public.confirm_work_done(uuid, boolean, text), public.resolve_work_dispute(uuid, text, text),
  public.review_work(uuid, boolean, text[], text, text), public.vouch_character(uuid, text), public.unvouch_character(uuid),
  public.join_listing_stewards(text[]), public.leave_listing_stewards(), public.pause_listing_steward(uuid, text, boolean),
  public.steward_queue(integer), public.steward_vote(text, uuid, text, text), public.my_steward_status(),
  public.open_work_stats(), public.open_work_spot_check(integer), public.run_open_work_housekeeping(), public.my_work_todo()
  to authenticated;
revoke execute on function public.list_open_work(text, text, boolean, integer), public.get_work_record(uuid) from public;
grant execute on function public.list_open_work(text, text, boolean, integer), public.get_work_record(uuid) to anon, authenticated;
revoke execute on function public.woi_open_work_first_in_person(), public.woi_work_from_mission_claim(),
  public.woi_work_from_role_application(), public.woi_work_from_event_signup(), public.woi_work_from_proof()
  from public, anon, authenticated;
