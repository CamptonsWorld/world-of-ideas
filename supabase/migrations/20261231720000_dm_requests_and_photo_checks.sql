-- =============================================================================
-- World of Ideas: message requests and photo safety checks
-- =============================================================================
--   1. Who can message you (dm_settings): anyone (strangers land in Requests),
--      only people you know, or only your connections. Teens only hear from
--      adults they're connected with, whatever the setting says.
--   2. A message request is one message, words only: no links, no photos,
--      until the other person accepts or replies. Likely spam goes to Hidden
--      requests. Declining is silent and no longer marks the message read.
--   3. dm_status() tells the composer what will happen before anyone types;
--      message_request_context() tells the receiver who is writing to them.
--   4. Photos in direct messages (switch dm_photos, off until its wave): a
--      private bucket, never in a request, shown to the other person once
--      checked.
--   5. Photo checks. Every new picture (avatars, idea and post images, club
--      files, message photos) gets a row in photo_checks. The founder-ai Edge
--      Function (job photo_review) fingerprints each one, holds copies of
--      pictures moderators removed before, and, when AI is switched on, asks
--      Claude to look. Risky photos are moved out of sight until a moderator
--      decides in the Safety Queue. Claude never removes anything and never
--      gives strikes.
--
-- Safe to run on a database without the storage, vault or pg_net schemas
-- (local tests): those parts are skipped.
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
    'photos', v_state = 'open' and public.woi_feature_on('dm_photos', v_me),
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
  add column if not exists request_hidden boolean not null default false,
  add column if not exists photo_path     text,
  add column if not exists photo_state    text check (photo_state in ('pending', 'clear', 'sensitive', 'held', 'removed', 'unchecked')),
  add column if not exists photo_check_id uuid;
alter table public.messages alter column text set default '';
alter table public.messages add constraint messages_words_or_photo
  check (char_length(btrim(text)) > 0 or photo_path is not null) not valid;
create unique index if not exists uq_messages_photo_path on public.messages (photo_path) where photo_path is not null;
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
      if new.photo_path is not null then raise exception 'Photos can be sent once they accept your message request.'; end if;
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

-- The browser can't set request or photo fields itself.
create function public.woi_messages_dm_guard()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.photo_state := null;
      new.photo_check_id := null;
      new.request_hidden := false;
    else
      new.is_request := old.is_request;
      new.request_hidden := old.request_hidden;
      new.photo_path := old.photo_path;
      new.photo_state := old.photo_state;
      new.photo_check_id := old.photo_check_id;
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
-- 4. Photo checks
-- -----------------------------------------------------------------------------
create table public.photo_checks (
  id              uuid primary key default gen_random_uuid(),
  bucket          text not null,
  path            text not null,
  etag            text,
  owner_id        uuid references public.profiles(id) on delete set null,
  source          text not null check (source in ('dm', 'avatar', 'image', 'club_file')),
  -- pending -> checking -> clear | sensitive | held | unchecked | gone;
  -- a moderator turns held into clear or removed.
  status          text not null default 'pending'
                  check (status in ('pending', 'checking', 'clear', 'sensitive', 'held', 'removed', 'unchecked', 'gone')),
  category        text,
  reason          text,
  confidence      numeric check (confidence between 0 and 1),
  checked_by      text,           -- a model id, 'fingerprint' or 'repeat'
  sha256          text,
  attempts        integer not null default 0,
  lease_until     timestamptz,
  -- Where the file is. quarantine/restore/delete are done by the Edge
  -- Function (only the storage API can move files).
  quarantined     boolean not null default false,
  action_needed   text check (action_needed in ('quarantine', 'restore', 'delete')),
  purge_after     timestamptz,
  purged_at       timestamptz,
  held_at         timestamptz,
  held_reason     text,
  checked_at      timestamptz,
  reviewed_by     uuid references public.profiles(id) on delete set null,
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now()
);
create unique index uq_photo_checks_file on public.photo_checks (bucket, path, (coalesce(etag, '')));
create index idx_photo_checks_todo on public.photo_checks (created_at) where status in ('pending', 'checking');
create index idx_photo_checks_moves on public.photo_checks (created_at) where action_needed is not null;
create index idx_photo_checks_sha on public.photo_checks (sha256) where sha256 is not null;
create index idx_photo_checks_owner on public.photo_checks (owner_id, created_at desc);
alter table public.photo_checks enable row level security;
-- You see the checks on your own photos; staff see all of them.
create policy photo_checks_select on public.photo_checks for select to authenticated
  using (owner_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.photo_checks from anon, authenticated;
revoke all on public.photo_checks from anon;

alter table public.messages add constraint messages_photo_check_fk
  foreign key (photo_check_id) references public.photo_checks(id) on delete set null;

-- Exact copies of photos moderators removed. A new upload with the same
-- fingerprint is held straight away.
create table public.blocked_photos (
  sha256     text primary key,
  category   text not null default 'other',
  check_id   uuid references public.photo_checks(id) on delete set null,
  added_by   uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.blocked_photos enable row level security;
create policy blocked_photos_staff on public.blocked_photos for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.blocked_photos from anon, authenticated;
revoke all on public.blocked_photos from anon;

-- The photo job sits in Founder home's AI settings, on Claude Haiku 5.5.
alter table public.ai_usage drop constraint if exists ai_usage_job_check;
alter table public.ai_usage add constraint ai_usage_job_check
  check (job in ('post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'photo_review'));
alter table public.ai_settings alter column models set default
  '{"post_review":"claude-opus-5-5","ask":"claude-opus-5-5","summary":"claude-opus-5-5","feed_review":"claude-opus-5-5","fund_check":"claude-opus-5-5","photo_review":"claude-haiku-5-5"}'::jsonb;
alter table public.ai_settings alter column jobs set default
  '{"post_review":true,"ask":true,"summary":true,"feed_review":true,"fund_check":false,"photo_review":true}'::jsonb;
update public.ai_settings set
  models = case when models ? 'photo_review' then models else models || '{"photo_review":"claude-haiku-5-5"}'::jsonb end,
  jobs   = case when jobs ? 'photo_review' then jobs else jobs || '{"photo_review":true}'::jsonb end
where id = 1;

create or replace function public.set_ai_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_models jsonb;
  v_jobs   jsonb;
  k text; v text;
  c_models constant text[] := array['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
  c_jobs   constant text[] := array['post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'photo_review'];
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select models, jobs into v_models, v_jobs from public.ai_settings where id = 1 for update;
  if p_patch ? 'models' then
    for k, v in select * from jsonb_each_text(p_patch->'models') loop
      if not k = any(c_jobs) then raise exception 'unknown AI job %', k; end if;
      if not v = any(c_models) then raise exception 'unknown model %', v; end if;
      v_models := jsonb_set(v_models, array[k], to_jsonb(v));
    end loop;
  end if;
  if p_patch ? 'jobs' then
    for k, v in select * from jsonb_each_text(p_patch->'jobs') loop
      if not k = any(c_jobs) then raise exception 'unknown AI job %', k; end if;
      v_jobs := jsonb_set(v_jobs, array[k], to_jsonb(v::boolean));
    end loop;
  end if;
  update public.ai_settings set
    enabled           = coalesce((p_patch->>'enabled')::boolean, enabled),
    monthly_cap_cents = coalesce((p_patch->>'monthly_cap_cents')::integer, monthly_cap_cents),
    post_review_mode  = coalesce(p_patch->>'post_review_mode', post_review_mode),
    models = v_models, jobs = v_jobs,
    updated_by = auth.uid(), updated_at = now()
  where id = 1;
  return public.founder_ai_budget();
end $$;

-- Claude looks at photos only when AI is on, the photo job is on and the
-- month's cap isn't used up. Otherwise photos are fingerprinted only.
create function public.woi_photo_checks_on()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select s.enabled and coalesce((s.jobs->>'photo_review')::boolean, false)
                          and public.woi_ai_spent_cents() < s.monthly_cap_cents
                   from public.ai_settings s where s.id = 1), false);
$$;

-- Wake the photo job, at most every 20 seconds.
create table public.photo_check_runs (
  id        integer primary key default 1 check (id = 1),
  last_kick timestamptz
);
alter table public.photo_check_runs enable row level security;
revoke all on public.photo_check_runs from anon, authenticated;

create function public.woi_photo_kick()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.photo_check_runs where id = 1 and last_kick > now() - interval '20 seconds') then return; end if;
  insert into public.photo_check_runs (id, last_kick) values (1, now())
  on conflict (id) do update set last_kick = now();
  begin
    perform public.woi_founder_ai_kick('photo_review');
  exception when others then
    null;   -- no pg_net or no founder-ai yet: the next scheduled run picks it up
  end;
end $$;

-- List new or changed pictures in the site's own buckets. Message photos are
-- listed when they're sent (below).
create function public.woi_photo_sweep(p_since interval default interval '3 days')
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0;
begin
  if to_regclass('storage.objects') is null then return 0; end if;
  execute $q$
    insert into public.photo_checks (bucket, path, etag, owner_id, source)
    select o.bucket_id, o.name, coalesce(o.metadata->>'eTag', to_char(o.updated_at, 'YYYYMMDDHH24MISSUS')),
           (select p.id from public.profiles p where p.id = o.owner),
           case o.bucket_id when 'avatars' then 'avatar' when 'idea-images' then 'image' else 'club_file' end
    from storage.objects o
    where o.bucket_id in ('avatars', 'idea-images', 'club-files')
      and o.updated_at > now() - $1
      and coalesce(o.metadata->>'mimetype', '') like 'image/%'
    on conflict (bucket, path, (coalesce(etag, ''))) do nothing
  $q$ using p_since;
  get diagnostics n = row_count;
  return n;
end $$;

-- What a check's status means for a message photo.
create function public.woi_photo_state_for(p_status text)
returns text language sql immutable as $$
  select case p_status when 'pending' then 'pending' when 'checking' then 'pending' when 'gone' then 'removed' else p_status end;
$$;

-- Apply a verdict to one check. p_by: a model id, 'fingerprint' or 'repeat'.
--   ok        clear
--   sensitive stays up (message photos are blurred until tapped); a moderator looks
--   hold      hidden (moved out of sight) until a moderator decides
--   escalate  child safety: hidden, admins told, the owner is not told
--   unchecked couldn't be checked; stays up
--   gone      the file was deleted before it was checked
create function public.woi_photo_apply(p_id uuid, p_verdict text, p_category text, p_confidence numeric, p_reason text, p_by text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c        public.photo_checks;
  v_status text;
  v_cat    text := nullif(p_category, 'none');
  v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'No reason given'), 300);
begin
  select * into c from public.photo_checks where id = p_id for update;
  if not found then raise exception 'no such photo check'; end if;
  if c.status in ('held', 'removed') then
    return jsonb_build_object('status', c.status, 'action', c.action_needed);
  end if;
  v_status := case p_verdict
    when 'ok' then 'clear' when 'sensitive' then 'sensitive' when 'hold' then 'held' when 'escalate' then 'held'
    when 'unchecked' then 'unchecked' when 'gone' then 'gone' end;
  if v_status is null then raise exception 'unknown verdict %', p_verdict; end if;
  if p_verdict = 'escalate' then v_cat := 'child_safety'; end if;

  update public.photo_checks set
    status = v_status, category = case when v_status in ('clear', 'unchecked', 'gone') then null else coalesce(v_cat, 'other') end,
    reason = v_reason, confidence = least(greatest(coalesce(p_confidence, 0.5), 0), 1), checked_by = left(p_by, 60),
    checked_at = now(), lease_until = null,
    action_needed = case when v_status = 'held' and not quarantined then 'quarantine' else action_needed end
  where id = p_id;

  if v_status = 'held' then
    if p_verdict = 'escalate' then
      update public.photo_checks set held_at = now(), held_reason = left('Automatic photo check: ' || v_reason, 200)
      where id = p_id and held_at is null;
      insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
      values (null, 'hold', 'photo', p_id::text, c.owner_id, v_reason, 'child_safety');
      perform public.woi_notify_admins('safety',
        'A photo was hidden by the automatic check for child safety. Please look at it in the Safety Queue now.', '/admin');
    else
      perform public.woi_hold_target('photo', p_id::text, 'Automatic photo check: ' || v_reason, coalesce(v_cat, 'other'), null);
    end if;
  end if;
  if v_status in ('held', 'sensitive')
     and not exists (select 1 from public.content_flags where target_type = 'photo' and target_id = p_id::text and status = 'open') then
    insert into public.content_flags (target_type, target_id, author_id, category, action, excerpt)
    values ('photo', p_id::text, c.owner_id, coalesce(v_cat, 'other'), case when v_status = 'held' then 'hold' else 'flag' end,
            case when p_by in ('fingerprint') then 'Same file as a photo moderators removed before.' else v_reason end);
  end if;
  return jsonb_build_object('status', v_status,
    'action', (select action_needed from public.photo_checks where id = p_id));
end $$;

-- Keep message photos in step with their check.
create function public.woi_photo_checks_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status not in ('pending', 'checking') then
    update public.messages set photo_state = public.woi_photo_state_for(new.status)
    where photo_check_id = new.id and photo_state is distinct from public.woi_photo_state_for(new.status);
  end if;
  return null;
end $$;
create trigger trg_photo_checks_sync after update of status on public.photo_checks
  for each row execute function public.woi_photo_checks_sync();

-- A moderator's "Leave it up" (moderate_content release clears held_at)
-- brings the photo back.
create function public.woi_photo_checks_release()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.held_at is not null and new.held_at is null and new.status = 'held' then
    new.status := 'clear';
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
    new.action_needed := case when new.quarantined then 'restore' else null end;
  end if;
  return new;
end $$;
create trigger trg_photo_checks_release before update on public.photo_checks
  for each row execute function public.woi_photo_checks_release();

-- A moderator's "Remove" (moderate_content deletes the row): keep the row as
-- the record, mark it removed, remember the fingerprint, and have the Edge
-- Function take the file down. Removed files stay in the private quarantine
-- bucket for 30 days (a year for child safety, for reports to NCMEC), then
-- they're deleted.
create function public.woi_photo_checks_remove()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('woi.photo_delete', true) = 'on' then return old; end if;
  update public.photo_checks set
    status = 'removed', reviewed_by = auth.uid(), reviewed_at = now(), held_at = null, held_reason = null,
    action_needed = case when quarantined then null else 'quarantine' end,
    purge_after = now() + case when coalesce(category, '') = 'child_safety' then interval '365 days' else interval '30 days' end
  where id = old.id;
  if old.sha256 is not null then
    insert into public.blocked_photos (sha256, category, check_id, added_by)
    values (old.sha256, coalesce(old.category, 'other'), old.id, auth.uid())
    on conflict (sha256) do nothing;
  end if;
  perform public.woi_photo_kick();
  return null;
end $$;
create trigger trg_photo_checks_remove before delete on public.photo_checks
  for each row execute function public.woi_photo_checks_remove();

create function public.woi_photo_checks_kick()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.action_needed is not null and new.action_needed is distinct from old.action_needed then
    perform public.woi_photo_kick();
  end if;
  return null;
end $$;
create trigger trg_photo_checks_kick after update of action_needed on public.photo_checks
  for each row execute function public.woi_photo_checks_kick();

-- --- The Edge Function's side (service role only) ----------------------------
-- One call per run: list new pictures, then hand out up to p_limit checks
-- (message photos first) and every file that needs moving.
create function public.founder_ai_photo_work(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_checks jsonb; v_moves jsonb; v_swept integer;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  v_swept := public.woi_photo_sweep(interval '3 days');
  -- Three failed tries: leave it up, unchecked.
  update public.photo_checks set status = 'unchecked', reason = 'Could not be checked automatically', lease_until = null
  where status in ('pending', 'checking') and attempts >= 3 and (lease_until is null or lease_until < now());
  update public.photo_checks set action_needed = 'delete'
  where status = 'removed' and quarantined and action_needed is null and purged_at is null and purge_after < now();

  with picked as (
    select id from public.photo_checks
    where status = 'pending' or (status = 'checking' and lease_until < now())
    order by (source = 'dm') desc, created_at
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    for update skip locked
  ), upd as (
    update public.photo_checks c set status = 'checking', attempts = c.attempts + 1, lease_until = now() + interval '5 minutes'
    from picked where c.id = picked.id
    returning c.id, c.bucket, c.path, c.source
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'bucket', bucket, 'path', path, 'source', source)), '[]'::jsonb)
  into v_checks from upd;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'bucket', bucket, 'path', path, 'action', action_needed)), '[]'::jsonb)
  into v_moves from (select id, bucket, path, action_needed from public.photo_checks
                     where action_needed is not null order by created_at limit 50) m;

  return jsonb_build_object('swept', v_swept, 'checks', v_checks, 'moves', v_moves, 'ai', public.woi_photo_checks_on());
end $$;

-- The fingerprint. A removed photo's copy is held at once; a copy of a photo
-- that already passed reuses that answer (no second model call).
create function public.founder_ai_photo_hash(p_id uuid, p_sha256 text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_sha text := lower(coalesce(p_sha256, '')); b public.blocked_photos;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if v_sha !~ '^[0-9a-f]{64}$' then raise exception 'bad fingerprint'; end if;
  update public.photo_checks set sha256 = v_sha where id = p_id;
  select * into b from public.blocked_photos where sha256 = v_sha;
  if found then
    return public.woi_photo_apply(p_id, case when b.category = 'child_safety' then 'escalate' else 'hold' end, b.category, 1,
                                  'The same file as a photo moderators removed before.', 'fingerprint') || '{"decided":true}'::jsonb;
  end if;
  if exists (select 1 from public.photo_checks where sha256 = v_sha and id <> p_id and status = 'clear'
             and checked_by not in ('fingerprint', 'repeat') and checked_at > now() - interval '180 days') then
    return public.woi_photo_apply(p_id, 'ok', null, 1, 'The same file as a photo that passed before.', 'repeat') || '{"decided":true}'::jsonb;
  end if;
  return jsonb_build_object('decided', false);
end $$;

create function public.founder_ai_record_photo(p_id uuid, p_verdict text, p_category text, p_confidence numeric, p_reason text, p_model text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  return public.woi_photo_apply(p_id, p_verdict, p_category, p_confidence, p_reason, p_model);
end $$;

create function public.founder_ai_photo_moved(p_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if p_action = 'quarantine' then
    update public.photo_checks set quarantined = true, action_needed = null where id = p_id and action_needed = 'quarantine';
  elsif p_action = 'restore' then
    update public.photo_checks set quarantined = false, action_needed = null where id = p_id and action_needed = 'restore';
  elsif p_action = 'delete' then
    update public.photo_checks set quarantined = false, action_needed = null, purged_at = now() where id = p_id and action_needed = 'delete';
  elsif p_action = 'missing' then
    -- Nothing to move: the file is already gone.
    update public.photo_checks set action_needed = null,
      purged_at = case when status = 'removed' then now() else purged_at end
    where id = p_id;
  else
    raise exception 'unknown move %', p_action;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Photos in direct messages
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('dm_photos', 'Photos in messages',
   'People can send photos in direct messages once a request is accepted. Every photo is checked like the rest of the site.',
   'off', 45)
on conflict (key) do nothing;

-- Runs last on a new message: a photo must be the sender's own upload in
-- dm-photos, sent once. It's listed for a check and, while Claude is on,
-- waits (up to 15 minutes) before the other person sees it.
create function public.woi_messages_photo()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_exists boolean := true;
begin
  if new.photo_path is null then
    new.photo_state := null; new.photo_check_id := null;
    return new;
  end if;
  if new.photo_path !~ ('^' || new.from_id::text || '/[A-Za-z0-9_-]{6,80}\.(webp|jpe?g|png|gif)$') then
    raise exception 'That photo can''t be sent. Please pick it again.';
  end if;
  if auth.uid() is not null then
    if not public.woi_feature_on('dm_photos', new.from_id) then raise exception 'Photos in messages aren''t switched on yet.'; end if;
    if to_regclass('storage.objects') is not null then
      execute 'select exists (select 1 from storage.objects where bucket_id = ''dm-photos'' and name = $1)' into v_exists using new.photo_path;
    end if;
    if not v_exists then raise exception 'That photo didn''t finish uploading. Please try again.'; end if;
  end if;
  if exists (select 1 from public.messages where photo_path = new.photo_path) then raise exception 'That photo was already sent.'; end if;
  insert into public.photo_checks (bucket, path, owner_id, source)
  values ('dm-photos', new.photo_path, new.from_id, 'dm')
  on conflict (bucket, path, (coalesce(etag, ''))) do nothing
  returning id into v_id;
  if v_id is null then raise exception 'That photo was already sent.'; end if;
  new.photo_check_id := v_id;
  new.photo_state := case when public.woi_photo_checks_on() then 'pending' else 'unchecked' end;
  perform public.woi_photo_kick();
  return new;
end $$;
create trigger trg_messages_zzz_photo before insert on public.messages
  for each row execute function public.woi_messages_photo();

-- Who may load a message photo: the sender always; the receiver once the
-- request is accepted, the message isn't held, and the photo passed (or
-- waited 15 minutes for a check that didn't come); staff always.
create function public.woi_dm_photo_readable(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.woi_is_admin_or_moderator(auth.uid()) or exists (
    select 1 from public.messages m where m.photo_path = p_path and (
      m.from_id = auth.uid()
      or (m.to_id = auth.uid() and not m.is_request and m.held_at is null
          and (m.photo_state in ('clear', 'sensitive', 'unchecked')
               or (m.photo_state = 'pending' and m.created_at < now() - interval '15 minutes')))));
$$;

do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    raise notice 'storage schema not found; skipping photo buckets';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('dm-photos', 'dm-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
         ('photo-quarantine', 'photo-quarantine', false, 10485760, null)
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                                 allowed_mime_types = excluded.allowed_mime_types;
  execute 'drop policy if exists woi_dm_photos_insert on storage.objects';
  execute 'drop policy if exists woi_dm_photos_read on storage.objects';
  execute 'drop policy if exists woi_dm_photos_delete on storage.objects';
  execute 'drop policy if exists woi_photo_quarantine_read on storage.objects';
  execute $p$create policy woi_dm_photos_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'dm-photos' and (storage.foldername(name))[1] = auth.uid()::text
                and public.woi_can_post() and public.woi_feature_on('dm_photos', auth.uid()))$p$;
  execute $p$create policy woi_dm_photos_read on storage.objects for select to authenticated
    using (bucket_id = 'dm-photos' and public.woi_dm_photo_readable(name))$p$;
  -- An upload that was never sent can be deleted; a sent photo stays as the
  -- record (a report may point at it).
  execute $p$create policy woi_dm_photos_delete on storage.objects for delete to authenticated
    using (bucket_id = 'dm-photos' and (storage.foldername(name))[1] = auth.uid()::text
           and not exists (select 1 from public.messages m where m.photo_path = name))$p$;
  execute $p$create policy woi_photo_quarantine_read on storage.objects for select to authenticated
    using (bucket_id = 'photo-quarantine' and public.woi_is_admin_or_moderator(auth.uid()))$p$;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Photos in the Safety Queue
-- -----------------------------------------------------------------------------
create or replace function public.woi_safety_target_table(p_type text)
returns table (tbl text, author_col text, holdable boolean, noun text)
language sql immutable as $$
  select v.tbl, v.author_col, v.holdable, v.noun from (values
    ('idea', 'ideas', 'author_id', false, 'idea'),
    ('idea_comment', 'idea_comments', 'user_id', true, 'comment'),
    ('discussion', 'discussions', 'author_id', true, 'discussion'),
    ('discussion_comment', 'discussion_comments', 'user_id', true, 'comment'),
    ('guide', 'guides', 'author_id', false, 'guide'),
    ('guide_comment', 'guide_comments', 'user_id', true, 'comment'),
    ('group', 'groups', 'leader_id', false, 'club'),
    ('group_post', 'group_posts', 'author_id', true, 'club post'),
    ('group_chat_message', 'group_chat_messages', 'user_id', true, 'chat message'),
    ('chat_message', 'chat_messages', 'user_id', true, 'chat message'),
    ('message', 'messages', 'from_id', true, 'message'),
    ('profile', 'profiles', 'id', false, 'profile'),
    ('photo', 'photo_checks', 'owner_id', true, 'photo')
  ) v(t, tbl, author_col, holdable, noun) where v.t = p_type;
$$;

create or replace function public.woi_report_target(p_type text, p_id text)
returns table (author_id uuid, author_name text, preview text, snapshot jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_uuid uuid;
begin
  begin v_uuid := p_id::uuid; exception when others then return; end;
  case p_type
    when 'idea' then return query
      select i.author_id, i.author_name, coalesce(i.title, '') || coalesce(': ' || left(i.description, 200), ''), to_jsonb(i) - 'idea_data'
      from ideas i where i.id = v_uuid;
    when 'idea_comment' then return query
      select c.user_id, c.author, left(c.text, 300), to_jsonb(c) from idea_comments c where c.id = v_uuid;
    when 'discussion' then return query
      select d.author_id, d.author, coalesce(d.title, '') || coalesce(': ' || left(d.body, 200), ''), to_jsonb(d) from discussions d where d.id = v_uuid;
    when 'discussion_comment' then return query
      select c.user_id, p.display_name, left(c.content, 300), to_jsonb(c)
      from discussion_comments c left join profiles p on p.id = c.user_id where c.id = v_uuid;
    when 'guide' then return query
      select g.author_id, g.author_name, coalesce(g.title, '') || coalesce(': ' || left(g.snippet, 200), ''), to_jsonb(g) from guides g where g.id = v_uuid;
    when 'guide_comment' then return query
      select c.user_id, c.author, left(c.text, 300), to_jsonb(c) from guide_comments c where c.id = v_uuid;
    when 'group' then return query
      select g.leader_id, p.display_name, coalesce(g.name, '') || coalesce(': ' || left(g.description, 200), ''), to_jsonb(g)
      from groups g left join profiles p on p.id = g.leader_id where g.id = v_uuid;
    when 'group_post' then return query
      select g.author_id, p.display_name, coalesce(nullif(g.title, ''), 'Club post') || ': ' || left(g.body, 200), to_jsonb(g)
      from group_posts g left join profiles p on p.id = g.author_id where g.id = v_uuid;
    when 'group_chat_message' then return query
      select m.user_id, p.display_name, left(m.text, 300), to_jsonb(m)
      from group_chat_messages m left join profiles p on p.id = m.user_id where m.id = v_uuid;
    when 'chat_message' then return query
      select m.user_id, coalesce(m.author, p.display_name), left(m.text, 300), to_jsonb(m)
      from chat_messages m left join profiles p on p.id = m.user_id where m.id = v_uuid;
    when 'message' then return query
      select m.from_id, p.display_name,
             concat_ws(' ', nullif(left(m.text, 300), ''), case when m.photo_path is not null then '[Photo]' end),
             to_jsonb(m)
      from messages m left join profiles p on p.id = m.from_id where m.id = v_uuid;
    when 'profile' then return query
      select p.id, p.display_name, coalesce(p.display_name, '') || coalesce(': ' || left(p.bio, 200), ''),
             jsonb_build_object('id', p.id, 'display_name', p.display_name, 'bio', p.bio, 'avatar_url', p.avatar_url)
      from profiles p where p.id = v_uuid;
    when 'photo' then return query
      select c.owner_id, p.display_name,
             (case c.source when 'dm' then 'Photo in a direct message' when 'avatar' then 'Profile photo'
                            when 'image' then 'Photo in an idea or post' else 'Photo in club files' end)
               || coalesce(': ' || c.reason, ''),
             to_jsonb(c)
      from photo_checks c left join profiles p on p.id = c.owner_id where c.id = v_uuid;
    else return;
  end case;
end $$;
revoke execute on function public.woi_report_target(text, text) from public, anon, authenticated;

-- Where a moderator can see a photo in the queue: a photo check, or the
-- photo in a reported message (staff can't read other people's messages).
create function public.staff_photo_location(p_type text, p_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uuid uuid; c public.photo_checks; v_path text;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: moderators only'; end if;
  begin v_uuid := p_id::uuid; exception when others then return null; end;
  if p_type = 'photo' then
    select * into c from public.photo_checks where id = v_uuid;
    if not found then return null; end if;
  elsif p_type = 'message' then
    select photo_path into v_path from public.messages where id = v_uuid;
    if v_path is null then return null; end if;
    select * into c from public.photo_checks where bucket = 'dm-photos' and path = v_path order by created_at desc limit 1;
    if not found then
      return jsonb_build_object('bucket', 'dm-photos', 'path', v_path, 'public', false, 'status', null);
    end if;
  else
    return null;
  end if;
  return jsonb_build_object(
    'bucket', case when c.quarantined then 'photo-quarantine' else c.bucket end,
    'path', case when c.quarantined then c.bucket || '/' || c.path else c.path end,
    'public', not c.quarantined and c.bucket in ('avatars', 'idea-images'),
    'status', c.status, 'checked_by', c.checked_by, 'reason', c.reason, 'purged', c.purged_at is not null);
end $$;

-- -----------------------------------------------------------------------------
-- 7. Live updates and schedules
-- -----------------------------------------------------------------------------
-- The inbox also hears about accepted requests and photo checks.
drop trigger if exists trg_messages_live on public.messages;
create trigger trg_messages_live after insert or update of read, is_request, photo_state on public.messages
  for each row execute function public.woi_dm_broadcast();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-ai-photo-review', '*/5 * * * *', 'select public.woi_founder_ai_kick(''photo_review'')');
  end if;
exception when others then
  raise notice 'could not schedule photo checks: %', sqlerrm;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Grants
-- -----------------------------------------------------------------------------
-- The request trigger runs as the sender, so it needs these. The first two
-- refuse to answer for anyone else; the third is a public display name.
revoke execute on function public.woi_dm_state(uuid, uuid), public.woi_dm_accept_pair(uuid, uuid), public.woi_dm_name(uuid) from public, anon;
grant execute on function public.woi_dm_state(uuid, uuid), public.woi_dm_accept_pair(uuid, uuid), public.woi_dm_name(uuid) to authenticated, service_role;

revoke execute on function
  public.woi_dm_close(uuid, uuid), public.woi_messages_request_filter(),
  public.woi_photo_checks_on(), public.woi_photo_kick(), public.woi_photo_sweep(interval),
  public.woi_photo_apply(uuid, text, text, numeric, text, text), public.woi_photo_checks_sync(),
  public.woi_photo_checks_release(), public.woi_photo_checks_remove(), public.woi_photo_checks_kick(),
  public.woi_messages_photo()
  from public, anon, authenticated;
-- Storage rules call this one as the signed-in reader.
revoke execute on function public.woi_dm_photo_readable(text) from public, anon;
grant execute on function public.woi_dm_photo_readable(text) to authenticated;

revoke execute on function
  public.founder_ai_photo_work(integer), public.founder_ai_photo_hash(uuid, text),
  public.founder_ai_record_photo(uuid, text, text, numeric, text, text), public.founder_ai_photo_moved(uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.founder_ai_photo_work(integer), public.founder_ai_photo_hash(uuid, text),
  public.founder_ai_record_photo(uuid, text, text, numeric, text, text), public.founder_ai_photo_moved(uuid, text)
  to service_role;

revoke execute on function public.dm_status(uuid), public.message_request_context(uuid), public.answer_message_request(uuid, boolean),
  public.staff_photo_location(text, text)
  from public, anon;
grant execute on function public.dm_status(uuid), public.message_request_context(uuid), public.answer_message_request(uuid, boolean),
  public.staff_photo_location(text, text)
  to authenticated;

notify pgrst, 'reload schema';
