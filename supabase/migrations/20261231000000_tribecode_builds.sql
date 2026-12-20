-- =============================================================================
-- World of Ideas: build spaces on TribeCode
-- =============================================================================
-- TribeCode (tribecode.org) is a sister project: a free place where a few
-- friends and their AI helpers build apps, games and websites together. An
-- idea or a club can have one build space there, its "tribe".
--
-- The browser makes the tribe itself, by calling TribeCode Cloud
-- (start.tribecode.org/api/create), then saves only the tribe's NAME here.
-- The address people open is always built from the name
-- (https://tribecode.org/t/<name>), so a row can never point anywhere else,
-- and the host's sign-in link that TribeCode answers with is never stored.
--
-- Who does what:
--   * The idea's owner, stewards, crew and site staff (or a club's leader and
--     co-leads) add a build space, and it goes live at once.
--   * Anyone else signed in suggests one; it waits for those people to use it.
--   * Live build spaces of ideas are public; a club's only shows to members.
--   * Adding needs the tribecode_builds switch on and an 18+ age band.
-- =============================================================================

create table public.build_spaces (
  id          uuid primary key default gen_random_uuid(),
  space_type  text not null check (space_type in ('idea', 'group')),
  space_id    uuid not null,
  kind        text not null default 'tribecode' check (kind = 'tribecode'),
  -- TribeCode's own rule for a tribe's name (server/farm.js NAME and RESERVED).
  tribe_name  text not null check (
                tribe_name ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'
                and tribe_name not in ('www', 'api', 'relay', 'app', 'admin', 'mail', 'status', 'docs', 'help',
                                       'about', 'tribecode', 'flint', 'auth', 'start', 'new')),
  title       text not null default '' check (char_length(title) <= 60),
  status      text not null default 'suggested' check (status in ('live', 'suggested')),
  added_by    uuid default auth.uid() references public.profiles(id) on delete set null,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (space_type, space_id, tribe_name)
);
-- One live build space per idea or club.
create unique index build_spaces_one_live on public.build_spaces (space_type, space_id) where status = 'live';
create index idx_build_spaces_space on public.build_spaces (space_type, space_id, status);
create index idx_build_spaces_added_by on public.build_spaces (added_by, created_at desc);

-- Can this person put a build space live on this idea or club?
create function public.woi_can_manage_build(p_space_type text, p_space_id uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and case p_space_type
    when 'idea'  then public.woi_is_crew(p_space_id, p_user)
    when 'group' then public.woi_can_lead_group(p_space_id, p_user) or public.woi_is_admin_or_moderator(p_user)
    else false
  end;
$$;

alter table public.build_spaces enable row level security;
create policy build_spaces_read on public.build_spaces for select using (
  -- An idea's live build space is as public as the idea (the ideas policy applies to the subquery).
  (status = 'live' and space_type = 'idea' and exists (select 1 from public.ideas i where i.id = space_id))
  -- A club's only shows to its members and site staff.
  or (status = 'live' and space_type = 'group'
      and (public.woi_group_role(space_id, auth.uid()) is not null or public.woi_is_admin_or_moderator(auth.uid())))
  -- Suggestions: the person who made one, and the people who decide.
  or (auth.uid() is not null and (added_by = auth.uid() or public.woi_can_manage_build(space_type, space_id, auth.uid())))
);
revoke insert, update, delete on public.build_spaces from anon, authenticated;

-- The feature switch. It starts ON with the first wave (Founding builders):
-- the button only links out, so it can open from day one. Turn it off in
-- Admin, Founder home, Launch.
insert into public.feature_flags (key, label, description, state, ready, sort) values
  ('tribecode_builds', 'Build with TribeCode',
   'A "Build it with TribeCode" button on ideas and clubs: a TribeCode build space in one tap.', 'on', true, 15)
on conflict (key) do nothing;

-- Add a build space, or suggest one. Returns the row.
create function public.add_build_space(p_space_type text, p_space_id uuid, p_tribe_name text, p_title text default '')
returns public.build_spaces language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text := lower(btrim(coalesce(p_tribe_name, '')));
  v_title text := left(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), 60);
  v_manage boolean;
  v_row public.build_spaces;
begin
  if v_uid is null then raise exception 'Log in to start building.'; end if;
  if not public.woi_can_post() then raise exception 'Your account can''t add build spaces right now.'; end if;
  if not public.woi_feature_on('tribecode_builds', v_uid) then raise exception 'Building with TribeCode isn''t open yet.'; end if;
  if coalesce(public.woi_age_band(v_uid), '') <> '18+' then
    raise exception 'Building with TribeCode is for members 18 and over for now.';
  end if;
  if p_space_type not in ('idea', 'group') then raise exception 'Build spaces belong to an idea or a club.'; end if;
  if v_name !~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'
     or v_name in ('www', 'api', 'relay', 'app', 'admin', 'mail', 'status', 'docs', 'help', 'about', 'tribecode', 'flint', 'auth', 'start', 'new') then
    raise exception 'That isn''t a TribeCode tribe link.';
  end if;
  if p_space_type = 'idea' and not exists (select 1 from public.ideas where id = p_space_id) then
    raise exception 'That idea isn''t here any more.';
  end if;
  if p_space_type = 'group' then
    if not exists (select 1 from public.groups where id = p_space_id) then raise exception 'That club isn''t here any more.'; end if;
    if public.woi_group_role(p_space_id, v_uid) is null and not public.woi_is_admin_or_moderator(v_uid) then
      raise exception 'Join the club first.';
    end if;
  end if;
  -- One at a time per person, so ten taps can't race past the daily limit.
  perform pg_advisory_xact_lock(hashtext('build_spaces:' || v_uid::text));
  if (select count(*) from public.build_spaces where added_by = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'That''s a lot of build spaces today. Try again tomorrow.';
  end if;

  v_manage := public.woi_can_manage_build(p_space_type, p_space_id, v_uid);
  select * into v_row from public.build_spaces
   where space_type = p_space_type and space_id = p_space_id and tribe_name = v_name;
  if found then
    if v_row.status = 'live' or not v_manage then raise exception 'That build space is already here.'; end if;
    update public.build_spaces set status = 'suggested', updated_at = now()
     where space_type = p_space_type and space_id = p_space_id and status = 'live';
    update public.build_spaces set status = 'live', title = coalesce(nullif(v_title, ''), title), updated_at = now()
     where id = v_row.id returning * into v_row;
    return v_row;
  end if;

  if not v_manage and (select count(*) from public.build_spaces
                        where space_type = p_space_type and space_id = p_space_id and status = 'suggested') >= 5 then
    raise exception 'There are already a few suggested build spaces here. Ask the owner to look at them.';
  end if;
  if v_manage then
    -- The old one steps aside as a suggestion, so it can be brought back.
    update public.build_spaces set status = 'suggested', updated_at = now()
     where space_type = p_space_type and space_id = p_space_id and status = 'live';
  end if;
  insert into public.build_spaces (space_type, space_id, tribe_name, title, status, added_by)
  values (p_space_type, p_space_id, v_name, v_title, case when v_manage then 'live' else 'suggested' end, v_uid)
  returning * into v_row;
  return v_row;
end $$;

-- Put a suggested build space live (the old live one becomes a suggestion).
create function public.use_build_space(p_id uuid)
returns public.build_spaces language plpgsql security definer set search_path = public as $$
declare v_row public.build_spaces;
begin
  select * into v_row from public.build_spaces where id = p_id;
  if not found then raise exception 'That build space isn''t here any more.'; end if;
  if not public.woi_can_manage_build(v_row.space_type, v_row.space_id, auth.uid()) then
    raise exception 'Only the people who run this % can choose its build space.', case v_row.space_type when 'idea' then 'idea' else 'club' end;
  end if;
  if v_row.status = 'live' then return v_row; end if;
  update public.build_spaces set status = 'suggested', updated_at = now()
   where space_type = v_row.space_type and space_id = v_row.space_id and status = 'live';
  update public.build_spaces set status = 'live', updated_at = now() where id = p_id returning * into v_row;
  return v_row;
end $$;

-- Remove a build space: the person who added it, the people who run the space, or site staff.
create function public.remove_build_space(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_row public.build_spaces;
begin
  select * into v_row from public.build_spaces where id = p_id;
  if not found then return; end if;
  if auth.uid() is null or not (
       v_row.added_by = auth.uid()
       or public.woi_can_manage_build(v_row.space_type, v_row.space_id, auth.uid())
       or public.woi_is_admin_or_moderator(auth.uid())) then
    raise exception 'You can''t remove this build space.';
  end if;
  delete from public.build_spaces where id = p_id;
end $$;

-- Signed-in people only (each one also checks who is asking).
revoke execute on function public.add_build_space(text, uuid, text, text) from public, anon;
revoke execute on function public.use_build_space(uuid) from public, anon;
revoke execute on function public.remove_build_space(uuid) from public, anon;
grant execute on function public.add_build_space(text, uuid, text, text) to authenticated;
grant execute on function public.use_build_space(uuid) to authenticated;
grant execute on function public.remove_build_space(uuid) to authenticated;

-- A build space goes when its idea or club goes.
create function public.woi_build_spaces_cleanup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.build_spaces where space_type = tg_argv[0] and space_id = old.id;
  return old;
end $$;
create trigger ideas_build_spaces_cleanup after delete on public.ideas
  for each row execute function public.woi_build_spaces_cleanup('idea');
create trigger groups_build_spaces_cleanup after delete on public.groups
  for each row execute function public.woi_build_spaces_cleanup('group');
