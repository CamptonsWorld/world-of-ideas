-- =============================================================================
-- World of Ideas: missions and the globe
-- =============================================================================
-- A mission is one concrete thing someone can go and do: pick up litter on a
-- beach, photograph every bus stop without a bench, translate a guide. People
-- claim a mission, do it, send proof, and the poster confirms.
--
-- Three kinds:
--   volunteer  pays impact points by effort (hour 10, day 30, week 100), the
--              same scale as plan tasks.
--   reward     pays a coin bounty. The coins for every slot leave the poster's
--              wallet when the mission is posted and wait in the mission's own
--              ledger account (mission:<id>). Each approved doer is paid from it;
--              whatever is left goes back to the poster when the mission ends.
--   paid       shows real pay, paid off the site (Campton's call, 2026-12-19).
--              Same gate as paid roles: Builder Trust (300) or a verified
--              identity, and a poster's first paid mission waits for a moderator.
--              Paid missions pay money, not points.
--
-- Safety rules, enforced here rather than in the app:
--   * In-person missions are posted and claimed by adults (18+). Posting one
--     also needs Helper Trust (50), the same bar as hosting an in-person event.
--     Remote volunteer and reward missions are open to everyone 13+.
--   * Public pins are rounded to about 1 km. Only a place name and city are
--     shown; a mission never has a street address.
--   * Every post is scanned for scam signs (the roles scan). A flagged post
--     waits for a moderator; three reports from different people pause it.
--   * Nobody confirms their own work. Points go through woi_award_impact, so
--     the same-pair halving applies.
--
-- The globe: globe_pins() returns ideas, upcoming in-person events and open
-- in-person missions in one list. Events gain public lat/lng here (set by their
-- organizer, or taken from their idea when the city matches).
--
-- Upkeep: run_mission_housekeeping() expires missions past their deadline,
-- lets go of stale claims and returns unused bounty coins. It is scheduled
-- hourly with pg_cron when the extension is there; staff can also run it.
-- =============================================================================

-- --- Shared changes ------------------------------------------------------------
alter table public.ledger_accounts drop constraint if exists ledger_accounts_kind_check;
alter table public.ledger_accounts add constraint ledger_accounts_kind_check
  check (kind in ('user', 'idea', 'system', 'escrow'));

alter table public.impact_events drop constraint if exists impact_events_kind_check;
alter table public.impact_events add constraint impact_events_kind_check check (kind in (
  'task_done', 'milestone_done', 'review', 'volunteer_hours',
  'event_organized', 'role_completed', 'mission_done', 'adjustment'));

-- Public pin for in-person events (rounded; the address stays private).
alter table public.volunteer_events
  add column lat double precision check (lat is null or lat between -90 and 90),
  add column lng double precision check (lng is null or lng between -180 and 180);

-- About 1 km: two decimal places.
create function public.woi_round_coord(p_value double precision)
returns double precision language sql immutable as $$
  select case when p_value is null then null else round(p_value::numeric, 2)::double precision end;
$$;

-- --- Missions --------------------------------------------------------------------
create table public.missions (
  id            uuid primary key default gen_random_uuid(),
  creator_id    uuid not null references public.profiles(id) on delete cascade,
  idea_id       uuid references public.ideas(id) on delete cascade,
  group_id      uuid references public.groups(id) on delete cascade,
  event_id      uuid references public.volunteer_events(id) on delete set null,
  title         text not null check (length(title) between 3 and 120),
  description   text not null default '' check (length(description) <= 4000),
  kind          text not null default 'volunteer' check (kind in ('volunteer', 'reward', 'paid')),
  category      text not null default 'other' check (category in (
                  'cleanup', 'planting', 'food', 'repair', 'build', 'teach', 'care', 'outreach',
                  'research', 'design', 'translate', 'other')),
  effort        text not null default 'hour' check (effort in ('hour', 'day', 'week')),
  proof_hint    text not null default '' check (length(proof_hint) <= 500),
  is_remote     boolean not null default false,
  city          text check (city is null or length(city) <= 80),
  place_name    text check (place_name is null or length(place_name) <= 120),
  lat           double precision check (lat is null or lat between -90 and 90),
  lng           double precision check (lng is null or lng between -180 and 180),
  slots         integer not null default 1 check (slots between 1 and 100),
  reward_coins  bigint check (reward_coins is null or reward_coins between 1 and 10000),
  pay_amount    numeric(12, 2) check (pay_amount is null or pay_amount > 0),
  pay_currency  text check (pay_currency is null or pay_currency ~ '^[A-Z]{3}$'),
  pay_note      text check (pay_note is null or length(pay_note) <= 300),
  deadline      timestamptz not null default now() + interval '30 days',
  status        text not null default 'open'
                check (status in ('review', 'open', 'full', 'done', 'expired', 'cancelled', 'removed')),
  scan_flags    text[] not null default '{}',
  review_note   text check (review_note is null or length(review_note) <= 500),
  reviewed_by   uuid references public.profiles(id) on delete set null,
  reviewed_at   timestamptz,
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (is_remote or city is not null),
  check ((lat is null) = (lng is null)),
  check (kind <> 'reward' or reward_coins is not null),
  check (kind = 'reward' or reward_coins is null),
  check (kind <> 'paid' or (pay_amount is not null and pay_currency is not null)),
  check (kind = 'paid' or (pay_amount is null and pay_currency is null))
);
create index idx_missions_open on public.missions (created_at desc) where status = 'open';
create index idx_missions_creator on public.missions (creator_id, created_at desc);
create index idx_missions_idea on public.missions (idea_id, created_at desc);
create index idx_missions_deadline on public.missions (deadline) where status in ('open', 'full');

create table public.mission_claims (
  id            uuid primary key default gen_random_uuid(),
  mission_id    uuid not null references public.missions(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'claimed'
                check (status in ('claimed', 'submitted', 'approved', 'rejected', 'withdrawn', 'expired')),
  proof_url     text check (proof_url is null or (proof_url ~* '^https://' and length(proof_url) <= 500)),
  proof_note    text check (proof_note is null or length(proof_note) <= 2000),
  submitted_at  timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (mission_id, user_id)
);
create index idx_mission_claims_user on public.mission_claims (user_id, created_at desc);
create index idx_mission_claims_pending on public.mission_claims (submitted_at) where status = 'submitted';

-- --- Helpers -------------------------------------------------------------------------
-- Who runs a mission: its poster, the idea's stewards or the club's leaders, and moderators.
create function public.woi_can_manage_mission(p_mission_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and exists (
    select 1 from public.missions m where m.id = p_mission_id
      and (m.creator_id = p_user_id
           or ((m.idea_id is not null or m.group_id is not null) and public.woi_can_host(m.idea_id, m.group_id, p_user_id))
           or public.woi_is_admin_or_moderator(p_user_id))
  );
$$;

-- Claims that hold a slot.
create function public.woi_mission_taken(p_mission_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.mission_claims
  where mission_id = p_mission_id and status in ('claimed', 'submitted', 'approved');
$$;

create function public.woi_mission_points(p_effort text)
returns integer language sql immutable as $$
  select public.woi_task_points(p_effort);
$$;

create function public.woi_mission_account(p_mission_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text := 'mission:' || p_mission_id::text;
begin
  insert into public.ledger_accounts (id, kind) values (v_id, 'escrow') on conflict (id) do nothing;
  return v_id;
end $$;

create function public.woi_mission_escrow(p_mission_id uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::bigint from public.ledger_entries where account_id = 'mission:' || p_mission_id::text;
$$;

-- When a reward mission is no longer open, give the poster back every coin not
-- needed for proofs still waiting for a decision.
create function public.woi_mission_settle(p_mission_id uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_m public.missions;
  v_left bigint;
  v_owed bigint;
  v_refund bigint;
begin
  select * into v_m from public.missions where id = p_mission_id;
  if v_m.id is null or v_m.kind <> 'reward' or v_m.status in ('open', 'full', 'review') then return 0; end if;
  v_left := public.woi_mission_escrow(p_mission_id);
  select count(*) * v_m.reward_coins into v_owed from public.mission_claims
  where mission_id = p_mission_id and status = 'submitted';
  v_refund := v_left - coalesce(v_owed, 0);
  if v_refund > 0 then
    perform public.woi_transfer(public.woi_mission_account(p_mission_id), public.woi_user_account(v_m.creator_id),
      v_refund, 'refund', 'Unused bounty: ' || v_m.title, jsonb_build_object('mission_id', p_mission_id));
  end if;
  return greatest(v_refund, 0);
end $$;

-- Opens a full mission again when a slot frees up, or fills it.
create function public.woi_mission_refresh_status(p_mission_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.missions m set
    status = case when public.woi_mission_taken(m.id) >= m.slots then 'full' else 'open' end,
    updated_at = now()
  where m.id = p_mission_id and m.status in ('open', 'full') and m.deadline > now();
end $$;

-- --- Posting -------------------------------------------------------------------------
create function public.create_mission(
  p_title text, p_description text, p_kind text, p_category text, p_effort text,
  p_is_remote boolean, p_city text, p_place_name text, p_lat double precision, p_lng double precision,
  p_slots integer, p_deadline timestamptz, p_proof_hint text default '',
  p_reward_coins bigint default null, p_pay_amount numeric default null, p_pay_currency text default null,
  p_pay_note text default null, p_idea_id uuid default null, p_group_id uuid default null, p_event_id uuid default null
) returns public.missions language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_m public.missions;
  v_kind text := coalesce(p_kind, 'volunteer');
  v_remote boolean := coalesce(p_is_remote, false);
  v_mod boolean;
  v_flags text[];
  v_status text := 'open';
  v_slots integer := coalesce(p_slots, 1);
  v_deadline timestamptz := coalesce(p_deadline, now() + interval '30 days');
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null or not public.woi_can_post() then raise exception 'sign in to post a mission'; end if;
  v_mod := public.woi_is_admin_or_moderator(auth.uid());
  if (p_idea_id is not null or p_group_id is not null) and not public.woi_can_host(p_idea_id, p_group_id, auth.uid()) then
    raise exception 'only the stewards of an idea or the leaders of a club can post missions for it';
  end if;
  if p_event_id is not null and not exists (
      select 1 from public.volunteer_events e where e.id = p_event_id and (e.organizer_id = auth.uid() or v_mod)) then
    raise exception 'you can only attach a mission to an event you organize';
  end if;
  if (select count(*) from public.missions where creator_id = auth.uid() and created_at > now() - interval '1 day') >= 5
     and not v_mod then
    raise exception 'you can post up to 5 missions a day';
  end if;
  if v_deadline < now() + interval '1 hour' then raise exception 'pick a deadline at least an hour from now'; end if;
  if v_deadline > now() + interval '180 days' then raise exception 'missions can run for up to 180 days'; end if;

  if not v_remote then
    if coalesce(public.woi_age_band(auth.uid()), '') <> '18+' then raise exception 'in-person missions are posted by adults (18+)'; end if;
    if public.woi_trust_score(auth.uid()) < 50 and not v_mod then
      raise exception 'posting an in-person mission needs Helper Trust (50 points). Finish a few confirmed tasks first, or make it remote';
    end if;
    if nullif(trim(coalesce(p_city, '')), '') is null then raise exception 'in-person missions need a city'; end if;
    if p_lat is null or p_lng is null then raise exception 'pick the mission''s place on the map'; end if;
  end if;

  if v_kind = 'paid' then
    if not v_mod and not coalesce(v_me.is_verified, false) and public.woi_trust_score(auth.uid()) < 300 then
      raise exception 'posting a paid mission needs Builder Trust (300 points) or a verified identity. You can post it as a volunteer or reward mission';
    end if;
    if coalesce(public.woi_age_band(auth.uid()), '') <> '18+' then raise exception 'paid missions are posted by adults (18+)'; end if;
    if p_pay_amount is null or p_pay_amount <= 0 then raise exception 'paid missions show their pay: add an amount'; end if;
  elsif v_kind = 'reward' then
    if coalesce(p_reward_coins, 0) <= 0 then raise exception 'say how many coins each person earns'; end if;
  end if;

  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_description, p_proof_hint, p_pay_note),
               case when v_kind = 'paid' then 'paid' else 'volunteer' end, p_pay_amount, 'project');
  if not v_mod and cardinality(v_flags) > 0 then
    v_status := 'review';
  elsif not v_mod and v_kind = 'paid' and not exists (
    select 1 from public.missions where creator_id = auth.uid() and kind = 'paid' and status in ('open', 'full', 'done', 'expired')) then
    v_status := 'review'; -- a poster's first paid mission
  end if;

  insert into public.missions (creator_id, idea_id, group_id, event_id, title, description, kind, category, effort,
    proof_hint, is_remote, city, place_name, lat, lng, slots, reward_coins, pay_amount, pay_currency, pay_note,
    deadline, status, scan_flags)
  values (auth.uid(), p_idea_id, p_group_id, p_event_id, trim(p_title), coalesce(trim(p_description), ''), v_kind,
    coalesce(p_category, 'other'), coalesce(p_effort, 'hour'), coalesce(trim(p_proof_hint), ''), v_remote,
    nullif(trim(coalesce(p_city, '')), ''), nullif(trim(coalesce(p_place_name, '')), ''),
    public.woi_round_coord(p_lat), public.woi_round_coord(p_lng), v_slots,
    case when v_kind = 'reward' then p_reward_coins end,
    case when v_kind = 'paid' then p_pay_amount end,
    case when v_kind = 'paid' then upper(coalesce(nullif(trim(p_pay_currency), ''), 'USD')) end,
    case when v_kind = 'paid' then nullif(trim(coalesce(p_pay_note, '')), '') end,
    v_deadline, v_status, v_flags)
  returning * into v_m;

  -- The whole bounty is set aside now, so doers know it's there.
  if v_kind = 'reward' then
    begin
      perform public.woi_transfer(public.woi_user_account(auth.uid()), public.woi_mission_account(v_m.id),
        p_reward_coins * v_slots, 'mission_bounty', 'Bounty for: ' || v_m.title, jsonb_build_object('mission_id', v_m.id));
    exception when sqlstate 'P0001' then
      if sqlerrm = 'insufficient coins' then
        raise exception 'you need % coins for this bounty (% each for % people)', p_reward_coins * v_slots, p_reward_coins, v_slots;
      end if;
      raise;
    end;
  end if;
  return v_m;
end $$;

create function public.update_mission(
  p_mission_id uuid, p_title text, p_description text, p_proof_hint text, p_place_name text, p_deadline timestamptz,
  p_pay_note text default null
) returns public.missions language plpgsql security definer set search_path = public as $$
declare
  v_old public.missions;
  v_m public.missions;
  v_flags text[];
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
begin
  select * into v_old from public.missions where id = p_mission_id for update;
  if v_old.id is null then raise exception 'mission not found'; end if;
  if not public.woi_can_manage_mission(p_mission_id, auth.uid()) then raise exception 'only the poster can edit this mission'; end if;
  if v_old.status not in ('open', 'full', 'review') then raise exception 'this mission is %', v_old.status; end if;
  if p_deadline is not null and (p_deadline < now() + interval '1 hour' or p_deadline > v_old.created_at + interval '180 days') then
    raise exception 'pick a deadline between an hour from now and 180 days after posting';
  end if;
  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_description, p_proof_hint, p_pay_note),
               case when v_old.kind = 'paid' then 'paid' else 'volunteer' end, v_old.pay_amount, 'project');
  update public.missions set
    title = trim(p_title), description = coalesce(trim(p_description), ''), proof_hint = coalesce(trim(p_proof_hint), ''),
    place_name = nullif(trim(coalesce(p_place_name, '')), ''), deadline = coalesce(p_deadline, deadline),
    pay_note = case when kind = 'paid' then nullif(trim(coalesce(p_pay_note, '')), '') end,
    scan_flags = v_flags,
    status = case when status in ('open', 'full') and cardinality(v_flags) > 0 and not v_mod then 'review' else status end,
    updated_at = now()
  where id = p_mission_id returning * into v_m;
  return v_m;
end $$;

create function public.cancel_mission(p_mission_id uuid, p_reason text default null)
returns public.missions language plpgsql security definer set search_path = public as $$
declare v_m public.missions;
begin
  select * into v_m from public.missions where id = p_mission_id for update;
  if v_m.id is null then raise exception 'mission not found'; end if;
  if not public.woi_can_manage_mission(p_mission_id, auth.uid()) then raise exception 'only the poster can cancel this mission'; end if;
  if v_m.status not in ('open', 'full', 'review') then raise exception 'this mission is already %', v_m.status; end if;
  update public.missions set status = 'cancelled', updated_at = now() where id = p_mission_id returning * into v_m;
  -- People still working on it are let go; proofs already sent still get a decision.
  update public.mission_claims set status = 'expired', updated_at = now()
  where mission_id = p_mission_id and status = 'claimed';
  insert into public.notifications (user_id, actor_id, type, message, link)
  select c.user_id, auth.uid(), 'mission_cancelled',
         'Cancelled: "' || v_m.title || '"' || coalesce('. ' || nullif(trim(p_reason), ''), ''), '/?mission=' || v_m.id
  from public.mission_claims c where c.mission_id = p_mission_id and c.status in ('expired', 'submitted') and c.user_id <> auth.uid();
  perform public.woi_mission_settle(p_mission_id);
  return v_m;
end $$;

-- --- Moderation ------------------------------------------------------------------------
create function public.review_mission(p_mission_id uuid, p_approve boolean, p_note text default null)
returns public.missions language plpgsql security definer set search_path = public as $$
declare v_m public.missions;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only moderators review missions'; end if;
  select * into v_m from public.missions where id = p_mission_id for update;
  if v_m.id is null then raise exception 'mission not found'; end if;
  if not p_approve and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'say why the mission is removed, so the poster can fix it';
  end if;
  update public.missions set
    status = case when p_approve then 'open' else 'removed' end,
    review_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
  where id = p_mission_id returning * into v_m;
  if p_approve then
    perform public.woi_mission_refresh_status(p_mission_id);
    select * into v_m from public.missions where id = p_mission_id;
  else
    update public.mission_claims set status = 'expired', updated_at = now()
    where mission_id = p_mission_id and status = 'claimed';
    perform public.woi_mission_settle(p_mission_id);
  end if;
  update public.reports set status = 'resolved', reviewed_by = auth.uid(), reviewed_at = now(),
    review_notes = case when p_approve then 'Mission approved' else 'Mission removed' end
  where target_type = 'mission' and target_id = p_mission_id::text and status = 'open';
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_m.creator_id, auth.uid(),
    case when p_approve then 'mission_approved' else 'mission_removed' end,
    case when p_approve then 'Your mission "' || v_m.title || '" is live.'
         else 'Your mission "' || v_m.title || '" was removed: ' || trim(p_note) end,
    '/?mission=' || v_m.id);
  return v_m;
end $$;

create function public.report_mission(p_mission_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_m public.missions; v_reporters integer;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to report'; end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'pick a reason'; end if;
  select * into v_m from public.missions where id = p_mission_id for update;
  if v_m.id is null then raise exception 'mission not found'; end if;
  if exists (select 1 from public.reports where reporter_id = auth.uid() and target_type = 'mission'
             and target_id = p_mission_id::text and status = 'open') then
    return; -- already reported
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason, details, status)
  values (auth.uid(), 'mission', p_mission_id::text, left(trim(p_reason), 200),
          nullif(left(trim(coalesce(p_details, '')), 2000), ''), 'open');
  -- Only accounts older than 3 days count toward the pause, so fresh sock
  -- puppets can't knock a mission off the map.
  select count(distinct r.reporter_id) into v_reporters from public.reports r
  join public.profiles p on p.id = r.reporter_id and p.created_at < now() - interval '3 days'
  where r.target_type = 'mission' and r.target_id = p_mission_id::text and r.status = 'open';
  if v_reporters >= 3 and v_m.status in ('open', 'full') then
    update public.missions set status = 'review', review_note = 'Paused after reports. A moderator will look at it.', updated_at = now()
    where id = p_mission_id;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_m.creator_id, null, 'mission_paused',
      'Your mission "' || v_m.title || '" is paused while a moderator looks at reports about it.', '/?mission=' || v_m.id);
  end if;
end $$;

-- --- Doing a mission ---------------------------------------------------------------------
create function public.claim_mission(p_mission_id uuid)
returns public.mission_claims language plpgsql security definer set search_path = public as $$
declare
  v_m public.missions;
  v_c public.mission_claims;
  v_age text;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to take a mission'; end if;
  select * into v_m from public.missions where id = p_mission_id for update;
  if v_m.id is null then raise exception 'mission not found'; end if;
  if v_m.status <> 'open' or v_m.deadline < now() then raise exception 'this mission isn''t taking people right now'; end if;
  if v_m.creator_id = auth.uid() then raise exception 'you posted this mission'; end if;
  if public.woi_is_blocked(v_m.creator_id, auth.uid()) or public.woi_is_blocked(auth.uid(), v_m.creator_id) then
    raise exception 'you can''t take this mission';
  end if;
  if not v_m.is_remote or v_m.kind = 'paid' then
    v_age := public.woi_age_band(auth.uid());
    if v_age is null then raise exception 'confirm your age to take in-person or paid missions'; end if;
    if v_age <> '18+' then raise exception 'in-person and paid missions are for adults (18+). Remote missions are open to you'; end if;
  end if;
  if (select count(*) from public.mission_claims where user_id = auth.uid() and status = 'claimed') >= 5 then
    raise exception 'you have 5 missions on the go. Finish or drop one first';
  end if;
  if (select count(*) from public.mission_claims where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'you can take up to 10 missions a day';
  end if;

  select * into v_c from public.mission_claims where mission_id = p_mission_id and user_id = auth.uid() for update;
  if v_c.id is not null and v_c.status in ('claimed', 'submitted', 'approved') then return v_c; end if;
  if v_c.id is not null and v_c.status = 'rejected' then raise exception 'the poster turned down your proof for this one'; end if;
  if public.woi_mission_taken(p_mission_id) >= v_m.slots then raise exception 'every spot is taken'; end if;

  insert into public.mission_claims (mission_id, user_id) values (p_mission_id, auth.uid())
  on conflict (mission_id, user_id) do update set status = 'claimed', proof_url = null, proof_note = null,
    submitted_at = null, decision_note = null, decided_by = null, decided_at = null, updated_at = now()
  returning * into v_c;
  perform public.woi_mission_refresh_status(p_mission_id);
  if v_m.idea_id is not null then
    perform public.woi_upsert_commitment(auth.uid(), 'idea', v_m.idea_id, 'contribute', v_m.title);
  end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_m.creator_id, auth.uid(), 'mission_claimed', 'took on "' || v_m.title || '"', '/?mission=' || v_m.id);
  return v_c;
end $$;

create function public.drop_mission(p_mission_id uuid)
returns public.mission_claims language plpgsql security definer set search_path = public as $$
declare v_c public.mission_claims;
begin
  update public.mission_claims set status = 'withdrawn', updated_at = now()
  where mission_id = p_mission_id and user_id = auth.uid() and status = 'claimed'
  returning * into v_c;
  if v_c.id is null then raise exception 'nothing to drop'; end if;
  perform public.woi_mission_refresh_status(p_mission_id);
  return v_c;
end $$;

create function public.submit_mission_proof(p_mission_id uuid, p_url text, p_note text)
returns public.mission_claims language plpgsql security definer set search_path = public as $$
declare
  v_m public.missions;
  v_c public.mission_claims;
  v_url text := nullif(trim(coalesce(p_url, '')), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  select * into v_m from public.missions where id = p_mission_id;
  if v_m.id is null then raise exception 'mission not found'; end if;
  if v_url is null and v_note is null then raise exception 'add a photo link or a note about what you did'; end if;
  if v_url is not null and v_url !~* '^https://' then raise exception 'links need to start with https://'; end if;
  if v_m.status in ('cancelled', 'removed') then raise exception 'this mission was %', v_m.status; end if;
  update public.mission_claims set status = 'submitted', proof_url = v_url, proof_note = left(v_note, 2000),
    submitted_at = now(), updated_at = now()
  where mission_id = p_mission_id and user_id = auth.uid() and status = 'claimed'
  returning * into v_c;
  if v_c.id is null then raise exception 'take the mission first'; end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_m.creator_id, auth.uid(), 'mission_proof', 'sent proof for "' || v_m.title || '"', '/?mission=' || v_m.id);
  return v_c;
end $$;

-- The poster (or the idea's team, or a moderator) decides on a proof:
-- approve, changes (send it back with a note) or reject.
create function public.review_mission_claim(p_claim_id uuid, p_decision text, p_note text default null)
returns public.mission_claims language plpgsql security definer set search_path = public as $$
declare
  v_c public.mission_claims;
  v_m public.missions;
  v_points integer := 0;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if p_decision not in ('approve', 'changes', 'reject') then raise exception 'unknown decision'; end if;
  select * into v_c from public.mission_claims where id = p_claim_id for update;
  if v_c.id is null then raise exception 'claim not found'; end if;
  select * into v_m from public.missions where id = v_c.mission_id for update;
  if not public.woi_can_manage_mission(v_m.id, auth.uid()) then raise exception 'only the poster can confirm this work'; end if;
  if v_c.user_id = auth.uid() then raise exception 'someone else confirms your own work'; end if;
  if v_c.status <> 'submitted' then raise exception 'there''s no proof waiting on this one'; end if;
  if p_decision in ('changes', 'reject') and v_note is null then raise exception 'say what''s missing, so they can fix it'; end if;

  if p_decision = 'approve' then
    update public.mission_claims set status = 'approved', decision_note = v_note, decided_by = auth.uid(), decided_at = now(), updated_at = now()
    where id = p_claim_id returning * into v_c;
    if v_m.kind = 'volunteer' then
      v_points := public.woi_award_impact(v_c.user_id, 'mission_done', public.woi_mission_points(v_m.effort), 'mission_claim', v_c.id,
        auth.uid(), v_m.idea_id, v_m.group_id, case when v_m.is_remote then null else v_m.city end, v_m.title);
    elsif v_m.kind = 'reward' then
      perform public.woi_transfer(public.woi_mission_account(v_m.id), public.woi_user_account(v_c.user_id), v_m.reward_coins,
        'mission_reward', 'Reward for: ' || v_m.title, jsonb_build_object('mission_id', v_m.id, 'claim_id', v_c.id));
    end if;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_c.user_id, auth.uid(), 'mission_approved_work',
      'Your proof for "' || v_m.title || '" was confirmed.' ||
      case when v_m.kind = 'volunteer' and v_points > 0 then ' +' || v_points || ' impact points.'
           when v_m.kind = 'reward' then ' +' || v_m.reward_coins || ' coins.'
           when v_m.kind = 'paid' then ' Settle the pay with the poster as agreed.' else '' end,
      '/?mission=' || v_m.id);
    -- Every slot done: the mission is complete.
    if (select count(*) from public.mission_claims where mission_id = v_m.id and status = 'approved') >= v_m.slots then
      update public.missions set status = 'done', updated_at = now() where id = v_m.id and status in ('open', 'full');
    end if;
  elsif p_decision = 'changes' then
    update public.mission_claims set status = 'claimed', decision_note = v_note, decided_by = auth.uid(), decided_at = now(), updated_at = now()
    where id = p_claim_id returning * into v_c;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_c.user_id, auth.uid(), 'mission_changes', 'The poster asked for a little more on "' || v_m.title || '": ' || v_note, '/?mission=' || v_m.id);
  else
    update public.mission_claims set status = 'rejected', decision_note = v_note, decided_by = auth.uid(), decided_at = now(), updated_at = now()
    where id = p_claim_id returning * into v_c;
    perform public.woi_mission_refresh_status(v_m.id);
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_c.user_id, auth.uid(), 'mission_rejected', 'Your proof for "' || v_m.title || '" wasn''t accepted: ' || v_note, '/?mission=' || v_m.id);
  end if;
  perform public.woi_mission_settle(v_m.id);
  return v_c;
end $$;

-- --- Upkeep ---------------------------------------------------------------------------------
-- Expire missions past their deadline, let go of claims with no proof, and
-- return unused bounty coins. Safe to run as often as you like.
create function public.woi_mission_housekeeping()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_expired integer;
  v_claims integer;
  v_refunded bigint := 0;
  r record;
begin
  with x as (
    update public.missions set status = 'expired', updated_at = now()
    where status in ('open', 'full', 'review') and deadline < now() returning id)
  select count(*) into v_expired from x;
  with x as (
    update public.mission_claims c set status = 'expired', updated_at = now()
    from public.missions m
    where m.id = c.mission_id and c.status = 'claimed' and m.status not in ('open', 'full', 'review')
    returning c.id)
  select count(*) into v_claims from x;
  for r in select m.id from public.missions m
           where m.kind = 'reward' and m.status not in ('open', 'full', 'review')
             and public.woi_mission_escrow(m.id) > 0 loop
    v_refunded := v_refunded + public.woi_mission_settle(r.id);
  end loop;
  return jsonb_build_object('missions_expired', v_expired, 'claims_released', v_claims, 'coins_refunded', v_refunded);
end $$;

create function public.run_mission_housekeeping()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return public.woi_mission_housekeeping();
end $$;

-- Hourly, where pg_cron is installed (Supabase: Database > Extensions > pg_cron).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-mission-housekeeping', '7 * * * *', 'select public.woi_mission_housekeeping()');
  end if;
end $$;

-- --- Event pins --------------------------------------------------------------------------
-- Organizers place their event on the globe (rounded to about 1 km).
create function public.set_event_location(p_event_id uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.volunteer_events where id = p_event_id
                 and (organizer_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()))) then
    raise exception 'only the organizer can place this event';
  end if;
  if (p_lat is null) <> (p_lng is null) then raise exception 'give both latitude and longitude'; end if;
  update public.volunteer_events set lat = public.woi_round_coord(p_lat), lng = public.woi_round_coord(p_lng), updated_at = now()
  where id = p_event_id and not is_online;
end $$;

-- Existing in-person events take their idea's spot when they're in the idea's city.
update public.volunteer_events e set lat = public.woi_round_coord(i.lat), lng = public.woi_round_coord(i.lng)
from public.ideas i
where i.id = e.idea_id and e.lat is null and not e.is_online and i.lat is not null
  and lower(split_part(e.city, ',', 1)) = lower(split_part(coalesce(i.city, ''), ',', 1));

-- --- Reading ------------------------------------------------------------------------------------
-- Scopes: open (what's on the map and list), mine (missions I post or help run),
-- doing (missions I took), review (moderators: held missions and proofs waiting
-- more than 7 days). Pass p_mission_id to read one mission you can see.
create function public.list_missions(
  p_scope text default 'open', p_kind text default null, p_category text default null,
  p_remote boolean default null, p_city text default null, p_query text default null,
  p_idea_id uuid default null, p_limit integer default 60, p_mission_id uuid default null
) returns table (
  id uuid, creator_id uuid, creator_name text, creator_avatar text, creator_trust integer, creator_verified boolean,
  idea_id uuid, idea_title text, group_id uuid, group_name text, event_id uuid, event_title text, event_starts_at timestamptz,
  title text, description text, kind text, category text, effort text, points integer, proof_hint text,
  is_remote boolean, city text, place_name text, lat double precision, lng double precision,
  slots integer, taken integer, done integer, reward_coins bigint, escrow bigint,
  pay_amount numeric, pay_currency text, pay_note text, deadline timestamptz, status text,
  scan_flags text[], review_note text, created_at timestamptz, is_seed boolean,
  my_claim_id uuid, my_status text, my_decision_note text, waiting_proofs integer, can_manage boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid, public.woi_is_admin_or_moderator(auth.uid()) as is_mod)
  select m.id, m.creator_id, p.display_name, p.avatar_url, public.woi_trust_score(m.creator_id), coalesce(p.is_verified, false),
         m.idea_id, i.title, m.group_id, g.name, m.event_id, e.title, e.starts_at,
         m.title, m.description, m.kind, m.category, m.effort,
         case when m.kind = 'volunteer' then public.woi_mission_points(m.effort) else 0 end,
         m.proof_hint, m.is_remote, m.city, m.place_name, m.lat, m.lng,
         m.slots, public.woi_mission_taken(m.id),
         (select count(*)::integer from public.mission_claims c where c.mission_id = m.id and c.status = 'approved'),
         m.reward_coins, case when m.kind = 'reward' then public.woi_mission_escrow(m.id) end,
         m.pay_amount, m.pay_currency, m.pay_note, m.deadline, m.status,
         case when me.is_mod or public.woi_can_manage_mission(m.id, me.uid) then m.scan_flags else '{}'::text[] end,
         case when me.is_mod or public.woi_can_manage_mission(m.id, me.uid) then m.review_note end,
         m.created_at, m.is_seed,
         mc.id, mc.status, mc.decision_note,
         case when me.is_mod or public.woi_can_manage_mission(m.id, me.uid) then
           (select count(*)::integer from public.mission_claims c where c.mission_id = m.id and c.status = 'submitted') else 0 end,
         me.is_mod or public.woi_can_manage_mission(m.id, me.uid)
  from public.missions m
  cross join me
  join public.profiles p on p.id = m.creator_id and not p.is_banned
  left join public.ideas i on i.id = m.idea_id
  left join public.groups g on g.id = m.group_id
  left join public.volunteer_events e on e.id = m.event_id
  left join public.mission_claims mc on mc.mission_id = m.id and mc.user_id = me.uid
  where (g.id is null or g.is_public or exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = me.uid))
    -- What the caller may see at all.
    and (m.status in ('open', 'full', 'done')
         or (m.status in ('expired', 'cancelled') and (p_scope in ('mine', 'doing') or p_mission_id is not null))
         or mc.id is not null
         or me.is_mod
         or public.woi_can_manage_mission(m.id, me.uid))
    and (p_mission_id is null or m.id = p_mission_id)
    and (p_mission_id is not null or case coalesce(p_scope, 'open')
          when 'open' then m.status in ('open', 'full') and m.deadline > now()
          when 'mine' then m.status <> 'removed' and (m.creator_id = me.uid
                           or exists (select 1 from public.ideas ii where ii.id = m.idea_id and ii.author_id = me.uid)
                           or exists (select 1 from public.commitments c where c.space_type = 'idea' and c.space_id = m.idea_id
                                      and c.user_id = me.uid and c.level = 'steward')
                           or exists (select 1 from public.group_members gm where gm.group_id = m.group_id
                                      and gm.user_id = me.uid and gm.role in ('leader', 'co_lead', 'moderator')))
          when 'doing' then mc.id is not null and mc.status <> 'withdrawn'
          when 'review' then me.is_mod and (m.status = 'review' or exists (
                 select 1 from public.mission_claims c where c.mission_id = m.id and c.status = 'submitted'
                   and c.submitted_at < now() - interval '7 days'))
          else false end)
    and (p_kind is null or m.kind = p_kind)
    and (p_category is null or m.category = p_category)
    and (p_remote is null or m.is_remote = p_remote)
    and (p_city is null or m.city ilike '%' || p_city || '%')
    and (p_query is null or m.title ilike '%' || p_query || '%' or m.description ilike '%' || p_query || '%'
         or i.title ilike '%' || p_query || '%')
    and (p_idea_id is null or m.idea_id = p_idea_id)
  order by (m.status in ('open', 'full')) desc, m.deadline asc
  limit least(greatest(coalesce(p_limit, 60), 1), 200);
$$;

-- People who took a mission and their proof, for the poster's team and moderators.
create function public.list_mission_claims(p_mission_id uuid)
returns table (id uuid, user_id uuid, display_name text, avatar_url text, trust integer, verified boolean,
               status text, proof_url text, proof_note text, submitted_at timestamptz, decision_note text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.user_id, p.display_name, p.avatar_url, public.woi_trust_score(c.user_id), coalesce(p.is_verified, false),
         c.status, c.proof_url, c.proof_note, c.submitted_at, c.decision_note, c.created_at
  from public.mission_claims c join public.profiles p on p.id = c.user_id
  where c.mission_id = p_mission_id and c.status <> 'withdrawn'
    and public.woi_can_manage_mission(p_mission_id, auth.uid())
  order by case c.status when 'submitted' then 0 when 'claimed' then 1 when 'approved' then 2 else 3 end, c.created_at;
$$;

-- Everything for the globe in one call: ideas with a place, upcoming in-person
-- events and open in-person missions. Coordinates for events and missions are
-- already rounded; ideas carry what their author chose to share.
create function public.globe_pins(p_types text[] default null, p_limit integer default 800)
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
  )
  select pin_type, id, title, subtitle, category, kind, lat, lng, city, starts_at, deadline, reward, spots_left, is_seed
  from pins
  order by sort_at desc
  limit least(greatest(coalesce(p_limit, 800), 1), 2000);
$$;

-- --- Security --------------------------------------------------------------------------------
alter table public.missions enable row level security;
alter table public.mission_claims enable row level security;
create policy missions_select on public.missions for select
  using (status in ('open', 'full', 'done') or creator_id = auth.uid()
         or public.woi_can_manage_mission(id, auth.uid()));
create policy mission_claims_select on public.mission_claims for select
  using (user_id = auth.uid() or public.woi_can_manage_mission(mission_id, auth.uid()));

revoke all on public.missions, public.mission_claims from anon, authenticated;
grant select on public.missions to anon, authenticated;
grant select on public.mission_claims to authenticated;
grant all on public.missions, public.mission_claims to service_role;

revoke execute on function
  public.woi_round_coord(double precision), public.woi_can_manage_mission(uuid, uuid), public.woi_mission_taken(uuid),
  public.woi_mission_points(text), public.woi_mission_account(uuid), public.woi_mission_escrow(uuid),
  public.woi_mission_settle(uuid), public.woi_mission_refresh_status(uuid), public.woi_mission_housekeeping(),
  public.create_mission(text, text, text, text, text, boolean, text, text, double precision, double precision, integer,
    timestamptz, text, bigint, numeric, text, text, uuid, uuid, uuid),
  public.update_mission(uuid, text, text, text, text, timestamptz, text),
  public.cancel_mission(uuid, text), public.review_mission(uuid, boolean, text), public.report_mission(uuid, text, text),
  public.claim_mission(uuid), public.drop_mission(uuid), public.submit_mission_proof(uuid, text, text),
  public.review_mission_claim(uuid, text, text), public.run_mission_housekeeping(),
  public.set_event_location(uuid, double precision, double precision),
  public.list_missions(text, text, text, boolean, text, text, uuid, integer, uuid), public.list_mission_claims(uuid),
  public.globe_pins(text[], integer)
  from public, anon, authenticated;

grant execute on function
  public.woi_round_coord(double precision), public.woi_can_manage_mission(uuid, uuid), public.woi_mission_taken(uuid),
  public.woi_mission_points(text),
  public.list_missions(text, text, text, boolean, text, text, uuid, integer, uuid),
  public.globe_pins(text[], integer)
  to anon, authenticated;
grant execute on function
  public.create_mission(text, text, text, text, text, boolean, text, text, double precision, double precision, integer,
    timestamptz, text, bigint, numeric, text, text, uuid, uuid, uuid),
  public.update_mission(uuid, text, text, text, text, timestamptz, text),
  public.cancel_mission(uuid, text), public.review_mission(uuid, boolean, text), public.report_mission(uuid, text, text),
  public.claim_mission(uuid), public.drop_mission(uuid), public.submit_mission_proof(uuid, text, text),
  public.review_mission_claim(uuid, text, text), public.run_mission_housekeeping(),
  public.set_event_location(uuid, double precision, double precision),
  public.list_mission_claims(uuid)
  to authenticated;
