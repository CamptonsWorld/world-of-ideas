-- =============================================================================
-- World of Ideas: profile showcase (links with proof, work, badges)
-- =============================================================================
-- Profiles grow three things:
--
--   profile_links           GitHub, LinkedIn, a personal site and so on, up to 12.
--                           A link is "proven" when we can tell it's really theirs:
--                             github_signin  they signed in with that GitHub account
--                             link_back      the page links back to their profile
--                                            or shows their proof code
--                                            (checked by the verify-link function)
--                             dns            their domain has a TXT record with the code
--                             staff          a moderator checked it by hand
--   portfolio_items         Work they want to show: projects, code, designs,
--                           writing, research, talks, awards. Up to 30, 3 featured.
--                           Proof: on_site (linked to an idea they really worked
--                           on here), github_signin / github_contributor, link_back,
--                           teammates (2 members they asked confirmed it), staff.
--   portfolio_confirmations "I worked on this with them": asked by the owner,
--                           answered by the teammate. Accounts under 7 days can't confirm.
--   badge_catalog /         Badges earned from confirmed work only (never bought,
--   badge_awards            never voted in), most with bronze/silver/gold tiers.
--                           Recomputed by woi_refresh_badges() when the work that
--                           earns them changes, so reversed points take a badge back.
--                           A few are given by staff (Launch crew, Hub lead...).
--   profiles.showcase_badges up to 3 badges pinned under the name.
--
-- Members aged 13-17 can list work links (GitHub, a portfolio site) but not
-- social accounts, and their links are only shown to signed-in members.
-- Proof fields are written only by the functions here and by the verify-link
-- Edge Function (service role), the same pattern as the other ledgers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helpers
-- -----------------------------------------------------------------------------

-- A short code a member can put on a page to prove it's theirs. It isn't a
-- secret: knowing it only lets you vouch for that member, never for yourself.
create function public.woi_proof_code(p_user_id uuid)
returns text language sql immutable as $$
  select 'woi-' || left(encode(sha256(convert_to('woi-proof:' || p_user_id::text, 'UTF8')), 'hex'), 10);
$$;

-- Lower-case host without "www.", or null when the text isn't a web address.
create function public.woi_url_host(p_url text)
returns text language sql immutable as $$
  select nullif(regexp_replace(lower(substring(coalesce(p_url, '') from '^https?://([^/?#:@\s]+)')), '^www\.', ''), '');
$$;

-- What a link points at, from its address. The app shows the matching icon.
create function public.woi_link_kind(p_url text)
returns text language plpgsql immutable as $$
declare
  h text := public.woi_url_host(p_url);
  p text := coalesce(substring(p_url from '^https?://[^/?#]+(/[^?#]*)'), '/');
begin
  if h is null then return 'website'; end if;
  return case
    when h in ('github.com', 'gist.github.com') then 'github'
    when h = 'gitlab.com' then 'gitlab'
    when h in ('linkedin.com', 'lnkd.in') or h like '%.linkedin.com' then 'linkedin'
    when h in ('x.com', 'twitter.com') then 'x'
    when h = 'bsky.app' then 'bluesky'
    when h in ('instagram.com') then 'instagram'
    when h in ('tiktok.com') then 'tiktok'
    when h in ('youtube.com', 'youtu.be', 'm.youtube.com') then 'youtube'
    when h = 'twitch.tv' then 'twitch'
    when h in ('facebook.com', 'fb.com', 'm.facebook.com') then 'facebook'
    when h = 'threads.net' or h = 'threads.com' then 'threads'
    when h = 'behance.net' then 'behance'
    when h = 'dribbble.com' then 'dribbble'
    when h = 'figma.com' then 'figma'
    when h = 'codepen.io' then 'codepen'
    when h = 'orcid.org' then 'orcid'
    when h = 'scholar.google.com' then 'scholar'
    when h = 'medium.com' or h like '%.medium.com' then 'medium'
    when h like '%.substack.com' or h = 'substack.com' then 'substack'
    when h = 'devpost.com' or h like '%.devpost.com' then 'devpost'
    when h = 'itch.io' or h like '%.itch.io' then 'itch'
    when h = 'huggingface.co' then 'huggingface'
    when h = 'kaggle.com' then 'kaggle'
    when h = 'tribecode.org' or h like '%.tribecode.org' then 'tribecode'
    -- Mastodon and friends: https://instance/@name
    when p ~ '^/@[A-Za-z0-9_.]+/?$' then 'mastodon'
    else 'website'
  end;
end $$;

-- Kinds that are personal social accounts rather than work.
create function public.woi_link_is_social(p_kind text)
returns boolean language sql immutable as $$
  select p_kind in ('x', 'bluesky', 'mastodon', 'instagram', 'tiktok', 'twitch', 'facebook', 'threads');
$$;

-- The GitHub account a member signed in with, or null. auth.identities only
-- exists on Supabase, so this is read dynamically.
create function public.woi_github_login(p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if p_user_id is null or to_regclass('auth.identities') is null then return null; end if;
  execute $q$
    select lower(coalesce(identity_data ->> 'user_name', identity_data ->> 'preferred_username'))
    from auth.identities where user_id = $1 and provider = 'github'
    order by created_at desc nulls last limit 1
  $q$ into v using p_user_id;
  return nullif(v, '');
end $$;

-- github.com/<owner> or github.com/<owner>/<repo> -> lower(owner).
create function public.woi_github_owner(p_url text)
returns text language sql immutable as $$
  select case
    when public.woi_url_host(p_url) = 'github.com' then (
      select case when o in ('orgs', 'sponsors', 'topics', 'features', 'marketplace', 'settings', 'explore', 'about', 'login', 'apps', 'collections', 'search', 'enterprise')
                  then null else o end
      from (select lower(substring(p_url from '^https?://(?:www\.)?github\.com/([A-Za-z0-9-]{1,39})(?:[/?#]|$)')) as o) x)
    else null end;
$$;

-- github.com/<owner>/<repo> -> 'owner/repo' (lower case), else null.
create function public.woi_github_repo(p_url text)
returns text language sql immutable as $$
  select case when public.woi_github_owner(p_url) is null then null
    else lower(substring(p_url from '^https?://(?:www\.)?github\.com/([A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100})(?:[/?#]|$)'))
  end;
$$;

-- The GitHub login when this address is on that member's own GitHub account.
-- Members can only ask about themselves; server code can ask about anyone.
create function public.woi_github_match(p_user_id uuid, p_url text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_login text;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then return null; end if;
  if public.woi_github_owner(p_url) is null then return null; end if;
  v_login := public.woi_github_login(p_user_id);
  return case when v_login is not null and public.woi_github_owner(p_url) = v_login then v_login end;
end $$;

-- Under 18? Members can only ask about themselves (a child-safety rule).
create function public.woi_is_minor(p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() <> p_user_id and not public.woi_is_admin_or_moderator(auth.uid()) then
    return false;
  end if;
  return coalesce(public.woi_age_band(p_user_id), '18+') = '13-17';
end $$;

-- Profiles whose showcase is hidden: banned accounts.
create function public.woi_showcase_hidden(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_banned from public.profiles p where p.id = p_user_id), true);
$$;

-- Links of members under 18 are only shown to signed-in members.
create function public.woi_links_visible(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.woi_showcase_hidden(p_user_id)
     and (auth.uid() is not null or coalesce(public.woi_age_band(p_user_id), '18+') <> '13-17');
$$;

create function public.woi_valid_https(p_url text, p_max integer default 300)
returns boolean language sql immutable as $$
  select p_url is not null and length(p_url) <= p_max
     and p_url ~* '^https://[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(:[0-9]{2,5})?(/[^\s<>"]*)?$'
     and public.woi_url_host(p_url) !~ '^(localhost|[0-9.]+)$';
$$;

-- -----------------------------------------------------------------------------
-- 2. Links
-- -----------------------------------------------------------------------------
create table public.profile_links (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind           text not null default 'website',
  url            text not null,
  label          text check (label is null or length(label) <= 60),
  position       smallint not null default 0,
  proof_status   text not null default 'listed' check (proof_status in ('listed', 'proven', 'failed')),
  proof_method   text check (proof_method in ('github_signin', 'link_back', 'dns', 'staff')),
  proof_detail   text,
  proven_at      timestamptz,
  checked_at     timestamptz,
  is_seed        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (user_id, url)
);
create index idx_profile_links_user on public.profile_links (user_id, position);

create function public.woi_profile_links_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_client boolean := current_user in ('authenticated', 'anon');
  v_login  text;
begin
  new.url := trim(coalesce(new.url, ''));
  if not public.woi_valid_https(new.url, 300) then
    raise exception 'Links must be full https:// web addresses (up to 300 characters).';
  end if;
  new.label := nullif(left(trim(coalesce(new.label, '')), 60), '');
  new.kind := public.woi_link_kind(new.url);
  new.updated_at := now();

  if v_client then
    if tg_op = 'INSERT' then
      new.is_seed := false;
      if (select count(*) from public.profile_links where user_id = new.user_id) >= 12 then
        raise exception 'You can list up to 12 links. Remove one to add another.';
      end if;
    end if;
    if public.woi_link_is_social(new.kind) and public.woi_is_minor(new.user_id) then
      raise exception 'Members under 18 can list work links, like GitHub or a portfolio site, but not social accounts.';
    end if;
    -- Proof is the server's call. A new address starts unproven.
    if tg_op = 'INSERT' or new.url is distinct from old.url then
      new.proof_status := 'listed'; new.proof_method := null; new.proof_detail := null;
      new.proven_at := null; new.checked_at := null;
    else
      new.proof_status := old.proof_status; new.proof_method := old.proof_method;
      new.proof_detail := old.proof_detail; new.proven_at := old.proven_at; new.checked_at := old.checked_at;
    end if;
  end if;

  -- Signed in with this GitHub account: proven straight away.
  if new.kind = 'github' and new.proof_status <> 'proven' then
    v_login := public.woi_github_match(new.user_id, new.url);
    if v_login is not null then
      new.proof_status := 'proven'; new.proof_method := 'github_signin';
      new.proof_detail := 'Signed in with GitHub as @' || v_login;
      new.proven_at := now(); new.checked_at := now();
    end if;
  end if;
  return new;
end $$;

create trigger trg_profile_links_guard before insert or update on public.profile_links
  for each row execute function public.woi_profile_links_guard();

-- -----------------------------------------------------------------------------
-- 3. Work (portfolio)
-- -----------------------------------------------------------------------------
create table public.portfolio_items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind           text not null default 'project' check (kind in (
                   'project', 'code', 'design', 'writing', 'research', 'video', 'talk',
                   'award', 'volunteering', 'job', 'other')),
  title          text not null check (length(title) between 2 and 90),
  summary        text not null default '' check (length(summary) <= 600),
  url            text,
  image_url      text,
  role           text check (role is null or length(role) <= 60),
  started_on     date,
  ended_on       date,
  skills         text[] not null default '{}',
  idea_id        uuid references public.ideas(id) on delete set null,
  group_id       uuid references public.groups(id) on delete set null,
  featured       boolean not null default false,
  position       smallint not null default 0,
  proof_status   text not null default 'listed' check (proof_status in ('listed', 'proven', 'failed')),
  proof_method   text check (proof_method in ('on_site', 'github_signin', 'github_contributor', 'link_back', 'teammates', 'staff')),
  proof_detail   text,
  proven_at      timestamptz,
  checked_at     timestamptz,
  is_seed        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index idx_portfolio_items_user on public.portfolio_items (user_id, featured desc, position, created_at desc);
create index idx_portfolio_items_idea on public.portfolio_items (idea_id) where idea_id is not null;

-- Did this person really work on this idea? Author, crew/steward, or confirmed work.
create function public.woi_worked_on_idea(p_user_id uuid, p_idea_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and p_idea_id is not null and (
    exists (select 1 from public.ideas i where i.id = p_idea_id and i.author_id = p_user_id)
    or exists (select 1 from public.impact_events e where e.user_id = p_user_id and e.idea_id = p_idea_id and e.reversed_at is null)
    or exists (select 1 from public.commitments c where c.user_id = p_user_id and c.space_type = 'idea'
               and c.space_id = p_idea_id and c.level in ('crew', 'steward'))
  );
$$;

-- The proof the server can work out on its own, strongest first. Proofs that
-- need a page check (link_back) or a person (teammates, staff) are kept.
create function public.woi_portfolio_instant_proof(p_item public.portfolio_items)
returns public.portfolio_items language plpgsql stable security definer set search_path = public as $$
declare
  v_login text;
  v_title text;
begin
  if auth.uid() is not null and auth.uid() <> p_item.user_id then return p_item; end if;
  if p_item.idea_id is not null and public.woi_worked_on_idea(p_item.user_id, p_item.idea_id) then
    select title into v_title from public.ideas where id = p_item.idea_id;
    p_item.proof_status := 'proven'; p_item.proof_method := 'on_site';
    p_item.proof_detail := 'Worked on ' || coalesce(left(v_title, 80), 'an idea') || ' here';
    p_item.proven_at := coalesce(p_item.proven_at, now());
    return p_item;
  end if;
  if p_item.url is not null then
    v_login := public.woi_github_match(p_item.user_id, p_item.url);
    if v_login is not null then
      p_item.proof_status := 'proven'; p_item.proof_method := 'github_signin';
      p_item.proof_detail := 'Owned by @' || v_login || ', who signed in with GitHub';
      p_item.proven_at := coalesce(p_item.proven_at, now());
      return p_item;
    end if;
  end if;
  return p_item;
end $$;

create function public.woi_portfolio_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_client boolean := current_user in ('authenticated', 'anon');
  v_skill  text;
  v_skills text[] := '{}';
begin
  new.title := trim(coalesce(new.title, ''));
  if length(new.title) < 2 or length(new.title) > 90 then raise exception 'Give your work a title of 2 to 90 characters.'; end if;
  new.summary := left(trim(coalesce(new.summary, '')), 600);
  new.url := nullif(trim(coalesce(new.url, '')), '');
  if new.url is not null and not public.woi_valid_https(new.url, 300) then
    raise exception 'The link must be a full https:// web address.';
  end if;
  new.image_url := nullif(trim(coalesce(new.image_url, '')), '');
  if new.image_url is not null and not public.woi_valid_https(new.image_url, 600) then
    raise exception 'The picture must be an https:// image address.';
  end if;
  new.role := nullif(left(trim(coalesce(new.role, '')), 60), '');
  if new.ended_on is not null and new.started_on is not null and new.ended_on < new.started_on then
    raise exception 'The end date is before the start date.';
  end if;
  if new.started_on is not null and new.started_on > current_date + 366 then
    raise exception 'The start date is too far ahead.';
  end if;
  foreach v_skill in array coalesce(new.skills, '{}') loop
    v_skill := left(trim(v_skill), 30);
    if v_skill <> '' and not v_skill = any(v_skills) then v_skills := v_skills || v_skill; end if;
  end loop;
  new.skills := v_skills[1:8];
  new.updated_at := now();

  if v_client then
    if tg_op = 'INSERT' then
      new.is_seed := false;
      if (select count(*) from public.portfolio_items where user_id = new.user_id) >= 30 then
        raise exception 'You can show up to 30 pieces of work. Remove one to add another.';
      end if;
    end if;
    if new.featured and (tg_op = 'INSERT' or not old.featured) and
       (select count(*) from public.portfolio_items where user_id = new.user_id and featured and id <> new.id) >= 3 then
      raise exception 'You can feature up to 3 pieces of work. Unpin one first.';
    end if;
    if tg_op = 'INSERT' or new.url is distinct from old.url or new.idea_id is distinct from old.idea_id then
      new.proof_status := 'listed'; new.proof_method := null; new.proof_detail := null;
      new.proven_at := null; new.checked_at := null;
    else
      new.proof_status := old.proof_status; new.proof_method := old.proof_method;
      new.proof_detail := old.proof_detail; new.proven_at := old.proven_at; new.checked_at := old.checked_at;
    end if;
  end if;

  -- Idea and sign-in proofs are worked out again on every save, so they go
  -- away if the idea or account link does.
  if new.proof_status <> 'proven' or new.proof_method in ('on_site', 'github_signin') then
    if new.proof_method in ('on_site', 'github_signin') then
      new.proof_status := 'listed'; new.proof_method := null; new.proof_detail := null;
    end if;
    new := public.woi_portfolio_instant_proof(new);
    if new.proof_status <> 'proven' then new.proven_at := null; end if;
  end if;
  return new;
end $$;

create trigger trg_portfolio_items_guard before insert or update on public.portfolio_items
  for each row execute function public.woi_portfolio_guard();

-- -----------------------------------------------------------------------------
-- 4. Teammate confirmations
-- -----------------------------------------------------------------------------
create table public.portfolio_confirmations (
  item_id       uuid not null references public.portfolio_items(id) on delete cascade,
  confirmer_id  uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'asked' check (status in ('asked', 'confirmed', 'declined')),
  note          text check (note is null or length(note) <= 200),
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  primary key (item_id, confirmer_id)
);
create index idx_portfolio_confirmations_confirmer on public.portfolio_confirmations (confirmer_id, status);

-- Two confirmations make the work proven, unless something stronger already did.
create function public.woi_recount_confirmations(p_item_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_item public.portfolio_items;
  v_n integer;
begin
  select * into v_item from public.portfolio_items where id = p_item_id;
  if not found then return; end if;
  select count(*) into v_n from public.portfolio_confirmations c
  join public.profiles p on p.id = c.confirmer_id and not p.is_banned
  where c.item_id = p_item_id and c.status = 'confirmed';
  if v_n >= 2 and v_item.proof_status <> 'proven' then
    update public.portfolio_items set proof_status = 'proven', proof_method = 'teammates',
      proof_detail = v_n || ' teammates confirmed it', proven_at = now()
    where id = p_item_id;
  elsif v_item.proof_method = 'teammates' then
    if v_n >= 2 then
      update public.portfolio_items set proof_detail = v_n || ' teammates confirmed it' where id = p_item_id;
    else
      update public.portfolio_items set proof_status = 'listed', proof_method = null, proof_detail = null, proven_at = null
      where id = p_item_id;
    end if;
  end if;
end $$;

create function public.ask_work_confirmation(p_item_id uuid, p_member_id uuid)
returns public.portfolio_confirmations language plpgsql security definer set search_path = public as $$
declare
  v_item public.portfolio_items;
  v_me   public.profiles;
  v_row  public.portfolio_confirmations;
begin
  if not public.woi_can_post() then raise exception 'Sign in to ask a teammate.'; end if;
  select * into v_item from public.portfolio_items where id = p_item_id;
  if not found or v_item.user_id <> auth.uid() then raise exception 'You can only ask about your own work.'; end if;
  if p_member_id is null or p_member_id = auth.uid() then raise exception 'Pick a teammate, not yourself.'; end if;
  if not exists (select 1 from public.profiles where id = p_member_id and not is_banned) then
    raise exception 'That member can''t be asked.';
  end if;
  if public.woi_is_blocked(p_member_id, auth.uid()) then raise exception 'That member can''t be asked.'; end if;
  if (select count(*) from public.portfolio_confirmations where item_id = p_item_id) >= 8 then
    raise exception 'You can ask up to 8 teammates about one piece of work.';
  end if;
  if (select count(*) from public.portfolio_confirmations c join public.portfolio_items i on i.id = c.item_id
      where i.user_id = auth.uid() and c.created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of asks for one day. Try again tomorrow.';
  end if;
  insert into public.portfolio_confirmations (item_id, confirmer_id) values (p_item_id, p_member_id)
  on conflict (item_id, confirmer_id) do nothing
  returning * into v_row;
  if v_row.item_id is null then
    select * into v_row from public.portfolio_confirmations where item_id = p_item_id and confirmer_id = p_member_id;
    return v_row;
  end if;
  select * into v_me from public.profiles where id = auth.uid();
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_member_id, auth.uid(), 'work_confirm',
          format('%s asked you to confirm you worked with them on "%s".', v_me.display_name, left(v_item.title, 80)),
          '/?profile=' || auth.uid() || '&tab=work');
  return v_row;
end $$;

create function public.respond_work_confirmation(p_item_id uuid, p_confirm boolean, p_note text default null)
returns public.portfolio_confirmations language plpgsql security definer set search_path = public as $$
declare
  v_row  public.portfolio_confirmations;
  v_item public.portfolio_items;
  v_me   public.profiles;
begin
  if not public.woi_can_post() then raise exception 'Sign in to answer.'; end if;
  select * into v_row from public.portfolio_confirmations where item_id = p_item_id and confirmer_id = auth.uid() for update;
  if not found then raise exception 'Only teammates who were asked can confirm this work.'; end if;
  select * into v_me from public.profiles where id = auth.uid();
  if p_confirm and v_me.created_at > now() - interval '7 days' then
    raise exception 'New accounts can confirm work after their first week.';
  end if;
  update public.portfolio_confirmations
  set status = case when p_confirm then 'confirmed' else 'declined' end,
      note = nullif(left(trim(coalesce(p_note, '')), 200), ''), responded_at = now()
  where item_id = p_item_id and confirmer_id = auth.uid()
  returning * into v_row;
  perform public.woi_recount_confirmations(p_item_id);
  if p_confirm then
    select * into v_item from public.portfolio_items where id = p_item_id;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_item.user_id, auth.uid(), 'work_confirm',
            format('%s confirmed they worked with you on "%s".', v_me.display_name, left(v_item.title, 80)),
            '/?profile=' || v_item.user_id || '&tab=work');
  end if;
  return v_row;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Proof checks
-- -----------------------------------------------------------------------------
-- Every page check, kept 30 days for rate limits and support.
create table public.proof_checks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  target     text not null check (target in ('link', 'work')),
  target_id  uuid not null,
  ok         boolean,
  method     text,
  detail     text,
  created_at timestamptz not null default now()
);
create index idx_proof_checks_user on public.proof_checks (user_id, created_at desc);

-- The quick checks the database can do itself, for the owner's own link or
-- work. Returns what the app needs to show next: proven now, or the proof
-- code to place on the page before a page check.
create function public.check_my_proof(p_target text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_link public.profile_links;
  v_item public.portfolio_items;
  v_status text; v_method text; v_detail text; v_url text; v_kind text;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if p_target = 'link' then
    select * into v_link from public.profile_links where id = p_id and user_id = auth.uid();
    if not found then raise exception 'That link isn''t yours.'; end if;
    -- Touch the row so the guard re-runs the GitHub sign-in check.
    update public.profile_links set label = label where id = p_id returning * into v_link;
    v_status := v_link.proof_status; v_method := v_link.proof_method; v_detail := v_link.proof_detail;
    v_url := v_link.url; v_kind := v_link.kind;
  elsif p_target = 'work' then
    select * into v_item from public.portfolio_items where id = p_id and user_id = auth.uid();
    if not found then raise exception 'That work isn''t yours.'; end if;
    update public.portfolio_items set title = title where id = p_id returning * into v_item;
    v_status := v_item.proof_status; v_method := v_item.proof_method; v_detail := v_item.proof_detail;
    v_url := v_item.url; v_kind := case when public.woi_github_repo(v_item.url) is not null then 'github' else 'website' end;
  else
    raise exception 'unknown target';
  end if;
  return jsonb_build_object(
    'status', v_status, 'method', v_method, 'detail', v_detail,
    'kind', v_kind, 'url', v_url,
    'code', public.woi_proof_code(auth.uid()),
    'github_login', public.woi_github_login(auth.uid()),
    'needs_page_check', v_status <> 'proven' and v_url is not null and v_kind <> 'linkedin',
    'checks_last_hour', (select count(*) from public.proof_checks where user_id = auth.uid() and created_at > now() - interval '1 hour')
  );
end $$;

-- Written by the verify-link Edge Function (service role) after a page or DNS check.
create function public.woi_record_proof(p_target text, p_id uuid, p_ok boolean, p_method text, p_detail text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  -- Only the service role (and the database owner) can run this: see the grants below.
  if p_target = 'link' then
    if p_method not in ('link_back', 'dns', 'staff') then raise exception 'unknown method %', p_method; end if;
    update public.profile_links set
      proof_status = case when p_ok then 'proven' when proof_method = 'github_signin' then proof_status else 'failed' end,
      proof_method = case when p_ok then p_method when proof_method = 'github_signin' then proof_method else null end,
      proof_detail = case when p_ok or proof_method is distinct from 'github_signin' then left(p_detail, 200) else proof_detail end,
      proven_at = case when p_ok then now() when proof_method = 'github_signin' then proven_at else null end,
      checked_at = now()
    where id = p_id returning user_id into v_user;
  elsif p_target = 'work' then
    if p_method not in ('link_back', 'github_contributor', 'staff') then raise exception 'unknown method %', p_method; end if;
    -- A failed page check never takes away proof from the idea, sign-in or teammates.
    update public.portfolio_items set
      proof_status = case when p_ok then 'proven' when proof_status = 'proven' and proof_method not in ('link_back', 'github_contributor') then proof_status else 'failed' end,
      proof_method = case when p_ok then p_method when proof_status = 'proven' and proof_method not in ('link_back', 'github_contributor') then proof_method else null end,
      proof_detail = case when p_ok then left(p_detail, 200) when proof_status = 'proven' and proof_method not in ('link_back', 'github_contributor') then proof_detail else left(p_detail, 200) end,
      proven_at = case when p_ok then now() when proof_status = 'proven' and proof_method not in ('link_back', 'github_contributor') then proven_at else null end,
      checked_at = now()
    where id = p_id returning user_id into v_user;
  else
    raise exception 'unknown target';
  end if;
  if v_user is not null then
    insert into public.proof_checks (user_id, target, target_id, ok, method, detail)
    values (v_user, p_target, p_id, p_ok, p_method, left(p_detail, 200));
    perform public.woi_refresh_badges(v_user);
  end if;
end $$;

-- A moderator checked it by hand (or takes proof away).
create function public.staff_set_proof(p_target text, p_id uuid, p_proven boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  if p_target = 'link' then
    update public.profile_links set
      proof_status = case when p_proven then 'proven' else 'listed' end,
      proof_method = case when p_proven then 'staff' else null end,
      proof_detail = case when p_proven then coalesce(nullif(left(trim(p_note), 200), ''), 'Checked by the team') else null end,
      proven_at = case when p_proven then now() else null end, checked_at = now()
    where id = p_id;
  elsif p_target = 'work' then
    update public.portfolio_items set
      proof_status = case when p_proven then 'proven' else 'listed' end,
      proof_method = case when p_proven then 'staff' else null end,
      proof_detail = case when p_proven then coalesce(nullif(left(trim(p_note), 200), ''), 'Checked by the team') else null end,
      proven_at = case when p_proven then now() else null end, checked_at = now()
    where id = p_id;
  else
    raise exception 'unknown target';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Badges
-- -----------------------------------------------------------------------------
create table public.badge_catalog (
  key         text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name        text not null,
  family      text not null check (family in ('start', 'build', 'help', 'community', 'proof', 'staff')),
  description text not null,
  how         text not null,
  -- [{"at": 1, "label": "Bronze"}, ...]; null for a badge with no tiers.
  tiers       jsonb,
  unit        text,
  icon        text not null default 'award',
  tone        text not null default 'ranks',
  staff_only  boolean not null default false,
  active      boolean not null default true,
  sort        integer not null default 100
);

create table public.badge_awards (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  badge_key   text not null references public.badge_catalog(key) on update cascade on delete cascade,
  tier        smallint not null default 1 check (tier between 1 and 5),
  progress    integer not null default 0,
  detail      text,
  note        text check (note is null or length(note) <= 200),
  awarded_by  uuid references public.profiles(id) on delete set null,
  earned_at   timestamptz not null default now(),
  tier_at     timestamptz not null default now(),
  unique (user_id, badge_key)
);
create index idx_badge_awards_user on public.badge_awards (user_id);
create index idx_badge_awards_key on public.badge_awards (badge_key, tier desc);

insert into public.badge_catalog (key, name, family, description, how, tiers, unit, icon, tone, staff_only, sort) values
  ('first_idea', 'First idea', 'start', 'Shared an idea with the world.', 'Post your first idea.', null, null, 'lightbulb', 'ideas', false, 10),
  ('profile_ready', 'Ready to build', 'start', 'Set up a profile people can work with.', 'Add a photo, a headline, a short bio, two skills and a link.', null, null, 'user-check', 'you', false, 20),
  ('founding_member', 'Founding member', 'start', 'One of the first 1,000 people on World of Ideas.', 'Join before the first 1,000 members.', null, null, 'flag', 'staff', false, 30),
  ('finisher', 'Finisher', 'build', 'Finished tasks that a teammate confirmed.', 'Finish plan tasks and get them confirmed.', '[{"at":1,"label":"Bronze"},{"at":10,"label":"Silver"},{"at":50,"label":"Gold"}]', 'tasks', 'check-circle', 'needs', false, 40),
  ('milestone_maker', 'Milestone maker', 'build', 'Helped a plan reach a confirmed milestone.', 'Be on the crew when a milestone is confirmed.', '[{"at":1,"label":"Bronze"},{"at":5,"label":"Silver"},{"at":20,"label":"Gold"}]', 'milestones', 'milestone', 'needs', false, 50),
  ('idea_proven', 'Proven idea', 'build', 'Started an idea that people are really building.', 'Start an idea that reaches the Proven stage.', '[{"at":1,"label":"Bronze"},{"at":3,"label":"Silver"},{"at":10,"label":"Gold"}]', 'ideas', 'rocket', 'ideas', false, 60),
  ('reviewer', 'Careful reviewer', 'help', 'Checked other people''s work before it counted.', 'Review proof of work for ideas you steward.', '[{"at":5,"label":"Bronze"},{"at":25,"label":"Silver"},{"at":100,"label":"Gold"}]', 'reviews', 'search-check', 'guide', false, 70),
  ('volunteer', 'Volunteer', 'help', 'Gave time at volunteer days, checked in by the organizer.', 'Volunteer at events and get checked in.', '[{"at":5,"label":"Bronze"},{"at":25,"label":"Silver"},{"at":100,"label":"Gold"}]', 'hours', 'heart-handshake', 'volunteer', false, 80),
  ('organizer', 'Organizer', 'help', 'Ran volunteer days that people showed up to.', 'Host an event where 3 or more people check in.', '[{"at":1,"label":"Bronze"},{"at":5,"label":"Silver"},{"at":20,"label":"Gold"}]', 'events', 'calendar-check', 'volunteer', false, 90),
  ('role_done', 'Role filled', 'help', 'Finished volunteer roles for ideas and clubs.', 'Finish a volunteer role and get it confirmed.', '[{"at":1,"label":"Bronze"},{"at":5,"label":"Silver"},{"at":20,"label":"Gold"}]', 'roles', 'briefcase', 'needs', false, 100),
  ('vouched', 'Vouched for', 'community', 'Teammates vouched for their skills.', 'Work with people who then vouch for your skills.', '[{"at":3,"label":"Bronze"},{"at":10,"label":"Silver"},{"at":30,"label":"Gold"}]', 'teammates', 'thumbs-up', 'people', false, 110),
  ('club_starter', 'Club starter', 'community', 'Started a club that people joined.', 'Start a club that reaches 5 members.', '[{"at":1,"label":"Bronze"},{"at":3,"label":"Silver"},{"at":10,"label":"Gold"}]', 'clubs', 'users', 'clubs', false, 120),
  ('trusted', 'Trusted', 'community', 'Trust earned from confirmed work over time.', 'Earn Trust from confirmed work.', '[{"at":50,"label":"Helper"},{"at":300,"label":"Builder"},{"at":1000,"label":"Pillar"},{"at":3000,"label":"Mentor"}]', 'Trust', 'shield-check', 'ranks', false, 130),
  ('show_your_work', 'Show your work', 'proof', 'Work on their profile with real proof behind it.', 'Add work and prove it: link it to an idea, sign in with GitHub, or ask two teammates.', '[{"at":1,"label":"Bronze"},{"at":5,"label":"Silver"},{"at":15,"label":"Gold"}]', 'proven pieces', 'folder-check', 'you', false, 140),
  ('open_source', 'Open source', 'proof', 'Proved their GitHub account and shared code.', 'Prove your GitHub link and add a proven code project.', null, null, 'git-branch', 'people', false, 150),
  ('founder', 'Founder', 'staff', 'Started World of Ideas.', 'Given by the team.', null, null, 'crown', 'coins', true, 200),
  ('launch_crew', 'Launch crew', 'staff', 'Helped build or test World of Ideas before launch.', 'Given by the team.', null, null, 'sparkles', 'staff', true, 210),
  ('hub_lead', 'Hub lead', 'staff', 'Leads a Local Hub for their city.', 'Given by the team to Local Hub leads.', null, null, 'map-pin', 'clubs', true, 220),
  ('bug_hunter', 'Bug hunter', 'staff', 'Found and reported a real bug or safety issue.', 'Given by the team for a confirmed report.', null, null, 'bug', 'staff', true, 230),
  ('guide_author', 'Field Guide author', 'staff', 'Wrote an official Field Guide chapter.', 'Given by the team.', null, null, 'book-open', 'guide', true, 240);

alter table public.profiles add column showcase_badges text[] not null default '{}';

-- Pinned badges change only through set_showcase_badges().
create function public.woi_protect_showcase_badges()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') and coalesce(current_setting('woi.showcase_ok', true), '') <> 'on' then
    if tg_op = 'INSERT' then new.showcase_badges := '{}'; else new.showcase_badges := old.showcase_badges; end if;
  end if;
  return new;
end $$;
create trigger trg_profiles_protect_showcase before insert or update on public.profiles
  for each row execute function public.woi_protect_showcase_badges();

-- Tier for a value: how many thresholds it has reached (0 = not earned).
create function public.woi_badge_tier(p_tiers jsonb, p_value integer)
returns smallint language sql immutable as $$
  select case when p_tiers is null then (case when coalesce(p_value, 0) > 0 then 1 else 0 end)::smallint
    else (select count(*)::smallint from jsonb_array_elements(p_tiers) t where coalesce(p_value, 0) >= (t ->> 'at')::integer) end;
$$;

create function public.woi_tier_label(p_tiers jsonb, p_tier integer)
returns text language sql immutable as $$
  select case when p_tiers is null or coalesce(p_tier, 0) < 1 then null else p_tiers -> (p_tier - 1) ->> 'label' end;
$$;

-- Order of joining among real (non-demo) members, 1 = first.
create function public.woi_member_number(p_user_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when p.is_seed then null else (
    select count(*)::integer from public.profiles q
    where not q.is_seed and (q.created_at, q.id) <= (p.created_at, p.id)) end
  from public.profiles p where p.id = p_user_id;
$$;

-- Where each rule badge stands for one person: the number its tiers count.
create function public.woi_badge_values(p_user_id uuid)
returns table (badge_key text, value integer, detail text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_p public.profiles;
  v_ev record;
  v_member integer;
begin
  select * into v_p from public.profiles where id = p_user_id;
  if not found then return; end if;
  select
    count(*) filter (where kind = 'task_done') as tasks,
    count(*) filter (where kind = 'milestone_done') as milestones,
    count(*) filter (where kind = 'review') as reviews,
    coalesce(sum(base_points) filter (where kind = 'volunteer_hours'), 0) / 10 as hours,
    count(*) filter (where kind = 'event_organized') as events,
    count(*) filter (where kind = 'role_completed') as roles
  into v_ev
  from public.impact_events where user_id = p_user_id and reversed_at is null;
  v_member := public.woi_member_number(p_user_id);

  return query values
    ('first_idea', (select count(*)::integer from public.ideas where author_id = p_user_id), null::text),
    ('profile_ready', (case when coalesce(v_p.avatar_url, '') <> '' and coalesce(trim(v_p.job), '') <> ''
                             and length(coalesce(trim(v_p.bio), '')) >= 20
                             and greatest(cardinality(v_p.skills), cardinality(v_p.expertise)) >= 2
                             and exists (select 1 from public.profile_links l where l.user_id = p_user_id)
                        then 1 else 0 end), null),
    ('founding_member', (case when v_member is not null and v_member <= 1000 then 1 else 0 end), case when v_member <= 1000 then '#' || v_member end),
    ('finisher', v_ev.tasks::integer, null),
    ('milestone_maker', v_ev.milestones::integer, null),
    ('idea_proven', (select count(*)::integer from public.ideas where author_id = p_user_id and stage = 'proven'), null),
    ('reviewer', v_ev.reviews::integer, null),
    ('volunteer', v_ev.hours::integer, null),
    ('organizer', v_ev.events::integer, null),
    ('role_done', v_ev.roles::integer, null),
    ('vouched', (select count(distinct voucher_id)::integer from public.skill_vouches where user_id = p_user_id), null),
    ('club_starter', (select count(*)::integer from public.groups g
                      where g.leader_id = p_user_id
                        and (select count(*) from public.group_members m where m.group_id = g.id) >= 5), null),
    ('trusted', public.woi_trust_score(p_user_id), null),
    ('show_your_work', (select count(*)::integer from public.portfolio_items where user_id = p_user_id and proof_status = 'proven'), null),
    ('open_source', (case when exists (select 1 from public.profile_links where user_id = p_user_id and kind = 'github' and proof_status = 'proven')
                           and exists (select 1 from public.portfolio_items where user_id = p_user_id and proof_status = 'proven'
                                       and (kind = 'code' or public.woi_github_repo(url) is not null))
                      then 1 else 0 end), null);
end $$;

-- Brings one person's rule badges up to date: new badges, higher tiers, and
-- badges whose work was reversed. Staff badges are left alone. Returns how
-- many badges or tiers were newly earned.
create function public.woi_refresh_badges(p_user_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_tier smallint;
  v_old public.badge_awards;
  v_new integer := 0;
  v_quiet boolean := coalesce(current_setting('woi.badges_quiet', true), '') = 'on';
  v_seed boolean;
  v_label text;
begin
  if p_user_id is null then return 0; end if;
  select is_seed into v_seed from public.profiles where id = p_user_id;
  if not found then return 0; end if;
  for r in
    select v.badge_key, v.value, v.detail, c.tiers, c.name
    from public.woi_badge_values(p_user_id) v
    join public.badge_catalog c on c.key = v.badge_key and c.active and not c.staff_only
  loop
    v_tier := public.woi_badge_tier(r.tiers, r.value);
    select * into v_old from public.badge_awards where user_id = p_user_id and badge_key = r.badge_key;
    if v_tier = 0 then
      if v_old.id is not null and v_old.awarded_by is null then
        delete from public.badge_awards where id = v_old.id;
      end if;
      continue;
    end if;
    if v_old.id is null then
      insert into public.badge_awards (user_id, badge_key, tier, progress, detail)
      values (p_user_id, r.badge_key, v_tier, r.value, r.detail);
      v_new := v_new + 1;
    elsif v_old.tier <> v_tier or v_old.progress <> r.value or v_old.detail is distinct from r.detail then
      update public.badge_awards set tier = v_tier, progress = r.value, detail = r.detail,
             tier_at = case when v_tier <> v_old.tier then now() else tier_at end
      where id = v_old.id;
      if v_tier > v_old.tier then v_new := v_new + 1; end if;
    end if;
    if (v_old.id is null or v_tier > v_old.tier) and not v_quiet and not coalesce(v_seed, false) then
      v_label := public.woi_tier_label(r.tiers, v_tier);
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (p_user_id, null, 'badge',
              'You earned the ' || r.name || coalesce(' (' || v_label || ')', '') || ' badge.',
              '/?profile=' || p_user_id || '&tab=badges&badge=' || r.badge_key);
    end if;
  end loop;
  -- Pins point only at badges they still have.
  update public.profiles p set showcase_badges = coalesce((
      select array_agg(k order by o) from unnest(p.showcase_badges) with ordinality s(k, o)
      where exists (select 1 from public.badge_awards a where a.user_id = p.id and a.badge_key = s.k)), '{}')
  where p.id = p_user_id and cardinality(p.showcase_badges) > 0
    and exists (select 1 from unnest(p.showcase_badges) k
                where not exists (select 1 from public.badge_awards a where a.user_id = p.id and a.badge_key = k));
  return v_new;
end $$;

create function public.woi_refresh_all_badges()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  perform set_config('woi.badges_quiet', 'on', true);
  for r in select id from public.profiles order by created_at loop
    n := n + public.woi_refresh_badges(r.id);
  end loop;
  return n;
end $$;

create function public.refresh_my_badges()
returns integer language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return 0; end if;
  return public.woi_refresh_badges(auth.uid());
end $$;

create function public.set_showcase_badges(p_keys text[])
returns text[] language plpgsql security definer set search_path = public as $$
declare v_keys text[] := '{}'; k text;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  foreach k in array coalesce(p_keys, '{}') loop
    if not exists (select 1 from public.badge_awards where user_id = auth.uid() and badge_key = k) then
      raise exception 'You can only pin badges you have earned.';
    end if;
    if not k = any(v_keys) then v_keys := v_keys || k; end if;
  end loop;
  if cardinality(v_keys) > 3 then raise exception 'Pin up to 3 badges.'; end if;
  perform set_config('woi.showcase_ok', 'on', true);
  update public.profiles set showcase_badges = v_keys where id = auth.uid();
  perform set_config('woi.showcase_ok', '', true);
  return v_keys;
end $$;

create function public.admin_award_badge(p_user_id uuid, p_key text, p_note text default null)
returns public.badge_awards language plpgsql security definer set search_path = public as $$
declare v_row public.badge_awards; v_name text;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select name into v_name from public.badge_catalog where key = p_key and staff_only;
  if v_name is null then raise exception 'Only team badges can be given by hand. The others are earned.'; end if;
  insert into public.badge_awards (user_id, badge_key, tier, progress, note, awarded_by)
  values (p_user_id, p_key, 1, 1, nullif(left(trim(coalesce(p_note, '')), 200), ''), auth.uid())
  on conflict (user_id, badge_key) do update set note = excluded.note, awarded_by = excluded.awarded_by
  returning * into v_row;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_user_id, null, 'badge', 'The team gave you the ' || v_name || ' badge.',
          '/?profile=' || p_user_id || '&tab=badges&badge=' || p_key);
  return v_row;
end $$;

create function public.admin_remove_badge(p_user_id uuid, p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if not exists (select 1 from public.badge_catalog where key = p_key and staff_only) then
    raise exception 'Earned badges follow the work. Reverse the points instead.';
  end if;
  delete from public.badge_awards where user_id = p_user_id and badge_key = p_key;
  perform public.woi_refresh_badges(p_user_id);
end $$;

-- --- Keeping badges current --------------------------------------------------
create function public.woi_badges_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_old uuid;
begin
  if tg_table_name = 'impact_events' or tg_table_name = 'skill_vouches'
     or tg_table_name = 'profile_links' or tg_table_name = 'portfolio_items' then
    v_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  elsif tg_table_name = 'ideas' then
    v_user := case when tg_op = 'DELETE' then old.author_id else new.author_id end;
    if tg_op = 'UPDATE' and old.author_id is distinct from new.author_id then v_old := old.author_id; end if;
  elsif tg_table_name = 'group_members' then
    select leader_id into v_user from public.groups where id = case when tg_op = 'DELETE' then old.group_id else new.group_id end;
  elsif tg_table_name = 'profiles' then
    v_user := new.id;
  end if;
  perform public.woi_refresh_badges(v_user);
  if v_old is not null then perform public.woi_refresh_badges(v_old); end if;
  return null;
end $$;

create trigger trg_badges_impact after insert or update of reversed_at, points or delete on public.impact_events
  for each row execute function public.woi_badges_after_change();
create trigger trg_badges_ideas after insert or update of stage, author_id or delete on public.ideas
  for each row execute function public.woi_badges_after_change();
create trigger trg_badges_vouches after insert or delete on public.skill_vouches
  for each row execute function public.woi_badges_after_change();
create trigger trg_badges_group_members after insert or delete on public.group_members
  for each row execute function public.woi_badges_after_change();
create trigger trg_badges_links after insert or update of url, proof_status or delete on public.profile_links
  for each row execute function public.woi_badges_after_change();
create trigger trg_badges_portfolio after insert or update of proof_status, kind, url or delete on public.portfolio_items
  for each row execute function public.woi_badges_after_change();
create trigger trg_badges_profiles after update of avatar_url, bio, job, skills, expertise on public.profiles
  for each row execute function public.woi_badges_after_change();

-- -----------------------------------------------------------------------------
-- 7. Reading a profile
-- -----------------------------------------------------------------------------
create function public.woi_badge_json(p_award public.badge_awards, p_cat public.badge_catalog, p_pinned text[])
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'key', p_cat.key, 'name', p_cat.name, 'family', p_cat.family, 'description', p_cat.description,
    'how', p_cat.how, 'icon', p_cat.icon, 'tone', p_cat.tone, 'unit', p_cat.unit, 'staff', p_cat.staff_only,
    'tier', p_award.tier, 'tier_label', public.woi_tier_label(p_cat.tiers, p_award.tier),
    'tier_count', coalesce(jsonb_array_length(p_cat.tiers), 1),
    'next_at', case when p_cat.tiers is null then null else (p_cat.tiers -> p_award.tier ->> 'at')::integer end,
    'next_label', case when p_cat.tiers is null then null else p_cat.tiers -> p_award.tier ->> 'label' end,
    'progress', p_award.progress, 'detail', p_award.detail, 'note', p_award.note,
    'earned_at', p_award.earned_at, 'tier_at', p_award.tier_at,
    'pinned', p_cat.key = any(coalesce(p_pinned, '{}')));
$$;

-- Everything the profile page shows beyond the profile row, in one call.
create function public.get_profile_showcase(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_p      public.profiles;
  v_self   boolean := auth.uid() is not null and auth.uid() = p_user_id;
  v_staff  boolean := public.woi_is_admin_or_moderator(auth.uid());
  v_trust  integer;
  v_links  boolean;
begin
  select * into v_p from public.profiles where id = p_user_id;
  if not found or (v_p.is_banned and not v_self and not v_staff) then return null; end if;
  v_trust := public.woi_trust_score(p_user_id);
  v_links := v_self or v_staff or public.woi_links_visible(p_user_id);

  return jsonb_build_object(
    'user_id', p_user_id,
    'is_self', v_self,
    'member_number', public.woi_member_number(p_user_id),
    'joined_at', v_p.created_at,
    'proof_code', case when v_self then public.woi_proof_code(p_user_id) end,
    'github_login', case when v_self then public.woi_github_login(p_user_id) end,
    'links', case when not v_links then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'kind', l.kind, 'url', l.url, 'label', l.label, 'position', l.position,
        'proof_status', l.proof_status, 'proof_method', l.proof_method, 'proof_detail', l.proof_detail,
        'proven_at', l.proven_at, 'checked_at', case when v_self then l.checked_at end
      ) order by l.position, l.created_at), '[]'::jsonb)
      from public.profile_links l
      where l.user_id = p_user_id) end,
    'work', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', w.id, 'kind', w.kind, 'title', w.title, 'summary', w.summary, 'url', w.url,
        'image_url', w.image_url, 'role', w.role, 'started_on', w.started_on, 'ended_on', w.ended_on,
        'skills', to_jsonb(w.skills), 'idea_id', w.idea_id, 'idea_title', i.title, 'group_id', w.group_id,
        'group_name', g.name, 'featured', w.featured, 'position', w.position,
        'proof_status', w.proof_status, 'proof_method', w.proof_method, 'proof_detail', w.proof_detail,
        'proven_at', w.proven_at,
        'confirmed', (select coalesce(jsonb_agg(jsonb_build_object('id', cp.id, 'name', cp.display_name,
                              'avatar', cp.avatar_url, 'note', c.note) order by c.responded_at), '[]'::jsonb)
                      from public.portfolio_confirmations c join public.profiles cp on cp.id = c.confirmer_id and not cp.is_banned
                      where c.item_id = w.id and c.status = 'confirmed'),
        'asked', case when v_self then (select coalesce(jsonb_agg(jsonb_build_object('id', cp.id, 'name', cp.display_name,
                              'status', c.status) order by c.created_at), '[]'::jsonb)
                      from public.portfolio_confirmations c join public.profiles cp on cp.id = c.confirmer_id
                      where c.item_id = w.id and c.status <> 'confirmed') end,
        'my_answer', case when auth.uid() is not null and not v_self then
                      (select c.status from public.portfolio_confirmations c where c.item_id = w.id and c.confirmer_id = auth.uid()) end
      ) order by w.featured desc, w.position, coalesce(w.ended_on, w.started_on, w.created_at::date) desc), '[]'::jsonb)
      from public.portfolio_items w
      left join public.ideas i on i.id = w.idea_id
      left join public.groups g on g.id = w.group_id and g.is_public
      where w.user_id = p_user_id),
    'badges', (
      select coalesce(jsonb_agg(public.woi_badge_json(a, c, v_p.showcase_badges) order by c.staff_only desc, a.tier desc, c.sort), '[]'::jsonb)
      from public.badge_awards a join public.badge_catalog c on c.key = a.badge_key and c.active
      where a.user_id = p_user_id),
    'showcase', to_jsonb(v_p.showcase_badges),
    'progress', case when v_self then (
      select coalesce(jsonb_agg(jsonb_build_object('key', v.badge_key, 'value', v.value) order by c.sort), '[]'::jsonb)
      from public.woi_badge_values(p_user_id) v join public.badge_catalog c on c.key = v.badge_key and c.active) end,
    'to_answer', case when v_self then (
      select coalesce(jsonb_agg(jsonb_build_object('item_id', w.id, 'title', w.title, 'owner_id', o.id,
                     'owner_name', o.display_name, 'owner_avatar', o.avatar_url, 'asked_at', c.created_at)
                     order by c.created_at desc), '[]'::jsonb)
      from public.portfolio_confirmations c
      join public.portfolio_items w on w.id = c.item_id
      join public.profiles o on o.id = w.user_id and not o.is_banned
      where c.confirmer_id = p_user_id and c.status = 'asked') end,
    'stats', jsonb_build_object(
      'ideas', (select count(*) from public.ideas where author_id = p_user_id),
      'impact_points', v_p.impact_points,
      'trust_score', v_trust,
      'trust_level', public.woi_trust_level(v_trust),
      'proven_links', (select count(*) from public.profile_links where user_id = p_user_id and proof_status = 'proven'),
      'work', (select count(*) from public.portfolio_items where user_id = p_user_id),
      'proven_work', (select count(*) from public.portfolio_items where user_id = p_user_id and proof_status = 'proven'),
      'badges', (select count(*) from public.badge_awards where user_id = p_user_id))
  );
end $$;

-- What a share card shows for a profile (and optionally one badge they earned).
-- Public, cached by the share endpoints.
create function public.get_profile_card(p_user_id uuid, p_badge text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_p public.profiles;
  v_trust integer;
begin
  select * into v_p from public.profiles where id = p_user_id and not is_banned;
  if not found then return null; end if;
  v_trust := public.woi_trust_score(p_user_id);
  return jsonb_build_object(
    'id', v_p.id, 'display_name', v_p.display_name, 'username', v_p.username, 'handle', v_p.handle,
    'avatar_url', v_p.avatar_url, 'border_color', v_p.border_color, 'bio', v_p.bio, 'job', v_p.job,
    'location', v_p.location, 'is_verified', v_p.is_verified,
    'followers_count', v_p.followers_count, 'influence', v_p.influence, 'submissions', v_p.submissions,
    'impact_points', v_p.impact_points,
    'ideas', (select count(*) from public.ideas where author_id = p_user_id),
    'trust_level', public.woi_trust_level(v_trust),
    'member_number', public.woi_member_number(p_user_id),
    'proven_links', (select count(*) from public.profile_links where user_id = p_user_id and proof_status = 'proven'),
    'proven_work', (select count(*) from public.portfolio_items where user_id = p_user_id and proof_status = 'proven'),
    'featured_work', (select w.title from public.portfolio_items w where w.user_id = p_user_id
                      order by w.featured desc, (w.proof_status = 'proven') desc, w.position, w.created_at desc limit 1),
    'badge_count', (select count(*) from public.badge_awards where user_id = p_user_id),
    'badges', (
      select coalesce(jsonb_agg(jsonb_build_object('key', c.key, 'name', c.name, 'icon', c.icon, 'tone', c.tone,
                     'tier', a.tier, 'tier_label', public.woi_tier_label(c.tiers, a.tier)) order by x.o), '[]'::jsonb)
      from (select k, o from unnest(case when cardinality(v_p.showcase_badges) > 0 then v_p.showcase_badges
              else array(select a2.badge_key from public.badge_awards a2 join public.badge_catalog c2 on c2.key = a2.badge_key
                         where a2.user_id = p_user_id order by c2.staff_only desc, a2.tier desc, c2.sort limit 3) end)
            with ordinality u(k, o)) x
      join public.badge_awards a on a.user_id = p_user_id and a.badge_key = x.k
      join public.badge_catalog c on c.key = a.badge_key and c.active),
    'badge', case when p_badge is null then null else (
      select public.woi_badge_json(a, c, v_p.showcase_badges)
      from public.badge_awards a join public.badge_catalog c on c.key = a.badge_key and c.active
      where a.user_id = p_user_id and a.badge_key = p_badge) end
  );
end $$;

-- -----------------------------------------------------------------------------
-- 8. Security
-- -----------------------------------------------------------------------------
alter table public.profile_links enable row level security;
alter table public.portfolio_items enable row level security;
alter table public.portfolio_confirmations enable row level security;
alter table public.proof_checks enable row level security;
alter table public.badge_catalog enable row level security;
alter table public.badge_awards enable row level security;

create policy profile_links_select on public.profile_links for select
  using (user_id = auth.uid() or public.woi_links_visible(user_id));
create policy profile_links_insert on public.profile_links for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());
create policy profile_links_update on public.profile_links for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.woi_can_post());
create policy profile_links_delete on public.profile_links for delete to authenticated
  using (user_id = auth.uid());

create policy portfolio_items_select on public.portfolio_items for select
  using (user_id = auth.uid() or not public.woi_showcase_hidden(user_id));
create policy portfolio_items_insert on public.portfolio_items for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());
create policy portfolio_items_update on public.portfolio_items for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.woi_can_post());
create policy portfolio_items_delete on public.portfolio_items for delete to authenticated
  using (user_id = auth.uid());

-- Confirmations are public once given; asks are private to the two people.
create policy portfolio_confirmations_select on public.portfolio_confirmations for select
  using (status = 'confirmed' or confirmer_id = auth.uid()
         or exists (select 1 from public.portfolio_items i where i.id = item_id and i.user_id = auth.uid()));
create policy proof_checks_select on public.proof_checks for select using (user_id = auth.uid());
create policy badge_catalog_select on public.badge_catalog for select using (true);
create policy badge_awards_select on public.badge_awards for select
  using (not public.woi_showcase_hidden(user_id) or user_id = auth.uid());

revoke all on public.profile_links, public.portfolio_items, public.portfolio_confirmations,
  public.proof_checks, public.badge_catalog, public.badge_awards from anon, authenticated;
grant select on public.profile_links, public.portfolio_items, public.portfolio_confirmations,
  public.badge_catalog, public.badge_awards to anon, authenticated;
grant select on public.proof_checks to authenticated;
grant insert, update, delete on public.profile_links, public.portfolio_items to authenticated;
grant all on public.profile_links, public.portfolio_items, public.portfolio_confirmations,
  public.proof_checks, public.badge_catalog, public.badge_awards to service_role;

revoke execute on function
  public.woi_proof_code(uuid), public.woi_github_login(uuid), public.woi_github_match(uuid, text), public.woi_is_minor(uuid),
  public.woi_showcase_hidden(uuid), public.woi_links_visible(uuid),
  public.woi_profile_links_guard(), public.woi_worked_on_idea(uuid, uuid),
  public.woi_portfolio_instant_proof(public.portfolio_items), public.woi_portfolio_guard(),
  public.woi_recount_confirmations(uuid), public.ask_work_confirmation(uuid, uuid),
  public.respond_work_confirmation(uuid, boolean, text), public.check_my_proof(text, uuid),
  public.woi_record_proof(text, uuid, boolean, text, text), public.staff_set_proof(text, uuid, boolean, text),
  public.woi_protect_showcase_badges(), public.woi_badge_tier(jsonb, integer), public.woi_tier_label(jsonb, integer),
  public.woi_member_number(uuid), public.woi_badge_values(uuid), public.woi_refresh_badges(uuid),
  public.woi_refresh_all_badges(), public.refresh_my_badges(), public.set_showcase_badges(text[]),
  public.admin_award_badge(uuid, text, text), public.admin_remove_badge(uuid, text),
  public.woi_badges_after_change(),
  public.woi_badge_json(public.badge_awards, public.badge_catalog, text[]),
  public.get_profile_showcase(uuid), public.get_profile_card(uuid, text)
  from public, anon, authenticated;

-- Used inside row rules and the save checks, so the browser roles need them.
-- woi_github_match and woi_is_minor only answer about the caller themselves.
grant execute on function
  public.woi_showcase_hidden(uuid), public.woi_links_visible(uuid),
  public.woi_badge_tier(jsonb, integer), public.woi_tier_label(jsonb, integer),
  public.get_profile_showcase(uuid), public.get_profile_card(uuid, text)
  to anon, authenticated;
grant execute on function
  public.woi_github_match(uuid, text), public.woi_is_minor(uuid), public.woi_worked_on_idea(uuid, uuid),
  public.woi_portfolio_instant_proof(public.portfolio_items)
  to authenticated;
grant execute on function
  public.ask_work_confirmation(uuid, uuid), public.respond_work_confirmation(uuid, boolean, text),
  public.check_my_proof(text, uuid), public.staff_set_proof(text, uuid, boolean, text),
  public.refresh_my_badges(), public.set_showcase_badges(text[]),
  public.admin_award_badge(uuid, text, text), public.admin_remove_badge(uuid, text)
  to authenticated;
grant execute on function
  public.woi_record_proof(text, uuid, boolean, text, text), public.woi_refresh_all_badges(),
  public.woi_refresh_badges(uuid), public.woi_proof_code(uuid), public.woi_github_login(uuid)
  to service_role;

-- -----------------------------------------------------------------------------
-- 9. Old links and today's badges
-- -----------------------------------------------------------------------------
-- profiles.links (from the old profile editor) becomes rows here once.
insert into public.profile_links (user_id, url, label, position, is_seed)
select p.id, l.url, l.label, (row_number() over (partition by p.id order by l.o))::smallint, p.is_seed
from public.profiles p
cross join lateral (
  select trim(coalesce(case jsonb_typeof(e) when 'string' then e #>> '{}' else e ->> 'url' end, '')) as url,
         nullif(left(trim(coalesce(case when jsonb_typeof(e) = 'object' then e ->> 'label' end, '')), 60), '') as label,
         o
  from jsonb_array_elements(case when jsonb_typeof(p.links) = 'array' then p.links else '[]'::jsonb end) with ordinality x(e, o)
) l
where public.woi_valid_https(l.url, 300)
on conflict (user_id, url) do nothing;

select public.woi_refresh_all_badges();
