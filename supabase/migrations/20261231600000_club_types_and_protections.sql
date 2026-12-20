-- =============================================================================
-- World of Ideas: club types, public clubs, read-only mode, links area,
-- creation protections, a tamper-evident governance log, announcements and
-- mentions, and live updates for club chat and direct messages.
--
-- Builds on 20261226100000_team_spaces.sql. In short:
--   1. Club types (kind): idea_team, cause, local, org, official.
--   2. Every club is public: anyone can read its chat, forum, files and votes.
--   3. Who can post (posting): members, leads (read-only for members) or
--      closed (read-only for everyone, no new members). Member-run clubs
--      change it by vote.
--   4. Protections on creating and renaming clubs: name rules, protected and
--      offensive names, one club per name, the safety check, account age and
--      daily limits, and rules per type.
--   5. A links area: pinned links with a kind, and unsafe links refused
--      (passwords in links, bare IP addresses, lookalike letters, shorteners).
--   6. The governance log becomes a hash chain anyone can check, and settings
--      changes are logged.
--   7. Announcements and @mentions notify people.
--   8. Live updates: tiny "changed" hints on private Realtime Broadcast topics
--      club:<id> (anyone may listen, clubs are public) and user:<id> (only that
--      person). Nobody can send on them from a browser.
--
-- Direct browser writes are told apart from server functions the usual way:
-- current_user is 'authenticated' or 'anon' only in SECURITY INVOKER code
-- running for a browser request.
-- =============================================================================

-- =============================================================================
-- 1. Club types and settings
-- =============================================================================
alter table public.groups
  add column if not exists kind       text not null default 'cause',
  add column if not exists idea_id    uuid references public.ideas(id) on delete set null,
  add column if not exists place      text,
  add column if not exists posting    text not null default 'members',
  add column if not exists name_key   text,
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

alter table public.groups
  add constraint groups_kind_check    check (kind in ('idea_team', 'cause', 'local', 'org', 'official')),
  add constraint groups_posting_check check (posting in ('members', 'leads', 'closed')),
  add constraint groups_place_len     check (place is null or char_length(place) between 2 and 80);

update public.groups set created_by = leader_id where created_by is null;

-- One club per name (compared the way usernames are: case, spacing and
-- lookalike letters ignored). Older duplicates keep their names but don't
-- block the first one.
update public.groups set name_key = nullif(public.woi_name_key(name), '');
update public.groups g set name_key = null
where g.name_key is not null and exists (
  select 1 from public.groups o
  where o.name_key = g.name_key and (o.created_at, o.id) < (g.created_at, g.id));
create unique index if not exists groups_name_key_unique on public.groups (name_key) where name_key is not null;
-- One team per idea.
create unique index if not exists groups_one_team_per_idea on public.groups (idea_id) where kind = 'idea_team' and idea_id is not null;
create index if not exists idx_groups_kind on public.groups (kind);
create index if not exists idx_groups_created_by on public.groups (created_by, created_at desc);

-- Every club is public, and its name key follows its name. Runs for every
-- writer, before the checks below.
create function public.woi_groups_shape()
returns trigger language plpgsql set search_path = public as $$
begin
  new.is_public := true;
  new.name := regexp_replace(trim(coalesce(new.name, '')), '\s+', ' ', 'g');
  new.name_key := nullif(public.woi_name_key(new.name), '');
  if new.kind <> 'idea_team' then
    new.idea_id := null;
  end if;
  new.place := nullif(regexp_replace(trim(coalesce(new.place, '')), '\s+', ' ', 'g'), '');
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid(), new.leader_id);
  else
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

drop trigger if exists trg_groups_a_shape on public.groups;
create trigger trg_groups_a_shape
before insert or update on public.groups
for each row execute function public.woi_groups_shape();

-- Is this name taken by another club? (Clubs are public, but the check runs
-- inside triggers, so it reads the table directly.)
create function public.woi_club_name_taken(p_name text, p_except uuid default null)
returns text language sql stable security definer set search_path = public as $$
  select g.name from public.groups g
  where g.name_key = nullif(public.woi_name_key(p_name), '') and g.id is distinct from p_except
  limit 1;
$$;

-- Why p_user can't give a club this name and type, or null when they can.
-- p_new: the club is being created (account age and daily limits apply).
create function public.woi_club_create_problem(
  p_user uuid, p_name text, p_kind text, p_idea_id uuid, p_place text,
  p_new boolean, p_except uuid default null, p_check_name boolean default true)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_name    text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_staff   boolean := public.woi_is_admin_or_moderator(p_user);
  v_problem text;
  v_taken   text;
  v_idea    record;
  v_team    text;
  v_age     interval;
begin
  if p_user is null then
    return 'Sign in to start a club.';
  end if;
  if p_check_name then
    if char_length(v_name) < 3 or char_length(v_name) > 60 then
      return 'Club names are 3 to 60 characters.';
    end if;
    if v_name ~* '(https?://|www\.|\m[a-z0-9-]+\.(com|org|net|io|co|xyz|ly|gg|app|dev|me|info|biz)\M)' then
      return 'Leave web addresses out of the club name. Add them to the club''s Links instead.';
    end if;
    if v_name !~ '[[:alnum:]]' then
      return 'Club names need at least one letter or number.';
    end if;
    v_problem := public.woi_identity_problem(v_name, p_user, 'display_name');
    if v_problem is not null then
      return v_problem;
    end if;
    v_taken := public.woi_club_name_taken(v_name, p_except);
    if v_taken is not null then
      return format('There''s already a club called "%s". Join it, or pick a name of your own.', v_taken);
    end if;
  end if;

  case coalesce(p_kind, 'cause')
    when 'official' then
      if not public.woi_is_admin(p_user) then
        return 'Official clubs are run by the World of Ideas team.';
      end if;
    when 'org' then
      if not v_staff and not coalesce((select is_verified from public.profiles where id = p_user), false) then
        return 'Organization clubs need a verified account, so nobody can pose as an organization. Request verification from your profile, or start a cause club for now.';
      end if;
    when 'local' then
      if char_length(coalesce(trim(p_place), '')) < 2 then
        return 'Say where this local club meets: a town, city or neighbourhood.';
      end if;
    when 'idea_team' then
      if p_idea_id is null then
        return 'Pick the idea this team will run.';
      end if;
      select id, title, author_id into v_idea from public.ideas where id = p_idea_id;
      if not found then
        return 'That idea wasn''t found.';
      end if;
      if v_idea.author_id is distinct from p_user and not v_staff then
        return 'Only the person who posted an idea can start its team. Ask them to start one, or join the team it already has.';
      end if;
      select name into v_team from public.groups
      where kind = 'idea_team' and idea_id = p_idea_id and id is distinct from p_except limit 1;
      if v_team is not null then
        return format('This idea already has a team: %s.', v_team);
      end if;
    when 'cause' then
      null;
    else
      return 'Pick a club type.';
  end case;

  if p_new and not v_staff then
    select now() - created_at into v_age from public.profiles where id = p_user;
    if coalesce(v_age, interval '0') < interval '3 days'
       and exists (select 1 from public.groups where created_by = p_user) then
      return 'New accounts can start one club in their first 3 days.';
    end if;
    if (select count(*) from public.groups where created_by = p_user and created_at > now() - interval '1 day') >= 2 then
      return 'You can start up to 2 clubs a day.';
    end if;
    if (select count(*) from public.groups where leader_id = p_user) >= 10 then
      return 'You lead 10 clubs already. Hand one over before starting another.';
    end if;
  end if;
  return null;
end $$;

-- Checks a browser insert or rename. Runs as the caller (see the header).
create function public.woi_groups_create_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_problem text;
  v_hold    text;
  v_name_changed boolean := tg_op = 'INSERT' or new.name is distinct from old.name;
  v_type_changed boolean := tg_op = 'INSERT' or new.kind is distinct from old.kind
                            or new.idea_id is distinct from old.idea_id or new.place is distinct from old.place;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if char_length(coalesce(new.description, '')) > 2000 then
    raise exception 'Keep the club description under 2,000 characters.';
  end if;
  if v_name_changed or v_type_changed then
    v_problem := public.woi_club_create_problem(v_uid, new.name, new.kind, new.idea_id, new.place,
                                                tg_op = 'INSERT', new.id, v_name_changed);
    if v_problem is not null then
      raise exception '%', v_problem;
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := v_uid;
    -- Official clubs start as announcement boards; their leads can open them up.
    if new.kind = 'official' then
      new.posting := 'leads';
    end if;
  end if;
  if tg_op = 'INSERT' or new.name is distinct from old.name or new.description is distinct from old.description then
    v_hold := public.woi_safety_match('group', new.id::text, v_uid, coalesce(new.name, '') || ' ' || coalesce(new.description, ''));
    if v_hold is not null then
      raise exception 'This club''s name or description may break the rule on %. Please change it.', public.woi_safety_label(v_hold);
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_groups_b_create_guard on public.groups;
create trigger trg_groups_b_create_guard
before insert or update of name, description, kind, idea_id, place on public.groups
for each row execute function public.woi_groups_create_guard();

-- For the create form: the same checks, before anything is saved, plus clubs
-- with similar names to join instead.
create function public.club_creation_check(p_name text, p_kind text default 'cause',
                                           p_idea_id uuid default null, p_place text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_key text := coalesce(public.woi_name_key(p_name), '');
begin
  return jsonb_build_object(
    'problem', public.woi_club_create_problem(auth.uid(), p_name, p_kind, p_idea_id, p_place, true),
    'similar', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind) order by s.name)
      from (select g.id, g.name, g.kind from public.groups g
            where char_length(v_key) >= 4 and g.name_key is not null
              and (position(v_key in g.name_key) > 0 or position(g.name_key in v_key) > 0
                   or left(g.name_key, 6) = left(v_key, 6))
            limit 5) s), '[]'::jsonb));
end $$;
revoke execute on function public.club_creation_check(text, text, uuid, text) from public, anon;
grant execute on function public.club_creation_check(text, text, uuid, text) to authenticated;

-- Member-run clubs change who can post, and their type, by vote too.
create or replace function public.woi_groups_guard()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if public.woi_gov_rank(new.governance) < public.woi_gov_rank(old.governance) then
    raise exception 'Taking power back from members needs a passed vote.';
  end if;
  if new.leader_id is distinct from old.leader_id then
    raise exception 'Hand over leadership from the Members tab.';
  end if;
  if old.governance = 'member_run' and (
       new.charter is distinct from old.charter or new.join_policy is distinct from old.join_policy
       or new.vote_days is distinct from old.vote_days or new.quorum_pct is distinct from old.quorum_pct
       or new.min_member_days is distinct from old.min_member_days
       or new.posting is distinct from old.posting or new.kind is distinct from old.kind) then
    raise exception 'In a member-run club the charter and settings change by vote.';
  end if;
  return new;
end $$;

-- Settings changes go in the governance log, so everyone can see who changed
-- what. The club's creation starts its log.
create function public.woi_groups_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_changes jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.woi_group_log(new.id, 'club_created', new.id::text,
      jsonb_build_object('name', new.name, 'kind', new.kind, 'governance', new.governance, 'posting', new.posting));
    return null;
  end if;
  if new.name is distinct from old.name then v_changes := v_changes || jsonb_build_object('name', new.name); end if;
  if new.kind is distinct from old.kind then v_changes := v_changes || jsonb_build_object('kind', new.kind); end if;
  if new.governance is distinct from old.governance then v_changes := v_changes || jsonb_build_object('governance', new.governance); end if;
  if new.join_policy is distinct from old.join_policy then v_changes := v_changes || jsonb_build_object('join_policy', new.join_policy); end if;
  if new.posting is distinct from old.posting then v_changes := v_changes || jsonb_build_object('posting', new.posting); end if;
  if new.vote_days is distinct from old.vote_days then v_changes := v_changes || jsonb_build_object('vote_days', new.vote_days); end if;
  if new.quorum_pct is distinct from old.quorum_pct then v_changes := v_changes || jsonb_build_object('quorum_pct', new.quorum_pct); end if;
  if new.min_member_days is distinct from old.min_member_days then v_changes := v_changes || jsonb_build_object('min_member_days', new.min_member_days); end if;
  if new.charter is distinct from old.charter then v_changes := v_changes || jsonb_build_object('charter', true); end if;
  if new.place is distinct from old.place then v_changes := v_changes || jsonb_build_object('place', new.place); end if;
  if v_changes <> '{}'::jsonb then
    perform public.woi_group_log(new.id, 'settings_changed', null, v_changes);
  end if;
  return null;
end $$;

drop trigger if exists trg_groups_a_log on public.groups;
create trigger trg_groups_a_log
after insert or update on public.groups
for each row execute function public.woi_groups_log();

-- =============================================================================
-- 2. Every club is public
-- =============================================================================
update public.groups set is_public = true where not is_public;

-- Chat: anyone can read, signed in or not. Held messages stay hidden
-- (group_chat_messages_hide_held is unchanged).
drop policy if exists group_chat_messages_select on public.group_chat_messages;
create policy group_chat_messages_select on public.group_chat_messages for select
  to anon, authenticated using (true);
grant select on public.group_chat_messages to anon;

-- Files and links: all public.
create function public.woi_group_files_public()
returns trigger language plpgsql as $$
begin
  new.is_public := true;
  return new;
end $$;
drop trigger if exists trg_group_files_a_public on public.group_files;
create trigger trg_group_files_a_public
before insert or update on public.group_files
for each row execute function public.woi_group_files_public();
update public.group_files set is_public = true where not is_public;

drop policy if exists group_files_select on public.group_files;
create policy group_files_select on public.group_files for select to anon, authenticated using (true);
grant select on public.group_files to anon;

do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    raise notice 'storage schema not found; skipping club-files read policy';
    return;
  end if;
  execute 'drop policy if exists woi_club_files_read on storage.objects';
  execute $p$create policy woi_club_files_read on storage.objects for select
    using (bucket_id = 'club-files' and exists (select 1 from public.group_files f where f.storage_path = name))$p$;
end $$;

-- =============================================================================
-- 3. Who can post: members, leads, or nobody (read-only)
-- =============================================================================
create function public.woi_group_can_post(p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case (select posting from public.groups where id = p_group_id)
    when 'members' then public.is_group_member(p_group_id, p_user_id)
    when 'leads'   then public.can_moderate_group(p_group_id, p_user_id)
    else false
  end;
$$;

-- Browser posts in a club. Argument: the column holding the club id, or
-- 'post_id' for forum replies. A second argument 'react' lets upvotes through
-- in leads-only clubs.
create function public.woi_group_posting_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_group uuid; v_posting text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_argv[0] = 'post_id' then
    select group_id into v_group from public.group_posts where id = (to_jsonb(new)->>'post_id')::uuid;
  else
    v_group := nullif(to_jsonb(new)->>tg_argv[0], '')::uuid;
  end if;
  if v_group is null then
    return new;
  end if;
  v_posting := (public.woi_group_row(v_group)).posting;
  if v_posting = 'closed' then
    raise exception 'This club is read-only now. Nothing new can be added.';
  end if;
  if v_posting = 'leads' and coalesce(tg_argv[1], '') <> 'react'
     and not public.can_moderate_group(v_group, auth.uid()) then
    raise exception 'In this club only leads and moderators post. You can still read, vote and message people.';
  end if;
  return new;
end $$;

create trigger trg_group_chat_zz_posting before insert on public.group_chat_messages
  for each row execute function public.woi_group_posting_guard('group_id');
create trigger trg_group_posts_zz_posting before insert on public.group_posts
  for each row execute function public.woi_group_posting_guard('group_id');
create trigger trg_group_replies_zz_posting before insert on public.group_post_replies
  for each row execute function public.woi_group_posting_guard('post_id');
create trigger trg_group_files_zz_posting before insert on public.group_files
  for each row execute function public.woi_group_posting_guard('group_id');
create trigger trg_group_media_zz_posting before insert on public.group_media
  for each row execute function public.woi_group_posting_guard('group_id');
create trigger trg_group_votes_zz_posting before insert on public.group_post_votes
  for each row execute function public.woi_group_posting_guard('group_id', 'react');

-- A read-only club takes no new members or join requests.
create function public.woi_group_closed_join_guard()
returns trigger language plpgsql set search_path = public as $$
declare g public.groups;
begin
  g := public.woi_group_row(new.group_id);
  if g.posting = 'closed' and new.user_id is distinct from g.leader_id then
    raise exception 'This club is read-only and isn''t taking new members.';
  end if;
  return new;
end $$;
create trigger trg_group_members_zz_closed before insert on public.group_members
  for each row execute function public.woi_group_closed_join_guard();
create trigger trg_group_join_requests_closed before insert on public.group_join_requests
  for each row execute function public.woi_group_closed_join_guard();

-- In a read-only club the only proposal is to reopen it.
create function public.woi_group_closed_proposal_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if (public.woi_group_row(new.group_id)).posting = 'closed'
     and not (new.kind = 'settings' and new.payload ? 'posting') then
    raise exception 'This club is read-only. Members can only propose reopening it (Change settings, who can post).';
  end if;
  return new;
end $$;
create trigger trg_group_proposals_closed before insert on public.group_proposals
  for each row execute function public.woi_group_closed_proposal_guard();

-- Settings proposals can change who can post.
create or replace function public.woi_group_check_proposal(p_group_id uuid, p_kind text, p_payload jsonb)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare v_role text; v_user uuid;
begin
  case p_kind
    when 'general' then return 0.5;
    when 'rule_add' then
      if coalesce(trim(p_payload->>'title'), '') = '' then raise exception 'Give the new rule a title.'; end if;
      if (select count(*) from public.group_rules where group_id = p_group_id) >= 20 then raise exception 'A club can have up to 20 rules.'; end if;
      return 0.6667;
    when 'rule_change', 'rule_remove' then
      if not exists (select 1 from public.group_rules where id = (p_payload->>'rule_id')::uuid and group_id = p_group_id) then
        raise exception 'Pick one of this club''s rules.';
      end if;
      if p_kind = 'rule_change' and coalesce(trim(p_payload->>'title'), '') = '' then raise exception 'Give the rule a title.'; end if;
      return 0.6667;
    when 'charter' then
      if p_payload->>'charter' is null then raise exception 'Include the new charter text.'; end if;
      return 0.6667;
    when 'governance' then
      if coalesce(p_payload->>'mode', '') not in ('led', 'council', 'member_run') then raise exception 'Pick led, council or member-run.'; end if;
      if p_payload->>'mode' = (select governance from public.groups where id = p_group_id) then raise exception 'The club already works that way.'; end if;
      return 0.6667;
    when 'settings' then
      if not (p_payload ?| array['join_policy', 'vote_days', 'quorum_pct', 'min_member_days', 'posting']) then
        raise exception 'Change at least one setting.';
      end if;
      if p_payload ? 'join_policy' and p_payload->>'join_policy' not in ('open', 'request', 'invite') then raise exception 'Unknown join policy.'; end if;
      if p_payload ? 'vote_days' and (p_payload->>'vote_days')::int not between 1 and 14 then raise exception 'Votes last 1 to 14 days.'; end if;
      if p_payload ? 'quorum_pct' and (p_payload->>'quorum_pct')::int not between 1 and 100 then raise exception 'Quorum is 1 to 100 percent.'; end if;
      if p_payload ? 'min_member_days' and (p_payload->>'min_member_days')::int not between 0 and 90 then raise exception 'Membership age is 0 to 90 days.'; end if;
      if p_payload ? 'posting' and p_payload->>'posting' not in ('members', 'leads', 'closed') then
        raise exception 'Pick who can post: members, leads, or nobody (read-only).';
      end if;
      return 0.5;
    when 'role' then
      v_user := (p_payload->>'user_id')::uuid;
      v_role := p_payload->>'role';
      if v_role not in ('leader', 'co_lead', 'moderator', 'member') then raise exception 'Pick a role.'; end if;
      if not public.is_group_member(p_group_id, v_user) then raise exception 'They need to be a member first.'; end if;
      if public.woi_group_role(p_group_id, v_user) = v_role then raise exception 'They already have that role.'; end if;
      if public.woi_group_role(p_group_id, v_user) = 'leader' then raise exception 'Elect a new leader instead.'; end if;
      return 0.5;
    when 'remove_member' then
      v_user := (p_payload->>'user_id')::uuid;
      if not public.is_group_member(p_group_id, v_user) then raise exception 'They are not a member.'; end if;
      if public.woi_group_role(p_group_id, v_user) = 'leader' then raise exception 'Elect a new leader first.'; end if;
      return 0.6667;
    when 'fund_request' then
      if coalesce((p_payload->>'amount_usd')::numeric, 0) <= 0 then raise exception 'Give an amount in US dollars.'; end if;
      if coalesce(trim(p_payload->>'purpose'), '') = '' then raise exception 'Say what the money is for.'; end if;
      return 0.5;
    else raise exception 'Unknown proposal kind %', p_kind;
  end case;
end $$;

create or replace function public.woi_group_apply_proposal(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p record; v_user uuid; v_pos integer;
begin
  select * into p from public.group_proposals where id = p_id;
  case p.kind
    when 'rule_add' then
      select coalesce(max(position), 0) + 1 into v_pos from public.group_rules where group_id = p.group_id;
      insert into public.group_rules (group_id, position, title, body, created_by)
      values (p.group_id, v_pos, left(p.payload->>'title', 120), left(coalesce(p.payload->>'body', ''), 2000), p.author_id);
    when 'rule_change' then
      update public.group_rules set title = left(p.payload->>'title', 120), body = left(coalesce(p.payload->>'body', ''), 2000), updated_at = now()
      where id = (p.payload->>'rule_id')::uuid and group_id = p.group_id;
    when 'rule_remove' then
      delete from public.group_rules where id = (p.payload->>'rule_id')::uuid and group_id = p.group_id;
    when 'charter' then
      update public.groups set charter = left(p.payload->>'charter', 20000), updated_at = now() where id = p.group_id;
    when 'governance' then
      update public.groups set governance = p.payload->>'mode', updated_at = now() where id = p.group_id;
    when 'settings' then
      update public.groups set
        join_policy     = coalesce(p.payload->>'join_policy', join_policy),
        vote_days       = coalesce((p.payload->>'vote_days')::int, vote_days),
        quorum_pct      = coalesce((p.payload->>'quorum_pct')::int, quorum_pct),
        min_member_days = coalesce((p.payload->>'min_member_days')::int, min_member_days),
        posting         = coalesce(p.payload->>'posting', posting),
        updated_at = now()
      where id = p.group_id;
    when 'role' then
      v_user := (p.payload->>'user_id')::uuid;
      if not public.is_group_member(p.group_id, v_user) then return; end if;
      if p.payload->>'role' = 'leader' then
        perform public.woi_group_set_leader(p.group_id, v_user);
      else
        update public.group_members set role = p.payload->>'role' where group_id = p.group_id and user_id = v_user and role <> 'leader';
      end if;
    when 'remove_member' then
      v_user := (p.payload->>'user_id')::uuid;
      delete from public.group_members where group_id = p.group_id and user_id = v_user and role <> 'leader';
    else return;
  end case;
  update public.group_proposals set applied_at = now() where id = p_id;
  perform public.woi_group_log(p.group_id, 'proposal_applied', p_id::text, jsonb_build_object('title', p.title, 'kind', p.kind));
end $$;

-- =============================================================================
-- 4. Links area
-- =============================================================================
alter table public.group_files
  add column if not exists pinned    boolean not null default false,
  add column if not exists link_kind text;
alter table public.group_files
  add constraint group_files_link_kind_check
    check (link_kind is null or link_kind in ('website', 'code', 'docs', 'chat', 'meeting', 'map', 'social', 'other')),
  add constraint group_files_url_len check (url is null or char_length(url) <= 2000) not valid;
create index if not exists idx_group_files_pinned on public.group_files (group_id) where pinned;

-- Why a link can't be shared, or null. Links people can't read at a glance
-- are where scams hide.
create function public.woi_link_problem(p_url text)
returns text language plpgsql immutable set search_path = public as $$
declare v_host text;
begin
  if p_url is null then
    return null;
  end if;
  if p_url !~* '^https://[^\s<>"]+$' then
    return 'Links need to start with https:// and have no spaces.';
  end if;
  if char_length(p_url) > 2000 then
    return 'That link is too long.';
  end if;
  v_host := lower(substring(p_url from '^https://([^/?#]+)'));
  if position('@' in v_host) > 0 then
    return 'Links can''t carry a username or password.';
  end if;
  v_host := regexp_replace(v_host, ':[0-9]+$', '');
  if v_host ~ '^[0-9.]+$' or v_host like '[%' then
    return 'Use the site''s web address, not a bare IP address.';
  end if;
  if v_host !~ '^[a-z0-9.-]+\.[a-z]{2,}$' then
    return 'That doesn''t look like a web address.';
  end if;
  if v_host ~ '(^|\.)xn--' then
    return 'That address uses lookalike letters. Please paste the site''s plain address.';
  end if;
  if v_host in ('bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rb.gy',
                'shorturl.at', 'tiny.cc', 'rebrand.ly', 't.ly', 'v.gd', 'bl.ink', 'lnkd.in', 's.id', 'shorturl.com') then
    return 'Short links hide where they go. Please paste the full address.';
  end if;
  return null;
end $$;

-- Browser links: safe addresses; only leads pin, up to 12 per club.
create function public.woi_group_links_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_problem text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' and new.kind = 'link' then
    v_problem := public.woi_link_problem(new.url);
    if v_problem is not null then
      raise exception '%', v_problem;
    end if;
    new.link_kind := coalesce(new.link_kind, 'other');
  end if;
  if new.kind <> 'link' then
    new.link_kind := null;
    new.pinned := false;
  end if;
  if new.pinned and (tg_op = 'INSERT' or not old.pinned) then
    if not public.woi_can_lead_group(new.group_id, auth.uid()) then
      raise exception 'Only club leads pin links.';
    end if;
    if (select count(*) from public.group_files where group_id = new.group_id and pinned and id <> new.id) >= 12 then
      raise exception 'A club can pin up to 12 links. Unpin one first.';
    end if;
  elsif tg_op = 'UPDATE' and old.pinned and not new.pinned
        and not public.woi_can_lead_group(new.group_id, auth.uid()) then
    raise exception 'Only club leads unpin links.';
  end if;
  return new;
end $$;
create trigger trg_group_files_links before insert or update on public.group_files
  for each row execute function public.woi_group_links_guard();

-- =============================================================================
-- 5. A governance log anyone can check
-- =============================================================================
-- Each entry carries the fingerprint (SHA-256) of the one before it, so
-- changing or removing an old entry breaks every fingerprint after it. The
-- latest fingerprint is shown in the club, so members can note it and compare.
alter table public.group_audit_log
  add column if not exists seq       bigint,
  add column if not exists prev_hash text,
  add column if not exists hash      text;

-- The exact text that is hashed; the app recomputes it in the browser.
create function public.woi_audit_entry_text(p_prev text, p_seq bigint, p_id bigint, p_group uuid, p_actor uuid,
                                            p_action text, p_target text, p_detail jsonb, p_at timestamptz)
returns text language sql immutable as $$
  select coalesce(p_prev, 'genesis') || '|' || p_seq::text || '|' || p_id::text || '|' || p_group::text || '|'
         || coalesce(p_actor::text, '') || '|' || p_action || '|' || coalesce(p_target, '') || '|'
         || coalesce(p_detail, '{}'::jsonb)::text || '|'
         || floor(extract(epoch from p_at) * 1000)::bigint::text;
$$;

create function public.woi_audit_entry_hash(p_prev text, p_seq bigint, p_id bigint, p_group uuid, p_actor uuid,
                                            p_action text, p_target text, p_detail jsonb, p_at timestamptz)
returns text language sql immutable as $$
  select encode(sha256(convert_to(
    public.woi_audit_entry_text(p_prev, p_seq, p_id, p_group, p_actor, p_action, p_target, p_detail, p_at), 'UTF8')), 'hex');
$$;

create function public.woi_group_audit_chain()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_last record;
begin
  -- One writer per club at a time, so entries chain in order.
  perform pg_advisory_xact_lock(hashtextextended('woi_club_log:' || new.group_id::text, 0));
  select seq, hash into v_last from public.group_audit_log
  where group_id = new.group_id order by seq desc nulls last limit 1;
  new.created_at := date_trunc('milliseconds', coalesce(new.created_at, now()));
  new.detail := coalesce(new.detail, '{}'::jsonb);
  new.seq := coalesce(v_last.seq, 0) + 1;
  new.prev_hash := v_last.hash;
  new.hash := public.woi_audit_entry_hash(new.prev_hash, new.seq, new.id, new.group_id, new.actor_id,
                                          new.action, new.target_id, new.detail, new.created_at);
  return new;
end $$;

-- Chain what is already there, oldest first.
alter table public.group_audit_log disable trigger trg_group_audit_no_update;
do $$
declare r record; v_prev text; v_group uuid; v_seq bigint; v_at timestamptz;
begin
  for r in select * from public.group_audit_log order by group_id, id loop
    if v_group is distinct from r.group_id then
      v_group := r.group_id; v_prev := null; v_seq := 0;
    end if;
    v_seq := v_seq + 1;
    v_at := date_trunc('milliseconds', r.created_at);
    update public.group_audit_log
    set created_at = v_at, seq = v_seq, prev_hash = v_prev,
        hash = public.woi_audit_entry_hash(v_prev, v_seq, r.id, r.group_id, r.actor_id, r.action, r.target_id, r.detail, v_at)
    where id = r.id
    returning hash into v_prev;
  end loop;
end $$;
alter table public.group_audit_log enable trigger trg_group_audit_no_update;

create unique index if not exists idx_group_audit_seq on public.group_audit_log (group_id, seq);
create trigger trg_group_audit_chain before insert on public.group_audit_log
  for each row execute function public.woi_group_audit_chain();

-- Checks a club's whole log. Anyone can run it (the log is public).
create function public.club_log_verify(p_group_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record; v_prev text; v_n bigint := 0;
begin
  for r in select * from public.group_audit_log where group_id = p_group_id order by seq loop
    v_n := v_n + 1;
    if r.seq is distinct from v_n or r.prev_hash is distinct from v_prev
       or r.hash is distinct from public.woi_audit_entry_hash(r.prev_hash, r.seq, r.id, r.group_id, r.actor_id,
                                                              r.action, r.target_id, r.detail, r.created_at) then
      return jsonb_build_object('ok', false, 'entries', v_n - 1, 'broken_at', v_n, 'head', v_prev);
    end if;
    v_prev := r.hash;
  end loop;
  return jsonb_build_object('ok', true, 'entries', v_n, 'head', v_prev);
end $$;

-- =============================================================================
-- 6. Announcements and @mentions
-- =============================================================================
-- Members mentioned by handle (@ada_r) get a notification, up to 5 a message.
create function public.woi_club_mentions(p_group uuid, p_author uuid, p_text text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, actor_id, type, message, link)
  select p.id, p_author, 'club_mention',
         coalesce((select display_name from public.profiles where id = p_author), 'Someone') || ' mentioned you in '
           || (select name from public.groups where id = p_group) || ': ' || left(p_text, 120),
         p_link
  from (select distinct lower(m[1]) as h
        from regexp_matches(coalesce(p_text, ''), '(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_]{3,30})', 'g') as m
        limit 5) x
  join public.profiles p on lower(p.handle) = x.h
  where p.id is distinct from p_author
    and public.is_group_member(p_group, p.id)
    and not public.woi_is_blocked(p.id, p_author);
$$;
revoke execute on function public.woi_club_mentions(uuid, uuid, text, text) from public, anon, authenticated;

create function public.woi_club_chat_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare c record; v_name text; v_link text;
begin
  -- People's own posts only: seeds and server jobs don't notify.
  if new.held_at is not null or auth.uid() is null or new.user_id is distinct from auth.uid() then
    return null;
  end if;
  select * into c from public.group_channels where id = new.channel_id;
  select name into v_name from public.groups where id = new.group_id;
  v_link := '/?club=' || new.group_id || '&tab=chat';
  if c.leads_only then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select gm.user_id, new.user_id, 'club_announcement', v_name || ': ' || left(new.text, 160), v_link
    from public.group_members gm
    where gm.group_id = new.group_id and gm.user_id <> new.user_id
    limit 2000;
  else
    perform public.woi_club_mentions(new.group_id, new.user_id, new.text, v_link);
  end if;
  return null;
end $$;
create trigger trg_group_chat_notify after insert on public.group_chat_messages
  for each row execute function public.woi_club_chat_notify();

create function public.woi_club_forum_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_row jsonb := to_jsonb(new); v_group uuid; v_author uuid; v_text text;
begin
  if (v_row->>'held_at') is not null or auth.uid() is null then
    return null;
  end if;
  v_group := (v_row->>'group_id')::uuid;
  v_author := (v_row->>'author_id')::uuid;
  v_text := coalesce(v_row->>'title', '') || ' ' || coalesce(v_row->>'body', '');
  perform public.woi_club_mentions(v_group, v_author, v_text, '/?club=' || v_group || '&tab=forum');
  return null;
end $$;
create trigger trg_group_posts_notify after insert on public.group_posts
  for each row execute function public.woi_club_forum_notify();
create trigger trg_group_replies_notify after insert on public.group_post_replies
  for each row execute function public.woi_club_forum_notify();

-- =============================================================================
-- 7. Live updates (Realtime Broadcast from the database)
-- =============================================================================
-- A tiny "changed" hint goes to club:<id> or user:<id>; the app then re-reads
-- through the normal API, so a hint never carries content. Best effort: if
-- Realtime isn't there (local tests) or fails, the write still goes through.
create function public.woi_club_broadcast()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_row jsonb; v_group text;
begin
  if to_regnamespace('realtime') is null or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  v_group := v_row->>coalesce(tg_argv[1], 'group_id');
  if v_group is null then
    return null;
  end if;
  begin
    perform realtime.send(jsonb_build_object('kind', tg_argv[0], 'channel_id', v_row->>'channel_id'),
                          'changed', 'club:' || v_group, true);
  exception when others then
    null;
  end;
  return null;
end $$;

create trigger trg_group_chat_live after insert or update or delete on public.group_chat_messages
  for each row execute function public.woi_club_broadcast('chat');
create trigger trg_group_posts_live after insert or update or delete on public.group_posts
  for each row execute function public.woi_club_broadcast('forum');
create trigger trg_group_replies_live after insert or update or delete on public.group_post_replies
  for each row execute function public.woi_club_broadcast('forum');
create trigger trg_group_files_live after insert or update or delete on public.group_files
  for each row execute function public.woi_club_broadcast('files');
create trigger trg_group_proposals_live after insert or update on public.group_proposals
  for each row execute function public.woi_club_broadcast('votes');
create trigger trg_group_members_live after insert or update or delete on public.group_members
  for each row execute function public.woi_club_broadcast('members');
create trigger trg_groups_live after update on public.groups
  for each row execute function public.woi_club_broadcast('club', 'id');

-- Direct messages: both people's own topic.
create function public.woi_dm_broadcast()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if to_regnamespace('realtime') is null or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;
  begin
    perform realtime.send(jsonb_build_object('kind', 'dm'), 'changed', 'user:' || new.to_id::text, true);
    if tg_op = 'INSERT' then
      perform realtime.send(jsonb_build_object('kind', 'dm'), 'changed', 'user:' || new.from_id::text, true);
    end if;
  exception when others then
    null;
  end;
  return null;
end $$;
create trigger trg_messages_live after insert or update of read on public.messages
  for each row execute function public.woi_dm_broadcast();

revoke execute on function public.woi_club_broadcast() from public, anon, authenticated;
revoke execute on function public.woi_dm_broadcast() from public, anon, authenticated;
revoke execute on function public.woi_club_chat_notify() from public, anon, authenticated;
revoke execute on function public.woi_club_forum_notify() from public, anon, authenticated;
revoke execute on function public.woi_group_audit_chain() from public, anon, authenticated;
revoke execute on function public.woi_groups_log() from public, anon, authenticated;

-- Who may listen: anyone on club topics (clubs are public), only you on
-- yours. There is no insert policy, so browsers can't send on these topics.
do $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    raise notice 'realtime.messages not found; skipping live-update policies';
    return;
  end if;
  execute 'drop policy if exists woi_club_topics_listen on realtime.messages';
  execute 'drop policy if exists woi_user_topic_listen on realtime.messages';
  execute $p$create policy woi_club_topics_listen on realtime.messages for select to anon, authenticated
    using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) like 'club:%')$p$;
  execute $p$create policy woi_user_topic_listen on realtime.messages for select to authenticated
    using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'user:' || (select auth.uid())::text)$p$;
exception when others then
  raise notice 'could not add live-update policies: %', sqlerrm;
end $$;
