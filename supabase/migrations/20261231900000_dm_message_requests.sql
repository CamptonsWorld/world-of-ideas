-- =============================================================================
-- World of Ideas: message requests
-- =============================================================================
--   1. Who can message you (dm_settings): anyone (strangers land in Requests),
--      only people you know, or only your connections. Teens only hear from
--      adults they're connected with, whatever the setting says.
--   2. A message request is one message, words only: no links, until the
--      other person accepts or replies. Likely spam goes to Hidden requests.
--      Declining is silent and no longer marks the message read.
--   3. dm_status() tells the composer what will happen before anyone types;
--      message_request_context() tells the receiver who is writing to them.
--   4. Phone alerts: a request says it's a request; hidden requests never
--      buzz a phone.
--
-- Safe to run on a database without pg_net or realtime (local tests).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Who can message you
-- -----------------------------------------------------------------------------
create table public.dm_settings (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  -- anyone:      anyone can send a request; people you know write freely
  -- known:       only people you follow, connect with, share a club with,
  --              or have written to; no requests from strangers
  -- connections: only your connections and people you've written to
  allow_from      text not null default 'anyone' check (allow_from in ('anyone', 'known', 'connections')),
  -- Requests from brand-new or flagged accounts wait in Hidden requests.
  filter_requests boolean not null default true,
  updated_at      timestamptz not null default now()
);
alter table public.dm_settings enable row level security;
create policy dm_settings_own on public.dm_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.dm_settings from anon;

create function public.woi_dm_settings_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger trg_dm_settings_touch before insert or update on public.dm_settings
  for each row execute function public.woi_dm_settings_touch();

-- Closer than "known": connected, accepted, they wrote to you first, or staff.
create function public.woi_dm_close(p_from uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.woi_are_connected(p_from, p_to)
      or exists (select 1 from public.message_permissions where owner_id = p_to and other_id = p_from and status = 'accepted')
      or exists (select 1 from public.messages where from_id = p_to and to_id = p_from)
      or public.woi_is_admin_or_moderator(p_from);
$$;

-- What happens if p_from writes to p_to now:
--   open     the message goes straight to their inbox
--   request  it goes to their message requests (one message, words only)
--   waiting  a request is already waiting for an answer
--   closed   they only take messages from people they know
--   blocked  one of you blocked the other
--   self     it's you
-- Only the sender (or the server) may ask.
create function public.woi_dm_state(p_from uuid, p_to uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_allow text;
begin
  if auth.uid() is not null and auth.uid() is distinct from p_from and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden';
  end if;
  if p_from = p_to then return 'self'; end if;
  if public.woi_is_blocked(p_to, p_from) or public.woi_is_blocked(p_from, p_to) then return 'blocked'; end if;
  if exists (select 1 from public.profiles where id = p_to and is_banned) then return 'closed'; end if;
  v_allow := coalesce((select allow_from from public.dm_settings where user_id = p_to), 'anyone');
  -- Teens only hear from adults they're connected with. The wording the
  -- sender sees is the same as for the "connections" setting, so this never
  -- tells anyone how old someone is.
  if public.woi_age_band(p_to) = '13-17' and coalesce(public.woi_age_band(p_from), '') <> '13-17' then
    v_allow := 'connections';
  end if;
  if v_allow = 'connections' then
    return case when public.woi_dm_close(p_from, p_to) then 'open' else 'closed' end;
  end if;
  if public.woi_can_message_freely(p_from, p_to) then return 'open'; end if;
  if v_allow = 'known' then return 'closed'; end if;
  if exists (select 1 from public.messages where from_id = p_from and to_id = p_to and is_request) then return 'waiting'; end if;
  return 'request';
end $$;

create function public.woi_dm_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(trim(display_name), '') from public.profiles where id = p_user), 'This person');
$$;

-- For the composer: what will happen, in words, before anyone types.
create function public.dm_status(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_state text; v_name text;
begin
  if v_me is null then raise exception 'Sign in to send messages.'; end if;
  v_state := public.woi_dm_state(v_me, p_user);
  v_name := public.woi_dm_name(p_user);
  return jsonb_build_object(
    'state', v_state,
    'note', case v_state
      when 'request' then format('This goes to %s''s message requests. You can send one message, words only, until they accept.', v_name)
      when 'waiting' then format('Your message request is waiting. You can write again once %s accepts.', v_name)
      when 'closed'  then format('%s only takes messages from people they know. Send a connection request first.', v_name)
      when 'blocked' then 'You can''t message this person.'
      when 'self'    then 'This is you.'
    end);
end $$;

-- -----------------------------------------------------------------------------
-- 2. Message requests
-- -----------------------------------------------------------------------------
alter table public.messages
  add column if not exists request_hidden boolean not null default false;
create index if not exists idx_messages_requests on public.messages (to_id, created_at desc) where is_request;

-- Anything that reads as a web address. Requests can't carry links.
create function public.woi_has_link(p_text text)
returns boolean language sql immutable as $$
  select coalesce(p_text, '') ~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|io|co|me|ly|gg|xyz|app|link|info|biz|site|online|shop|top|ru|cn|tk|to|be|gl|sh|cc|vip|click|live)(/|\s|$|[?#]))';
$$;

-- Replying accepts. p_from is the person replying.
create function public.woi_dm_accept_pair(p_from uuid, p_to uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from p_from then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.messages where from_id = p_to and to_id = p_from and is_request) then return; end if;
  update public.messages set is_request = false, request_hidden = false
  where from_id = p_to and to_id = p_from and is_request;
  insert into public.message_permissions (owner_id, other_id, status) values (p_from, p_to, 'accepted')
  on conflict (owner_id, other_id) do update set status = 'accepted', updated_at = now();
end $$;

create or replace function public.woi_messages_request()
returns trigger language plpgsql set search_path = public as $$
declare
  v_state text;
  v_new   boolean;
  v_cap   integer;
begin
  if current_user in ('authenticated', 'anon') then
    if new.from_id is distinct from auth.uid() then raise exception 'You can only send messages as yourself.'; end if;
    v_state := public.woi_dm_state(new.from_id, new.to_id);
    if v_state = 'self' then raise exception 'You can''t message yourself.'; end if;
    if v_state = 'blocked' then raise exception 'You can''t message this person.'; end if;
    if v_state = 'closed' then
      raise exception '% only takes messages from people they know. Send a connection request first.', public.woi_dm_name(new.to_id);
    end if;
    if v_state = 'waiting' then
      raise exception 'Your message request is waiting. You can write again once they accept.';
    end if;
    new.is_request := v_state = 'request';
    if new.is_request then
      if public.woi_has_link(new.text) then raise exception 'Links can be sent once they accept your message request.'; end if;
      if char_length(new.text) > 1000 then raise exception 'Keep a first message under 1,000 characters.'; end if;
      v_new := coalesce((select created_at > now() - interval '1 day' from public.profiles where id = new.from_id), true);
      v_cap := case when v_new then 3 else 10 end;
      if (select count(distinct to_id) from public.messages where from_id = new.from_id and is_request
          and created_at > now() - interval '1 day') >= v_cap then
        raise exception 'You can message up to % new people a day. Connect first to message more.', v_cap;
      end if;
      if (select count(distinct to_id) from public.messages where from_id = new.from_id and is_request
          and created_at > now() - interval '30 days') >= 30 then
        raise exception 'You have 30 message requests waiting for answers. Connect with people instead, or wait for replies.';
      end if;
    end if;
  else
    new.is_request := not public.woi_can_message_freely(new.from_id, new.to_id);
  end if;
  -- Replying to a request accepts it.
  if not new.is_request then
    perform public.woi_dm_accept_pair(new.from_id, new.to_id);
  end if;
  return new;
end $$;

-- Hidden requests: from accounts under 3 days old, accounts with an active
-- strike, a first message the safety check held, or someone who sent
-- requests to 5 or more people today. Runs after the safety scan.
create function public.woi_messages_request_filter()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.request_hidden := new.is_request
    and coalesce((select filter_requests from public.dm_settings where user_id = new.to_id), true)
    and (new.held_at is not null
         or exists (select 1 from public.profiles p where p.id = new.from_id and p.created_at > now() - interval '3 days')
         or exists (select 1 from public.user_strikes s where s.user_id = new.from_id and s.revoked_at is null and s.expires_at > now())
         or (select count(distinct to_id) from public.messages m where m.from_id = new.from_id and m.is_request
             and m.created_at > now() - interval '1 day' and m.to_id <> new.to_id) >= 4);
  return new;
end $$;
create trigger trg_messages_zz_request_filter before insert on public.messages
  for each row execute function public.woi_messages_request_filter();

-- The browser can't set the request fields itself.
create function public.woi_messages_dm_guard()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.request_hidden := false;
    else
      new.is_request := old.is_request;
      new.request_hidden := old.request_hidden;
    end if;
  end if;
  return new;
end $$;
create trigger trg_messages_a_dm_guard before insert or update on public.messages
  for each row execute function public.woi_messages_dm_guard();

-- Declining no longer marks the request read (the sender could see that).
-- The request just stays out of sight; message_permissions says so.
create or replace function public.answer_message_request(p_from uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  insert into public.message_permissions (owner_id, other_id, status)
  values (auth.uid(), p_from, case when p_accept then 'accepted' else 'declined' end)
  on conflict (owner_id, other_id) do update set status = excluded.status, updated_at = now();
  if p_accept then
    update public.messages set is_request = false, request_hidden = false
    where from_id = p_from and to_id = auth.uid() and is_request;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Who is writing to me
-- -----------------------------------------------------------------------------
create function public.message_request_context(p_other uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'joined', to_char(p.created_at, 'FMMonth YYYY'),
    'new_account', p.created_at > now() - interval '7 days',
    'verified', coalesce(p.is_verified, false),
    'connected', public.woi_are_connected(auth.uid(), p.id),
    'you_follow', exists (select 1 from public.follows where follower_id = auth.uid() and following_id = p.id),
    'follows_you', exists (select 1 from public.follows where follower_id = p.id and following_id = auth.uid()),
    'followed_by_your_follows', (select count(*)::int from public.follows f
       where f.following_id = p.id and f.follower_id in (select following_id from public.follows where follower_id = auth.uid())),
    'shared_clubs', coalesce((select jsonb_agg(x.name) from (
       select g.name from public.group_members a join public.group_members b on b.group_id = a.group_id
       join public.groups g on g.id = a.group_id
       where a.user_id = p.id and b.user_id = auth.uid() order by g.name limit 3) x), '[]'::jsonb),
    'ideas', (select count(*)::int from public.ideas i where i.author_id = p.id)
  ) end
  from public.profiles p where p.id = p_other;
$$;

-- -----------------------------------------------------------------------------
-- 4. Phone alerts (replaces the one in 20261231830000_digest_and_push.sql)
-- -----------------------------------------------------------------------------
-- Who wrote, never what they wrote. Likely spam stays silent.
create or replace function public.woi_push_from_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Held by the safety check, a hidden request, or from a banned account: no alert.
  if new.from_id = new.to_id or new.held_at is not null or new.request_hidden then return null; end if;
  if exists (select 1 from public.profiles where id = new.from_id and is_banned) then return null; end if;
  perform public.woi_push_enqueue(new.to_id, new.from_id, 'messages',
                                  case when new.is_request then 'Message request' else 'New message' end,
                                  coalesce(public.woi_name_of(new.from_id), 'Someone')
                                    || case when new.is_request then ' wants to send you a message' else ' sent you a message' end,
                                  '/?messages=' || new.from_id, 'dm-' || new.from_id, 'message', new.id::text);
  return null;
end $$;
revoke execute on function public.woi_push_from_message() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Live updates
-- -----------------------------------------------------------------------------
-- Both inboxes hear when a request is accepted, so the sender's composer
-- opens up without a reload.
create or replace function public.woi_dm_broadcast()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if to_regnamespace('realtime') is null or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;
  begin
    perform realtime.send(jsonb_build_object('kind', 'dm'), 'changed', 'user:' || new.to_id::text, true);
    if tg_op = 'INSERT' then
      perform realtime.send(jsonb_build_object('kind', 'dm'), 'changed', 'user:' || new.from_id::text, true);
    elsif new.is_request is distinct from old.is_request then
      perform realtime.send(jsonb_build_object('kind', 'dm'), 'changed', 'user:' || new.from_id::text, true);
    end if;
  exception when others then
    null;
  end;
  return null;
end $$;
revoke execute on function public.woi_dm_broadcast() from public, anon, authenticated;
drop trigger if exists trg_messages_live on public.messages;
create trigger trg_messages_live after insert or update of read, is_request on public.messages
  for each row execute function public.woi_dm_broadcast();

-- -----------------------------------------------------------------------------
-- 6. Grants
-- -----------------------------------------------------------------------------
-- The request trigger runs as the sender, so it needs these. The first two
-- refuse to answer for anyone else; the third is a public display name.
revoke execute on function public.woi_dm_state(uuid, uuid), public.woi_dm_accept_pair(uuid, uuid), public.woi_dm_name(uuid) from public, anon;
grant execute on function public.woi_dm_state(uuid, uuid), public.woi_dm_accept_pair(uuid, uuid), public.woi_dm_name(uuid) to authenticated, service_role;

revoke execute on function public.woi_dm_close(uuid, uuid), public.woi_messages_request_filter()
  from public, anon, authenticated;

revoke execute on function public.dm_status(uuid), public.message_request_context(uuid), public.answer_message_request(uuid, boolean)
  from public, anon;
grant execute on function public.dm_status(uuid), public.message_request_context(uuid), public.answer_message_request(uuid, boolean)
  to authenticated;

notify pgrst, 'reload schema';
