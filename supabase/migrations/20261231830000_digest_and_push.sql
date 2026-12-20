-- =============================================================================
-- Weekly email digest and phone alerts (push notifications)
-- =============================================================================
-- Two switches, both off until Campton turns them on in Founder home > Launch:
--   email_digest  a weekly email: what happened on your ideas, follows and
--                 clubs, plus a few ideas and tasks worth a look. Sent through
--                 Resend by the notify Edge Function.
--   phone_app     install World of Ideas on a phone or computer and get alerts
--                 for new notifications and direct messages (Web Push).
-- "staff" on either switch lets moderators and admins try it first.
--
--  1. Switches and sender settings (notify_settings)
--  2. Each member's choices (notification_prefs)
--  3. Devices that get alerts (push_subscriptions)
--  4. The alert queue (push_queue), filled from notifications and messages
--  5. Member functions: read and change choices, add and remove a device
--  6. The weekly digest: what goes in it, who is due, what was sent (email_log)
--  7. Unsubscribe (no sign-in; the token in every email)
--  8. Sender functions for the Edge Function (service role only)
--  9. Timers (pg_cron), guarded so local Postgres still applies this file
--
-- Rules this file keeps:
--  * Nothing is sent while a switch is off, and only staff get it on "staff".
--  * The weekly email is on by default for adults and off for 13-17s (they can
--    turn it on). Every email has a one-click unsubscribe.
--  * A device address must belong to a real push service (no sending the
--    server to arbitrary URLs).
--  * Notifications that a browser wrote straight into the table (not through
--    a database function) never reach a phone with their own words: the alert
--    is a short fixed sentence ("Ada followed you"), so nobody can push
--    made-up text to someone's lock screen.
--  * Direct message alerts never include the message text.
--  * At most 8 alerts an hour per person (settable), quiet hours respected.
--  * The free Resend plan sends 100 emails a day, shared with sign-in emails,
--    so the digest sends at most 50 a day (settable) and spreads the rest
--    over the following days.

-- -----------------------------------------------------------------------------
-- 1. Switches and sender settings
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('email_digest', 'Weekly email digest', 'A weekly email of what happened on your ideas, follows and clubs. Needs Resend set up (docs/NOTIFICATIONS.md).', 'off', 100),
  ('phone_app',    'Phone app and alerts', 'Install the site as an app and get push alerts. Needs the push keys set (docs/NOTIFICATIONS.md).', 'off', 110)
on conflict (key) do nothing;

create table public.notify_settings (
  id                boolean primary key default true check (id),
  digest_daily_cap  integer not null default 50 check (digest_daily_cap between 0 and 100000),
  digest_from       text not null default 'World of Ideas <digest@worldofideas.earth>'
                    check (length(digest_from) between 3 and 200),
  push_hourly_cap   integer not null default 8 check (push_hourly_cap between 1 and 60),
  updated_by        uuid references public.profiles(id) on delete set null,
  updated_at        timestamptz not null default now()
);
insert into public.notify_settings (id) values (true) on conflict do nothing;
alter table public.notify_settings enable row level security;
create policy notify_settings_admin_read on public.notify_settings for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.notify_settings from anon, authenticated;

-- Admins change the daily email cap, the sender address and the hourly alert cap.
create function public.set_notify_settings(p_digest_daily_cap integer default null, p_digest_from text default null,
                                           p_push_hourly_cap integer default null)
returns public.notify_settings language plpgsql security definer set search_path = public as $$
declare s public.notify_settings;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'Only admins can change notification settings'; end if;
  update public.notify_settings set
    digest_daily_cap = coalesce(p_digest_daily_cap, digest_daily_cap),
    digest_from = coalesce(nullif(trim(p_digest_from), ''), digest_from),
    push_hourly_cap = coalesce(p_push_hourly_cap, push_hourly_cap),
    updated_by = auth.uid(), updated_at = now()
  where id
  returning * into s;
  return s;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Each member's choices. No row means the defaults.
-- -----------------------------------------------------------------------------
-- Alert kinds a member can turn on and off.
create function public.woi_push_kinds()
returns text[] language sql immutable as $$
  select array['replies', 'follows', 'clubs', 'work', 'messages', 'safety', 'other']::text[];
$$;

create table public.notification_prefs (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  -- null = the default: on for adults, off for 13-17.
  digest_weekly  boolean,
  push_on        boolean not null default true,
  push_kinds     text[] not null default public.woi_push_kinds(),
  -- Local hours (0-23) when alerts wait; both null = no quiet time.
  quiet_start    smallint check (quiet_start between 0 and 23),
  quiet_end      smallint check (quiet_end between 0 and 23),
  time_zone      text not null default 'UTC',
  unsub_token    uuid not null unique default gen_random_uuid(),
  last_digest_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((quiet_start is null) = (quiet_end is null))
);
alter table public.notification_prefs enable row level security;
-- Members read and change their choices only through the functions below.
revoke all on public.notification_prefs from anon, authenticated;

-- Is the weekly email on for this person (their choice, or the default)?
create function public.woi_digest_on(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select digest_weekly from public.notification_prefs where user_id = p_user),
                  public.woi_age_band(p_user) = '18+');
$$;

-- -----------------------------------------------------------------------------
-- 3. Devices that get alerts
-- -----------------------------------------------------------------------------
create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  endpoint     text not null unique check (length(endpoint) between 20 and 1000),
  p256dh       text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth_secret  text not null check (auth_secret ~ '^[A-Za-z0-9_-]{16,32}$'),
  label        text not null default '' check (length(label) <= 80),
  created_at   timestamptz not null default now(),
  last_ok_at   timestamptz,
  fail_count   integer not null default 0
);
create index idx_push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
-- Members see their own devices (the keys stay server-side: see my_push_devices).
revoke all on public.push_subscriptions from anon, authenticated;

-- Only the browser push services. Anything else could aim the server at a
-- private address.
create function public.woi_push_endpoint_ok(p_endpoint text)
returns boolean language sql immutable as $$
  select p_endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^\s]*$';
$$;

-- -----------------------------------------------------------------------------
-- 4. The alert queue
-- -----------------------------------------------------------------------------
create table public.push_queue (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  actor_id     uuid,
  kind         text not null,
  title        text not null check (length(title) <= 120),
  body         text not null default '' check (length(body) <= 240),
  link         text not null default '/' check (link ~ '^/'),
  tag          text not null default '',
  source       text not null default 'notification', -- notification | message
  source_id    text,
  created_at   timestamptz not null default now(),
  not_before   timestamptz not null default now(),
  claimed_at   timestamptz,
  attempts     integer not null default 0,
  sent_at      timestamptz,
  error        text
);
create index idx_push_queue_due on public.push_queue (not_before) where sent_at is null;
create index idx_push_queue_user on public.push_queue (user_id, created_at desc);
alter table public.push_queue enable row level security;
revoke all on public.push_queue from anon, authenticated;

-- Which alert kind a notification type belongs to.
create function public.woi_push_kind(p_type text)
returns text language sql immutable as $$
  select case
    when p_type in ('comment', 'reply', 'post', 'chat', 'ask', 'mention', 'suggestion') then 'replies'
    when p_type in ('follow', 'connection_request', 'connection_accepted', 'spread_new_member') then 'follows'
    when p_type like 'club%' or p_type like 'event%' or p_type in ('file', 'going', 'volunteer') then 'clubs'
    when p_type like 'role%' or p_type like 'mission%' or p_type like 'proof%' or p_type like 'verification%'
      or p_type in ('work_confirm', 'crew_review', 'applied', 'shortlisted', 'skill_vouch', 'badge') then 'work'
    when p_type like 'safety%' or p_type like 'ip_claim%' or p_type like 'impersonation%'
      or p_type in ('hold', 'appeal', 'report_update', 'identity', 'admin', 'moderator', 'brigade') then 'safety'
    else 'other'
  end;
$$;

-- Only links inside the site ("/?idea=..."), never somewhere else.
create function public.woi_push_link(p_link text)
returns text language sql immutable as $$
  select case when p_link ~ '^/(\?[^\s]*)?$' or p_link ~ '^/[a-z0-9_/-]{0,60}(\?[^\s]*)?$' then left(p_link, 300) else '/' end;
$$;

-- When the alert may go out: now, or the end of the person's quiet hours.
create function public.woi_push_not_before(p_user uuid)
returns timestamptz language plpgsql stable security definer set search_path = public as $$
declare p public.notification_prefs; v_tz text; v_local timestamp; v_h integer; v_quiet boolean;
begin
  select * into p from public.notification_prefs where user_id = p_user;
  if p.quiet_start is null or p.quiet_end is null or p.quiet_start = p.quiet_end then return now(); end if;
  v_tz := coalesce(nullif(p.time_zone, ''), 'UTC');
  v_local := now() at time zone v_tz;
  v_h := extract(hour from v_local)::integer;
  v_quiet := case when p.quiet_start < p.quiet_end then v_h >= p.quiet_start and v_h < p.quiet_end
                  else v_h >= p.quiet_start or v_h < p.quiet_end end;
  if not v_quiet then return now(); end if;
  return (date_trunc('hour', v_local) + make_interval(hours => ((p.quiet_end - v_h + 24) % 24))) at time zone v_tz;
end $$;

-- The one place an alert joins the queue. Returns true if it was queued.
create function public.woi_push_enqueue(p_user uuid, p_actor uuid, p_kind text, p_title text, p_body text,
                                        p_link text, p_tag text, p_source text, p_source_id text, p_urgent boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
declare p public.notification_prefs; v_cap integer;
begin
  if p_user is null or not public.woi_feature_on('phone_app', p_user) then return false; end if;
  if not exists (select 1 from public.push_subscriptions where user_id = p_user) then return false; end if;
  select * into p from public.notification_prefs where user_id = p_user;
  if found and (not p.push_on or not (p_kind = any (p.push_kinds))) then return false; end if;
  select push_hourly_cap into v_cap from public.notify_settings where id;
  if (select count(*) from public.push_queue where user_id = p_user and created_at > now() - interval '1 hour')
     >= coalesce(v_cap, 8) and not p_urgent then
    return false; -- they will still see it in the app
  end if;
  -- Three alerts an hour from any one person, so one account can't flood a phone.
  if p_actor is not null and p_actor <> p_user and not p_urgent and
     (select count(*) from public.push_queue where user_id = p_user and actor_id = p_actor
        and created_at > now() - interval '1 hour') >= 3 then
    return false;
  end if;
  insert into public.push_queue (user_id, actor_id, kind, title, body, link, tag, source, source_id, not_before)
  values (p_user, p_actor, p_kind, left(coalesce(nullif(trim(p_title), ''), 'World of Ideas'), 120),
          left(coalesce(p_body, ''), 240), public.woi_push_link(p_link), left(coalesce(p_tag, ''), 64),
          p_source, p_source_id, case when p_urgent then now() else public.woi_push_not_before(p_user) end);
  return true;
end $$;

-- Was this notification written by a browser straight into the table? Set by a
-- trigger that runs as the caller, so the browser can't fake it.
alter table public.notifications add column if not exists via_client boolean not null default false;

create function public.woi_notification_mark_client()
returns trigger language plpgsql set search_path = public as $$
begin
  new.via_client := current_user in ('authenticated', 'anon');
  return new;
end $$;
create trigger trg_notifications_zz_mark_client before insert on public.notifications
for each row execute function public.woi_notification_mark_client();

create function public.woi_name_of(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select left(coalesce(nullif(trim(display_name), ''), nullif(trim(username), ''), 'Someone'), 40)
  from public.profiles where id = p_user;
$$;

create function public.woi_push_from_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_kind text := public.woi_push_kind(new.type); v_name text; v_body text;
begin
  if not public.woi_feature_on('phone_app', new.user_id) then return null; end if;
  if new.actor_id is not null and new.actor_id = new.user_id then return null; end if;
  if new.actor_id is not null and exists (select 1 from public.profiles where id = new.actor_id and is_banned) then
    return null;
  end if;
  if new.via_client then
    -- Browser-written: a fixed sentence from the type, never the stored text.
    if new.actor_id is null then return null; end if;
    v_name := coalesce(public.woi_name_of(new.actor_id), 'Someone');
    v_body := case new.type
      when 'follow' then v_name || ' followed you'
      when 'comment' then v_name || ' commented on your idea'
      when 'reply' then v_name || ' replied to you'
      when 'suggestion' then v_name || ' suggested a change to your idea'
      else null end;
    if v_body is null then return null; end if;
    perform public.woi_push_enqueue(new.user_id, new.actor_id, v_kind, 'World of Ideas', v_body,
                                    new.link, 'n-' || new.id, 'notification', new.id::text);
  else
    perform public.woi_push_enqueue(new.user_id, new.actor_id, v_kind, 'World of Ideas', left(new.message, 240),
                                    new.link, 'n-' || new.id, 'notification', new.id::text,
                                    new.type = 'safety_urgent');
  end if;
  return null;
end $$;
create trigger trg_notifications_push after insert on public.notifications
for each row execute function public.woi_push_from_notification();

-- Direct messages: who wrote, never what they wrote.
create function public.woi_push_from_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Held by the safety check, or from a banned account: no alert.
  if new.from_id = new.to_id or new.held_at is not null then return null; end if;
  if exists (select 1 from public.profiles where id = new.from_id and is_banned) then return null; end if;
  perform public.woi_push_enqueue(new.to_id, new.from_id, 'messages', 'New message',
                                  coalesce(public.woi_name_of(new.from_id), 'Someone') || ' sent you a message',
                                  '/?messages=' || new.from_id, 'dm-' || new.from_id, 'message', new.id::text);
  return null;
end $$;
create trigger trg_messages_push after insert on public.messages
for each row execute function public.woi_push_from_message();

-- -----------------------------------------------------------------------------
-- 5. Member functions
-- -----------------------------------------------------------------------------
create function public.get_my_notify_prefs()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); p public.notification_prefs;
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  select * into p from public.notification_prefs where user_id = v_uid;
  return jsonb_build_object(
    'digest_weekly', public.woi_digest_on(v_uid),
    'digest_default', coalesce(public.woi_age_band(v_uid) = '18+', false),
    'last_digest_at', p.last_digest_at,
    'push_on', coalesce(p.push_on, true),
    'push_kinds', to_jsonb(coalesce(p.push_kinds, public.woi_push_kinds())),
    'quiet_start', p.quiet_start,
    'quiet_end', p.quiet_end,
    'time_zone', coalesce(p.time_zone, 'UTC'),
    'devices', (select count(*) from public.push_subscriptions where user_id = v_uid),
    'email_digest', public.woi_feature_on('email_digest', v_uid),
    'phone_app', public.woi_feature_on('phone_app', v_uid));
end $$;

-- Change any of: digest_weekly, push_on, push_kinds, quiet_start, quiet_end, time_zone.
create function public.set_my_notify_prefs(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_kinds text[]; v_tz text; v_qs smallint; v_qe smallint;
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nothing to change'; end if;
  insert into public.notification_prefs (user_id) values (v_uid) on conflict (user_id) do nothing;
  if p ? 'digest_weekly' then
    update public.notification_prefs set digest_weekly = (p->>'digest_weekly')::boolean where user_id = v_uid;
  end if;
  if p ? 'push_on' then
    update public.notification_prefs set push_on = coalesce((p->>'push_on')::boolean, true) where user_id = v_uid;
  end if;
  if p ? 'push_kinds' then
    if jsonb_typeof(p->'push_kinds') <> 'array' then raise exception 'push_kinds must be a list'; end if;
    select coalesce(array_agg(distinct k), '{}') into v_kinds from jsonb_array_elements_text(p->'push_kinds') k;
    if not v_kinds <@ public.woi_push_kinds() then raise exception 'Unknown alert kind'; end if;
    update public.notification_prefs set push_kinds = v_kinds where user_id = v_uid;
  end if;
  if p ? 'time_zone' then
    v_tz := p->>'time_zone';
    if v_tz is null or length(v_tz) > 64 or not exists (select 1 from pg_timezone_names where name = v_tz) then
      raise exception 'Unknown time zone';
    end if;
    update public.notification_prefs set time_zone = v_tz where user_id = v_uid;
  end if;
  if p ? 'quiet_start' or p ? 'quiet_end' then
    v_qs := (p->>'quiet_start')::smallint;
    v_qe := (p->>'quiet_end')::smallint;
    if (v_qs is null) <> (v_qe is null) then raise exception 'Quiet hours need a start and an end'; end if;
    update public.notification_prefs set quiet_start = v_qs, quiet_end = v_qe where user_id = v_uid;
  end if;
  update public.notification_prefs set updated_at = now() where user_id = v_uid;
  return public.get_my_notify_prefs();
end $$;

-- Add (or move to this account) a device. p_label is a short name like "Chrome on Android".
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  if not public.woi_feature_on('phone_app', v_uid) then raise exception 'Phone alerts are not open yet'; end if;
  if not public.woi_push_endpoint_ok(p_endpoint) then raise exception 'That push service is not supported'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, label)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(coalesce(p_label, ''), 80))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth_secret = excluded.auth_secret, label = excluded.label, fail_count = 0;
  -- Ten devices each; the oldest goes first.
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where user_id = v_uid order by created_at desc offset 10);
  return public.get_my_notify_prefs();
end $$;

create function public.remove_push_subscription(p_endpoint text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  delete from public.push_subscriptions where user_id = v_uid and endpoint = p_endpoint;
  return public.get_my_notify_prefs();
end $$;

-- A member's devices, without the keys.
create function public.my_push_devices()
returns table (id uuid, label text, created_at timestamptz, last_ok_at timestamptz)
language sql stable security definer set search_path = public as $$
  select id, label, created_at, last_ok_at from public.push_subscriptions
  where user_id = auth.uid() order by created_at desc;
$$;

create function public.remove_push_device(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from public.push_subscriptions where id = p_id and user_id = auth.uid();
  return public.get_my_notify_prefs();
end $$;

-- -----------------------------------------------------------------------------
-- 6. The weekly digest
-- -----------------------------------------------------------------------------
create table public.email_log (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  kind         text not null default 'digest',
  period       text not null,                  -- ISO week, like 2027-W02
  status       text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'skipped')),
  provider_id  text,
  error        text,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz,
  unique (user_id, kind, period)
);
create index idx_email_log_created on public.email_log (created_at desc);
alter table public.email_log enable row level security;
create policy email_log_admin_read on public.email_log for select to authenticated using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.email_log from anon, authenticated;

create function public.woi_author_banned(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_banned from public.profiles where id = p_user), false);
$$;

-- What goes in one person's weekly email. Only public things and their own
-- activity; Example (demo) ideas, held comments and banned people's posts stay out.
create function public.woi_digest_for(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_since timestamptz := now() - interval '7 days'; v jsonb;
begin
  select jsonb_build_object(
    'name', coalesce(public.woi_name_of(p_user), 'there'),
    'new_followers', (select count(*) from public.follows f where f.following_id = p_user and f.created_at > v_since),
    'sparks', (select count(*) from public.idea_votes v join public.ideas i on i.id = v.idea_id
               where i.author_id = p_user and v.user_id <> p_user and v.direction = 1 and v.created_at > v_since),
    'comments', (select count(*) from public.idea_comments c join public.ideas i on i.id = c.idea_id
                 where i.author_id = p_user and c.user_id is distinct from p_user and c.created_at > v_since
                   and c.held_at is null),
    'unread', (select count(*) from public.notifications n where n.user_id = p_user and not n.read and n.created_at > v_since),
    'updates', coalesce((select jsonb_agg(jsonb_build_object('text', left(x.message, 200), 'link', public.woi_push_link(x.link)) order by x.created_at desc)
                from (select n.message, n.link, n.created_at from public.notifications n
                      where n.user_id = p_user and not n.read and n.created_at > v_since and not n.via_client
                        and public.woi_push_kind(n.type) <> 'safety' and length(trim(n.message)) > 0
                      order by n.created_at desc limit 5) x), '[]'::jsonb),
    'my_ideas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'sparks', x.n) order by x.n desc)
                from (select i.id, left(i.title, 120) title, count(v.*) n from public.ideas i
                      join public.idea_votes v on v.idea_id = i.id and v.direction = 1 and v.created_at > v_since and v.user_id <> p_user
                      where i.author_id = p_user group by i.id, i.title order by n desc limit 3) x), '[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'joined', x.n) order by x.n desc)
                from (select g.id, left(g.name, 80) name, count(m2.*) n from public.group_members m
                      join public.groups g on g.id = m.group_id
                      join public.group_members m2 on m2.group_id = g.id and m2.joined_at > v_since and m2.user_id <> p_user
                      where m.user_id = p_user group by g.id, g.name order by n desc limit 3) x), '[]'::jsonb),
    'trending', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'sparks', x.n) order by x.n desc)
                from (select i.id, left(i.title, 120) title, count(*) n from public.idea_votes v
                      join public.ideas i on i.id = v.idea_id
                      where v.direction = 1 and v.created_at > v_since and not i.is_seed and not public.woi_author_banned(i.author_id)
                        and i.author_id is distinct from p_user
                      group by i.id, i.title order by n desc, i.id limit 3) x), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('idea_id', x.idea_id, 'title', x.title, 'idea', x.idea, 'size', x.size))
                from (select t.idea_id, left(t.title, 120) title, left(i.title, 120) idea, t.size from public.plan_tasks t
                      join public.ideas i on i.id = t.idea_id
                      where t.status = 'open' and not t.is_seed and not i.is_seed and not public.woi_author_banned(i.author_id)
                        and i.author_id is distinct from p_user and t.created_at > now() - interval '30 days'
                        and (t.is_remote or public.woi_age_band(p_user) = '18+')
                      order by (t.skills && coalesce((select skills from public.profiles where id = p_user), '{}')) desc,
                               t.created_at desc limit 3) x), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- Is there anything worth an email?
create function public.woi_digest_has_news(d jsonb)
returns boolean language sql immutable as $$
  select coalesce((d->>'new_followers')::int, 0) + coalesce((d->>'sparks')::int, 0) + coalesce((d->>'comments')::int, 0)
         + jsonb_array_length(coalesce(d->'updates', '[]')) + jsonb_array_length(coalesce(d->'clubs', '[]'))
         + jsonb_array_length(coalesce(d->'trending', '[]')) > 0;
$$;

-- The current ISO week, like 2027-W02.
create function public.woi_iso_week(p_at timestamptz default now())
returns text language sql stable as $$
  select to_char(p_at at time zone 'UTC', 'IYYY-"W"IW');
$$;

-- -----------------------------------------------------------------------------
-- 7. Unsubscribe: anyone holding the token from an email. Returns true when
--    the weekly email is now off.
-- -----------------------------------------------------------------------------
create function public.digest_unsubscribe(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_token is null then return false; end if;
  update public.notification_prefs set digest_weekly = false, updated_at = now() where unsub_token = p_token;
  return found;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Sender functions (the notify Edge Function, with the service role)
-- -----------------------------------------------------------------------------
-- Alerts due now, with the devices to send them to. Each alert is claimed for
-- five minutes so two runs never send it twice.
create function public.push_claim(p_limit integer default 200)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  with due as (
    select q.id from public.push_queue q
    where q.sent_at is null and q.not_before <= now() and q.attempts < 3
      and (q.claimed_at is null or q.claimed_at < now() - interval '5 minutes')
    order by q.not_before, q.id
    limit greatest(1, least(coalesce(p_limit, 200), 1000))
    for update skip locked
  ), claimed as (
    update public.push_queue q set claimed_at = now(), attempts = q.attempts + 1
    from due where q.id = due.id
    returning q.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'title', c.title, 'body', c.body, 'link', c.link, 'tag', c.tag, 'kind', c.kind,
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth_secret))
                         from public.push_subscriptions s where s.user_id = c.user_id), '[]'::jsonb))), '[]'::jsonb)
  into v from claimed c;
  return v;
end $$;

-- p_results: [{ "id": 12, "ok": true, "error": null, "ok_devices": [uuid], "gone_devices": [uuid], "failed_devices": [uuid] }]
-- "gone" devices (the push service answered 404 or 410) are removed.
create function public.push_done(p_results jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n integer := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    update public.push_queue set
      sent_at = case when (r->>'ok')::boolean then now() else sent_at end,
      error = left(r->>'error', 300),
      claimed_at = case when (r->>'ok')::boolean then claimed_at else null end
    where id = (r->>'id')::bigint;
    delete from public.push_subscriptions where id in (select (x)::uuid from jsonb_array_elements_text(coalesce(r->'gone_devices', '[]')) x);
    update public.push_subscriptions set last_ok_at = now(), fail_count = 0
      where id in (select (x)::uuid from jsonb_array_elements_text(coalesce(r->'ok_devices', '[]')) x);
    update public.push_subscriptions set fail_count = fail_count + 1
      where id in (select (x)::uuid from jsonb_array_elements_text(coalesce(r->'failed_devices', '[]')) x);
    n := n + 1;
  end loop;
  -- A device that failed 20 times in a row is dead; old alerts are tidied away.
  delete from public.push_subscriptions where fail_count >= 20;
  delete from public.push_queue where created_at < now() - interval '7 days';
  return n;
end $$;

-- People due a weekly email now, with what to put in it. Claims each one for
-- this ISO week so nobody gets two. Sends at most the daily cap (counted over
-- the UTC day, matching Resend's quota); the rest wait for tomorrow, oldest
-- first. People with nothing to report are marked skipped, not emailed.
create function public.digest_batch(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  v_cap integer; v_from text; v_used integer; v_room integer; v_week text := public.woi_iso_week();
  v_out jsonb := '[]'::jsonb; r record; d jsonb; v_token uuid; v_scanned integer := 0;
begin
  if not exists (select 1 from public.feature_flags where key = 'email_digest' and state in ('on', 'staff')) then
    return jsonb_build_object('from', null, 'emails', '[]'::jsonb, 'reason', 'switch off');
  end if;
  select digest_daily_cap, digest_from into v_cap, v_from from public.notify_settings where id;
  select count(*) into v_used from public.email_log
    where kind = 'digest' and status in ('sending', 'sent')
      and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  v_room := least(greatest(coalesce(v_cap, 50) - v_used, 0), greatest(coalesce(p_limit, 100), 0), 100);
  -- A run that died mid-send: give up on those for this week.
  update public.email_log set status = 'failed', error = 'sender stopped'
    where status = 'sending' and created_at < now() - interval '1 hour';
  if v_room = 0 then return jsonb_build_object('from', v_from, 'emails', '[]'::jsonb, 'reason', 'daily cap'); end if;

  for r in
    select p.id, u.email from public.profiles p
    join auth.users u on u.id = p.id
    left join public.notification_prefs np on np.user_id = p.id
    where not p.is_seed and not p.is_banned and coalesce(p.status, 'active') = 'active'
      and u.email is not null and u.email_confirmed_at is not null
      and p.created_at < now() - interval '3 days'
      and public.woi_feature_on('email_digest', p.id)
      and public.woi_digest_on(p.id)
      and (np.last_digest_at is null or np.last_digest_at < now() - interval '7 days' + interval '2 hours')
      and not exists (select 1 from public.email_log l where l.user_id = p.id and l.kind = 'digest' and l.period = v_week)
    order by coalesce(np.last_digest_at, p.created_at), p.id
    limit 2000
  loop
    exit when jsonb_array_length(v_out) >= v_room or v_scanned >= 1000;
    v_scanned := v_scanned + 1;
    d := public.woi_digest_for(r.id);
    insert into public.notification_prefs (user_id) values (r.id) on conflict (user_id) do nothing;
    if not public.woi_digest_has_news(d) then
      insert into public.email_log (user_id, kind, period, status) values (r.id, 'digest', v_week, 'skipped')
        on conflict do nothing;
      update public.notification_prefs set last_digest_at = now() where user_id = r.id;
      continue;
    end if;
    insert into public.email_log (user_id, kind, period, status) values (r.id, 'digest', v_week, 'sending')
      on conflict do nothing;
    if not found then continue; end if;
    select unsub_token into v_token from public.notification_prefs where user_id = r.id;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'user_id', r.id, 'email', r.email, 'token', v_token, 'week', v_week, 'digest', d));
  end loop;
  return jsonb_build_object('from', v_from, 'emails', v_out);
end $$;

-- p_results: [{ "user_id": uuid, "ok": true, "provider_id": "re_...", "error": null }]
create function public.digest_done(p_results jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n integer := 0; v_week text := public.woi_iso_week();
begin
  for r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    update public.email_log set
      status = case when (r->>'ok')::boolean then 'sent' else 'failed' end,
      provider_id = left(r->>'provider_id', 100), error = left(r->>'error', 300),
      sent_at = case when (r->>'ok')::boolean then now() else null end
    where user_id = (r->>'user_id')::uuid and kind = 'digest' and status = 'sending'
      and period in (v_week, public.woi_iso_week(now() - interval '1 hour'));
    if (r->>'ok')::boolean then
      update public.notification_prefs set last_digest_at = now() where user_id = (r->>'user_id')::uuid;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- How the digest is doing, for Founder home or a quick SQL check.
create function public.notify_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.woi_is_admin(auth.uid()) or auth.role() = 'service_role') then
    raise exception 'Admins only';
  end if;
  return jsonb_build_object(
    'devices', (select count(*) from public.push_subscriptions),
    'people_with_devices', (select count(distinct user_id) from public.push_subscriptions),
    'alerts_waiting', (select count(*) from public.push_queue where sent_at is null),
    'alerts_sent_24h', (select count(*) from public.push_queue where sent_at > now() - interval '24 hours'),
    'emails_sent_today', (select count(*) from public.email_log where status = 'sent'
                          and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'),
    'emails_sent_7d', (select count(*) from public.email_log where status = 'sent' and created_at > now() - interval '7 days'),
    'emails_failed_7d', (select count(*) from public.email_log where status = 'failed' and created_at > now() - interval '7 days'),
    'unsubscribed', (select count(*) from public.notification_prefs where digest_weekly = false),
    'settings', (select to_jsonb(s) - 'id' from public.notify_settings s where id));
end $$;

-- -----------------------------------------------------------------------------
-- Who may call what
-- -----------------------------------------------------------------------------
revoke execute on function public.woi_digest_on(uuid), public.woi_push_not_before(uuid),
  public.woi_push_enqueue(uuid, uuid, text, text, text, text, text, text, text, boolean),
  public.woi_push_from_notification(), public.woi_push_from_message(), public.woi_name_of(uuid),
  public.woi_digest_for(uuid), public.push_claim(integer), public.push_done(jsonb),
  public.digest_batch(integer), public.digest_done(jsonb)
  from public, anon, authenticated;
grant execute on function public.push_claim(integer), public.push_done(jsonb),
  public.digest_batch(integer), public.digest_done(jsonb), public.notify_stats() to service_role;

revoke execute on function public.get_my_notify_prefs(), public.set_my_notify_prefs(jsonb),
  public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text),
  public.my_push_devices(), public.remove_push_device(uuid), public.set_notify_settings(integer, text, integer),
  public.notify_stats()
  from public, anon;
grant execute on function public.get_my_notify_prefs(), public.set_my_notify_prefs(jsonb),
  public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text),
  public.my_push_devices(), public.remove_push_device(uuid), public.set_notify_settings(integer, text, integer),
  public.notify_stats()
  to authenticated;

revoke execute on function public.digest_unsubscribe(uuid) from public;
grant execute on function public.digest_unsubscribe(uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 9. Timers. Call the notify Edge Function, which needs pg_net and two Vault
--    secrets: notify_url (the function's https URL) and notify_cron_secret
--    (the same value as the function's NOTIFY_CRON_SECRET). Without them, or
--    with nothing to send, it does nothing.
-- -----------------------------------------------------------------------------
create function public.woi_notify_kick(p_job text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if p_job not in ('push', 'digest') then return; end if;
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return;
  end if;
  if p_job = 'push' and not exists (select 1 from public.push_queue where sent_at is null and not_before <= now() and attempts < 3) then
    return;
  end if;
  if p_job = 'digest' and not exists (select 1 from public.feature_flags where key = 'email_digest' and state in ('on', 'staff')) then
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'notify_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'notify_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 60000)'
    using v_url, jsonb_build_object('job', p_job),
          jsonb_build_object('Content-Type', 'application/json', 'x-notify-cron', v_secret);
end $$;
revoke execute on function public.woi_notify_kick(text) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      -- Alerts: every minute, but only calls out when something is waiting.
      perform cron.schedule('woi-notify-push', '* * * * *', 'select public.woi_notify_kick(''push'')');
      -- Digest: 15:00 UTC is 8:00 AM in Phoenix. Each run sends up to the daily cap.
      perform cron.schedule('woi-notify-digest', '0 15 * * *', 'select public.woi_notify_kick(''digest'')');
    exception when others then
      raise notice 'pg_cron schedules not created: %', sqlerrm;
    end;
  end if;
end $$;
