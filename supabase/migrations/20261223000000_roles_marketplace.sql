-- =============================================================================
-- World of Ideas: roles marketplace (volunteer and paid roles, with checks)
-- =============================================================================
-- Ideas and clubs post open roles. People apply, the team shortlists, accepts
-- or declines, and marks the work complete. One Opportunities page lists every
-- open role.
--
-- Safety rules, enforced here rather than in the app:
--   * Only an idea's stewards (or a club's leaders) post roles for it.
--   * Paid roles show their pay, and need Builder Trust (300 points) or a
--     verified identity to post. A poster's first paid role waits for a
--     moderator. Money never moves through the site.
--   * Every post is scanned for scam signs (asking applicants for money,
--     gift cards or crypto, moving to WhatsApp or Telegram, asking for ID or
--     bank details, pay that is too good to be true). A flagged post waits for
--     a moderator. Three reports from different people pause an open role.
--   * Paid roles and in-person roles are for adults (18+). Remote volunteer
--     roles are open to everyone 13+.
--   * Finishing a volunteer role pays 50 impact points, confirmed by the team.
--     Paid roles pay in money, not points.
--   * Every write goes through the functions below.
-- =============================================================================

create table public.roles (
  id             uuid primary key default gen_random_uuid(),
  idea_id        uuid references public.ideas(id) on delete cascade,
  group_id       uuid references public.groups(id) on delete cascade,
  poster_id      uuid not null references public.profiles(id) on delete cascade,
  title          text not null check (length(title) between 3 and 120),
  description    text not null default '' check (length(description) <= 4000),
  kind           text not null default 'volunteer' check (kind in ('volunteer', 'paid')),
  skills         text[] not null default '{}' check (cardinality(skills) <= 8),
  hours_per_week numeric(4, 1) check (hours_per_week is null or hours_per_week between 0.5 and 60),
  duration       text not null default 'ongoing' check (duration in ('one_off', 'weeks', 'months', 'ongoing')),
  is_remote      boolean not null default true,
  city           text check (city is null or length(city) <= 80),
  openings       integer not null default 1 check (openings between 1 and 50),
  pay_min        numeric(12, 2) check (pay_min is null or pay_min > 0),
  pay_max        numeric(12, 2),
  pay_currency   text check (pay_currency is null or pay_currency ~ '^[A-Z]{3}$'),
  pay_period     text check (pay_period is null or pay_period in ('hour', 'day', 'week', 'month', 'year', 'project')),
  status         text not null default 'open' check (status in ('review', 'open', 'filled', 'closed', 'removed')),
  scan_flags     text[] not null default '{}',
  review_note    text check (review_note is null or length(review_note) <= 500),
  reviewed_by    uuid references public.profiles(id) on delete set null,
  reviewed_at    timestamptz,
  expires_at     timestamptz not null default now() + interval '60 days',
  is_seed        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (idea_id is not null or group_id is not null),
  check (is_remote or city is not null),
  check (kind = 'volunteer' or (pay_min is not null and pay_currency is not null and pay_period is not null)),
  check (kind = 'paid' or (pay_min is null and pay_max is null)),
  check (pay_max is null or pay_max >= pay_min)
);
create index idx_roles_open on public.roles (created_at desc) where status = 'open';
create index idx_roles_idea on public.roles (idea_id, created_at desc);
create index idx_roles_group on public.roles (group_id, created_at desc);
create index idx_roles_poster on public.roles (poster_id, created_at desc);

create table public.role_applications (
  id           uuid primary key default gen_random_uuid(),
  role_id      uuid not null references public.roles(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  message      text not null check (length(message) between 1 and 2000),
  status       text not null default 'applied'
               check (status in ('applied', 'shortlisted', 'accepted', 'declined', 'withdrawn', 'completed')),
  decided_by   uuid references public.profiles(id) on delete set null,
  decided_at   timestamptz,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (role_id, applicant_id)
);
create index idx_role_applications_applicant on public.role_applications (applicant_id, created_at desc);

-- --- Helpers ------------------------------------------------------------------------
-- Who runs a role: its poster, the idea's stewards or the club's leaders, and moderators.
create function public.woi_can_manage_role(p_role_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and exists (
    select 1 from public.roles r where r.id = p_role_id
      and (r.poster_id = p_user_id or public.woi_can_host(r.idea_id, r.group_id, p_user_id))
  );
$$;

-- Scam signs in a post. Each flag sends the post to a moderator; none blocks it outright,
-- because the same words can be innocent ("no application fee").
create function public.woi_role_scan(p_text text, p_kind text default 'volunteer', p_pay_min numeric default null, p_pay_period text default null)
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
  return f;
end $$;

create function public.woi_clean_skills(p_skills text[])
returns text[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct s order by s), '{}') from (
    select left(lower(trim(regexp_replace(x, '\s+', ' ', 'g'))), 40) s from unnest(coalesce(p_skills, '{}')) x
  ) q where length(s) >= 2;
$$;

-- --- Posting -------------------------------------------------------------------------
create function public.create_role(
  p_idea_id uuid, p_group_id uuid, p_title text, p_description text, p_kind text,
  p_skills text[], p_hours_per_week numeric, p_duration text, p_is_remote boolean, p_city text,
  p_openings integer, p_pay_min numeric default null, p_pay_max numeric default null,
  p_pay_currency text default null, p_pay_period text default null
) returns public.roles language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_role public.roles;
  v_kind text := coalesce(p_kind, 'volunteer');
  v_flags text[];
  v_mod boolean;
  v_status text := 'open';
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null or not public.woi_can_post() then raise exception 'sign in to post a role'; end if;
  if not public.woi_can_host(p_idea_id, p_group_id, auth.uid()) then
    raise exception 'only the stewards of an idea or the leaders of a club can post its roles';
  end if;
  v_mod := public.woi_is_admin_or_moderator(auth.uid());
  if (select count(*) from public.roles where poster_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'you can post up to 10 roles a day';
  end if;
  if v_kind = 'paid' then
    if not v_mod and not coalesce(v_me.is_verified, false) and public.woi_trust_score(auth.uid()) < 300 then
      raise exception 'posting a paid role needs Builder Trust (300 points) or a verified identity. You can post it as a volunteer role';
    end if;
    if p_pay_min is null or p_pay_period is null then raise exception 'paid roles show their pay: add an amount and how often it is paid'; end if;
  end if;
  if not coalesce(p_is_remote, true) and nullif(trim(coalesce(p_city, '')), '') is null then
    raise exception 'in-person roles need a city';
  end if;

  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_description), v_kind, p_pay_min, p_pay_period);
  if not v_mod and cardinality(v_flags) > 0 then
    v_status := 'review';
  elsif not v_mod and v_kind = 'paid' and not exists (
    select 1 from public.roles where poster_id = auth.uid() and kind = 'paid' and status in ('open', 'filled', 'closed')) then
    v_status := 'review'; -- a poster's first paid role
  end if;

  insert into public.roles (idea_id, group_id, poster_id, title, description, kind, skills, hours_per_week, duration,
    is_remote, city, openings, pay_min, pay_max, pay_currency, pay_period, status, scan_flags)
  values (p_idea_id, p_group_id, auth.uid(), trim(p_title), coalesce(trim(p_description), ''), v_kind,
    public.woi_clean_skills(p_skills), p_hours_per_week, coalesce(p_duration, 'ongoing'), coalesce(p_is_remote, true),
    case when coalesce(p_is_remote, true) then nullif(trim(coalesce(p_city, '')), '') else trim(p_city) end,
    coalesce(p_openings, 1),
    case when v_kind = 'paid' then p_pay_min end, case when v_kind = 'paid' then p_pay_max end,
    case when v_kind = 'paid' then upper(coalesce(nullif(trim(p_pay_currency), ''), 'USD')) end,
    case when v_kind = 'paid' then p_pay_period end,
    v_status, v_flags)
  returning * into v_role;
  return v_role;
end $$;

create function public.update_role(
  p_role_id uuid, p_title text, p_description text, p_skills text[], p_hours_per_week numeric, p_duration text,
  p_is_remote boolean, p_city text, p_openings integer, p_pay_min numeric default null, p_pay_max numeric default null,
  p_pay_currency text default null, p_pay_period text default null
) returns public.roles language plpgsql security definer set search_path = public as $$
declare
  v_old public.roles;
  v_role public.roles;
  v_flags text[];
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
begin
  select * into v_old from public.roles where id = p_role_id for update;
  if v_old.id is null then raise exception 'role not found'; end if;
  if not public.woi_can_manage_role(p_role_id, auth.uid()) then raise exception 'only the team can edit this role'; end if;
  if v_old.status = 'removed' then raise exception 'a moderator removed this role'; end if;
  if not coalesce(p_is_remote, true) and nullif(trim(coalesce(p_city, '')), '') is null then
    raise exception 'in-person roles need a city';
  end if;
  if v_old.kind = 'paid' and (p_pay_min is null or p_pay_period is null) then
    raise exception 'paid roles show their pay: add an amount and how often it is paid';
  end if;
  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_description), v_old.kind, p_pay_min, p_pay_period);

  update public.roles set
    title = trim(p_title), description = coalesce(trim(p_description), ''), skills = public.woi_clean_skills(p_skills),
    hours_per_week = p_hours_per_week, duration = coalesce(p_duration, duration), is_remote = coalesce(p_is_remote, true),
    city = case when coalesce(p_is_remote, true) then nullif(trim(coalesce(p_city, '')), '') else trim(p_city) end,
    openings = coalesce(p_openings, openings),
    pay_min = case when kind = 'paid' then p_pay_min end, pay_max = case when kind = 'paid' then p_pay_max end,
    pay_currency = case when kind = 'paid' then upper(coalesce(nullif(trim(p_pay_currency), ''), pay_currency, 'USD')) end,
    pay_period = case when kind = 'paid' then p_pay_period end,
    scan_flags = v_flags,
    -- New scam signs send an open role back to a moderator.
    status = case when status = 'open' and cardinality(v_flags) > 0 and not v_mod then 'review' else status end,
    expires_at = greatest(expires_at, now() + interval '60 days'),
    updated_at = now()
  where id = p_role_id returning * into v_role;
  return v_role;
end $$;

create function public.close_role(p_role_id uuid, p_status text default 'closed')
returns public.roles language plpgsql security definer set search_path = public as $$
declare v_role public.roles;
begin
  if p_status not in ('filled', 'closed', 'open') then raise exception 'unknown status'; end if;
  if not public.woi_can_manage_role(p_role_id, auth.uid()) then raise exception 'only the team can change this role'; end if;
  select * into v_role from public.roles where id = p_role_id for update;
  if v_role.status in ('review', 'removed') then raise exception 'this role is waiting for a moderator'; end if;
  update public.roles set status = p_status, updated_at = now(),
    expires_at = case when p_status = 'open' then greatest(expires_at, now() + interval '60 days') else expires_at end
  where id = p_role_id returning * into v_role;
  return v_role;
end $$;

-- --- Moderation ------------------------------------------------------------------------
create function public.review_role(p_role_id uuid, p_approve boolean, p_note text default null)
returns public.roles language plpgsql security definer set search_path = public as $$
declare v_role public.roles;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only moderators review roles'; end if;
  select * into v_role from public.roles where id = p_role_id for update;
  if v_role.id is null then raise exception 'role not found'; end if;
  if not p_approve and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'say why the role is removed, so the poster can fix it';
  end if;
  update public.roles set
    status = case when p_approve then 'open' else 'removed' end,
    review_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now(),
    expires_at = case when p_approve then greatest(expires_at, now() + interval '60 days') else expires_at end,
    updated_at = now()
  where id = p_role_id returning * into v_role;
  update public.reports set status = 'resolved', reviewed_by = auth.uid(), reviewed_at = now(),
    review_notes = case when p_approve then 'Role approved' else 'Role removed' end
  where target_type = 'role' and target_id = p_role_id::text and status = 'open';
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_role.poster_id, auth.uid(),
    case when p_approve then 'role_approved' else 'role_removed' end,
    case when p_approve then 'Your role "' || v_role.title || '" is live.'
         else 'Your role "' || v_role.title || '" was removed: ' || trim(p_note) end,
    '/?role=' || v_role.id);
  return v_role;
end $$;

create function public.report_role(p_role_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_role public.roles; v_reporters integer;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to report'; end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'pick a reason'; end if;
  select * into v_role from public.roles where id = p_role_id for update;
  if v_role.id is null then raise exception 'role not found'; end if;
  if exists (select 1 from public.reports where reporter_id = auth.uid() and target_type = 'role'
             and target_id = p_role_id::text and status = 'open') then
    return; -- already reported
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason, details, status)
  values (auth.uid(), 'role', p_role_id::text, left(trim(p_reason), 200), nullif(left(trim(coalesce(p_details, '')), 2000), ''), 'open');

  select count(distinct reporter_id) into v_reporters from public.reports
  where target_type = 'role' and target_id = p_role_id::text and status = 'open';
  if v_reporters >= 3 and v_role.status = 'open' then
    update public.roles set status = 'review', review_note = 'Paused after reports. A moderator will look at it.', updated_at = now()
    where id = p_role_id;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_role.poster_id, null, 'role_paused',
      'Your role "' || v_role.title || '" is paused while a moderator looks at reports about it.', '/?role=' || v_role.id);
  end if;
end $$;

-- --- Applying ----------------------------------------------------------------------------
create function public.apply_to_role(p_role_id uuid, p_message text)
returns public.role_applications language plpgsql security definer set search_path = public as $$
declare
  v_role public.roles;
  v_app public.role_applications;
  v_age text;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to apply'; end if;
  select * into v_role from public.roles where id = p_role_id;
  if v_role.id is null then raise exception 'role not found'; end if;
  if v_role.status <> 'open' or v_role.expires_at < now() then raise exception 'this role is not taking applications'; end if;
  if v_role.poster_id = auth.uid() then raise exception 'you posted this role'; end if;
  if public.woi_is_blocked(v_role.poster_id, auth.uid()) or public.woi_is_blocked(auth.uid(), v_role.poster_id) then
    raise exception 'you can''t apply to this role';
  end if;
  if v_role.kind = 'paid' or not v_role.is_remote then
    select age_band into v_age from public.profiles where id = auth.uid();
    if v_age is null then raise exception 'confirm your age to apply for paid or in-person roles'; end if;
    if v_age <> '18+' then raise exception 'paid and in-person roles are for adults (18+). Remote volunteer roles are open to you'; end if;
  end if;
  if nullif(trim(coalesce(p_message, '')), '') is null then
    raise exception 'say a little about why you''re a good fit';
  end if;
  if (select count(*) from public.role_applications where applicant_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'you can apply to up to 20 roles a day';
  end if;

  select * into v_app from public.role_applications where role_id = p_role_id and applicant_id = auth.uid() for update;
  if v_app.id is not null then
    if v_app.status <> 'withdrawn' then raise exception 'you already applied'; end if;
    update public.role_applications set status = 'applied', message = left(trim(p_message), 2000), updated_at = now(),
      decided_by = null, decided_at = null
    where id = v_app.id returning * into v_app;
  else
    insert into public.role_applications (role_id, applicant_id, message)
    values (p_role_id, auth.uid(), left(trim(p_message), 2000)) returning * into v_app;
  end if;

  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_role.poster_id, auth.uid(), 'role_application', 'applied for "' || v_role.title || '"', '/?role=' || v_role.id);
  return v_app;
end $$;

create function public.withdraw_application(p_role_id uuid)
returns public.role_applications language plpgsql security definer set search_path = public as $$
declare v_app public.role_applications;
begin
  update public.role_applications set status = 'withdrawn', updated_at = now()
  where role_id = p_role_id and applicant_id = auth.uid() and status in ('applied', 'shortlisted')
  returning * into v_app;
  if v_app.id is null then raise exception 'nothing to withdraw'; end if;
  return v_app;
end $$;

create function public.decide_application(p_application_id uuid, p_decision text)
returns public.role_applications language plpgsql security definer set search_path = public as $$
declare
  v_app public.role_applications;
  v_role public.roles;
  v_accepted integer;
begin
  if p_decision not in ('shortlisted', 'accepted', 'declined') then raise exception 'unknown decision'; end if;
  select * into v_app from public.role_applications where id = p_application_id for update;
  if v_app.id is null then raise exception 'application not found'; end if;
  select * into v_role from public.roles where id = v_app.role_id for update;
  if not public.woi_can_manage_role(v_role.id, auth.uid()) then raise exception 'only the team can decide'; end if;
  if v_app.applicant_id = auth.uid() then raise exception 'someone else on the team decides on your application'; end if;
  if v_app.status not in ('applied', 'shortlisted') then raise exception 'this application is already %', v_app.status; end if;

  update public.role_applications set status = p_decision, decided_by = auth.uid(), decided_at = now(), updated_at = now()
  where id = p_application_id returning * into v_app;

  if p_decision = 'accepted' then
    -- They join the team.
    if v_role.idea_id is not null then
      perform public.woi_upsert_commitment(v_app.applicant_id, 'idea', v_role.idea_id, 'crew', v_role.title);
    end if;
    if v_role.group_id is not null then
      insert into public.group_members (group_id, user_id, role, added_by)
      values (v_role.group_id, v_app.applicant_id, 'member', auth.uid()) on conflict do nothing;
    end if;
    select count(*) into v_accepted from public.role_applications where role_id = v_role.id and status in ('accepted', 'completed');
    if v_accepted >= v_role.openings and v_role.status = 'open' then
      update public.roles set status = 'filled', updated_at = now() where id = v_role.id;
      insert into public.notifications (user_id, actor_id, type, message, link)
      select a.applicant_id, auth.uid(), 'role_filled', 'The role "' || v_role.title || '" has been filled. Thanks for applying.', '/?role=' || v_role.id
      from public.role_applications a where a.role_id = v_role.id and a.status in ('applied', 'shortlisted');
    end if;
  end if;

  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_app.applicant_id, auth.uid(), 'role_' || p_decision,
    case p_decision
      when 'accepted' then 'You''re in: "' || v_role.title || '". Say hello to the team.'
      when 'shortlisted' then 'You''re on the shortlist for "' || v_role.title || '".'
      else 'Thanks for applying to "' || v_role.title || '". The team went with someone else this time.' end,
    '/?role=' || v_role.id);
  return v_app;
end $$;

-- The team confirms the work was done. Volunteer roles pay 50 impact points.
create function public.complete_role_work(p_application_id uuid)
returns public.role_applications language plpgsql security definer set search_path = public as $$
declare
  v_app public.role_applications;
  v_role public.roles;
begin
  select * into v_app from public.role_applications where id = p_application_id for update;
  if v_app.id is null then raise exception 'application not found'; end if;
  select * into v_role from public.roles where id = v_app.role_id;
  if not public.woi_can_manage_role(v_role.id, auth.uid()) then raise exception 'only the team can confirm the work'; end if;
  if v_app.applicant_id = auth.uid() then raise exception 'someone else on the team confirms your work'; end if;
  if v_app.status <> 'accepted' then raise exception 'only accepted people can be marked done'; end if;

  update public.role_applications set status = 'completed', completed_at = now(), updated_at = now()
  where id = p_application_id returning * into v_app;
  if v_role.kind = 'volunteer' then
    perform public.woi_award_impact(v_app.applicant_id, 'role_completed', 50, 'role_application', v_app.id,
      auth.uid(), v_role.idea_id, v_role.group_id, case when v_role.is_remote then null else v_role.city end, v_role.title);
  end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_app.applicant_id, auth.uid(), 'role_completed',
    'The team confirmed your work as "' || v_role.title || '".' || case when v_role.kind = 'volunteer' then ' +50 impact points.' else '' end,
    '/?role=' || v_role.id);
  return v_app;
end $$;

-- --- Reading -------------------------------------------------------------------------------
-- Scopes: open (the marketplace), mine (roles I post or help run), applied (roles I applied
-- to), review (the moderators' queue). Pass p_role_id to read one role you can see.
create function public.list_roles(
  p_scope text default 'open', p_kind text default null, p_skill text default null, p_category text default null,
  p_remote boolean default null, p_city text default null, p_query text default null,
  p_idea_id uuid default null, p_group_id uuid default null, p_limit integer default 50, p_role_id uuid default null
) returns table (
  id uuid, idea_id uuid, idea_title text, category text, group_id uuid, group_name text,
  poster_id uuid, poster_name text, poster_avatar text, poster_trust integer, poster_verified boolean,
  title text, description text, kind text, skills text[], hours_per_week numeric, duration text,
  is_remote boolean, city text, openings integer, pay_min numeric, pay_max numeric, pay_currency text, pay_period text,
  status text, scan_flags text[], review_note text, expires_at timestamptz, created_at timestamptz,
  applicants integer, accepted integer, my_status text, can_manage boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid, public.woi_is_admin_or_moderator(auth.uid()) as is_mod)
  select r.id, r.idea_id, i.title, i.category, r.group_id, g.name,
         r.poster_id, p.display_name, p.avatar_url, public.woi_trust_score(r.poster_id), coalesce(p.is_verified, false),
         r.title, r.description, r.kind, r.skills, r.hours_per_week, r.duration,
         r.is_remote, r.city, r.openings, r.pay_min, r.pay_max, r.pay_currency, r.pay_period,
         r.status,
         case when me.is_mod or public.woi_can_manage_role(r.id, me.uid) then r.scan_flags else '{}'::text[] end,
         case when me.is_mod or public.woi_can_manage_role(r.id, me.uid) then r.review_note end,
         r.expires_at, r.created_at,
         (select count(*)::integer from public.role_applications a where a.role_id = r.id and a.status not in ('withdrawn')),
         (select count(*)::integer from public.role_applications a where a.role_id = r.id and a.status in ('accepted', 'completed')),
         (select a.status from public.role_applications a where a.role_id = r.id and a.applicant_id = me.uid),
         me.is_mod or public.woi_can_manage_role(r.id, me.uid)
  from public.roles r
  cross join me
  join public.profiles p on p.id = r.poster_id and not p.is_banned
  left join public.ideas i on i.id = r.idea_id
  left join public.groups g on g.id = r.group_id
  where (g.id is null or g.is_public or exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = me.uid))
    -- What the caller may see at all.
    and ((r.status = 'open' and r.expires_at > now())
         or (r.status in ('filled', 'closed') and (p_scope in ('mine', 'applied') or p_role_id is not null))
         or me.is_mod
         or public.woi_can_manage_role(r.id, me.uid))
    and (p_role_id is null or r.id = p_role_id)
    and (p_role_id is not null or case coalesce(p_scope, 'open')
          when 'open' then r.status = 'open' and r.expires_at > now()
          when 'mine' then public.woi_can_manage_role(r.id, me.uid) and r.status <> 'removed'
          when 'applied' then exists (select 1 from public.role_applications a where a.role_id = r.id and a.applicant_id = me.uid)
          when 'review' then me.is_mod and r.status = 'review'
          else false end)
    and (p_kind is null or r.kind = p_kind)
    and (p_skill is null or exists (select 1 from unnest(r.skills) s where s ilike '%' || p_skill || '%')
         or r.title ilike '%' || p_skill || '%')
    and (p_category is null or i.category = p_category)
    and (p_remote is null or r.is_remote = p_remote)
    and (p_city is null or r.city ilike '%' || p_city || '%')
    and (p_query is null or r.title ilike '%' || p_query || '%' or r.description ilike '%' || p_query || '%'
         or i.title ilike '%' || p_query || '%')
    and (p_idea_id is null or r.idea_id = p_idea_id)
    and (p_group_id is null or r.group_id = p_group_id)
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

-- Applicants, for the team and moderators, with their Trust and the skills teammates vouched for.
create function public.list_role_applications(p_role_id uuid)
returns table (id uuid, applicant_id uuid, display_name text, avatar_url text, trust integer, verified boolean,
               vouched_skills text[], message text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.applicant_id, p.display_name, p.avatar_url, public.woi_trust_score(a.applicant_id), coalesce(p.is_verified, false),
         array(select v.skill from public.skill_vouches v where v.user_id = a.applicant_id
               group by v.skill order by count(*) desc, v.skill limit 5),
         a.message, a.status, a.created_at
  from public.role_applications a join public.profiles p on p.id = a.applicant_id
  where a.role_id = p_role_id and a.status <> 'withdrawn'
    and (public.woi_can_manage_role(p_role_id, auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()))
  order by case a.status when 'shortlisted' then 0 when 'applied' then 1 when 'accepted' then 2 when 'completed' then 3 else 4 end,
           a.created_at;
$$;

-- --- Security --------------------------------------------------------------------------------
alter table public.roles enable row level security;
alter table public.role_applications enable row level security;
create policy roles_select on public.roles for select
  using ((status = 'open' and expires_at > now()) or poster_id = auth.uid()
         or public.woi_can_manage_role(id, auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()));
create policy role_applications_select on public.role_applications for select
  using (applicant_id = auth.uid() or public.woi_can_manage_role(role_id, auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()));

revoke all on public.roles, public.role_applications from anon, authenticated;
grant select on public.roles to anon, authenticated;
grant select on public.role_applications to authenticated;
grant all on public.roles, public.role_applications to service_role;

revoke execute on function
  public.woi_can_manage_role(uuid, uuid), public.woi_role_scan(text, text, numeric, text), public.woi_clean_skills(text[]),
  public.create_role(uuid, uuid, text, text, text, text[], numeric, text, boolean, text, integer, numeric, numeric, text, text),
  public.update_role(uuid, text, text, text[], numeric, text, boolean, text, integer, numeric, numeric, text, text),
  public.close_role(uuid, text), public.review_role(uuid, boolean, text), public.report_role(uuid, text, text),
  public.apply_to_role(uuid, text), public.withdraw_application(uuid), public.decide_application(uuid, text),
  public.complete_role_work(uuid),
  public.list_roles(text, text, text, text, boolean, text, text, uuid, uuid, integer, uuid), public.list_role_applications(uuid)
  from public, anon, authenticated;

grant execute on function
  public.woi_can_manage_role(uuid, uuid), public.woi_role_scan(text, text, numeric, text),
  public.list_roles(text, text, text, text, boolean, text, text, uuid, uuid, integer, uuid)
  to anon, authenticated;
grant execute on function
  public.create_role(uuid, uuid, text, text, text, text[], numeric, text, boolean, text, integer, numeric, numeric, text, text),
  public.update_role(uuid, text, text, text[], numeric, text, boolean, text, integer, numeric, numeric, text, text),
  public.close_role(uuid, text), public.review_role(uuid, boolean, text), public.report_role(uuid, text, text),
  public.apply_to_role(uuid, text), public.withdraw_application(uuid), public.decide_application(uuid, text),
  public.complete_role_work(uuid), public.list_role_applications(uuid)
  to authenticated;
