-- =============================================================================
-- World of Ideas: ban evasion (a banned person coming back with a new account)
-- =============================================================================
--   1. Signals. When someone signs in, the app notes three things, stored only
--      as salted hashes: a random device mark the browser keeps, the network
--      address the request came from, and the sign-in email with dots and
--      +tags taken out (so ada.b+x@gmail.com and adab@gmail.com match).
--      Network hashes are deleted after 30 days, the rest after a year
--      (for banned accounts: 90 days and a year after the ban).
--   2. Matching. A non-staff account that shares the device mark or email of
--      a banned account, and was made around or after that ban, is a strong
--      match: its new conversation posts are held for a moderator, and the
--      person is told why and can explain. A match on the network alone (for
--      accounts under 30 days old, on networks few accounts share), or on an
--      account older than the ban, is weak: moderators see it, nothing else
--      changes. Machines never ban; a moderator decides.
--   3. Returning accounts (Admin): Same person (a severe strike, so a ban the
--      person can appeal) or Not the same person (held posts come back and
--      the pair is never matched again).
--   4. Members can report "Banned person back with a new account".
--
-- Never shown to anyone: which banned account matched, or the signals.
-- Safe to run on a database without pg_cron (local tests).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Signals
-- -----------------------------------------------------------------------------
-- The salt makes the hashes useless outside this database. Nobody reads it
-- but the functions below.
create table public.woi_signal_salt (
  id   boolean primary key default true check (id),
  salt text not null
);
insert into public.woi_signal_salt (salt)
values (md5(gen_random_uuid()::text || clock_timestamp()::text) || md5(gen_random_uuid()::text || random()::text));
alter table public.woi_signal_salt enable row level security;
revoke all on public.woi_signal_salt from public, anon, authenticated;

create function public.woi_signal_hash(p_kind text, p_value text)
returns text language sql stable security definer set search_path = public as $$
  select encode(sha256(convert_to((select salt from public.woi_signal_salt) || ':' || p_kind || ':' || p_value, 'UTF8')), 'hex');
$$;

create table public.account_signals (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('device', 'network', 'email')),
  hash       text not null,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  primary key (user_id, kind, hash)
);
create index idx_account_signals_hash on public.account_signals (kind, hash);
alter table public.account_signals enable row level security;
-- No policies: only the functions below read or write it.
revoke all on public.account_signals from anon, authenticated;

-- ada.b+news@googlemail.com -> adab@gmail.com. Plus-tags are dropped for
-- every provider; dots only where Gmail ignores them.
create function public.woi_normalize_email(p_email text)
returns text language plpgsql immutable as $$
declare
  v_local  text;
  v_domain text;
begin
  if p_email is null or position('@' in p_email) = 0 then return null; end if;
  v_local := lower(btrim(split_part(p_email, '@', 1)));
  v_domain := lower(btrim(split_part(p_email, '@', 2)));
  if v_local = '' or v_domain = '' then return null; end if;
  v_local := split_part(v_local, '+', 1);
  if v_domain in ('gmail.com', 'googlemail.com') then
    v_local := replace(v_local, '.', '');
    v_domain := 'gmail.com';
  end if;
  return v_local || '@' || v_domain;
end $$;

-- The address the request came from. cf-connecting-ip is set by the edge;
-- in x-forwarded-for the browser can write the first entries, so the last
-- one (added by the edge) is used.
create function public.woi_client_ip()
returns text language plpgsql stable as $$
declare
  h   jsonb;
  raw text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    return null;
  end;
  if h is null then return null; end if;
  raw := coalesce(nullif(btrim(h->>'cf-connecting-ip'), ''),
                  nullif(btrim(reverse(split_part(reverse(coalesce(h->>'x-forwarded-for', '')), ',', 1))), ''),
                  nullif(btrim(h->>'x-real-ip'), ''));
  if raw is null then return null; end if;
  begin
    return host(raw::inet);
  exception when others then
    return null;
  end;
end $$;

create function public.woi_note_signal(p_user uuid, p_kind text, p_value text)
returns void language sql security definer set search_path = public as $$
  insert into public.account_signals (user_id, kind, hash)
  values (p_user, p_kind, public.woi_signal_hash(p_kind, p_value))
  on conflict (user_id, kind, hash) do update set last_seen = now();
$$;

-- -----------------------------------------------------------------------------
-- 2. Cases
-- -----------------------------------------------------------------------------
create table public.ban_evasion_cases (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  banned_id   uuid references public.profiles(id) on delete set null,
  strength    text not null check (strength in ('strong', 'weak')),
  signals     text[] not null default '{}',
  -- While true, the account's new conversation posts wait for a moderator.
  holding     boolean not null default false,
  status      text not null default 'open' check (status in ('open', 'same_person', 'different_person', 'closed')),
  user_note   text check (length(user_note) <= 1000),
  user_note_at timestamptz,
  decided_by  uuid references public.profiles(id) on delete set null,
  decided_at  timestamptz,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, banned_id)
);
create index idx_ban_evasion_open on public.ban_evasion_cases (status, created_at desc);
alter table public.ban_evasion_cases enable row level security;
revoke all on public.ban_evasion_cases from anon, authenticated;

create function public.woi_under_review(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null
     and (p_user = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()) or auth.uid() is null)
     and exists (select 1 from public.ban_evasion_cases c where c.user_id = p_user and c.status = 'open' and c.holding);
$$;

create function public.woi_notify_staff(p_message text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, actor_id, type, message, link)
  select p.id, null, 'safety', p_message, '/admin'
  from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned limit 25;
$$;

-- Compare one account's signals with banned accounts'. Returns how many
-- cases were opened or made stronger.
create function public.woi_check_returning(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_prof     public.profiles;
  r          record;
  v_strength text;
  v_old      public.ban_evasion_cases;
  v_was_held boolean;
  v_n        integer := 0;
  v_tell     boolean := false;
begin
  select * into v_prof from public.profiles where id = p_user;
  if not found or v_prof.is_banned or public.woi_is_admin_or_moderator(p_user) then return 0; end if;
  v_was_held := exists (select 1 from public.ban_evasion_cases where user_id = p_user and status = 'open' and holding);

  for r in
    select b.id banned_id, b.banned_at, array_agg(distinct s2.kind order by s2.kind) kinds
    from public.account_signals s1
    join public.account_signals s2 on s2.kind = s1.kind and s2.hash = s1.hash and s2.user_id <> s1.user_id
    join public.profiles b on b.id = s2.user_id and b.is_banned
    where s1.user_id = p_user
      -- Networks: recent, and not shared by many accounts (offices, campuses,
      -- phone carriers put lots of people behind one address).
      and (s1.kind <> 'network' or (
            s1.last_seen > now() - interval '30 days'
            and (select count(distinct x.user_id) from public.account_signals x
                 where x.kind = 'network' and x.hash = s1.hash and x.last_seen > now() - interval '30 days') <= 5))
    group by b.id, b.banned_at
  loop
    v_strength := case
      when r.kinds && array['device', 'email']
           and v_prof.created_at >= coalesce(r.banned_at, now()) - interval '7 days' then 'strong'
      else 'weak' end;
    -- The network alone only matters for new accounts.
    if not (r.kinds && array['device', 'email']) and v_prof.created_at < now() - interval '30 days' then
      continue;
    end if;

    select * into v_old from public.ban_evasion_cases where user_id = p_user and banned_id = r.banned_id;
    if found then
      -- A moderator already decided this pair.
      if v_old.status <> 'open' then continue; end if;
      update public.ban_evasion_cases
      set signals = (select array_agg(distinct s order by s) from unnest(v_old.signals || r.kinds) s),
          strength = case when v_strength = 'strong' then 'strong' else strength end,
          holding = holding or v_strength = 'strong',
          updated_at = now()
      where id = v_old.id;
      if v_old.strength = 'weak' and v_strength = 'strong' then
        v_n := v_n + 1;
        v_tell := true;
      end if;
    else
      insert into public.ban_evasion_cases (user_id, banned_id, strength, signals, holding)
      values (p_user, r.banned_id, v_strength, r.kinds, v_strength = 'strong');
      v_n := v_n + 1;
      v_tell := v_tell or v_strength = 'strong';
    end if;
  end loop;

  if v_tell then
    perform public.woi_notify_staff('An account may belong to someone who was banned. Its new posts wait for review. Check Admin > Returning accounts.');
    if not v_was_held then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (p_user, null, 'safety',
              'New posts from your account will be checked by a moderator before others see them, because it looks linked to an account that was banned. If that''s a mistake, tell us on your account standing page.',
              '/safety');
    end if;
  end if;
  return v_n;
end $$;

-- Called by the app once a session. p_device is the random mark the browser
-- keeps in local storage.
create function public.note_sign_in(p_device text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_ip    text;
  v_email text;
  v_n     integer := 0;
begin
  if v_me is null then raise exception 'Sign in first.'; end if;
  if not exists (select 1 from public.profiles where id = v_me) then return jsonb_build_object('noted', 0); end if;
  -- Once every few minutes is plenty.
  if exists (select 1 from public.account_signals where user_id = v_me and last_seen > now() - interval '5 minutes') then
    return jsonb_build_object('noted', 0);
  end if;

  if p_device ~ '^[A-Za-z0-9_-]{16,80}$' then
    perform public.woi_note_signal(v_me, 'device', p_device);
    v_n := v_n + 1;
  end if;
  v_ip := public.woi_client_ip();
  if v_ip is not null then
    perform public.woi_note_signal(v_me, 'network', v_ip);
    v_n := v_n + 1;
  end if;
  begin
    select public.woi_normalize_email(u.email) into v_email from auth.users u where u.id = v_me;
  exception when others then
    v_email := null;
  end;
  if v_email is not null then
    perform public.woi_note_signal(v_me, 'email', v_email);
    v_n := v_n + 1;
  end if;

  perform public.woi_check_returning(v_me);
  return jsonb_build_object('noted', v_n);
end $$;

-- When someone is banned, check the accounts that share their signals: the
-- ban may come after the new account was made.
create function public.woi_profiles_ban_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.is_banned and not coalesce(old.is_banned, false) then
    for r in
      select distinct s2.user_id
      from public.account_signals s1
      join public.account_signals s2 on s2.kind = s1.kind and s2.hash = s1.hash and s2.user_id <> s1.user_id
      where s1.user_id = new.id
      limit 50
    loop
      perform public.woi_check_returning(r.user_id);
    end loop;
  end if;
  return null;
end $$;
create trigger trg_profiles_ban_check after update of is_banned on public.profiles
  for each row execute function public.woi_profiles_ban_check();

-- -----------------------------------------------------------------------------
-- 3. Holding posts while a strong match is open
-- -----------------------------------------------------------------------------
create function public.woi_review_flag(p_type text, p_id text, p_author uuid, p_action text, p_excerpt text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_author is distinct from auth.uid() or not public.woi_under_review(p_author) then return; end if;
  insert into public.content_flags (target_type, target_id, author_id, rule_id, category, action, excerpt)
  values (p_type, p_id, p_author, null, 'ban_evasion', p_action, left(nullif(btrim(coalesce(p_excerpt, '')), ''), 300));
end $$;

-- BEFORE INSERT. Arguments: target type, author column, holdable, text columns.
-- Named to run right after the safety scan.
create function public.woi_review_hold()
returns trigger language plpgsql set search_path = public as $$
declare
  v_row      jsonb := to_jsonb(new);
  v_type     text := tg_argv[0];
  v_author   uuid := nullif(v_row->>tg_argv[1], '')::uuid;
  v_holdable boolean := tg_argv[2] = 'true';
  v_text     text := '';
begin
  if current_user not in ('authenticated', 'anon') or v_author is null or v_author is distinct from auth.uid() then
    return new;
  end if;
  if not public.woi_under_review(v_author) then return new; end if;
  for i in 3 .. tg_nargs - 1 loop
    v_text := v_text || ' ' || coalesce(v_row->>tg_argv[i], '');
  end loop;
  if v_holdable and (v_row->>'held_at') is null then
    new := jsonb_populate_record(new, jsonb_build_object(
      'held_at', now(), 'held_reason', 'New account review: a moderator checks it first'));
  end if;
  perform public.woi_review_flag(v_type, v_row->>'id', v_author, case when v_holdable then 'hold' else 'flag' end, v_text);
  return new;
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    ('idea_comments', 'idea_comment', 'user_id', 'true', array['text']),
    ('discussions', 'discussion', 'author_id', 'true', array['title', 'body']),
    ('discussion_comments', 'discussion_comment', 'user_id', 'true', array['content']),
    ('guide_comments', 'guide_comment', 'user_id', 'true', array['text']),
    ('group_posts', 'group_post', 'author_id', 'true', array['title', 'body']),
    ('group_chat_messages', 'group_chat_message', 'user_id', 'true', array['text']),
    ('chat_messages', 'chat_message', 'user_id', 'true', array['text']),
    ('messages', 'message', 'from_id', 'true', array['text']),
    ('ideas', 'idea', 'author_id', 'false', array['title', 'description']),
    ('guides', 'guide', 'author_id', 'false', array['title', 'snippet']),
    ('groups', 'group', 'leader_id', 'false', array['name', 'description'])
  ) v(tbl, typ, author, holdable, cols) loop
    if to_regclass('public.' || t.tbl) is null then continue; end if;
    execute format('create trigger %I before insert on public.%I for each row execute function public.woi_review_hold(%L, %L, %L, %s)',
      'trg_' || t.tbl || '_safety_scan_review', t.tbl, t.typ, t.author, t.holdable,
      (select string_agg(quote_literal(c), ', ') from unnest(t.cols) c));
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 4. The person's side
-- -----------------------------------------------------------------------------
-- Never says which account it matched.
create function public.my_account_review()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'under_review', count(*) > 0,
    'since', min(created_at),
    'note_sent', bool_or(user_note is not null))
  from public.ban_evasion_cases
  where user_id = auth.uid() and status = 'open' and holding;
$$;

create function public.explain_account_review(p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if length(btrim(coalesce(p_note, ''))) < 10 then raise exception 'Tell us a little more (at least 10 characters).'; end if;
  if length(p_note) > 1000 then raise exception 'Keep it under 1,000 characters.'; end if;
  update public.ban_evasion_cases set user_note = btrim(p_note), user_note_at = now(), updated_at = now()
  where user_id = auth.uid() and status = 'open' and holding and user_note is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'There''s nothing to explain right now, or you already sent a note.'; end if;
  perform public.woi_notify_staff('Someone whose posts are waiting for review sent a note. Check Admin > Returning accounts.');
end $$;

-- -----------------------------------------------------------------------------
-- 5. Moderators
-- -----------------------------------------------------------------------------
create function public.returning_accounts(p_status text default 'open', p_limit integer default 100)
returns table (
  case_id uuid, status text, strength text, signals text[], holding boolean,
  created_at timestamptz, updated_at timestamptz, user_note text, notes text, decided_at timestamptz, decided_by_name text,
  user_id uuid, user_name text, user_handle text, user_joined timestamptz, user_held integer,
  banned_id uuid, banned_name text, banned_handle text, banned_at timestamptz, ban_reason text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: moderators only'; end if;
  return query
  select c.id, c.status, c.strength, c.signals, c.holding, c.created_at, c.updated_at, c.user_note, c.notes, c.decided_at,
         d.display_name,
         u.id, u.display_name, u.handle, u.created_at,
         (select count(*)::int from public.content_flags f
          where f.author_id = c.user_id and f.category = 'ban_evasion' and f.action = 'hold' and f.status = 'open'),
         b.id, b.display_name, b.handle, b.banned_at, b.ban_reason
  from public.ban_evasion_cases c
  join public.profiles u on u.id = c.user_id
  left join public.profiles b on b.id = c.banned_id
  left join public.profiles d on d.id = c.decided_by
  where (p_status = 'all' or c.status = p_status)
  order by (c.status = 'open') desc, (c.strength = 'strong') desc, (c.user_note is not null) desc, c.created_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 500));
end $$;

-- p_decision: same_person (a severe strike: banned, can appeal) or
-- different_person (held posts come back; this pair is never matched again).
create function public.decide_returning_account(p_case uuid, p_decision text, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me     uuid := auth.uid();
  c        public.ban_evasion_cases;
  f        record;
  t        record;
  v_strike public.user_strikes;
  v_back   integer := 0;
begin
  if not public.woi_is_admin_or_moderator(v_me) then raise exception 'forbidden: moderators only'; end if;
  if p_decision not in ('same_person', 'different_person') then raise exception 'Pick same_person or different_person.'; end if;
  select * into c from public.ban_evasion_cases where id = p_case for update;
  if not found then raise exception 'not found'; end if;
  if c.status <> 'open' then raise exception 'This one was already decided.'; end if;
  if c.user_id = v_me then raise exception 'Someone else has to decide about your own account.'; end if;

  update public.ban_evasion_cases
  set status = p_decision, holding = false, decided_by = v_me, decided_at = now(),
      notes = nullif(btrim(coalesce(p_notes, '')), ''), updated_at = now()
  where id = c.id;

  if p_decision = 'same_person' then
    v_strike := public.issue_strike(c.user_id, 'ban_evasion',
                  coalesce(nullif(btrim(coalesce(p_notes, '')), ''), 'Same person as an account that was banned'), true, null, null);
    update public.ban_evasion_cases set status = 'closed', holding = false, updated_at = now()
    where user_id = c.user_id and status = 'open';
    update public.content_flags set status = 'actioned', reviewed_by = v_me, reviewed_at = now()
    where author_id = c.user_id and category = 'ban_evasion' and status = 'open';
    return jsonb_build_object('decision', p_decision, 'strike', v_strike.outcome);
  end if;

  -- Not the same person. If another strong match is still open, posts keep
  -- waiting for that one.
  if not exists (select 1 from public.ban_evasion_cases where user_id = c.user_id and status = 'open' and holding) then
    for f in
      select * from public.content_flags
      where author_id = c.user_id and category = 'ban_evasion' and status = 'open'
    loop
      if f.action = 'hold' and not exists (
           select 1 from public.content_flags o
           where o.target_type = f.target_type and o.target_id = f.target_id and o.status = 'open'
             and o.action = 'hold' and o.category <> 'ban_evasion') then
        select * into t from public.woi_safety_target_table(f.target_type);
        if found and t.holdable then
          execute format('update public.%I set held_at = null, held_reason = null where id = $1 and held_reason like ''New account review%%''', t.tbl)
            using f.target_id::uuid;
          v_back := v_back + 1;
        end if;
      end if;
      update public.content_flags set status = 'cleared', reviewed_by = v_me, reviewed_at = now() where id = f.id;
    end loop;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (c.user_id, null, 'safety',
            'A moderator checked your account. Your posts are visible, and new ones show right away. Thanks for your patience.',
            '/safety');
  end if;
  insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
  values (v_me, 'release', 'profile', c.user_id::text, c.user_id,
          'Not the same person as a banned account' || coalesce(': ' || nullif(btrim(coalesce(p_notes, '')), ''), ''), 'ban_evasion');
  return jsonb_build_object('decision', p_decision, 'posts_back', v_back);
end $$;

-- -----------------------------------------------------------------------------
-- 6. Rules, labels and reports
-- -----------------------------------------------------------------------------
create or replace function public.woi_safety_label(p_category text)
returns text language sql immutable as $$
  select case p_category
    when 'child_safety' then 'child safety'
    when 'violence' then 'threats and violence'
    when 'doxxing' then 'sharing private information'
    when 'self_harm' then 'self-harm'
    when 'harassment' then 'harassment'
    when 'hate' then 'hate'
    when 'scam' then 'scams and fraud'
    when 'dangerous' then 'dangerous instructions'
    when 'sexual' then 'sexual content'
    when 'impersonation' then 'impersonation'
    when 'spam' then 'spam'
    when 'graphic' then 'graphic content'
    when 'civic' then 'voting information'
    when 'misinformation' then 'misinformation'
    when 'copyright' then 'copyright'
    when 'ban_evasion' then 'coming back after a ban'
    else 'our community rules'
  end;
$$;

create or replace function public.woi_report_category(p_reason text)
returns text language sql immutable as $$
  select case
    when r like '%child%' then 'child_safety'
    when r like '%threat%' or r like '%violen%' then 'violence'
    when r like '%doxx%' or r like '%private info%' then 'doxxing'
    when r like '%self-harm%' or r like '%self harm%' or r like '%suicid%' then 'self_harm'
    when r like '%harass%' or r like '%bully%' then 'harassment'
    when r like '%hate%' then 'hate'
    when r like '%scam%' or r like '%fraud%' then 'scam'
    when r like '%dangerous%' then 'dangerous'
    when r like '%sexual%' then 'sexual'
    when r like '%impersonat%' then 'impersonation'
    when r like '%banned%' or r like '%ban evasion%' then 'ban_evasion'
    when r like '%spam%' then 'spam'
    when r like '%graphic%' or r like '%gore%' then 'graphic'
    when r like '%voting%' then 'civic'
    when r like '%misinfo%' then 'misinformation'
    when r like '%copyright%' or r like '%stolen%' then 'copyright'
    else 'other'
  end
  from (select lower(coalesce(p_reason, '')) r) x;
$$;

-- -----------------------------------------------------------------------------
-- 7. Clean-up
-- -----------------------------------------------------------------------------
create function public.woi_signals_cleanup()
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  delete from public.account_signals s
  using public.profiles p
  where p.id = s.user_id and (
       (s.kind = 'network' and not p.is_banned and s.last_seen < now() - interval '30 days')
    or (s.kind = 'network' and p.is_banned and coalesce(p.banned_at, s.last_seen) < now() - interval '90 days')
    or (s.kind <> 'network' and not p.is_banned and s.last_seen < now() - interval '365 days')
    or (s.kind <> 'network' and p.is_banned and coalesce(p.banned_at, s.last_seen) < now() - interval '365 days'));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-signals-cleanup', '17 4 * * *', 'select public.woi_signals_cleanup()');
  end if;
exception when others then
  raise notice 'could not schedule signal clean-up: %', sqlerrm;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Grants
-- -----------------------------------------------------------------------------
revoke execute on function
  public.woi_signal_hash(text, text), public.woi_note_signal(uuid, text, text), public.woi_notify_staff(text),
  public.woi_check_returning(uuid), public.woi_profiles_ban_check(), public.woi_signals_cleanup()
  from public, anon, authenticated;
-- The hold trigger runs as the writer, so it needs these two. Both only
-- answer for the signed-in person (or staff).
revoke execute on function public.woi_under_review(uuid), public.woi_review_flag(text, text, uuid, text, text) from public, anon;
grant execute on function public.woi_under_review(uuid), public.woi_review_flag(text, text, uuid, text, text) to authenticated;

revoke execute on function public.note_sign_in(text), public.my_account_review(), public.explain_account_review(text),
  public.returning_accounts(text, integer), public.decide_returning_account(uuid, text, text)
  from public, anon;
grant execute on function public.note_sign_in(text), public.my_account_review(), public.explain_account_review(text),
  public.returning_accounts(text, integer), public.decide_returning_account(uuid, text, text)
  to authenticated;

notify pgrst, 'reload schema';
