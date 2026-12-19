-- World of Ideas: clubs become team spaces.
--
-- Adds to every club: a join policy, a governance mode, a charter and numbered
-- rules, co-leads and member titles, join requests, chat channels, a forum with
-- replies and upvotes, shared files, proposals with one-member-one-vote voting,
-- and a public, append-only governance log. Also adds two-way connections,
-- "open to" tags, people and club suggestions, and message requests.
--
-- Principles
--   * One member, one vote. Never weighted by coins, money, followers or Trust.
--   * Who may vote is frozen when voting opens: members of 7+ days (club
--     setting) whose accounts are 7+ days old. Mass-joining does nothing.
--   * Governance modes: led (votes advisory), council (rule, role, charter,
--     mode, settings and removal votes bind), member_run (everything binds
--     except fund requests). Leaders can always hand power to members; taking
--     it back needs a passed vote.
--   * Fund requests are always advisory. Money lives with the Idea Fund
--     council (fund_grants.community_vote_ref = 'proposal:<uuid>').
--   * Club leads moderate their club; strikes and bans stay with site staff.
--
-- Direct browser writes are told apart from the functions below the same way
-- the rest of the schema does it: current_user is 'authenticated' or 'anon'
-- for a browser write and the function owner inside SECURITY DEFINER code.

-- =============================================================================
-- 1. Club settings, roles and membership
-- =============================================================================
alter table public.groups
  add column if not exists join_policy     text not null default 'open',
  add column if not exists governance      text not null default 'led',
  add column if not exists charter         text not null default '',
  add column if not exists vote_days       integer not null default 3,
  add column if not exists quorum_pct      integer not null default 20,
  add column if not exists min_member_days integer not null default 7,
  add column if not exists pinned_post_id  uuid;

alter table public.groups
  add constraint groups_join_policy_check     check (join_policy in ('open', 'request', 'invite')),
  add constraint groups_governance_check      check (governance in ('led', 'council', 'member_run')),
  add constraint groups_vote_days_check       check (vote_days between 1 and 14),
  add constraint groups_quorum_pct_check      check (quorum_pct between 1 and 100),
  add constraint groups_min_member_days_check check (min_member_days between 0 and 90),
  add constraint groups_charter_len_check     check (char_length(charter) <= 20000) not valid;

alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members
  add constraint group_members_role_check check (role in ('leader', 'co_lead', 'moderator', 'member')),
  add column if not exists title             text,
  add column if not exists rules_accepted_at timestamptz,
  add column if not exists muted_until       timestamptz;
alter table public.group_members
  add constraint group_members_title_len check (title is null or char_length(title) <= 40);

create function public.woi_gov_rank(p_mode text)
returns integer language sql immutable as $$
  select case p_mode when 'led' then 1 when 'council' then 2 when 'member_run' then 3 else 0 end;
$$;

create function public.woi_group_role(p_group_id uuid, p_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.groups g where g.id = p_group_id and g.leader_id = p_user_id) then 'leader'
    else (select gm.role from public.group_members gm where gm.group_id = p_group_id and gm.user_id = p_user_id)
  end;
$$;

-- Leader or co-lead.
create function public.woi_can_lead_group(p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.woi_group_role(p_group_id, p_user_id) in ('leader', 'co_lead'), false);
$$;

-- Moderators count too (existing helper, now aware of co-leads).
create or replace function public.can_moderate_group(p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.woi_group_role(p_group_id, p_user_id) in ('leader', 'co_lead', 'moderator'), false);
$$;

-- The club row, readable from triggers that run as the browser user.
create function public.woi_group_row(p_group_id uuid)
returns public.groups language sql stable security definer set search_path = public as $$
  select * from public.groups where id = p_group_id;
$$;

create function public.woi_group_is_muted(p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = p_user_id and gm.muted_until > now()
  );
$$;

-- Browser edits to a club: settings that shape power need a vote once a club
-- has handed power to its members.
create function public.woi_groups_guard()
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
       or new.min_member_days is distinct from old.min_member_days) then
    raise exception 'In a member-run club the charter and settings change by vote.';
  end if;
  return new;
end $$;

create trigger trg_groups_guard
before update on public.groups
for each row execute function public.woi_groups_guard();

-- Co-leads may edit the club too (the old policy allowed only the leader).
drop policy if exists groups_update on public.groups;
create policy groups_update on public.groups for update to authenticated
  using (public.woi_can_lead_group(id, auth.uid()))
  with check (public.woi_can_lead_group(id, auth.uid()));

-- Membership guard: join policy, the single leader, and member-run roles.
-- Runs as the caller (not SECURITY DEFINER) so current_user tells a browser
-- write from one made inside the functions below.
create function public.woi_group_members_guard()
returns trigger language plpgsql set search_path = public as $$
declare g public.groups; v_browser boolean := current_user in ('authenticated', 'anon');
begin
  g := public.woi_group_row(new.group_id);
  if new.role = 'leader' and new.user_id is distinct from g.leader_id then
    raise exception 'A club has one leader. Hand over leadership instead.';
  end if;
  if new.user_id = g.leader_id then
    new.role := 'leader';
  end if;
  if tg_op = 'INSERT' then
    -- Joining yourself: only open clubs, or with an invite. Join requests and
    -- invites are accepted through the functions below, which set this flag.
    if new.user_id = auth.uid() and new.user_id is distinct from g.leader_id
       and g.join_policy <> 'open'
       and coalesce(current_setting('woi.group_join_ok', true), '') <> 'on'
       and not exists (select 1 from public.group_invites i
                       where i.group_id = new.group_id and i.invited_user_id = new.user_id
                         and i.status in ('pending', 'accepted')) then
      raise exception using message = case g.join_policy when 'request' then 'This club asks people to request to join.'
                                                         else 'This club is invite only.' end;
    end if;
    if v_browser and new.user_id <> auth.uid() and new.role <> 'member' then
      new.role := 'member';
    end if;
    if new.user_id = auth.uid() then
      update public.group_invites set status = 'accepted', responded_at = now()
      where group_id = new.group_id and invited_user_id = new.user_id and status = 'pending';
    end if;
  else
    if v_browser then
      new.group_id := old.group_id; new.user_id := old.user_id; new.joined_at := old.joined_at;
    end if;
    if v_browser and new.role is distinct from old.role then
      if g.governance = 'member_run' then
        raise exception 'In a member-run club roles change by vote.';
      end if;
      if (new.role = 'co_lead' or old.role = 'co_lead')
         and public.woi_group_role(new.group_id, auth.uid()) is distinct from 'leader' then
        raise exception 'Only the leader can make or change co-leads.';
      end if;
    end if;
  end if;
  return new;
end $$;

create trigger trg_group_members_guard
before insert or update on public.group_members
for each row execute function public.woi_group_members_guard();

-- Leads (not only the leader) manage members; members edit their own row only
-- through accept_club_rules().
drop policy if exists group_members_update on public.group_members;
create policy group_members_update on public.group_members for update to authenticated
  using (public.woi_can_lead_group(group_id, auth.uid()))
  with check (public.woi_can_lead_group(group_id, auth.uid()));
drop policy if exists group_members_delete on public.group_members;
create policy group_members_delete on public.group_members for delete to authenticated
  using ((user_id = auth.uid() and role <> 'leader')
         or (public.can_moderate_group(group_id, auth.uid()) and role = 'member')
         or (public.woi_can_lead_group(group_id, auth.uid()) and role in ('member', 'moderator')));

-- Muted members can read but not post.
create policy group_chat_not_muted on public.group_chat_messages as restrictive for insert to authenticated
  with check (not public.woi_group_is_muted(group_id, auth.uid()));
create policy group_posts_not_muted on public.group_posts as restrictive for insert to authenticated
  with check (not public.woi_group_is_muted(group_id, auth.uid()));
create policy group_media_not_muted on public.group_media as restrictive for insert to authenticated
  with check (not public.woi_group_is_muted(group_id, auth.uid()));

-- =============================================================================
-- 2. Governance log (public for public clubs, append only)
-- =============================================================================
create table public.group_audit_log (
  id         bigint generated always as identity primary key,
  group_id   uuid not null references public.groups(id) on delete cascade,
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,
  target_id  text,
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_group_audit_group on public.group_audit_log (group_id, id desc);

-- Never edited; rows go only when their club is deleted (a cascade, which
-- runs inside a trigger).
create trigger trg_group_audit_no_update
before update on public.group_audit_log
for each row execute function public.woi_ledger_append_only();
create trigger trg_group_audit_no_delete
before delete on public.group_audit_log
for each row when (pg_trigger_depth() = 0)
execute function public.woi_ledger_append_only();

alter table public.group_audit_log enable row level security;
create policy group_audit_select on public.group_audit_log for select
  using (exists (select 1 from public.groups g where g.id = group_id and g.is_public)
         or public.is_group_member(group_id, auth.uid())
         or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.group_audit_log from anon, authenticated;

create function public.woi_group_log(p_group uuid, p_action text, p_target text, p_detail jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.group_audit_log (group_id, actor_id, action, target_id, detail)
  values (p_group, auth.uid(), p_action, p_target, coalesce(p_detail, '{}'::jsonb));
$$;

-- Role and membership changes are logged however they happen.
create function public.woi_group_members_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.woi_group_log(new.group_id, 'member_joined', new.user_id::text, jsonb_build_object('role', new.role));
  elsif tg_op = 'DELETE' then
    if exists (select 1 from public.groups where id = old.group_id) then
      perform public.woi_group_log(old.group_id,
        case when old.user_id = auth.uid() then 'member_left' else 'member_removed' end,
        old.user_id::text, jsonb_build_object('role', old.role));
    end if;
  elsif new.role is distinct from old.role or new.title is distinct from old.title then
    perform public.woi_group_log(new.group_id, 'role_changed', new.user_id::text,
      jsonb_build_object('from', old.role, 'to', new.role, 'title', new.title));
    if new.role is distinct from old.role and new.user_id is distinct from auth.uid() then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (new.user_id, auth.uid(), 'club_role',
              'Your role in ' || (select name from public.groups where id = new.group_id) || ' is now '
                || replace(new.role, '_', '-') || '.',
              '/?club=' || new.group_id);
    end if;
  end if;
  return null;
end $$;

create trigger trg_group_members_log
after insert or update or delete on public.group_members
for each row execute function public.woi_group_members_log();

-- =============================================================================
-- 3. Rules
-- =============================================================================
create table public.group_rules (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  position   integer not null default 0,
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null default '' check (char_length(body) <= 2000),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  is_seed    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_group_rules_group on public.group_rules (group_id, position);

create function public.woi_group_rules_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_group uuid := coalesce(new.group_id, old.group_id);
begin
  if current_user in ('authenticated', 'anon') then
    if (public.woi_group_row(v_group)).governance = 'member_run' then
      raise exception 'In a member-run club rules change by vote.';
    end if;
    if tg_op = 'INSERT' and (select count(*) from public.group_rules where group_id = v_group) >= 20 then
      raise exception 'A club can have up to 20 rules.';
    end if;
    if tg_op <> 'DELETE' then
      new.is_seed := coalesce(old.is_seed, false);
      new.updated_at := now();
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create trigger trg_group_rules_guard
before insert or update or delete on public.group_rules
for each row execute function public.woi_group_rules_guard();

create function public.woi_group_rules_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.groups where id = old.group_id) then
      perform public.woi_group_log(old.group_id, 'rule_removed', old.id::text, jsonb_build_object('title', old.title));
    end if;
  else
    perform public.woi_group_log(new.group_id, case tg_op when 'INSERT' then 'rule_added' else 'rule_changed' end,
                                 new.id::text, jsonb_build_object('title', new.title));
  end if;
  return null;
end $$;

create trigger trg_group_rules_log
after insert or update or delete on public.group_rules
for each row execute function public.woi_group_rules_log();

alter table public.group_rules enable row level security;
create policy group_rules_select on public.group_rules for select
  using (exists (select 1 from public.groups g where g.id = group_id and g.is_public)
         or public.is_group_member(group_id, auth.uid()));
create policy group_rules_write on public.group_rules for all to authenticated
  using (public.woi_can_lead_group(group_id, auth.uid()))
  with check (public.woi_can_lead_group(group_id, auth.uid()));

-- A member records that they accepted the rules (shown on join).
create function public.accept_club_rules(p_group_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.group_members set rules_accepted_at = now()
  where group_id = p_group_id and user_id = auth.uid();
end $$;

-- The old club wiki becomes the charter.
update public.groups g set charter = w.content
from public.group_wikis w
where w.group_id = g.id and g.charter = '' and coalesce(w.content, '') <> '';

-- =============================================================================
-- 4. Join requests
-- =============================================================================
create table public.group_join_requests (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message     text not null default '' check (char_length(message) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  decided_by  uuid,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index idx_group_join_requests_open on public.group_join_requests (group_id, user_id) where status = 'pending';
create index idx_group_join_requests_user on public.group_join_requests (user_id, created_at desc);

alter table public.group_join_requests enable row level security;
create policy group_join_requests_select on public.group_join_requests for select to authenticated
  using (user_id = auth.uid() or public.woi_can_lead_group(group_id, auth.uid()));
revoke insert, update, delete on public.group_join_requests from anon, authenticated;

create function public.request_to_join_club(p_group_id uuid, p_message text default '')
returns text language plpgsql security definer set search_path = public as $$
declare g record; v_uid uuid := auth.uid();
begin
  if not public.woi_can_post() then raise exception 'Sign in to join clubs.'; end if;
  select * into g from public.groups where id = p_group_id;
  if not found then raise exception 'Club not found'; end if;
  if public.is_group_member(p_group_id, v_uid) then return 'member'; end if;
  if g.join_policy = 'open' or exists (select 1 from public.group_invites i where i.group_id = p_group_id
        and i.invited_user_id = v_uid and i.status = 'pending') then
    perform set_config('woi.group_join_ok', 'on', true);
    insert into public.group_members (group_id, user_id, role) values (p_group_id, v_uid, 'member')
    on conflict do nothing;
    return 'member';
  end if;
  if g.join_policy = 'invite' then raise exception 'This club is invite only.'; end if;
  if (select count(*) from public.group_join_requests where user_id = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You can ask to join up to 20 clubs a day.';
  end if;
  if exists (select 1 from public.group_join_requests where group_id = p_group_id and user_id = v_uid
             and status = 'declined' and decided_at > now() - interval '14 days') then
    raise exception 'This club declined your request recently. You can ask again 14 days after.';
  end if;
  insert into public.group_join_requests (group_id, user_id, message)
  values (p_group_id, v_uid, left(coalesce(p_message, ''), 500))
  on conflict (group_id, user_id) where status = 'pending' do update set message = excluded.message;
  insert into public.notifications (user_id, actor_id, type, message, link)
  select gm.user_id, v_uid, 'club_join_request',
         coalesce((select display_name from public.profiles where id = v_uid), 'Someone') || ' asked to join ' || g.name || '.',
         '/?club=' || p_group_id
  from public.group_members gm where gm.group_id = p_group_id and gm.role in ('leader', 'co_lead');
  return 'requested';
end $$;

create function public.decide_club_join_request(p_request_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.group_join_requests where id = p_request_id for update;
  if not found or r.status <> 'pending' then raise exception 'This request is no longer open.'; end if;
  if not public.woi_can_lead_group(r.group_id, auth.uid()) then raise exception 'Only club leads can decide join requests.'; end if;
  update public.group_join_requests set status = case when p_approve then 'approved' else 'declined' end,
         decided_by = auth.uid(), decided_at = now()
  where id = p_request_id;
  if p_approve then
    perform set_config('woi.group_join_ok', 'on', true);
    insert into public.group_members (group_id, user_id, role, added_by)
    values (r.group_id, r.user_id, 'member', auth.uid()) on conflict do nothing;
  end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (r.user_id, auth.uid(), 'club_join_decision',
          case when p_approve then 'You''re in! Welcome to ' else 'Your request was not accepted by ' end
            || (select name from public.groups where id = r.group_id) || '.',
          '/?club=' || r.group_id);
end $$;

create function public.withdraw_club_join_request(p_group_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.group_join_requests set status = 'withdrawn', decided_at = now()
  where group_id = p_group_id and user_id = auth.uid() and status = 'pending';
$$;

-- Hand leadership to a co-lead (led and council clubs; member-run clubs elect).
create function public.hand_over_club(p_group_id uuid, p_new_leader uuid)
returns void language plpgsql security definer set search_path = public as $$
declare g record;
begin
  select * into g from public.groups where id = p_group_id for update;
  if g.leader_id is distinct from auth.uid() then raise exception 'Only the leader can hand over.'; end if;
  if g.governance = 'member_run' then raise exception 'In a member-run club the leader is elected by vote.'; end if;
  if public.woi_group_role(p_group_id, p_new_leader) is distinct from 'co_lead' then
    raise exception 'Make them a co-lead first.';
  end if;
  perform public.woi_group_set_leader(p_group_id, p_new_leader);
end $$;

create function public.woi_group_set_leader(p_group_id uuid, p_new_leader uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_old uuid;
begin
  select leader_id into v_old from public.groups where id = p_group_id;
  if v_old = p_new_leader then return; end if;
  update public.groups set leader_id = p_new_leader, updated_at = now() where id = p_group_id;
  update public.group_members set role = 'co_lead' where group_id = p_group_id and user_id = v_old;
  update public.group_members set role = 'leader' where group_id = p_group_id and user_id = p_new_leader;
  perform public.woi_group_log(p_group_id, 'leader_changed', p_new_leader::text, jsonb_build_object('from', v_old));
end $$;

-- Mute a member for up to 7 days (default 24 hours), with the rule broken.
create function public.mute_club_member(p_group_id uuid, p_user_id uuid, p_hours integer default 24, p_rule_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_moderate_group(p_group_id, auth.uid()) then raise exception 'Only club moderators can mute.'; end if;
  if public.woi_group_role(p_group_id, p_user_id) is distinct from 'member' then raise exception 'Only members can be muted.'; end if;
  update public.group_members set muted_until = case when p_hours <= 0 then null
         else now() + make_interval(hours => least(p_hours, 168)) end
  where group_id = p_group_id and user_id = p_user_id;
  perform public.woi_group_log(p_group_id, case when p_hours <= 0 then 'member_unmuted' else 'member_muted' end,
                               p_user_id::text, jsonb_build_object('hours', least(p_hours, 168), 'rule_id', p_rule_id));
end $$;

-- =============================================================================
-- 5. Chat channels
-- =============================================================================
create table public.group_channels (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  name       text not null check (name ~ '^[a-z0-9][a-z0-9-]{0,29}$'),
  topic      text not null default '' check (char_length(topic) <= 200),
  position   integer not null default 0,
  leads_only boolean not null default false,  -- announcements: only leads post
  archived   boolean not null default false,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (group_id, name)
);
create index idx_group_channels_group on public.group_channels (group_id, position);

alter table public.group_channels enable row level security;
create policy group_channels_select on public.group_channels for select
  using (public.is_group_member(group_id, auth.uid())
         or exists (select 1 from public.groups g where g.id = group_id and g.is_public));
create policy group_channels_write on public.group_channels for all to authenticated
  using (public.woi_can_lead_group(group_id, auth.uid()) and name <> 'general')
  with check (public.woi_can_lead_group(group_id, auth.uid()));

create function public.woi_group_default_channels()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.group_channels (group_id, name, topic, position, created_by)
  values (new.id, 'general', 'Anything about the club', 0, new.leader_id),
         (new.id, 'announcements', 'News from the club leads', 1, new.leader_id)
  on conflict do nothing;
  update public.group_channels set leads_only = true where group_id = new.id and name = 'announcements';
  return null;
end $$;

create trigger trg_groups_default_channels
after insert on public.groups
for each row execute function public.woi_group_default_channels();

insert into public.group_channels (group_id, name, topic, position, created_by)
select g.id, c.name, c.topic, c.pos, g.leader_id
from public.groups g
cross join (values ('general', 'Anything about the club', 0), ('announcements', 'News from the club leads', 1)) as c(name, topic, pos)
on conflict do nothing;
update public.group_channels set leads_only = true where name = 'announcements';

alter table public.group_chat_messages
  add column if not exists channel_id uuid references public.group_channels(id) on delete cascade,
  add column if not exists reply_to   uuid references public.group_chat_messages(id) on delete set null;
update public.group_chat_messages m set channel_id = c.id
from public.group_channels c
where c.group_id = m.group_id and c.name = 'general' and m.channel_id is null;
create index idx_group_chat_channel on public.group_chat_messages (channel_id, created_at desc);
alter table public.group_chat_messages
  add constraint group_chat_text_len check (char_length(text) between 1 and 4000) not valid;

create function public.woi_group_chat_channel()
returns trigger language plpgsql set search_path = public as $$
declare c record;
begin
  if new.channel_id is null then
    select id into new.channel_id from public.group_channels where group_id = new.group_id and name = 'general';
  end if;
  select * into c from public.group_channels where id = new.channel_id;
  if c.group_id is distinct from new.group_id then raise exception 'That channel belongs to another club.'; end if;
  if current_user in ('authenticated', 'anon') then
    if c.archived then raise exception 'This channel is archived.'; end if;
    if c.leads_only and not public.woi_can_lead_group(new.group_id, auth.uid()) then
      raise exception 'Only club leads post in #%.', c.name;
    end if;
  end if;
  return new;
end $$;

create trigger trg_group_chat_channel
before insert on public.group_chat_messages
for each row execute function public.woi_group_chat_channel();

-- People delete their own messages; moderators use remove_club_content().
create policy group_chat_messages_delete_own on public.group_chat_messages for delete to authenticated
  using (user_id = auth.uid());

-- =============================================================================
-- 6. Forum: threads (group_posts), replies, upvotes
-- =============================================================================
alter table public.group_posts
  add column if not exists category          text not null default 'general',
  add column if not exists pinned            boolean not null default false,
  add column if not exists locked            boolean not null default false,
  add column if not exists answered_reply_id uuid,
  add column if not exists reply_count       integer not null default 0,
  add column if not exists score             integer not null default 0,
  add column if not exists last_activity_at  timestamptz not null default now(),
  add column if not exists is_seed           boolean not null default false;
alter table public.group_posts
  add constraint group_posts_category_check check (category in ('general', 'question', 'idea', 'event', 'resource', 'decision')),
  add constraint group_posts_len check (char_length(title) <= 200 and char_length(body) <= 20000) not valid;
create index idx_group_posts_activity on public.group_posts (group_id, pinned desc, last_activity_at desc);

create function public.woi_group_posts_protect()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.pinned := false; new.locked := false; new.answered_reply_id := null;
      new.reply_count := 0; new.score := 0; new.last_activity_at := now(); new.is_seed := false;
    else
      new.id := old.id; new.group_id := old.group_id; new.author_id := old.author_id; new.created_at := old.created_at;
      new.pinned := old.pinned; new.locked := old.locked; new.reply_count := old.reply_count;
      new.score := old.score; new.last_activity_at := old.last_activity_at; new.is_seed := old.is_seed;
      new.updated_at := now();
    end if;
  end if;
  return new;
end $$;

create trigger trg_group_posts_protect
before insert or update on public.group_posts
for each row execute function public.woi_group_posts_protect();

-- Authors edit their own thread (title, body, category, accepted answer).
create policy group_posts_update_own on public.group_posts for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());

create table public.group_post_replies (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.group_posts(id) on delete cascade,
  group_id   uuid not null references public.groups(id) on delete cascade,
  author_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  parent_id  uuid references public.group_post_replies(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 10000),
  score      integer not null default 0,
  is_seed    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_group_post_replies_post on public.group_post_replies (post_id, created_at);
create index idx_group_post_replies_rate on public.group_post_replies (author_id, created_at desc);

create table public.group_post_votes (
  post_id    uuid references public.group_posts(id) on delete cascade,
  reply_id   uuid references public.group_post_replies(id) on delete cascade,
  group_id   uuid not null references public.groups(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((post_id is null) <> (reply_id is null))
);
create unique index idx_group_post_votes_post on public.group_post_votes (post_id, user_id) where post_id is not null;
create unique index idx_group_post_votes_reply on public.group_post_votes (reply_id, user_id) where reply_id is not null;
create index idx_group_post_votes_rate on public.group_post_votes (user_id, created_at desc);

create function public.woi_group_replies_before()
returns trigger language plpgsql set search_path = public as $$
declare p record;
begin
  select * into p from public.group_posts where id = new.post_id;
  if tg_op = 'INSERT' then
    new.group_id := p.group_id;
    if current_user in ('authenticated', 'anon') then
      new.score := 0; new.is_seed := false;
      if p.locked then raise exception 'This thread is locked.'; end if;
      if new.parent_id is not null and not exists (select 1 from public.group_post_replies where id = new.parent_id and post_id = new.post_id) then
        raise exception 'That reply is in another thread.';
      end if;
    end if;
  else
    new.id := old.id; new.post_id := old.post_id; new.group_id := old.group_id; new.author_id := old.author_id;
    new.parent_id := old.parent_id; new.created_at := old.created_at;
    if current_user in ('authenticated', 'anon') then new.score := old.score; new.is_seed := old.is_seed; end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger trg_group_replies_before
before insert or update on public.group_post_replies
for each row execute function public.woi_group_replies_before();

create function public.woi_group_replies_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.group_posts set reply_count = reply_count + 1, last_activity_at = now() where id = new.post_id;
  else
    update public.group_posts set reply_count = greatest(reply_count - 1, 0),
           answered_reply_id = case when answered_reply_id = old.id then null else answered_reply_id end
    where id = old.post_id;
  end if;
  return null;
end $$;

create trigger trg_group_replies_count
after insert or delete on public.group_post_replies
for each row execute function public.woi_group_replies_count();

create function public.woi_group_votes_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.post_id is not null then
    select group_id into new.group_id from public.group_posts where id = new.post_id;
  else
    select group_id into new.group_id from public.group_post_replies where id = new.reply_id;
  end if;
  return new;
end $$;

create trigger trg_group_votes_before
before insert on public.group_post_votes
for each row execute function public.woi_group_votes_before();

create function public.woi_group_votes_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; d integer;
begin
  if tg_op = 'INSERT' then r := new; d := 1; else r := old; d := -1; end if;
  if r.post_id is not null then
    update public.group_posts set score = greatest(score + d, 0) where id = r.post_id;
  else
    update public.group_post_replies set score = greatest(score + d, 0) where id = r.reply_id;
  end if;
  return null;
end $$;

create trigger trg_group_votes_count
after insert or delete on public.group_post_votes
for each row execute function public.woi_group_votes_count();

alter table public.group_post_replies enable row level security;
create policy group_post_replies_select on public.group_post_replies for select
  using (exists (select 1 from public.groups g where g.id = group_id and g.is_public)
         or public.is_group_member(group_id, auth.uid()));
create policy group_post_replies_insert on public.group_post_replies for insert to authenticated
  with check (author_id = auth.uid() and public.woi_can_post()
              and public.is_group_member((select p.group_id from public.group_posts p where p.id = post_id), auth.uid())
              and not public.woi_group_is_muted((select p.group_id from public.group_posts p where p.id = post_id), auth.uid()));
create policy group_post_replies_update on public.group_post_replies for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy group_post_replies_delete on public.group_post_replies for delete to authenticated
  using (author_id = auth.uid());

alter table public.group_post_votes enable row level security;
create policy group_post_votes_select on public.group_post_votes for select using (true);
create policy group_post_votes_insert on public.group_post_votes for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post()
              and public.is_group_member(coalesce(
                    (select p.group_id from public.group_posts p where p.id = post_id),
                    (select r.group_id from public.group_post_replies r where r.id = reply_id)), auth.uid()));
create policy group_post_votes_delete on public.group_post_votes for delete to authenticated
  using (user_id = auth.uid());

-- Moderators pin, lock and unlock threads; the thread author or a moderator
-- marks the reply that answered a question.
create function public.moderate_club_thread(p_post_id uuid, p_action text, p_reply_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select * into p from public.group_posts where id = p_post_id for update;
  if not found then raise exception 'Thread not found'; end if;
  if p_action = 'answer' then
    if p.author_id <> auth.uid() and not public.can_moderate_group(p.group_id, auth.uid()) then
      raise exception 'Only the person who asked, or a moderator, can mark the answer.';
    end if;
    if p_reply_id is not null and not exists (select 1 from public.group_post_replies where id = p_reply_id and post_id = p_post_id) then
      raise exception 'That reply is in another thread.';
    end if;
    update public.group_posts set answered_reply_id = p_reply_id where id = p_post_id;
    return;
  end if;
  if not public.can_moderate_group(p.group_id, auth.uid()) then raise exception 'Only club moderators can do that.'; end if;
  case p_action
    when 'pin'    then update public.group_posts set pinned = true  where id = p_post_id;
    when 'unpin'  then update public.group_posts set pinned = false where id = p_post_id;
    when 'lock'   then update public.group_posts set locked = true  where id = p_post_id;
    when 'unlock' then update public.group_posts set locked = false where id = p_post_id;
    else raise exception 'Unknown action %', p_action;
  end case;
  perform public.woi_group_log(p.group_id, 'thread_' || p_action, p_post_id::text, jsonb_build_object('title', p.title));
end $$;

-- =============================================================================
-- 7. Files
-- =============================================================================
create table public.group_files (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups(id) on delete cascade,
  folder       text not null default '' check (char_length(folder) <= 60),
  name         text not null check (char_length(name) between 1 and 160),
  description  text not null default '' check (char_length(description) <= 500),
  kind         text not null default 'file' check (kind in ('file', 'link')),
  storage_path text unique,
  url          text,
  mime_type    text,
  size_bytes   bigint not null default 0 check (size_bytes between 0 and 10485760),
  is_public    boolean not null default false,
  uploaded_by  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  is_seed      boolean not null default false,
  created_at   timestamptz not null default now(),
  check (kind <> 'file' or storage_path is not null),
  check (kind <> 'link' or url ~* '^https://[^\s]+$'),
  check (mime_type is null or mime_type in (
    'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp',
    'text/plain', 'text/markdown', 'text/csv',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation'))
);
create index idx_group_files_group on public.group_files (group_id, folder, created_at desc);
create index idx_group_files_rate on public.group_files (uploaded_by, created_at desc);

-- Files are stored under club-files/<group id>/<uuid>-<name>.
create function public.woi_group_files_before()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.is_seed := false;
    if new.kind = 'file' and split_part(new.storage_path, '/', 1) <> new.group_id::text then
      raise exception 'Upload files into the club''s own folder.';
    end if;
    if (select coalesce(sum(size_bytes), 0) from public.group_files where group_id = new.group_id) + new.size_bytes > 524288000 then
      raise exception 'This club has used its 500 MB of file space.';
    end if;
  end if;
  return new;
end $$;

create trigger trg_group_files_before
before insert on public.group_files
for each row execute function public.woi_group_files_before();

-- From the browser a file's name, folder, description and sharing can change;
-- what it points at, where it lives and who added it cannot.
create function public.woi_group_files_update_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.id := old.id;
    new.group_id := old.group_id;
    new.kind := old.kind;
    new.storage_path := old.storage_path;
    new.url := old.url;
    new.mime_type := old.mime_type;
    new.size_bytes := old.size_bytes;
    new.uploaded_by := old.uploaded_by;
    new.is_seed := old.is_seed;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

create trigger trg_group_files_update_guard
before update on public.group_files
for each row execute function public.woi_group_files_update_guard();

alter table public.group_files enable row level security;
create policy group_files_select on public.group_files for select
  using (public.is_group_member(group_id, auth.uid())
         or (is_public and exists (select 1 from public.groups g where g.id = group_id and g.is_public)));
create policy group_files_insert on public.group_files for insert to authenticated
  with check (uploaded_by = auth.uid() and public.woi_can_post() and public.is_group_member(group_id, auth.uid())
              and not public.woi_group_is_muted(group_id, auth.uid()));
create policy group_files_update on public.group_files for update to authenticated
  using (uploaded_by = auth.uid() or public.woi_can_lead_group(group_id, auth.uid()))
  with check (uploaded_by = auth.uid() or public.woi_can_lead_group(group_id, auth.uid()));
create policy group_files_delete on public.group_files for delete to authenticated
  using (uploaded_by = auth.uid());

do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    raise notice 'storage schema not found; skipping club-files bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit)
  values ('club-files', 'club-files', false, 10485760)
  on conflict (id) do update set public = false, file_size_limit = 10485760;
  execute $p$create policy woi_club_files_read on storage.objects for select
    using (bucket_id = 'club-files' and exists (
      select 1 from public.group_files f where f.storage_path = name
        and (public.is_group_member(f.group_id, auth.uid())
             or (f.is_public and exists (select 1 from public.groups g where g.id = f.group_id and g.is_public)))))$p$;
  execute $p$create policy woi_club_files_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'club-files'
      and public.is_group_member(((storage.foldername(name))[1])::uuid, auth.uid())
      and not public.woi_group_is_muted(((storage.foldername(name))[1])::uuid, auth.uid()))$p$;
  execute $p$create policy woi_club_files_delete on storage.objects for delete to authenticated
    using (bucket_id = 'club-files' and owner = auth.uid())$p$;
end $$;

-- =============================================================================
-- 8. Removing content, citing a rule
-- =============================================================================
-- The removed text is kept here for appeals; only the author, club leads and
-- site moderators can read it. The public log records only that it happened.
create table public.group_removals (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'reply', 'chat', 'file')),
  target_id   uuid not null,
  author_id   uuid references public.profiles(id) on delete set null,
  content     jsonb not null,
  rule_id     uuid references public.group_rules(id) on delete set null,
  rule_title  text,
  note        text not null default '',
  removed_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index idx_group_removals_group on public.group_removals (group_id, created_at desc);

alter table public.group_removals enable row level security;
create policy group_removals_select on public.group_removals for select to authenticated
  using (author_id = auth.uid() or public.woi_can_lead_group(group_id, auth.uid())
         or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.group_removals from anon, authenticated;

create function public.remove_club_content(p_type text, p_id uuid, p_rule_id uuid, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v_group uuid; v_author uuid; v_content jsonb; v_rule text; v_site boolean := public.woi_is_admin_or_moderator(auth.uid());
begin
  case p_type
    when 'post'  then select group_id, author_id, jsonb_build_object('title', title, 'body', body) into v_group, v_author, v_content from public.group_posts where id = p_id;
    when 'reply' then select group_id, author_id, jsonb_build_object('body', body) into v_group, v_author, v_content from public.group_post_replies where id = p_id;
    when 'chat'  then select group_id, user_id, jsonb_build_object('text', text) into v_group, v_author, v_content from public.group_chat_messages where id = p_id;
    when 'file'  then select group_id, uploaded_by, jsonb_build_object('name', name, 'url', url, 'storage_path', storage_path) into v_group, v_author, v_content from public.group_files where id = p_id;
    else raise exception 'Unknown content type %', p_type;
  end case;
  if v_group is null then raise exception 'Already removed.'; end if;
  if not (public.can_moderate_group(v_group, auth.uid()) or v_site) then
    raise exception 'Only club moderators can remove content.';
  end if;
  select title into v_rule from public.group_rules where id = p_rule_id and group_id = v_group;
  if v_rule is null and not v_site then
    raise exception 'Pick the club rule this breaks.';
  end if;
  if not v_site and public.woi_group_role(v_group, v_author) in ('leader', 'co_lead')
     and public.woi_group_role(v_group, auth.uid()) not in ('leader', 'co_lead') then
    raise exception 'Moderators can''t remove posts by club leads. Report it instead.';
  end if;
  insert into public.group_removals (group_id, target_type, target_id, author_id, content, rule_id, rule_title, note, removed_by)
  values (v_group, p_type, p_id, v_author, v_content, p_rule_id, v_rule, left(coalesce(p_note, ''), 500), auth.uid());
  case p_type
    when 'post'  then delete from public.group_posts where id = p_id;
    when 'reply' then delete from public.group_post_replies where id = p_id;
    when 'chat'  then delete from public.group_chat_messages where id = p_id;
    when 'file'  then delete from public.group_files where id = p_id;
  end case;
  perform public.woi_group_log(v_group, 'content_removed', p_id::text,
    jsonb_build_object('type', p_type, 'author_id', v_author, 'rule', v_rule));
  if v_author is not null and v_author <> auth.uid() then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_author, auth.uid(), 'club_removal',
            'Your ' || case p_type when 'reply' then 'reply' when 'chat' then 'chat message' when 'file' then 'file' else 'post' end
              || ' in ' || (select name from public.groups where id = v_group) || ' was removed'
              || coalesce(' for breaking the rule "' || v_rule || '"', ' by site moderators') || '. You can appeal to site moderators.',
            '/?club=' || v_group);
  end if;
end $$;

-- =============================================================================
-- 9. Proposals and voting
-- =============================================================================
create table public.group_proposals (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups(id) on delete cascade,
  author_id       uuid references public.profiles(id) on delete set null,
  kind            text not null check (kind in ('general', 'rule_add', 'rule_change', 'rule_remove', 'charter',
                                                'governance', 'settings', 'role', 'remove_member', 'fund_request')),
  title           text not null check (char_length(title) between 4 and 140),
  body            text not null default '' check (char_length(body) <= 10000),
  payload         jsonb not null default '{}'::jsonb,
  status          text not null default 'sponsoring' check (status in ('sponsoring', 'open', 'passed', 'failed', 'cancelled')),
  binding         boolean not null default false,  -- decided when voting opens, from the club's mode
  pass_ratio      numeric not null default 0.5,    -- 0.5 = more than half; 0.6667 = at least two thirds
  quorum_pct      integer not null default 20,
  sponsors_needed integer not null default 2,
  eligible_count  integer not null default 0,
  yes_count       integer not null default 0,
  no_count        integer not null default 0,
  abstain_count   integer not null default 0,
  opens_at        timestamptz,
  closes_at       timestamptz,
  closed_at       timestamptz,
  applied_at      timestamptz,
  outcome_note    text,
  is_seed         boolean not null default false,
  created_at      timestamptz not null default now()
);
create index idx_group_proposals_group on public.group_proposals (group_id, created_at desc);
create index idx_group_proposals_due on public.group_proposals (closes_at) where status = 'open';
create index idx_group_proposals_author on public.group_proposals (author_id, created_at desc);

create table public.group_proposal_sponsors (
  proposal_id uuid not null references public.group_proposals(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (proposal_id, user_id)
);

-- Who may vote, frozen when voting opens.
create table public.group_proposal_voters (
  proposal_id uuid not null references public.group_proposals(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  primary key (proposal_id, user_id)
);

create table public.group_proposal_votes (
  proposal_id uuid not null references public.group_proposals(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  choice      text not null check (choice in ('yes', 'no', 'abstain')),
  reason      text not null default '' check (char_length(reason) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (proposal_id, user_id)
);

alter table public.group_proposals enable row level security;
alter table public.group_proposal_sponsors enable row level security;
alter table public.group_proposal_voters enable row level security;
alter table public.group_proposal_votes enable row level security;
create policy group_proposals_select on public.group_proposals for select
  using (exists (select 1 from public.groups g where g.id = group_id and g.is_public)
         or public.is_group_member(group_id, auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()));
create policy group_proposal_sponsors_select on public.group_proposal_sponsors for select
  using (exists (select 1 from public.group_proposals p where p.id = proposal_id));
create policy group_proposal_voters_select on public.group_proposal_voters for select
  using (exists (select 1 from public.group_proposals p where p.id = proposal_id));
-- Each member's vote is visible to people who can see the proposal.
create policy group_proposal_votes_select on public.group_proposal_votes for select
  using (exists (select 1 from public.group_proposals p where p.id = proposal_id));
revoke insert, update, delete on public.group_proposals, public.group_proposal_sponsors,
  public.group_proposal_voters, public.group_proposal_votes from anon, authenticated;

-- Members of min_member_days+ whose accounts are 7+ days old, not banned.
create function public.woi_group_eligible(p_group_id uuid, p_user_id uuid, p_at timestamptz default now())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm
    join public.groups g on g.id = gm.group_id
    join public.profiles p on p.id = gm.user_id
    where gm.group_id = p_group_id and gm.user_id = p_user_id
      and gm.joined_at <= p_at - make_interval(days => g.min_member_days)
      and p.created_at <= p_at - interval '7 days'
      and not p.is_banned
      and coalesce(gm.muted_until, '-infinity') <= p_at
  );
$$;

create function public.woi_group_eligible_count(p_group_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.group_members gm
  where gm.group_id = p_group_id and public.woi_group_eligible(p_group_id, gm.user_id);
$$;

-- Checks a proposal's payload and returns its pass ratio.
create function public.woi_group_check_proposal(p_group_id uuid, p_kind text, p_payload jsonb)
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
      if not (p_payload ?| array['join_policy', 'vote_days', 'quorum_pct', 'min_member_days']) then
        raise exception 'Change at least one setting.';
      end if;
      if p_payload ? 'join_policy' and p_payload->>'join_policy' not in ('open', 'request', 'invite') then raise exception 'Unknown join policy.'; end if;
      if p_payload ? 'vote_days' and (p_payload->>'vote_days')::int not between 1 and 14 then raise exception 'Votes last 1 to 14 days.'; end if;
      if p_payload ? 'quorum_pct' and (p_payload->>'quorum_pct')::int not between 1 and 100 then raise exception 'Quorum is 1 to 100 percent.'; end if;
      if p_payload ? 'min_member_days' and (p_payload->>'min_member_days')::int not between 0 and 90 then raise exception 'Membership age is 0 to 90 days.'; end if;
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

-- Freezes the voter list and opens voting.
create function public.woi_group_open_proposal(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p record; g record; v_now timestamptz := now();
begin
  select * into p from public.group_proposals where id = p_id for update;
  select * into g from public.groups where id = p.group_id;
  insert into public.group_proposal_voters (proposal_id, user_id)
  select p_id, gm.user_id from public.group_members gm
  where gm.group_id = p.group_id and public.woi_group_eligible(p.group_id, gm.user_id, v_now)
  on conflict do nothing;
  update public.group_proposals set
    status = 'open', opens_at = v_now, closes_at = v_now + make_interval(days => g.vote_days),
    quorum_pct = g.quorum_pct,
    eligible_count = (select count(*) from public.group_proposal_voters where proposal_id = p_id),
    binding = g.governance <> 'led' and p.kind not in ('general', 'fund_request')
  where id = p_id;
  perform public.woi_group_log(p.group_id, 'proposal_opened', p_id::text, jsonb_build_object('title', p.title, 'kind', p.kind));
  insert into public.notifications (user_id, actor_id, type, message, link)
  select v.user_id, null, 'club_vote',
         'Vote now in ' || g.name || ': ' || p.title, '/?club=' || p.group_id || '&proposal=' || p_id
  from public.group_proposal_voters v where v.proposal_id = p_id and v.user_id is distinct from p.author_id;
end $$;

create function public.propose_in_club(p_group_id uuid, p_kind text, p_title text, p_body text default '', p_payload jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_ratio numeric; v_id uuid; v_members integer; v_eligible integer; v_needed integer;
begin
  if not public.woi_can_post() then raise exception 'Sign in to make proposals.'; end if;
  if not public.woi_group_eligible(p_group_id, v_uid) then
    raise exception 'Members can propose once they''ve been in the club for % days (and on World of Ideas for 7).',
      (select min_member_days from public.groups where id = p_group_id);
  end if;
  if (select count(*) from public.group_proposals where author_id = v_uid and group_id = p_group_id
      and status in ('sponsoring', 'open')) >= 3 then
    raise exception 'You can have up to 3 proposals open in a club at once.';
  end if;
  if (select count(*) from public.group_proposals where author_id = v_uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You can make up to 5 proposals a day.';
  end if;
  if exists (select 1 from public.group_proposals where group_id = p_group_id and kind = p_kind
             and lower(trim(title)) = lower(trim(p_title)) and status = 'failed' and closed_at > now() - interval '14 days') then
    raise exception 'A proposal like this failed in the last 14 days. Try again later or change it.';
  end if;
  v_ratio := public.woi_group_check_proposal(p_group_id, p_kind, coalesce(p_payload, '{}'::jsonb));
  select count(*) into v_members from public.group_members where group_id = p_group_id;
  v_eligible := public.woi_group_eligible_count(p_group_id);
  v_needed := greatest(0, least(case when v_members < 10 then 1 else 2 end, v_eligible - 1));
  insert into public.group_proposals (group_id, author_id, kind, title, body, payload, pass_ratio, sponsors_needed)
  values (p_group_id, v_uid, p_kind, trim(p_title), coalesce(p_body, ''), coalesce(p_payload, '{}'::jsonb), v_ratio, v_needed)
  returning id into v_id;
  perform public.woi_group_log(p_group_id, 'proposal_created', v_id::text, jsonb_build_object('title', trim(p_title), 'kind', p_kind));
  if v_needed = 0 then
    perform public.woi_group_open_proposal(v_id);
  end if;
  return v_id;
end $$;

create function public.sponsor_club_proposal(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select * into p from public.group_proposals where id = p_id for update;
  if not found or p.status <> 'sponsoring' then raise exception 'This proposal isn''t looking for sponsors.'; end if;
  if p.author_id = auth.uid() then raise exception 'Someone else needs to second your proposal.'; end if;
  if not public.woi_group_eligible(p.group_id, auth.uid()) then raise exception 'Only members who can vote can second proposals.'; end if;
  insert into public.group_proposal_sponsors (proposal_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  if (select count(*) from public.group_proposal_sponsors where proposal_id = p_id) >= p.sponsors_needed then
    perform public.woi_group_open_proposal(p_id);
    return 'open';
  end if;
  return 'sponsoring';
end $$;

create function public.vote_on_club_proposal(p_id uuid, p_choice text, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select * into p from public.group_proposals where id = p_id for update;
  if not found or p.status <> 'open' or p.closes_at <= now() then raise exception 'Voting is closed.'; end if;
  if not exists (select 1 from public.group_proposal_voters where proposal_id = p_id and user_id = auth.uid()) then
    raise exception 'Only members who could vote when it opened can vote on this one.';
  end if;
  if (select is_banned from public.profiles where id = auth.uid()) then raise exception 'Your account can''t vote.'; end if;
  if p_choice not in ('yes', 'no', 'abstain') then raise exception 'Vote yes, no or abstain.'; end if;
  insert into public.group_proposal_votes (proposal_id, user_id, choice, reason)
  values (p_id, auth.uid(), p_choice, left(coalesce(p_reason, ''), 500))
  on conflict (proposal_id, user_id) do update set choice = excluded.choice, reason = excluded.reason, updated_at = now();
  update public.group_proposals set
    yes_count     = (select count(*) from public.group_proposal_votes where proposal_id = p_id and choice = 'yes'),
    no_count      = (select count(*) from public.group_proposal_votes where proposal_id = p_id and choice = 'no'),
    abstain_count = (select count(*) from public.group_proposal_votes where proposal_id = p_id and choice = 'abstain')
  where id = p_id;
end $$;

-- Applies a passed, binding proposal.
create function public.woi_group_apply_proposal(p_id uuid)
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

-- Tallies a proposal whose voting time is over. Anyone may call it; it does
-- nothing before closes_at.
create function public.close_club_proposal(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare p record; v_turnout integer; v_needed integer; v_passed boolean; v_share numeric; v_note text;
begin
  select * into p from public.group_proposals where id = p_id for update;
  if not found then raise exception 'Proposal not found'; end if;
  if p.status <> 'open' or p.closes_at > now() then return p.status; end if;
  v_turnout := p.yes_count + p.no_count + p.abstain_count;
  v_needed := least(p.eligible_count, greatest(3, ceil(p.eligible_count * p.quorum_pct / 100.0)::int));
  v_share := case when p.yes_count + p.no_count = 0 then 0 else p.yes_count::numeric / (p.yes_count + p.no_count) end;
  v_passed := v_turnout >= v_needed and v_turnout > 0
              and case when p.pass_ratio > 0.5 then p.yes_count * 3 >= (p.yes_count + p.no_count) * 2
                       else p.yes_count > p.no_count end;
  v_note := case
    when v_turnout < v_needed then format('Not enough votes: %s of %s needed.', v_turnout, v_needed)
    when v_passed then format('Passed with %s%% yes.', round(v_share * 100))
    else format('Did not pass: %s%% yes, %s needed.', round(v_share * 100),
                case when p.pass_ratio > 0.5 then 'two thirds' else 'more than half' end) end;
  update public.group_proposals set status = case when v_passed then 'passed' else 'failed' end,
         closed_at = now(), outcome_note = v_note
  where id = p_id;
  perform public.woi_group_log(p.group_id, case when v_passed then 'proposal_passed' else 'proposal_failed' end, p_id::text,
    jsonb_build_object('title', p.title, 'yes', p.yes_count, 'no', p.no_count, 'abstain', p.abstain_count, 'eligible', p.eligible_count));
  if v_passed and p.binding then
    perform public.woi_group_apply_proposal(p_id);
  end if;
  if p.author_id is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (p.author_id, null, 'club_vote_result', p.title || ': ' || v_note, '/?club=' || p.group_id || '&proposal=' || p_id);
  end if;
  return case when v_passed then 'passed' else 'failed' end;
end $$;

-- Closes every proposal that is due, in one club or everywhere. The app calls
-- it when a Votes tab opens; a pg_cron job (below) also runs it hourly.
create function public.close_due_club_proposals(p_group_id uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in select id from public.group_proposals
           where status = 'open' and closes_at <= now() and (p_group_id is null or group_id = p_group_id)
           order by closes_at limit 200 loop
    perform public.close_club_proposal(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Authors withdraw before voting opens; site moderators can cancel any time.
create function public.cancel_club_proposal(p_id uuid, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select * into p from public.group_proposals where id = p_id for update;
  if not found or p.status not in ('sponsoring', 'open') then raise exception 'This proposal is already closed.'; end if;
  if not (public.woi_is_admin_or_moderator(auth.uid()) or (p.author_id = auth.uid() and p.status = 'sponsoring')) then
    raise exception 'Only the author can withdraw it, before voting opens.';
  end if;
  update public.group_proposals set status = 'cancelled', closed_at = now(), outcome_note = nullif(left(coalesce(p_reason, ''), 300), '')
  where id = p_id;
  perform public.woi_group_log(p.group_id, 'proposal_cancelled', p_id::text, jsonb_build_object('title', p.title, 'reason', p_reason));
end $$;

-- For the Idea Fund: the community vote behind a grant (always advisory).
create function public.woi_group_proposal_result(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'proposal_id', p.id, 'group_id', p.group_id, 'kind', p.kind, 'title', p.title, 'status', p.status,
    'yes', p.yes_count, 'no', p.no_count, 'abstain', p.abstain_count, 'eligible', p.eligible_count,
    'turnout', p.yes_count + p.no_count + p.abstain_count, 'binding', p.binding,
    'opens_at', p.opens_at, 'closes_at', p.closes_at, 'closed_at', p.closed_at, 'outcome', p.outcome_note,
    'payload', case when p.kind = 'fund_request' then p.payload else '{}'::jsonb end)
  from public.group_proposals p
  where p.id = p_id
    and (exists (select 1 from public.groups g where g.id = p.group_id and g.is_public)
         or public.is_group_member(p.group_id, auth.uid()) or auth.uid() is null
         or public.woi_is_admin_or_moderator(auth.uid()));
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-close-club-proposals', '7 * * * *', 'select public.close_due_club_proposals()');
  end if;
exception when others then
  raise notice 'could not schedule club proposal closing: %', sqlerrm;
end $$;

-- =============================================================================
-- 10. Connecting people
-- =============================================================================
alter table public.profiles add column if not exists open_to text[] not null default '{}';
alter table public.profiles add constraint profiles_open_to_check check (
  open_to <@ array['team', 'cofounder', 'volunteers', 'mentoring', 'mentee', 'hiring', 'paid_work']::text[]);

create table public.connections (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  note         text not null default '' check (char_length(note) <= 300),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> addressee_id)
);
create unique index idx_connections_pair on public.connections
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index idx_connections_addressee on public.connections (addressee_id, status);
create index idx_connections_requester on public.connections (requester_id, created_at desc);

alter table public.connections enable row level security;
-- Accepted connections are public; pending and declined ones only to the two people.
create policy connections_select on public.connections for select
  using (status = 'accepted' or requester_id = auth.uid() or addressee_id = auth.uid());
create policy connections_delete on public.connections for delete to authenticated
  using (requester_id = auth.uid() or (addressee_id = auth.uid() and status = 'accepted'));
revoke insert, update on public.connections from anon, authenticated;

create function public.woi_are_connected(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.connections
                 where status = 'accepted' and least(requester_id, addressee_id) = least(p_a, p_b)
                   and greatest(requester_id, addressee_id) = greatest(p_a, p_b));
$$;

create function public.request_connection(p_user_id uuid, p_note text default '')
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); c record;
begin
  if not public.woi_can_post() then raise exception 'Sign in to connect.'; end if;
  if p_user_id = v_uid then raise exception 'That''s you.'; end if;
  if public.woi_is_blocked(p_user_id, v_uid) or public.woi_is_blocked(v_uid, p_user_id) then
    raise exception 'You can''t connect with this person.';
  end if;
  select * into c from public.connections
  where least(requester_id, addressee_id) = least(v_uid, p_user_id) and greatest(requester_id, addressee_id) = greatest(v_uid, p_user_id)
  for update;
  if found then
    if c.status = 'accepted' then return 'connected'; end if;
    -- They already asked you: accept.
    if c.addressee_id = v_uid and c.status = 'pending' then
      perform public.respond_connection(c.id, true);
      return 'connected';
    end if;
    if c.status = 'declined' and c.requester_id = v_uid then return 'pending'; end if; -- they are not told
    if c.status = 'declined' and c.addressee_id = v_uid then
      delete from public.connections where id = c.id;  -- you changed your mind; ask afresh below
    else
      return 'pending';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('woi_connect'), hashtext(v_uid::text));
  if (select count(*) from public.connections where requester_id = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You can send up to 20 connection requests a day.';
  end if;
  if (select count(*) from public.connections where requester_id = v_uid and status = 'pending') >= 50 then
    raise exception 'You have 50 requests waiting. Withdraw some before sending more.';
  end if;
  insert into public.connections (requester_id, addressee_id, note) values (v_uid, p_user_id, left(coalesce(p_note, ''), 300));
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_user_id, v_uid, 'connection_request',
          coalesce((select display_name from public.profiles where id = v_uid), 'Someone') || ' wants to connect'
            || coalesce(': "' || nullif(left(trim(p_note), 120), '') || '"', '.'),
          '/?profile=' || v_uid);
  return 'pending';
end $$;

create function public.respond_connection(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.connections where id = p_id for update;
  if not found or c.addressee_id <> auth.uid() or c.status <> 'pending' then raise exception 'This request is no longer open.'; end if;
  update public.connections set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
  where id = p_id;
  if p_accept then
    -- A message they sent before you connected stops waiting in Requests.
    update public.messages set is_request = false
    where is_request and ((from_id = c.requester_id and to_id = c.addressee_id) or (from_id = c.addressee_id and to_id = c.requester_id));
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (c.requester_id, auth.uid(), 'connection_accepted',
            coalesce((select display_name from public.profiles where id = auth.uid()), 'Someone') || ' accepted your request to connect.',
            '/?profile=' || auth.uid());
  end if;
end $$;

-- People you may know, with the reasons shown to the user.
create function public.suggest_people(p_limit integer default 12)
returns table (profile_id uuid, score integer, reasons text[])
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, p.skills, p.expertise, p.open_to, nullif(split_part(lower(p.location), ',', 1), '') as town
    from public.profiles p where p.id = auth.uid()
  ),
  my_clubs as (select group_id from public.group_members where user_id = auth.uid()),
  my_follows as (select following_id from public.follows where follower_id = auth.uid()),
  cand as (
    select o.id,
      (select count(*)::int from public.group_members gm where gm.user_id = o.id and gm.group_id in (select group_id from my_clubs)) as shared_clubs,
      (select array_agg(g.name order by g.name) from public.group_members gm join public.groups g on g.id = gm.group_id
        where gm.user_id = o.id and gm.group_id in (select group_id from my_clubs)) as club_names,
      (select array_agg(distinct s) from unnest(o.skills || o.expertise) s
        where lower(s) in (select lower(x) from me, unnest(me.skills || me.expertise) x)) as shared_skills,
      (me.town is not null and split_part(lower(o.location), ',', 1) = me.town) as same_town,
      (select count(*)::int from public.follows f where f.following_id = o.id and f.follower_id in (select following_id from my_follows)) as mutual,
      (o.open_to && array['team', 'cofounder', 'volunteers', 'mentoring']) as open_to_help,
      o.open_to, o.location
    from public.profiles o, me
    where o.id <> me.id and not o.is_banned
      and not public.woi_is_blocked(o.id, me.id) and not public.woi_is_blocked(me.id, o.id)
      and o.id not in (select following_id from my_follows)
      and not exists (select 1 from public.connections c where least(c.requester_id, c.addressee_id) = least(o.id, me.id)
                        and greatest(c.requester_id, c.addressee_id) = greatest(o.id, me.id))
  )
  select id,
    (shared_clubs * 5 + coalesce(cardinality(shared_skills), 0) * 3 + case when same_town then 4 else 0 end
      + least(mutual, 5) * 2 + case when open_to_help then 1 else 0 end)::int as score,
    array_remove(array[
      case when shared_clubs > 0 then 'Both in ' || club_names[1] || case when shared_clubs > 1 then ' and ' || (shared_clubs - 1) || ' more' else '' end end,
      case when cardinality(shared_skills) > 0 then 'Both know ' || array_to_string(shared_skills[1:2], ', ') end,
      case when same_town then 'Also in ' || split_part(location, ',', 1) end,
      case when mutual > 0 then mutual || ' people you follow follow them' end,
      case when 'cofounder' = any(open_to) then 'Looking for a co-founder'
           when 'team' = any(open_to) then 'Looking for a team'
           when 'mentoring' = any(open_to) then 'Open to mentoring' end
    ], null) as reasons
  from cand
  where shared_clubs > 0 or cardinality(shared_skills) > 0 or same_town or mutual > 0 or open_to_help
  order by score desc, id
  limit least(greatest(coalesce(p_limit, 12), 1), 50);
$$;

-- Clubs for you: categories of ideas you saved or joined, and clubs the people
-- you follow belong to.
create function public.suggest_clubs(p_limit integer default 6)
returns table (group_id uuid, score integer, reasons text[])
language sql stable security definer set search_path = public as $$
  with my_cats as (
    select lower(i.category) as cat, count(*) as n from public.ideas i
    where i.id in (select idea_id from public.saved_ideas where user_id = auth.uid()
                   union select space_id from public.commitments where user_id = auth.uid() and space_type = 'idea')
    group by 1
  ),
  cand as (
    select g.id, g.category,
      coalesce((select n from my_cats where my_cats.cat = lower(g.category)), 0)::int as cat_hits,
      (select count(*)::int from public.group_members gm where gm.group_id = g.id
         and gm.user_id in (select following_id from public.follows where follower_id = auth.uid())) as friends,
      (select count(*)::int from public.group_members gm where gm.group_id = g.id) as members
    from public.groups g
    where g.is_public and g.join_policy <> 'invite'
      and not exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = auth.uid())
  )
  select id, (least(cat_hits, 5) * 3 + friends * 4 + least(members, 20) / 5)::int,
    array_remove(array[
      case when cat_hits > 0 then 'You follow ' || lower(category) || ' ideas' end,
      case when friends > 0 then friends || ' people you follow are members' end
    ], null)
  from cand
  order by 2 desc, members desc, id
  limit least(greatest(coalesce(p_limit, 6), 1), 30);
$$;

-- Message requests: a first message from someone who isn't a connection, a
-- fellow club member, someone you follow, or someone you've written to lands in
-- Requests. Accepting (replying or accept_message_request) lets them in.
alter table public.messages add column if not exists is_request boolean not null default false;

create table public.message_permissions (
  owner_id   uuid not null references public.profiles(id) on delete cascade,
  other_id   uuid not null references public.profiles(id) on delete cascade,
  status     text not null check (status in ('accepted', 'declined')),
  updated_at timestamptz not null default now(),
  primary key (owner_id, other_id)
);
alter table public.message_permissions enable row level security;
create policy message_permissions_own on public.message_permissions for select to authenticated using (owner_id = auth.uid());
revoke insert, update, delete on public.message_permissions from anon, authenticated;

create function public.woi_can_message_freely(p_from uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.woi_are_connected(p_from, p_to)
      or exists (select 1 from public.message_permissions where owner_id = p_to and other_id = p_from and status = 'accepted')
      or exists (select 1 from public.follows where follower_id = p_to and following_id = p_from)
      or exists (select 1 from public.messages where from_id = p_to and to_id = p_from)
      or exists (select 1 from public.group_members a join public.group_members b on a.group_id = b.group_id
                 where a.user_id = p_from and b.user_id = p_to)
      or public.woi_is_admin_or_moderator(p_from);
$$;

create function public.woi_dm_declined(p_owner uuid, p_other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.message_permissions where owner_id = p_owner and other_id = p_other and status = 'declined');
$$;

create function public.woi_messages_request()
returns trigger language plpgsql set search_path = public as $$
begin
  new.is_request := not public.woi_can_message_freely(new.from_id, new.to_id);
  if new.is_request and current_user in ('authenticated', 'anon') then
    if public.woi_dm_declined(new.to_id, new.from_id) then
      new.read := true;  -- delivered quietly; the sender is not told
    end if;
    if (select count(distinct to_id) from public.messages where from_id = new.from_id and is_request
        and created_at > now() - interval '1 day' and to_id <> new.to_id) >= 10 then
      raise exception 'You can message up to 10 new people a day. Connect first to message more.';
    end if;
  end if;
  -- Replying to a request accepts it.
  if not new.is_request then
    update public.messages set is_request = false where from_id = new.to_id and to_id = new.from_id and is_request;
  end if;
  return new;
end $$;

create trigger trg_messages_request
before insert on public.messages
for each row execute function public.woi_messages_request();

create function public.answer_message_request(p_from uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.message_permissions (owner_id, other_id, status)
  values (auth.uid(), p_from, case when p_accept then 'accepted' else 'declined' end)
  on conflict (owner_id, other_id) do update set status = excluded.status, updated_at = now();
  if p_accept then
    update public.messages set is_request = false where from_id = p_from and to_id = auth.uid() and is_request;
  else
    update public.messages set read = true where from_id = p_from and to_id = auth.uid() and is_request;
  end if;
end $$;

-- =============================================================================
-- 11. Rate limits for the new tables
-- =============================================================================
insert into public.rate_limits (bucket, window_secs, max_count) values
  ('club_reply', 60, 6), ('club_reply', 86400, 200),
  ('club_file',  3600, 10), ('club_file', 86400, 20),
  ('club_upvote', 60, 60), ('club_upvote', 86400, 1000)
on conflict do nothing;

-- Same rules as woi_check_rate, for tables added after it was written.
create function public.woi_team_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; v_user uuid; v_used integer;
begin
  v_user := (to_jsonb(new) ->> tg_argv[1])::uuid;
  if v_user is null or auth.uid() is null or public.woi_is_admin_or_moderator(v_user) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('woi_rate:' || tg_argv[0]), hashtext(v_user::text));
  for r in select window_secs, max_count from public.rate_limits where bucket = tg_argv[0] order by window_secs loop
    execute format('select count(*) from public.%I where %I = $1 and created_at > $2', tg_table_name, tg_argv[1])
      into v_used using v_user, now() - make_interval(secs => r.window_secs);
    if v_used >= r.max_count then
      raise exception using errcode = 'P0429',
        message = format('rate limit: up to %s per %s. Please try again later.', r.max_count,
                         case r.window_secs when 60 then 'minute' when 3600 then 'hour' when 86400 then 'day' else r.window_secs || ' seconds' end);
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.woi_team_rate_limit() from public, anon, authenticated;

create trigger trg_group_post_replies_rate before insert on public.group_post_replies
  for each row execute function public.woi_team_rate_limit('club_reply', 'author_id');
create trigger trg_group_files_rate before insert on public.group_files
  for each row execute function public.woi_team_rate_limit('club_file', 'uploaded_by');
create trigger trg_group_post_votes_rate before insert on public.group_post_votes
  for each row execute function public.woi_team_rate_limit('club_upvote', 'user_id');

-- =============================================================================
-- 12. Grants
-- =============================================================================
revoke execute on function
  public.woi_group_log(uuid, text, text, jsonb), public.woi_group_open_proposal(uuid),
  public.woi_group_apply_proposal(uuid), public.woi_group_set_leader(uuid, uuid),
  public.woi_group_check_proposal(uuid, text, jsonb)
  from public, anon, authenticated;

revoke execute on function
  public.accept_club_rules(uuid), public.request_to_join_club(uuid, text), public.decide_club_join_request(uuid, boolean),
  public.withdraw_club_join_request(uuid), public.hand_over_club(uuid, uuid), public.mute_club_member(uuid, uuid, integer, uuid),
  public.moderate_club_thread(uuid, text, uuid), public.remove_club_content(text, uuid, uuid, text),
  public.propose_in_club(uuid, text, text, text, jsonb), public.sponsor_club_proposal(uuid),
  public.vote_on_club_proposal(uuid, text, text), public.cancel_club_proposal(uuid, text),
  public.request_connection(uuid, text), public.respond_connection(uuid, boolean),
  public.suggest_people(integer), public.suggest_clubs(integer), public.answer_message_request(uuid, boolean)
  from public, anon;
grant execute on function
  public.accept_club_rules(uuid), public.request_to_join_club(uuid, text), public.decide_club_join_request(uuid, boolean),
  public.withdraw_club_join_request(uuid), public.hand_over_club(uuid, uuid), public.mute_club_member(uuid, uuid, integer, uuid),
  public.moderate_club_thread(uuid, text, uuid), public.remove_club_content(text, uuid, uuid, text),
  public.propose_in_club(uuid, text, text, text, jsonb), public.sponsor_club_proposal(uuid),
  public.vote_on_club_proposal(uuid, text, text), public.cancel_club_proposal(uuid, text),
  public.request_connection(uuid, text), public.respond_connection(uuid, boolean),
  public.suggest_people(integer), public.suggest_clubs(integer), public.answer_message_request(uuid, boolean)
  to authenticated;
grant execute on function
  public.close_club_proposal(uuid), public.close_due_club_proposals(uuid), public.woi_group_proposal_result(uuid),
  public.woi_group_eligible(uuid, uuid, timestamptz), public.woi_group_eligible_count(uuid),
  public.woi_group_role(uuid, uuid), public.woi_can_lead_group(uuid, uuid), public.woi_are_connected(uuid, uuid)
  to anon, authenticated;

notify pgrst, 'reload schema';
