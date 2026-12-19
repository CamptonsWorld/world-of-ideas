-- World of Ideas, Phase 1: plans, tasks, proof of done, and one way to join.
--
-- Runs after 20261219000000_initial_schema.sql and only adds to it.
--
--   * plans / plan_milestones / plan_tasks: an idea's goal, checkpoints and
--     claimable work. Stewards edit them directly (row-level security); task
--     and milestone status only change through the functions below.
--   * proofs: evidence that a task or milestone is done. Someone other than
--     the person who did the work has to confirm it.
--   * commitments: one record for "I'm in" on an idea or a club, at one of
--     five levels (watch, support, contribute, crew, steward). Saved ideas,
--     role applications and club memberships are mirrored into it, so the
--     older features keep working and show up here too.
--   * ideas.stage: spark, shaped, planned, active, proven or paused, worked
--     out from the plan, never set from the browser.
--   * profiles.age_band: self-declared at sign-up (13-17 or 18+). Under-18s
--     cannot claim in-person tasks. Birth dates are never stored.
--   * New idea locations are rounded to about 1 km.

-- =============================================================================
-- 1. Ideas: stage, and rounded locations
-- =============================================================================
alter table public.ideas add column stage text not null default 'spark'
  check (stage in ('spark', 'shaped', 'planned', 'active', 'proven', 'paused'));
create index idx_ideas_stage on public.ideas (stage);

create function public.woi_protect_idea_stage()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.stage := 'spark';
    else
      new.stage := old.stage;
    end if;
    -- About 1 km: enough for the map, not enough to find a front door.
    if new.lat is not null then new.lat := round(new.lat::numeric, 2)::double precision; end if;
    if new.lng is not null then new.lng := round(new.lng::numeric, 2)::double precision; end if;
  end if;
  return new;
end $$;

create trigger trg_ideas_protect_stage
before insert or update on public.ideas
for each row execute function public.woi_protect_idea_stage();

-- =============================================================================
-- 2. Profiles: self-declared age band
-- =============================================================================
alter table public.profiles add column age_band text check (age_band in ('13-17', '18+'));
alter table public.profiles add column age_confirmed_at timestamptz;

create function public.woi_protect_profile_age()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.age_band := null; new.age_confirmed_at := null;
    else
      new.age_band := old.age_band; new.age_confirmed_at := old.age_confirmed_at;
    end if;
  end if;
  return new;
end $$;

create trigger trg_profiles_protect_age
before insert or update on public.profiles
for each row execute function public.woi_protect_profile_age();

-- The sign-up form sends age_band in the user metadata. Runs after the
-- initial schema's on_auth_user_created trigger (triggers fire by name).
create function public.woi_profile_age_from_signup()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_band text := new.raw_user_meta_data ->> 'age_band';
begin
  if v_band in ('13-17', '18+') then
    update public.profiles set age_band = v_band, age_confirmed_at = now()
    where id = new.id and age_band is null;
  end if;
  return new;
end $$;

create trigger on_auth_user_created_age
after insert on auth.users
for each row execute function public.woi_profile_age_from_signup();

-- For accounts made before the age question existed. Only the band is kept.
create function public.confirm_age(p_birth_date date)
returns text language plpgsql security definer set search_path = public as $$
declare v_age integer; v_band text;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_birth_date is null or p_birth_date > current_date then raise exception 'invalid birth date'; end if;
  v_age := extract(year from age(current_date, p_birth_date))::integer;
  if v_age < 13 then raise exception 'You must be at least 13 to use World of Ideas'; end if;
  v_band := case when v_age < 18 then '13-17' else '18+' end;
  update public.profiles set age_band = v_band, age_confirmed_at = now()
  where id = auth.uid() and age_band is null;
  return (select age_band from public.profiles where id = auth.uid());
end $$;

-- =============================================================================
-- 3. Commitments: one way to join an idea or a club
-- =============================================================================
create table public.commitments (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  space_type      text not null check (space_type in ('idea', 'group')),
  space_id        uuid not null,
  level           text not null default 'watch'
                  check (level in ('watch', 'support', 'contribute', 'crew', 'steward')),
  -- A request to move up that a steward has to accept (only 'crew' today).
  requested_level text check (requested_level in ('crew')),
  role            text not null default '',
  skills          text[] not null default '{}',
  hours_per_week  integer check (hours_per_week between 0 and 80),
  message         text not null default '',
  is_seed         boolean not null default false,
  last_active_at  timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, space_type, space_id)
);
create index idx_commitments_space on public.commitments (space_type, space_id, level);
create index idx_commitments_user on public.commitments (user_id, updated_at desc);

create function public.woi_level_rank(p_level text)
returns integer language sql immutable as $$
  select case p_level when 'watch' then 1 when 'support' then 2 when 'contribute' then 3
                      when 'crew' then 4 when 'steward' then 5 else 0 end;
$$;

-- Steward-level rights on an idea: its author, a steward, or site staff.
create function public.woi_can_edit_plan(p_idea_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    exists (select 1 from public.ideas i where i.id = p_idea_id and i.author_id = p_user_id)
    or exists (select 1 from public.commitments c
               where c.space_type = 'idea' and c.space_id = p_idea_id and c.user_id = p_user_id and c.level = 'steward')
    or public.woi_is_admin_or_moderator(p_user_id)
  );
$$;

-- Crew-level rights: can confirm other people's work.
create function public.woi_is_crew(p_idea_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    public.woi_can_edit_plan(p_idea_id, p_user_id)
    or exists (select 1 from public.commitments c
               where c.space_type = 'idea' and c.space_id = p_idea_id and c.user_id = p_user_id
                 and c.level in ('crew', 'steward'))
  );
$$;

-- Internal: raise someone to at least p_level, never lower them.
create function public.woi_upsert_commitment(p_user_id uuid, p_space_type text, p_space_id uuid, p_level text, p_role text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user_id is null then return; end if;
  insert into public.commitments (user_id, space_type, space_id, level, role)
  values (p_user_id, p_space_type, p_space_id, p_level, coalesce(p_role, ''))
  on conflict (user_id, space_type, space_id) do update set
    level = case when public.woi_level_rank(excluded.level) > public.woi_level_rank(public.commitments.level)
                 then excluded.level else public.commitments.level end,
    requested_level = case when public.woi_level_rank(excluded.level) >= public.woi_level_rank(public.commitments.requested_level)
                           then null else public.commitments.requested_level end,
    role = case when coalesce(p_role, '') <> '' then p_role else public.commitments.role end,
    last_active_at = now(),
    updated_at = now();
end $$;

-- Notify everyone with steward rights on an idea (author included).
create function public.woi_notify_stewards(p_idea_id uuid, p_type text, p_message text, p_skip uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, actor_id, type, message, link)
  select distinct s.uid, auth.uid(), p_type, p_message, '/?idea=' || p_idea_id::text
  from (
    select i.author_id uid from public.ideas i where i.id = p_idea_id
    union
    select c.user_id from public.commitments c
    where c.space_type = 'idea' and c.space_id = p_idea_id and c.level = 'steward'
  ) s
  where s.uid is not null and s.uid is distinct from p_skip;
end $$;

-- --- Mirrors from the older join features ---------------------------------

create function public.woi_commitments_from_idea()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.woi_upsert_commitment(new.author_id, 'idea', new.id, 'steward', 'Founder');
    update public.commitments set is_seed = new.is_seed
    where space_type = 'idea' and space_id = new.id and user_id = new.author_id;
  elsif tg_op = 'DELETE' then
    delete from public.commitments where space_type = 'idea' and space_id = old.id;
  end if;
  return null;
end $$;

create trigger trg_ideas_commitments
after insert or delete on public.ideas
for each row execute function public.woi_commitments_from_idea();

create function public.woi_commitments_from_group()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.commitments where space_type = 'group' and space_id = old.id;
  return null;
end $$;

create trigger trg_groups_commitments
after delete on public.groups
for each row execute function public.woi_commitments_from_group();

create function public.woi_commitments_from_group_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.commitments
    where space_type = 'group' and space_id = old.group_id and user_id = old.user_id;
    return null;
  end if;
  perform public.woi_upsert_commitment(
    new.user_id, 'group', new.group_id,
    case when new.role in ('leader', 'admin', 'moderator', 'co-leader') then 'steward' else 'crew' end,
    null);
  return null;
end $$;

create trigger trg_group_members_commitments
after insert or update or delete on public.group_members
for each row execute function public.woi_commitments_from_group_member();

create function public.woi_commitments_from_saved_idea()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.woi_upsert_commitment(new.user_id, 'idea', new.idea_id, 'watch', null);
  else
    delete from public.commitments
    where space_type = 'idea' and space_id = old.idea_id and user_id = old.user_id
      and level = 'watch' and requested_level is null;
  end if;
  return null;
end $$;

create trigger trg_saved_ideas_commitments
after insert or delete on public.saved_ideas
for each row execute function public.woi_commitments_from_saved_idea();

-- A role application is a request to join the crew.
create function public.woi_commitments_from_application()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.applicant_id is null then return null; end if;
  if new.status in ('accepted', 'approved') then
    perform public.woi_upsert_commitment(new.applicant_id, 'idea', new.idea_id, 'crew', new.role_name);
  elsif new.status = 'rejected' then
    update public.commitments set requested_level = null, updated_at = now()
    where space_type = 'idea' and space_id = new.idea_id and user_id = new.applicant_id;
  elsif tg_op = 'INSERT' then
    insert into public.commitments (user_id, space_type, space_id, level, requested_level, role, message)
    values (new.applicant_id, 'idea', new.idea_id, 'watch', 'crew', coalesce(new.role_name, ''), coalesce(new.message, ''))
    on conflict (user_id, space_type, space_id) do update set
      requested_level = case when public.woi_level_rank(public.commitments.level) < 4 then 'crew' else null end,
      role = coalesce(nullif(excluded.role, ''), public.commitments.role),
      message = coalesce(nullif(excluded.message, ''), public.commitments.message),
      updated_at = now();
  end if;
  return null;
end $$;

create trigger trg_applications_commitments
after insert or update of status on public.applications
for each row execute function public.woi_commitments_from_application();

-- --- What people call ---------------------------------------------------------

-- Join, step up or step down. Watch, support and contribute are instant.
-- Crew on an idea is a request a steward accepts (it also files a role
-- application, so the existing Applications tab shows it). Crew on a public
-- club joins it straight away. Steward is only given by another steward.
create function public.set_commitment(
  p_space_type text, p_space_id uuid, p_level text,
  p_role text default '', p_skills text[] default '{}', p_hours integer default null, p_message text default ''
) returns public.commitments language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row public.commitments;
  v_current text;
  v_public boolean;
begin
  if not public.woi_can_post() then raise exception 'sign in first'; end if;
  if p_space_type not in ('idea', 'group') then raise exception 'unknown space type'; end if;
  if public.woi_level_rank(p_level) = 0 then raise exception 'unknown level'; end if;
  if p_space_type = 'idea' and not exists (select 1 from public.ideas where id = p_space_id) then
    raise exception 'idea not found';
  end if;
  if p_space_type = 'group' then
    select is_public into v_public from public.groups where id = p_space_id;
    if not found then raise exception 'club not found'; end if;
  end if;

  select level into v_current from public.commitments
  where user_id = v_uid and space_type = p_space_type and space_id = p_space_id;

  if p_level = 'steward' and coalesce(v_current, '') <> 'steward' then
    raise exception 'Stewards are invited by an existing steward';
  end if;
  if p_space_type = 'idea' and exists (select 1 from public.ideas where id = p_space_id and author_id = v_uid)
     and p_level <> 'steward' then
    raise exception 'The founder of an idea is always its steward';
  end if;

  if p_space_type = 'group' and v_current = 'steward' and p_level <> 'steward' then
    raise exception 'club leaders change their role inside the club';
  end if;
  -- Stepping down from a club's crew also leaves the club (this removes the
  -- mirrored commitment, which is written again below at the new level).
  if p_space_type = 'group' and public.woi_level_rank(p_level) < 4 and v_current = 'crew' then
    delete from public.group_members where group_id = p_space_id and user_id = v_uid and role = 'member';
    v_current := null;
  end if;

  if p_level = 'crew' and public.woi_level_rank(v_current) < 4 then
    if p_space_type = 'group' and v_public then
      insert into public.group_members (group_id, user_id, role) values (p_space_id, v_uid, 'member')
      on conflict do nothing;
      v_current := 'crew';
    else
      insert into public.commitments (user_id, space_type, space_id, level, requested_level)
      values (v_uid, p_space_type, p_space_id, 'watch', 'crew')
      on conflict (user_id, space_type, space_id) do update set requested_level = 'crew', updated_at = now();
      if p_space_type = 'idea' then
        insert into public.applications (idea_id, applicant_id, role_name, message, status)
        values (p_space_id, v_uid, coalesce(nullif(p_role, ''), 'Crew member'), coalesce(p_message, ''), 'pending');
        perform public.woi_notify_stewards(p_space_id, 'crew_request',
          coalesce((select display_name from public.profiles where id = v_uid), 'Someone')
          || ' asked to join the crew of "' || (select title from public.ideas where id = p_space_id) || '"', v_uid);
      end if;
    end if;
  end if;

  insert into public.commitments (user_id, space_type, space_id, level, role, skills, hours_per_week, message)
  values (v_uid, p_space_type, p_space_id,
          case when p_level = 'crew' and coalesce(v_current, '') <> 'crew' and coalesce(v_current, '') <> 'steward'
               then coalesce(v_current, 'watch') else p_level end,
          coalesce(p_role, ''), coalesce(p_skills, '{}'), p_hours, coalesce(p_message, ''))
  on conflict (user_id, space_type, space_id) do update set
    level = excluded.level,
    requested_level = case when public.woi_level_rank(excluded.level) >= 4 then null
                           else public.commitments.requested_level end,
    role = coalesce(nullif(excluded.role, ''), public.commitments.role),
    skills = case when cardinality(excluded.skills) > 0 then excluded.skills else public.commitments.skills end,
    hours_per_week = coalesce(excluded.hours_per_week, public.commitments.hours_per_week),
    message = coalesce(nullif(excluded.message, ''), public.commitments.message),
    last_active_at = now(),
    updated_at = now()
  returning * into v_row;
  return v_row;
end $$;

create function public.leave_space(p_space_type text, p_space_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_space_type = 'idea' and exists (select 1 from public.ideas where id = p_space_id and author_id = auth.uid()) then
    raise exception 'The founder of an idea is always its steward';
  end if;
  if p_space_type = 'group' then
    if exists (select 1 from public.groups where id = p_space_id and leader_id = auth.uid()) then
      raise exception 'A club leader cannot leave their own club';
    end if;
    delete from public.group_members where group_id = p_space_id and user_id = auth.uid();
  end if;
  update public.plan_tasks set status = 'open', claimed_by = null, claimed_at = null
  where p_space_type = 'idea' and idea_id = p_space_id and claimed_by = auth.uid() and status in ('claimed', 'review');
  delete from public.commitments where user_id = auth.uid() and space_type = p_space_type and space_id = p_space_id;
end $$;

-- A steward accepts or turns down a crew request.
create function public.review_commitment(p_commitment_id uuid, p_approve boolean)
returns public.commitments language plpgsql security definer set search_path = public as $$
declare v_row public.commitments;
begin
  select * into v_row from public.commitments where id = p_commitment_id;
  if not found or v_row.requested_level is null then raise exception 'no pending request'; end if;
  if v_row.space_type = 'idea' and not public.woi_can_edit_plan(v_row.space_id, auth.uid()) then
    raise exception 'only a steward can review requests';
  end if;
  if v_row.space_type = 'group' and not public.can_moderate_group(v_row.space_id, auth.uid()) then
    raise exception 'only a club leader can review requests';
  end if;

  if p_approve then
    if v_row.space_type = 'group' then
      insert into public.group_members (group_id, user_id, role) values (v_row.space_id, v_row.user_id, 'member')
      on conflict do nothing;
    end if;
    update public.commitments set level = requested_level, requested_level = null, updated_at = now()
    where id = p_commitment_id;
  else
    update public.commitments set requested_level = null, updated_at = now() where id = p_commitment_id;
  end if;
  if v_row.space_type = 'idea' then
    update public.applications set status = case when p_approve then 'accepted' else 'rejected' end
    where idea_id = v_row.space_id and applicant_id = v_row.user_id and status = 'pending';
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_row.user_id, auth.uid(), 'crew_review',
            case when p_approve then 'You are on the crew of "' else 'Your crew request was not accepted for "' end
            || (select title from public.ideas where id = v_row.space_id) || '"',
            '/?idea=' || v_row.space_id::text);
  end if;
  select * into v_row from public.commitments where id = p_commitment_id;
  return v_row;
end $$;

-- A steward moves someone between contribute, crew and steward.
create function public.set_member_level(p_commitment_id uuid, p_level text)
returns public.commitments language plpgsql security definer set search_path = public as $$
declare v_row public.commitments;
begin
  select * into v_row from public.commitments where id = p_commitment_id;
  if not found then raise exception 'not found'; end if;
  if v_row.space_type <> 'idea' then raise exception 'club roles are managed in the club'; end if;
  if not public.woi_can_edit_plan(v_row.space_id, auth.uid()) then raise exception 'only a steward can change levels'; end if;
  if p_level not in ('contribute', 'crew', 'steward') then raise exception 'unknown level'; end if;
  if exists (select 1 from public.ideas where id = v_row.space_id and author_id = v_row.user_id) then
    raise exception 'The founder of an idea is always its steward';
  end if;
  update public.commitments set level = p_level, requested_level = null, updated_at = now()
  where id = p_commitment_id returning * into v_row;
  return v_row;
end $$;

-- =============================================================================
-- 4. Plans, milestones and tasks
-- =============================================================================
create table public.plans (
  idea_id         uuid primary key references public.ideas(id) on delete cascade,
  goal            text not null default '',
  target_date     date,
  success_measure text not null default '',
  template        text,
  paused          boolean not null default false,
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  is_seed         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.plan_milestones (
  id           uuid primary key default gen_random_uuid(),
  idea_id      uuid not null references public.ideas(id) on delete cascade,
  title        text not null check (length(title) between 1 and 200),
  done_when    text not null default '',
  position     integer not null default 0,
  due_date     date,
  status       text not null default 'open' check (status in ('open', 'done')),
  completed_at timestamptz,
  created_by   uuid default auth.uid() references public.profiles(id) on delete set null,
  is_seed      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index idx_plan_milestones_idea on public.plan_milestones (idea_id, position);

create table public.plan_tasks (
  id           uuid primary key default gen_random_uuid(),
  idea_id      uuid not null references public.ideas(id) on delete cascade,
  milestone_id uuid references public.plan_milestones(id) on delete set null,
  title        text not null check (length(title) between 1 and 200),
  details      text not null default '',
  size         text not null default 'hour' check (size in ('hour', 'day', 'week')),
  skills       text[] not null default '{}',
  is_remote    boolean not null default true,
  city         text,
  position     integer not null default 0,
  status       text not null default 'open' check (status in ('open', 'claimed', 'review', 'done')),
  claimed_by   uuid references public.profiles(id) on delete set null,
  claimed_at   timestamptz,
  done_at      timestamptz,
  created_by   uuid default auth.uid() references public.profiles(id) on delete set null,
  is_seed      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index idx_plan_tasks_idea on public.plan_tasks (idea_id, position);
create index idx_plan_tasks_open on public.plan_tasks (created_at desc) where status = 'open';
create index idx_plan_tasks_claimed_by on public.plan_tasks (claimed_by);

create table public.proofs (
  id           uuid primary key default gen_random_uuid(),
  idea_id      uuid not null references public.ideas(id) on delete cascade,
  task_id      uuid references public.plan_tasks(id) on delete cascade,
  milestone_id uuid references public.plan_milestones(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id) on delete cascade,
  kind         text not null default 'note' check (kind in ('photo', 'link', 'document', 'note')),
  url          text check (url is null or url ~* '^https://'),
  note         text not null default '',
  status       text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  review_note  text,
  created_at   timestamptz not null default now(),
  check ((task_id is null) <> (milestone_id is null))
);
create index idx_proofs_idea on public.proofs (idea_id, created_at desc);
create index idx_proofs_task on public.proofs (task_id);
create index idx_proofs_milestone on public.proofs (milestone_id);

-- Browser writes can edit words, never status, ownership or seed flags.
create function public.woi_protect_plan_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.is_seed := false; new.created_by := auth.uid();
    else
      new.idea_id := old.idea_id; new.is_seed := old.is_seed;
      new.created_by := old.created_by; new.created_at := old.created_at;
    end if;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

create trigger trg_plans_protect
before insert or update on public.plans
for each row execute function public.woi_protect_plan_columns();

create function public.woi_protect_milestone_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.status := 'open'; new.completed_at := null; new.is_seed := false; new.created_by := auth.uid();
    else
      new.id := old.id; new.idea_id := old.idea_id; new.status := old.status;
      new.completed_at := old.completed_at; new.is_seed := old.is_seed;
      new.created_by := old.created_by; new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $$;

create trigger trg_plan_milestones_protect
before insert or update on public.plan_milestones
for each row execute function public.woi_protect_milestone_columns();

create function public.woi_protect_task_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.status := 'open'; new.claimed_by := null; new.claimed_at := null; new.done_at := null;
      new.is_seed := false; new.created_by := auth.uid();
    else
      new.id := old.id; new.idea_id := old.idea_id; new.status := old.status;
      new.claimed_by := old.claimed_by; new.claimed_at := old.claimed_at; new.done_at := old.done_at;
      new.is_seed := old.is_seed; new.created_by := old.created_by; new.created_at := old.created_at;
    end if;
  end if;
  if new.milestone_id is not null and not exists (
    select 1 from public.plan_milestones m where m.id = new.milestone_id and m.idea_id = new.idea_id
  ) then
    raise exception 'milestone belongs to another idea';
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

create trigger trg_plan_tasks_protect
before insert or update on public.plan_tasks
for each row execute function public.woi_protect_task_columns();

-- --- Stage -----------------------------------------------------------------
create function public.woi_recalc_idea_stage(p_idea_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_stage text; v_author uuid; v_plan public.plans;
begin
  select author_id into v_author from public.ideas where id = p_idea_id;
  if not found then return null; end if;
  select * into v_plan from public.plans where idea_id = p_idea_id;

  v_stage := case
    when v_plan.paused then 'paused'
    when exists (select 1 from public.plan_milestones where idea_id = p_idea_id and status = 'done') then 'proven'
    when exists (select 1 from public.plan_tasks where idea_id = p_idea_id and status = 'done'
                 and claimed_by is distinct from v_author) then 'active'
    when coalesce(trim(v_plan.goal), '') <> ''
         and exists (select 1 from public.plan_milestones where idea_id = p_idea_id)
         and (select count(*) from public.plan_tasks where idea_id = p_idea_id) >= 3 then 'planned'
    when coalesce(trim(v_plan.goal), '') <> '' then 'shaped'
    else 'spark'
  end;
  update public.ideas set stage = v_stage where id = p_idea_id and stage is distinct from v_stage;
  return v_stage;
end $$;

create function public.woi_plan_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_recalc_idea_stage(case when tg_op = 'DELETE' then old.idea_id else new.idea_id end);
  return null;
end $$;

create trigger trg_plans_stage after insert or update or delete on public.plans
for each row execute function public.woi_plan_changed();
create trigger trg_plan_milestones_stage after insert or update or delete on public.plan_milestones
for each row execute function public.woi_plan_changed();
create trigger trg_plan_tasks_stage after insert or update or delete on public.plan_tasks
for each row execute function public.woi_plan_changed();

-- --- Doing the work ------------------------------------------------------------

create function public.claim_task(p_task_id uuid)
returns public.plan_tasks language plpgsql security definer set search_path = public as $$
declare v_task public.plan_tasks; v_band text;
begin
  if not public.woi_can_post() then raise exception 'sign in first'; end if;
  select * into v_task from public.plan_tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if v_task.status <> 'open' then raise exception 'this task is already taken'; end if;
  if not v_task.is_remote then
    select age_band into v_band from public.profiles where id = auth.uid();
    if v_band is null then raise exception 'confirm your age before taking an in-person task'; end if;
    if v_band <> '18+' then raise exception 'in-person tasks are for adults; try a remote task'; end if;
  end if;
  if (select count(*) from public.plan_tasks where claimed_by = auth.uid() and status in ('claimed', 'review')) >= 5 then
    raise exception 'you already have 5 tasks in progress; finish or release one first';
  end if;

  update public.plan_tasks set status = 'claimed', claimed_by = auth.uid(), claimed_at = now()
  where id = p_task_id returning * into v_task;
  perform public.woi_upsert_commitment(auth.uid(), 'idea', v_task.idea_id, 'contribute', null);
  return v_task;
end $$;

-- Giving a task back is always free; stewards can also free a stalled task.
create function public.release_task(p_task_id uuid)
returns public.plan_tasks language plpgsql security definer set search_path = public as $$
declare v_task public.plan_tasks;
begin
  select * into v_task from public.plan_tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if v_task.status not in ('claimed', 'review') then raise exception 'task is not in progress'; end if;
  if v_task.claimed_by is distinct from auth.uid() and not public.woi_can_edit_plan(v_task.idea_id, auth.uid()) then
    raise exception 'only the person doing it or a steward can release a task';
  end if;
  update public.proofs set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = 'released'
  where task_id = p_task_id and status = 'pending';
  update public.plan_tasks set status = 'open', claimed_by = null, claimed_at = null
  where id = p_task_id returning * into v_task;
  return v_task;
end $$;

create function public.submit_proof(
  p_target_type text, p_target_id uuid, p_kind text default 'note', p_url text default null, p_note text default ''
) returns public.proofs language plpgsql security definer set search_path = public as $$
declare v_proof public.proofs; v_idea uuid; v_title text;
begin
  if not public.woi_can_post() then raise exception 'sign in first'; end if;
  p_url := nullif(trim(p_url), '');
  if coalesce(trim(p_note), '') = '' and p_url is null then raise exception 'add a link or a note as proof'; end if;
  if p_url is not null and p_url !~* '^https://' then raise exception 'proof links must start with https://'; end if;

  if p_target_type = 'task' then
    select idea_id, title into v_idea, v_title from public.plan_tasks
    where id = p_target_id and claimed_by = auth.uid() and status in ('claimed', 'review');
    if not found then raise exception 'you can only send proof for a task you are doing'; end if;
    update public.plan_tasks set status = 'review' where id = p_target_id;
    insert into public.proofs (idea_id, task_id, submitted_by, kind, url, note)
    values (v_idea, p_target_id, auth.uid(), coalesce(p_kind, 'note'), p_url, coalesce(p_note, ''))
    returning * into v_proof;
  elsif p_target_type = 'milestone' then
    select idea_id, title into v_idea, v_title from public.plan_milestones where id = p_target_id and status = 'open';
    if not found then raise exception 'milestone not found or already done'; end if;
    if not public.woi_is_crew(v_idea, auth.uid()) then raise exception 'only the crew can mark a milestone done'; end if;
    insert into public.proofs (idea_id, milestone_id, submitted_by, kind, url, note)
    values (v_idea, p_target_id, auth.uid(), coalesce(p_kind, 'note'), p_url, coalesce(p_note, ''))
    returning * into v_proof;
  else
    raise exception 'unknown target type';
  end if;

  update public.commitments set last_active_at = now()
  where user_id = auth.uid() and space_type = 'idea' and space_id = v_idea;
  perform public.woi_notify_stewards(v_idea, 'proof_submitted', 'Proof is waiting for review: "' || v_title || '"', auth.uid());
  return v_proof;
end $$;

-- Someone other than the submitter, with crew rights, confirms or sends back.
create function public.review_proof(p_proof_id uuid, p_approve boolean, p_note text default null)
returns public.proofs language plpgsql security definer set search_path = public as $$
declare v_proof public.proofs; v_title text;
begin
  select * into v_proof from public.proofs where id = p_proof_id for update;
  if not found or v_proof.status <> 'pending' then raise exception 'nothing to review'; end if;
  if v_proof.submitted_by = auth.uid() then raise exception 'someone else has to confirm your work'; end if;
  if not public.woi_is_crew(v_proof.idea_id, auth.uid()) then raise exception 'only the crew can confirm work'; end if;

  update public.proofs set status = case when p_approve then 'confirmed' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
  where id = p_proof_id returning * into v_proof;

  if v_proof.task_id is not null then
    select title into v_title from public.plan_tasks where id = v_proof.task_id;
    update public.plan_tasks set
      status = case when p_approve then 'done' else 'claimed' end,
      done_at = case when p_approve then now() else null end
    where id = v_proof.task_id;
  else
    select title into v_title from public.plan_milestones where id = v_proof.milestone_id;
    if p_approve then
      update public.plan_milestones set status = 'done', completed_at = now() where id = v_proof.milestone_id;
    end if;
  end if;

  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_proof.submitted_by, auth.uid(), 'proof_reviewed',
          case when p_approve then 'Confirmed done: "' else 'Sent back for another look: "' end || v_title || '"',
          '/?idea=' || v_proof.idea_id::text);
  if p_approve and v_proof.task_id is not null then
    insert into public.activity_log (user_id, action, idea_id, title)
    select v_proof.submitted_by, 'task_done', v_proof.idea_id, v_title;
  end if;
  return v_proof;
end $$;

-- --- Needs you -------------------------------------------------------------------
-- Open tasks ranked for the signed-in person: their skills, their town, the
-- ideas they follow, and quick tasks first. Anonymous visitors get the newest
-- quick tasks.
create function public.fetch_needs_you(p_limit integer default 20)
returns table (
  task_id uuid, idea_id uuid, idea_title text, idea_category text, idea_stage text,
  title text, details text, size text, skills text[], is_remote boolean, city text,
  milestone_title text, score integer, reason text
) language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, p.age_band,
           array(select lower(trim(s)) from unnest(p.skills || p.expertise) s where trim(s) <> '') as skills,
           lower(coalesce(p.location, '')) as location
    from public.profiles p where p.id = auth.uid()
  ),
  mine as (
    select c.space_id from public.commitments c, me where c.user_id = me.id and c.space_type = 'idea'
  ),
  my_categories as (
    select distinct i.category from public.ideas i join mine on mine.space_id = i.id
  ),
  scored as (
    select t.*, i.title as idea_title, i.category as idea_category, i.stage as idea_stage, i.author_id,
           m.title as milestone_title,
           coalesce((select count(*) from unnest(t.skills) ts, me where lower(trim(ts)) = any(me.skills)), 0)::integer as skill_hits,
           (not t.is_remote and coalesce(t.city, '') <> '' and exists (
              select 1 from me where me.location <> '' and (me.location like '%' || lower(split_part(t.city, ',', 1)) || '%'))) as near,
           exists (select 1 from mine where mine.space_id = t.idea_id) as followed,
           exists (select 1 from my_categories mc where mc.category = i.category) as same_cause
    from public.plan_tasks t
    join public.ideas i on i.id = t.idea_id
    left join public.plan_milestones m on m.id = t.milestone_id
    where t.status = 'open'
      and i.stage <> 'paused'
      and (auth.uid() is null or i.author_id is distinct from auth.uid())
      and not exists (select 1 from me where me.age_band is distinct from '18+' and not t.is_remote)
  ),
  ranked as (
    select s.*,
           (least(s.skill_hits, 3) * 3
            + case when s.near then 4 when s.is_remote then 1 else 0 end
            + case when s.followed then 3 else 0 end
            + case when s.same_cause then 1 else 0 end
            + case s.size when 'hour' then 2 when 'day' then 1 else 0 end
            + case when s.idea_stage in ('planned', 'active') then 1 else 0 end)::integer as score,
           case when s.skill_hits > 0 then 'Matches your skills'
                when s.near then 'Near you'
                when s.followed then 'From an idea you follow'
                when s.same_cause then 'A cause you care about'
                when s.size = 'hour' then 'Takes about an hour'
                when s.is_remote then 'Can be done from anywhere'
                else 'Needs a hand' end as reason
    from scored s
  ),
  -- Best task per idea first, so one busy idea doesn't fill the whole list.
  spread as (
    select r.*, row_number() over (partition by r.idea_id order by r.score desc, r.position, r.created_at) as rn
    from ranked r
  )
  select x.id, x.idea_id, x.idea_title, x.idea_category, x.idea_stage,
         x.title, x.details, x.size, x.skills, x.is_remote, x.city, x.milestone_title, x.score, x.reason
  from spread x
  order by (x.rn = 1) desc, x.score desc, x.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

-- =============================================================================
-- 5. Backfill what already exists
-- =============================================================================
insert into public.commitments (user_id, space_type, space_id, level, role, is_seed)
select i.author_id, 'idea', i.id, 'steward', 'Founder', i.is_seed
from public.ideas i where i.author_id is not null
on conflict (user_id, space_type, space_id) do nothing;

insert into public.commitments (user_id, space_type, space_id, level)
select gm.user_id, 'group', gm.group_id,
       case when gm.role in ('leader', 'admin', 'moderator', 'co-leader') then 'steward' else 'crew' end
from public.group_members gm
on conflict (user_id, space_type, space_id) do nothing;

insert into public.commitments (user_id, space_type, space_id, level, role)
select a.applicant_id, 'idea', a.idea_id, 'crew', coalesce(a.role_name, '')
from public.applications a
where a.status in ('accepted', 'approved') and a.applicant_id is not null
on conflict (user_id, space_type, space_id) do nothing;

insert into public.commitments (user_id, space_type, space_id, level, requested_level, role, message)
select distinct on (a.applicant_id, a.idea_id) a.applicant_id, 'idea', a.idea_id, 'watch', 'crew',
       coalesce(a.role_name, ''), coalesce(a.message, '')
from public.applications a
where a.status = 'pending' and a.applicant_id is not null
order by a.applicant_id, a.idea_id, a.created_at desc
on conflict (user_id, space_type, space_id) do nothing;

insert into public.commitments (user_id, space_type, space_id, level)
select s.user_id, 'idea', s.idea_id, 'watch' from public.saved_ideas s
on conflict (user_id, space_type, space_id) do nothing;

-- =============================================================================
-- 6. Row-level security and grants
-- =============================================================================
alter table public.commitments enable row level security;
alter table public.plans enable row level security;
alter table public.plan_milestones enable row level security;
alter table public.plan_tasks enable row level security;
alter table public.proofs enable row level security;

create policy commitments_select on public.commitments for select using (true);
create policy proofs_select on public.proofs for select using (true);

create policy plans_select on public.plans for select using (true);
create policy plans_write on public.plans for all to authenticated
  using (public.woi_can_edit_plan(idea_id, auth.uid()))
  with check (public.woi_can_edit_plan(idea_id, auth.uid()) and public.woi_can_post());

create policy plan_milestones_select on public.plan_milestones for select using (true);
create policy plan_milestones_insert on public.plan_milestones for insert to authenticated
  with check (public.woi_can_edit_plan(idea_id, auth.uid()) and public.woi_can_post());
create policy plan_milestones_update on public.plan_milestones for update to authenticated
  using (public.woi_can_edit_plan(idea_id, auth.uid()))
  with check (public.woi_can_edit_plan(idea_id, auth.uid()));
-- A finished milestone is part of the record and stays.
create policy plan_milestones_delete on public.plan_milestones for delete to authenticated
  using (public.woi_can_edit_plan(idea_id, auth.uid()) and status <> 'done');

create policy plan_tasks_select on public.plan_tasks for select using (true);
create policy plan_tasks_insert on public.plan_tasks for insert to authenticated
  with check (public.woi_can_edit_plan(idea_id, auth.uid()) and public.woi_can_post());
create policy plan_tasks_update on public.plan_tasks for update to authenticated
  using (public.woi_can_edit_plan(idea_id, auth.uid()))
  with check (public.woi_can_edit_plan(idea_id, auth.uid()));
create policy plan_tasks_delete on public.plan_tasks for delete to authenticated
  using (public.woi_can_edit_plan(idea_id, auth.uid()) and status <> 'done');

revoke all on public.commitments, public.plans, public.plan_milestones, public.plan_tasks, public.proofs
  from anon, authenticated;
grant select on public.commitments, public.plans, public.plan_milestones, public.plan_tasks, public.proofs
  to anon, authenticated;
grant insert, update, delete on public.plans, public.plan_milestones, public.plan_tasks to authenticated;
grant all on public.commitments, public.plans, public.plan_milestones, public.plan_tasks, public.proofs to service_role;

revoke execute on function
  public.woi_protect_idea_stage(), public.woi_protect_profile_age(), public.woi_profile_age_from_signup(),
  public.confirm_age(date), public.woi_level_rank(text), public.woi_can_edit_plan(uuid, uuid),
  public.woi_is_crew(uuid, uuid), public.woi_upsert_commitment(uuid, text, uuid, text, text),
  public.woi_notify_stewards(uuid, text, text, uuid),
  public.woi_commitments_from_idea(), public.woi_commitments_from_group(),
  public.woi_commitments_from_group_member(), public.woi_commitments_from_saved_idea(),
  public.woi_commitments_from_application(),
  public.set_commitment(text, uuid, text, text, text[], integer, text), public.leave_space(text, uuid),
  public.review_commitment(uuid, boolean), public.set_member_level(uuid, text),
  public.woi_protect_plan_columns(), public.woi_protect_milestone_columns(), public.woi_protect_task_columns(),
  public.woi_recalc_idea_stage(uuid), public.woi_plan_changed(),
  public.claim_task(uuid), public.release_task(uuid),
  public.submit_proof(text, uuid, text, text, text), public.review_proof(uuid, boolean, text),
  public.fetch_needs_you(integer)
  from public, anon, authenticated;

grant execute on function
  public.woi_level_rank(text), public.woi_can_edit_plan(uuid, uuid), public.woi_is_crew(uuid, uuid),
  public.fetch_needs_you(integer)
  to anon, authenticated;
grant execute on function
  public.confirm_age(date),
  public.set_commitment(text, uuid, text, text, text[], integer, text), public.leave_space(text, uuid),
  public.review_commitment(uuid, boolean), public.set_member_level(uuid, text),
  public.claim_task(uuid), public.release_task(uuid),
  public.submit_proof(text, uuid, text, text, text), public.review_proof(uuid, boolean, text)
  to authenticated;
