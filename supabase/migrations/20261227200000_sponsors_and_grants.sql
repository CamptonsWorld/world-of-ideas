-- =============================================================================
-- World of Ideas: sponsors and grants for missions and ideas
-- =============================================================================
-- Brands, foundations and patrons back missions and ideas. Money and goods move
-- off the site (Campton's call, 2026-12-19); the site keeps a public record that
-- both sides confirm, so a pledge on the sponsor wall means something.
--
--   sponsor_asks     a mission or idea saying what it needs ("$300 for bags and
--                    gloves for 4 cleanups"). Posted by its poster or stewards.
--   sponsor_pledges  a sponsor's offer: cash, goods/services (in kind) or a
--                    grant, to a mission or an idea, optionally answering an ask.
--
-- How a pledge moves:
--   offered   -> the team accepts or declines it
--   accepted  -> the sponsor marks it delivered (paid or handed over off-site)
--   delivered -> the team confirms they received it: fulfilled
-- The sponsor wall shows accepted, delivered and fulfilled pledges, and counts
-- only fulfilled ones in its totals. Either side can be honest about a pledge
-- that fell through: the sponsor withdraws, or the team marks it not received.
--
-- Rules:
--   * Pledging needs a verified identity, or Builder Trust (300) for people
--     backing something as individuals. Grants need a verified identity.
--   * Nobody sponsors their own mission or idea.
--   * Every pledge and ask goes through the roles scam scan (a "sponsor" asking
--     the team for a fee or bank login is the classic scam); flagged ones wait
--     for a moderator. Moderators can remove any pledge with a note.
--   * When a cash pledge or grant lands in the pooled Idea Fund (PR #20), staff
--     can record the fund line's id on the pledge (fund_entry_id). Nothing here
--     writes to the fund.
-- =============================================================================

create table public.sponsor_asks (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references public.profiles(id) on delete cascade,
  mission_id   uuid references public.missions(id) on delete cascade,
  idea_id      uuid references public.ideas(id) on delete cascade,
  title        text not null check (length(title) between 3 and 120),
  what_for     text not null default '' check (length(what_for) <= 2000),
  amount_goal  numeric(12, 2) check (amount_goal is null or amount_goal > 0),
  currency     text check (currency is null or currency ~ '^[A-Z]{3}$'),
  accepts      text[] not null default '{cash,in_kind,grant}',
  status       text not null default 'open' check (status in ('review', 'open', 'met', 'closed', 'removed')),
  scan_flags   text[] not null default '{}',
  review_note  text check (review_note is null or length(review_note) <= 500),
  is_seed      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((mission_id is null) <> (idea_id is null)),
  check (accepts <@ array['cash', 'in_kind', 'grant']::text[] and cardinality(accepts) >= 1),
  check (amount_goal is null or currency is not null)
);
create index idx_sponsor_asks_open on public.sponsor_asks (created_at desc) where status = 'open';
create index idx_sponsor_asks_mission on public.sponsor_asks (mission_id);
create index idx_sponsor_asks_idea on public.sponsor_asks (idea_id);

create table public.sponsor_pledges (
  id            uuid primary key default gen_random_uuid(),
  sponsor_id    uuid not null references public.profiles(id) on delete cascade,
  mission_id    uuid references public.missions(id) on delete cascade,
  idea_id       uuid references public.ideas(id) on delete cascade,
  ask_id        uuid references public.sponsor_asks(id) on delete set null,
  kind          text not null check (kind in ('cash', 'in_kind', 'grant')),
  amount        numeric(12, 2) check (amount is null or amount > 0),
  currency      text check (currency is null or currency ~ '^[A-Z]{3}$'),
  in_kind       text check (in_kind is null or length(in_kind) <= 300),
  message       text not null default '' check (length(message) <= 1000),
  conditions    text not null default '' check (length(conditions) <= 2000),
  show_name     boolean not null default true,
  status        text not null default 'offered'
                check (status in ('review', 'offered', 'accepted', 'declined', 'delivered', 'fulfilled', 'withdrawn', 'not_received', 'removed')),
  scan_flags    text[] not null default '{}',
  team_note     text check (team_note is null or length(team_note) <= 500),
  review_note   text check (review_note is null or length(review_note) <= 500),
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  delivered_at  timestamptz,
  fulfilled_at  timestamptz,
  fund_entry_id uuid,
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((mission_id is null) <> (idea_id is null)),
  check (kind = 'in_kind' or (amount is not null and currency is not null)),
  check (kind <> 'in_kind' or in_kind is not null)
);
create index idx_sponsor_pledges_sponsor on public.sponsor_pledges (sponsor_id, created_at desc);
create index idx_sponsor_pledges_mission on public.sponsor_pledges (mission_id);
create index idx_sponsor_pledges_idea on public.sponsor_pledges (idea_id);
create index idx_sponsor_pledges_wall on public.sponsor_pledges (created_at desc) where status in ('accepted', 'delivered', 'fulfilled');

-- --- Helpers -------------------------------------------------------------------------
-- The team behind a mission (its manager) or an idea (author, stewards, moderators).
create function public.woi_is_sponsor_team(p_mission_id uuid, p_idea_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    (p_mission_id is not null and public.woi_can_manage_mission(p_mission_id, p_user_id))
    or (p_idea_id is not null and public.woi_can_edit_plan(p_idea_id, p_user_id))
  );
$$;

-- Owners, for "nobody sponsors their own": the mission's poster or the idea's author.
create function public.woi_sponsor_target_owner(p_mission_id uuid, p_idea_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce((select creator_id from public.missions where id = p_mission_id),
                  (select author_id from public.ideas where id = p_idea_id));
$$;

create function public.woi_notify_sponsor_team(p_mission_id uuid, p_idea_id uuid, p_actor uuid, p_type text, p_message text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, actor_id, type, message, link)
  select distinct u, p_actor, p_type, p_message, p_link from (
    select creator_id as u from public.missions where id = p_mission_id
    union select author_id from public.ideas where id = p_idea_id
    union select c.user_id from public.commitments c
          where p_idea_id is not null and c.space_type = 'idea' and c.space_id = p_idea_id and c.level = 'steward'
  ) t where u is not null and u is distinct from p_actor;
end $$;

-- --- Asks ----------------------------------------------------------------------------
create function public.create_sponsor_ask(
  p_mission_id uuid, p_idea_id uuid, p_title text, p_what_for text,
  p_amount_goal numeric default null, p_currency text default null, p_accepts text[] default null
) returns public.sponsor_asks language plpgsql security definer set search_path = public as $$
declare
  v_ask public.sponsor_asks;
  v_flags text[];
  v_mod boolean := public.woi_is_admin_or_moderator(auth.uid());
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to ask for support'; end if;
  if (p_mission_id is null) = (p_idea_id is null) then raise exception 'pick one mission or one idea'; end if;
  if not public.woi_is_sponsor_team(p_mission_id, p_idea_id, auth.uid()) then
    raise exception 'only the people running it can ask for sponsors';
  end if;
  if (select count(*) from public.sponsor_asks where creator_id = auth.uid() and created_at > now() - interval '1 day') >= 5 and not v_mod then
    raise exception 'you can post up to 5 asks a day';
  end if;
  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_what_for));
  insert into public.sponsor_asks (creator_id, mission_id, idea_id, title, what_for, amount_goal, currency, accepts, status, scan_flags)
  values (auth.uid(), p_mission_id, p_idea_id, trim(p_title), coalesce(trim(p_what_for), ''), p_amount_goal,
    case when p_amount_goal is not null then upper(coalesce(nullif(trim(p_currency), ''), 'USD')) end,
    coalesce(p_accepts, '{cash,in_kind,grant}'),
    case when cardinality(v_flags) > 0 and not v_mod then 'review' else 'open' end, v_flags)
  returning * into v_ask;
  return v_ask;
end $$;

create function public.close_sponsor_ask(p_ask_id uuid, p_status text default 'closed')
returns public.sponsor_asks language plpgsql security definer set search_path = public as $$
declare v_ask public.sponsor_asks;
begin
  if p_status not in ('open', 'met', 'closed') then raise exception 'unknown status'; end if;
  select * into v_ask from public.sponsor_asks where id = p_ask_id for update;
  if v_ask.id is null then raise exception 'ask not found'; end if;
  if not public.woi_is_sponsor_team(v_ask.mission_id, v_ask.idea_id, auth.uid()) then raise exception 'only the team can change this ask'; end if;
  if v_ask.status in ('review', 'removed') then raise exception 'this ask is waiting for a moderator'; end if;
  update public.sponsor_asks set status = p_status, updated_at = now() where id = p_ask_id returning * into v_ask;
  return v_ask;
end $$;

-- --- Pledges ---------------------------------------------------------------------------
create function public.pledge_support(
  p_mission_id uuid, p_idea_id uuid, p_kind text, p_amount numeric, p_currency text, p_in_kind text,
  p_message text, p_conditions text default '', p_show_name boolean default true, p_ask_id uuid default null
) returns public.sponsor_pledges language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_p public.sponsor_pledges;
  v_flags text[];
  v_mod boolean;
  v_kind text := coalesce(p_kind, 'cash');
  v_ask public.sponsor_asks;
  v_title text;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null or not public.woi_can_post() then raise exception 'sign in to sponsor'; end if;
  v_mod := public.woi_is_admin_or_moderator(auth.uid());
  if p_ask_id is not null then
    select * into v_ask from public.sponsor_asks where id = p_ask_id;
    if v_ask.id is null or v_ask.status <> 'open' then raise exception 'this ask is not open'; end if;
    p_mission_id := v_ask.mission_id; p_idea_id := v_ask.idea_id;
    if not (v_kind = any(v_ask.accepts)) then raise exception 'this ask doesn''t take that kind of support'; end if;
  end if;
  if (p_mission_id is null) = (p_idea_id is null) then raise exception 'pick one mission or one idea'; end if;
  if p_mission_id is not null then
    select title into v_title from public.missions where id = p_mission_id and status in ('open', 'full', 'done');
    if v_title is null then raise exception 'that mission isn''t open for sponsors'; end if;
  else
    select title into v_title from public.ideas where id = p_idea_id;
    if v_title is null then raise exception 'idea not found'; end if;
  end if;
  if public.woi_sponsor_target_owner(p_mission_id, p_idea_id) = auth.uid()
     or public.woi_is_sponsor_team(p_mission_id, p_idea_id, auth.uid()) and not v_mod then
    raise exception 'you can''t sponsor your own mission or idea';
  end if;
  if public.woi_is_blocked(public.woi_sponsor_target_owner(p_mission_id, p_idea_id), auth.uid()) then
    raise exception 'you can''t sponsor this';
  end if;
  if v_kind = 'grant' and not coalesce(v_me.is_verified, false) and not v_mod then
    raise exception 'grants come from verified organizations. Get verified first, or offer it as a cash pledge';
  end if;
  if not coalesce(v_me.is_verified, false) and not v_mod and public.woi_trust_score(auth.uid()) < 300 then
    raise exception 'sponsoring needs a verified identity, or Builder Trust (300 points) to back something as an individual';
  end if;
  if v_kind in ('cash', 'grant') and (p_amount is null or p_amount <= 0) then raise exception 'say how much you''re pledging'; end if;
  if v_kind = 'in_kind' and nullif(trim(coalesce(p_in_kind, '')), '') is null then raise exception 'say what you''re giving'; end if;
  if exists (select 1 from public.sponsor_pledges where sponsor_id = auth.uid() and status in ('review', 'offered')
             and mission_id is not distinct from p_mission_id and idea_id is not distinct from p_idea_id
             and ask_id is not distinct from p_ask_id) then
    raise exception 'you already have an offer waiting here. Withdraw it first to change it';
  end if;
  if (select count(*) from public.sponsor_pledges where sponsor_id = auth.uid() and created_at > now() - interval '1 day') >= 10 and not v_mod then
    raise exception 'you can make up to 10 pledges a day';
  end if;

  v_flags := public.woi_role_scan(concat_ws(' ', p_message, p_conditions, p_in_kind));
  insert into public.sponsor_pledges (sponsor_id, mission_id, idea_id, ask_id, kind, amount, currency, in_kind, message,
    conditions, show_name, status, scan_flags)
  values (auth.uid(), p_mission_id, p_idea_id, p_ask_id, v_kind,
    case when v_kind <> 'in_kind' then p_amount else nullif(p_amount, 0) end,
    case when v_kind <> 'in_kind' or p_amount is not null then upper(coalesce(nullif(trim(p_currency), ''), 'USD')) end,
    nullif(trim(coalesce(p_in_kind, '')), ''), coalesce(trim(p_message), ''), coalesce(trim(p_conditions), ''),
    coalesce(p_show_name, true),
    case when cardinality(v_flags) > 0 and not v_mod then 'review' else 'offered' end, v_flags)
  returning * into v_p;

  if v_p.status = 'offered' then
    perform public.woi_notify_sponsor_team(p_mission_id, p_idea_id, auth.uid(), 'pledge_offered',
      'offered to sponsor "' || v_title || '". Accept or decline it.', '/?pledge=' || v_p.id);
  end if;
  return v_p;
end $$;

-- The team: accept or decline an offer, confirm what arrived, or say it never came.
create function public.decide_pledge(p_pledge_id uuid, p_decision text, p_note text default null)
returns public.sponsor_pledges language plpgsql security definer set search_path = public as $$
declare
  v_p public.sponsor_pledges;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if p_decision not in ('accept', 'decline', 'received', 'not_received') then raise exception 'unknown decision'; end if;
  select * into v_p from public.sponsor_pledges where id = p_pledge_id for update;
  if v_p.id is null then raise exception 'pledge not found'; end if;
  if not public.woi_is_sponsor_team(v_p.mission_id, v_p.idea_id, auth.uid()) then raise exception 'only the team can answer a pledge'; end if;
  if v_p.sponsor_id = auth.uid() then raise exception 'someone else on the team answers your own pledge'; end if;
  if p_decision in ('accept', 'decline') and v_p.status <> 'offered' then raise exception 'this pledge is %', v_p.status; end if;
  if p_decision = 'received' and v_p.status not in ('accepted', 'delivered') then raise exception 'accept it first'; end if;
  if p_decision = 'not_received' and v_p.status <> 'delivered' then raise exception 'only delivered pledges can be marked not received'; end if;
  if p_decision = 'not_received' and v_note is null then raise exception 'say what happened, so the sponsor can sort it out'; end if;

  update public.sponsor_pledges set
    status = case p_decision when 'accept' then 'accepted' when 'decline' then 'declined'
                             when 'received' then 'fulfilled' else 'not_received' end,
    team_note = coalesce(v_note, team_note),
    decided_by = case when p_decision in ('accept', 'decline') then auth.uid() else decided_by end,
    decided_at = case when p_decision in ('accept', 'decline') then now() else decided_at end,
    fulfilled_at = case when p_decision = 'received' then now() else fulfilled_at end,
    updated_at = now()
  where id = p_pledge_id returning * into v_p;

  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_p.sponsor_id, auth.uid(), 'pledge_' || p_decision,
    case p_decision
      when 'accept' then 'Your pledge was accepted. Arrange the handover with the team, then mark it delivered.'
      when 'decline' then 'The team declined your pledge' || coalesce(': ' || v_note, '.')
      when 'received' then 'The team confirmed they received your support. It now shows on the sponsor wall. Thank you!'
      else 'The team says your pledge hasn''t arrived: ' || v_note end,
    '/?pledge=' || v_p.id);
  return v_p;
end $$;

-- The sponsor: mark it delivered (paid or handed over off the site), or withdraw.
create function public.update_my_pledge(p_pledge_id uuid, p_action text)
returns public.sponsor_pledges language plpgsql security definer set search_path = public as $$
declare v_p public.sponsor_pledges;
begin
  if p_action not in ('delivered', 'withdraw') then raise exception 'unknown action'; end if;
  select * into v_p from public.sponsor_pledges where id = p_pledge_id for update;
  if v_p.id is null or v_p.sponsor_id <> auth.uid() then raise exception 'pledge not found'; end if;
  if p_action = 'delivered' and v_p.status not in ('accepted', 'not_received') then raise exception 'the team has to accept it first'; end if;
  if p_action = 'withdraw' and v_p.status not in ('review', 'offered', 'accepted') then raise exception 'this pledge is %', v_p.status; end if;
  update public.sponsor_pledges set
    status = case when p_action = 'delivered' then 'delivered' else 'withdrawn' end,
    delivered_at = case when p_action = 'delivered' then now() else delivered_at end,
    updated_at = now()
  where id = p_pledge_id returning * into v_p;
  perform public.woi_notify_sponsor_team(v_p.mission_id, v_p.idea_id, auth.uid(),
    case when p_action = 'delivered' then 'pledge_delivered' else 'pledge_withdrawn' end,
    case when p_action = 'delivered' then 'says their support has been delivered. Confirm once you have it.'
         else 'withdrew their pledge.' end,
    '/?pledge=' || v_p.id);
  return v_p;
end $$;

-- --- Moderation and staff ----------------------------------------------------------------
create function public.moderate_sponsorship(p_kind text, p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_title text;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only moderators do this'; end if;
  if not p_approve and nullif(trim(coalesce(p_note, '')), '') is null then raise exception 'say why, so they can fix it'; end if;
  if p_kind = 'pledge' then
    update public.sponsor_pledges set
      status = case when p_approve then case when status = 'review' then 'offered' else status end else 'removed' end,
      review_note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now()
    where id = p_id returning sponsor_id into v_owner;
    if v_owner is null then raise exception 'pledge not found'; end if;
    if p_approve then
      perform public.woi_notify_sponsor_team(p.mission_id, p.idea_id, p.sponsor_id, 'pledge_offered',
        'offered to sponsor something you run. Accept or decline it.', '/?pledge=' || p.id)
      from public.sponsor_pledges p where p.id = p_id and p.status = 'offered';
    end if;
  elsif p_kind = 'ask' then
    update public.sponsor_asks set status = case when p_approve then case when status = 'review' then 'open' else status end else 'removed' end,
      review_note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now()
    where id = p_id returning creator_id, title into v_owner, v_title;
    if v_owner is null then raise exception 'ask not found'; end if;
  else
    raise exception 'unknown kind';
  end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_owner, auth.uid(), case when p_approve then 'sponsorship_approved' else 'sponsorship_removed' end,
    case when p_approve then 'A moderator approved your ' || case when p_kind = 'ask' then 'ask' else 'pledge' end || '.'
         else 'A moderator removed your ' || case when p_kind = 'ask' then 'ask' else 'pledge' end || ': ' || trim(p_note) end,
    case when p_kind = 'pledge' then '/?pledge=' else '/?sponsor_ask=' end || p_id);
end $$;

-- Staff link a pledge to the Idea Fund line its money landed on.
create function public.link_pledge_to_fund(p_pledge_id uuid, p_fund_entry_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'only admins link fund entries'; end if;
  update public.sponsor_pledges set fund_entry_id = p_fund_entry_id, updated_at = now() where id = p_pledge_id;
  if not found then raise exception 'pledge not found'; end if;
end $$;

-- --- Reading ---------------------------------------------------------------------------------
-- Scopes: wall (public: accepted, delivered and fulfilled pledges), mine (pledges I made),
-- incoming (pledges to things I run), review (moderators). Filter by mission or idea, or
-- read one pledge. Sponsors who chose not to show their name appear as "A supporter".
create function public.list_pledges(
  p_scope text default 'wall', p_mission_id uuid default null, p_idea_id uuid default null,
  p_limit integer default 60, p_pledge_id uuid default null
) returns table (
  id uuid, sponsor_id uuid, sponsor_name text, sponsor_avatar text, sponsor_verified boolean, sponsor_verified_type text,
  mission_id uuid, mission_title text, idea_id uuid, idea_title text, ask_id uuid, ask_title text,
  kind text, amount numeric, currency text, in_kind text, message text, conditions text, status text,
  team_note text, scan_flags text[], review_note text, created_at timestamptz, fulfilled_at timestamptz,
  fund_entry_id uuid, is_seed boolean, is_mine boolean, is_team boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid, public.woi_is_admin_or_moderator(auth.uid()) as is_mod)
  select s.id,
         case when s.show_name or s.sponsor_id = me.uid or me.is_mod then s.sponsor_id end,
         case when s.show_name or s.sponsor_id = me.uid or me.is_mod then coalesce(p.verified_name, p.display_name) else 'A supporter' end,
         case when s.show_name or s.sponsor_id = me.uid or me.is_mod then p.avatar_url end,
         coalesce(p.is_verified, false) and (s.show_name or s.sponsor_id = me.uid or me.is_mod),
         case when s.show_name or s.sponsor_id = me.uid or me.is_mod then p.verified_type end,
         s.mission_id, m.title, coalesce(s.idea_id, m.idea_id), i.title, s.ask_id, a.title,
         s.kind, s.amount, s.currency, s.in_kind, s.message, s.conditions, s.status,
         case when s.sponsor_id = me.uid or team.is_team or me.is_mod then s.team_note end,
         case when me.is_mod or s.sponsor_id = me.uid then s.scan_flags else '{}'::text[] end,
         case when me.is_mod or s.sponsor_id = me.uid then s.review_note end,
         s.created_at, s.fulfilled_at, s.fund_entry_id, s.is_seed,
         s.sponsor_id = me.uid, team.is_team
  from public.sponsor_pledges s
  cross join me
  join public.profiles p on p.id = s.sponsor_id and not p.is_banned
  left join public.missions m on m.id = s.mission_id
  left join public.ideas i on i.id = coalesce(s.idea_id, m.idea_id)
  left join public.sponsor_asks a on a.id = s.ask_id
  cross join lateral (select public.woi_is_sponsor_team(s.mission_id, s.idea_id, me.uid) as is_team) team
  where (s.status in ('accepted', 'delivered', 'fulfilled') or s.sponsor_id = me.uid or team.is_team or me.is_mod)
    and (p_pledge_id is null or s.id = p_pledge_id)
    and (p_pledge_id is not null or case coalesce(p_scope, 'wall')
          when 'wall' then s.status in ('accepted', 'delivered', 'fulfilled')
          when 'mine' then s.sponsor_id = me.uid
          when 'incoming' then team.is_team and s.sponsor_id <> me.uid and s.status not in ('removed', 'review')
               and (me.is_mod is false or public.woi_sponsor_target_owner(s.mission_id, s.idea_id) = me.uid
                    or exists (select 1 from public.commitments c where c.space_type = 'idea' and c.space_id = s.idea_id
                               and c.user_id = me.uid and c.level = 'steward'))
          when 'review' then me.is_mod and s.status = 'review'
          else false end)
    and (p_mission_id is null or s.mission_id = p_mission_id)
    and (p_idea_id is null or s.idea_id = p_idea_id or m.idea_id = p_idea_id)
  order by case s.status when 'offered' then 0 when 'delivered' then 1 when 'review' then 2 else 3 end, s.created_at desc
  limit least(greatest(coalesce(p_limit, 60), 1), 200);
$$;

-- Open asks with what's been pledged against them so far.
create function public.list_sponsor_asks(
  p_scope text default 'open', p_mission_id uuid default null, p_idea_id uuid default null, p_limit integer default 60
) returns table (
  id uuid, creator_id uuid, creator_name text, mission_id uuid, mission_title text, mission_city text,
  idea_id uuid, idea_title text, title text, what_for text, amount_goal numeric, currency text, accepts text[],
  status text, scan_flags text[], review_note text, pledged numeric, received numeric, supporters integer,
  created_at timestamptz, is_seed boolean, is_team boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid, public.woi_is_admin_or_moderator(auth.uid()) as is_mod)
  select a.id, a.creator_id, p.display_name, a.mission_id, m.title, m.city, coalesce(a.idea_id, m.idea_id), i.title,
         a.title, a.what_for, a.amount_goal, a.currency, a.accepts, a.status,
         case when me.is_mod or team.is_team then a.scan_flags else '{}'::text[] end,
         case when me.is_mod or team.is_team then a.review_note end,
         coalesce((select sum(s.amount) from public.sponsor_pledges s where s.ask_id = a.id
                   and s.status in ('accepted', 'delivered', 'fulfilled') and s.currency = a.currency), 0),
         coalesce((select sum(s.amount) from public.sponsor_pledges s where s.ask_id = a.id
                   and s.status = 'fulfilled' and s.currency = a.currency), 0),
         (select count(distinct s.sponsor_id)::integer from public.sponsor_pledges s where s.ask_id = a.id
            and s.status in ('accepted', 'delivered', 'fulfilled')),
         a.created_at, a.is_seed, team.is_team
  from public.sponsor_asks a
  cross join me
  join public.profiles p on p.id = a.creator_id and not p.is_banned
  left join public.missions m on m.id = a.mission_id
  left join public.ideas i on i.id = coalesce(a.idea_id, m.idea_id)
  cross join lateral (select public.woi_is_sponsor_team(a.mission_id, a.idea_id, me.uid) as is_team) team
  where (a.status in ('open', 'met') or team.is_team or me.is_mod)
    and case coalesce(p_scope, 'open')
          when 'open' then a.status = 'open'
          when 'mine' then team.is_team and a.status <> 'removed'
          when 'review' then me.is_mod and a.status = 'review'
          when 'all' then a.status in ('open', 'met')
          else false end
    and (p_mission_id is null or a.mission_id = p_mission_id)
    and (p_idea_id is null or a.idea_id = p_idea_id or m.idea_id = p_idea_id)
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 60), 1), 200);
$$;

-- Totals for the top of the sponsor wall: confirmed (fulfilled) money by currency,
-- in-kind gifts, and how many sponsors and missions or ideas they backed.
create function public.sponsor_wall_totals()
returns table (currency text, received numeric, pledged numeric, sponsors integer, backed integer, in_kind_gifts integer)
language sql stable security definer set search_path = public as $$
  with live as (
    select s.* from public.sponsor_pledges s join public.profiles p on p.id = s.sponsor_id and not p.is_banned
    where s.status in ('accepted', 'delivered', 'fulfilled')
  )
  select c.currency,
         coalesce((select sum(amount) from live where live.currency = c.currency and status = 'fulfilled'), 0),
         coalesce((select sum(amount) from live where live.currency = c.currency), 0),
         (select count(distinct sponsor_id)::integer from live),
         (select count(distinct coalesce(mission_id, idea_id))::integer from live),
         (select count(*)::integer from live where kind = 'in_kind')
  from (select distinct currency from live where currency is not null
        union select 'USD' where not exists (select 1 from live where currency is not null)) c
  order by 3 desc;
$$;

-- --- Security --------------------------------------------------------------------------------
alter table public.sponsor_asks enable row level security;
alter table public.sponsor_pledges enable row level security;
create policy sponsor_asks_select on public.sponsor_asks for select
  using (status in ('open', 'met') or creator_id = auth.uid() or public.woi_is_sponsor_team(mission_id, idea_id, auth.uid())
         or public.woi_is_admin_or_moderator(auth.uid()));
create policy sponsor_pledges_select on public.sponsor_pledges for select
  using ((status in ('accepted', 'delivered', 'fulfilled') and show_name) or sponsor_id = auth.uid()
         or public.woi_is_sponsor_team(mission_id, idea_id, auth.uid()) or public.woi_is_admin_or_moderator(auth.uid()));

revoke all on public.sponsor_asks, public.sponsor_pledges from anon, authenticated;
grant select on public.sponsor_asks, public.sponsor_pledges to anon, authenticated;
grant all on public.sponsor_asks, public.sponsor_pledges to service_role;

revoke execute on function
  public.woi_is_sponsor_team(uuid, uuid, uuid), public.woi_sponsor_target_owner(uuid, uuid),
  public.woi_notify_sponsor_team(uuid, uuid, uuid, text, text, text),
  public.create_sponsor_ask(uuid, uuid, text, text, numeric, text, text[]), public.close_sponsor_ask(uuid, text),
  public.pledge_support(uuid, uuid, text, numeric, text, text, text, text, boolean, uuid),
  public.decide_pledge(uuid, text, text), public.update_my_pledge(uuid, text),
  public.moderate_sponsorship(text, uuid, boolean, text), public.link_pledge_to_fund(uuid, uuid),
  public.list_pledges(text, uuid, uuid, integer, uuid), public.list_sponsor_asks(text, uuid, uuid, integer),
  public.sponsor_wall_totals()
  from public, anon, authenticated;

grant execute on function
  public.woi_is_sponsor_team(uuid, uuid, uuid),
  public.list_pledges(text, uuid, uuid, integer, uuid), public.list_sponsor_asks(text, uuid, uuid, integer),
  public.sponsor_wall_totals()
  to anon, authenticated;
grant execute on function
  public.create_sponsor_ask(uuid, uuid, text, text, numeric, text, text[]), public.close_sponsor_ask(uuid, text),
  public.pledge_support(uuid, uuid, text, numeric, text, text, text, text, boolean, uuid),
  public.decide_pledge(uuid, text, text), public.update_my_pledge(uuid, text),
  public.moderate_sponsorship(text, uuid, boolean, text), public.link_pledge_to_fund(uuid, uuid)
  to authenticated;
