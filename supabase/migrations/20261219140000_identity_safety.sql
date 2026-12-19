-- World of Ideas: identity safety.
--
-- What this adds
--   1. Unique @handles. Display names stay free-form (two people can both be
--      "Sam"), but every account gets one handle, and no two handles may look
--      alike: "nova_scout", "novascout" and "n0va.scout" are the same handle.
--   2. Protected names (public.protected_names): staff words, profanity,
--      single first names, public figures, brands, governments and places.
--      The list itself is loaded by 20261219140100_protected_names_list.sql.
--   3. Lookalike checks: accents, look-alike letters from other alphabets
--      (Cyrillic "а" for Latin "a"), leetspeak (3l0n), "rn" for "m", and
--      decorations such as "real_", "the", "_official" or trailing numbers.
--   4. Verified badges, granted by staff after reviewing proof
--      (public.identity_verifications). A verified person or organisation can
--      claim their protected handle, even from someone already sitting on it.
--   5. Impersonation reports, which put an account "under review" once
--      several people (or the verified person themselves) report it.
--   6. Handle changes are limited to one every 14 days, and a released handle
--      is held for 30 days so nobody can grab it straight after a rename.
--
-- Everything that decides who someone is runs inside the database, like the
-- coin and role rules in the first migration: the browser cannot set a handle,
-- a badge or a review status directly.

-- =============================================================================
-- 1. Name keys: one canonical spelling for comparing names
-- =============================================================================

-- Lower case, NFKC (turns full-width and styled letters into plain ones), fold
-- accents and look-alike Greek/Cyrillic letters to Latin, then drop everything
-- except a-z and 0-9.
create function public.woi_name_base(p text)
returns text language sql immutable parallel safe as $$
  select regexp_replace(
    translate(
      lower(normalize(coalesce(p, ''), NFKC)),
      'àáâãäåāăąǎαаßβвьçćĉċčсďđԁèéêëēĕėęěεеёĝğġģɡĥħнһìíîïĩīĭįıιіїĵјķκкĺļľŀłмñńņňŉηпòóôõöøōŏőοσоρрŕŗřгśŝşšѕţťŧτтùúûüũūŭůűųυμνŵωχхýÿŷуўźżž',
      'aaaaaaaaaaaabbbbccccccdddeeeeeeeeeeeeggggghhhhiiiiiiiiiiiijjkkklllllmnnnnnnnoooooooooooopprrrrssssstttttuuuuuuuuuuuuvwwxxyyyyyzzz'
    ),
    '[^a-z0-9]', '', 'g');
$$;

-- Fold characters people swap to dodge a check: digits that look like letters,
-- i/l/1, "rn" for "m" and "vv" for "w".
create function public.woi_name_fold(p_base text)
returns text language sql immutable parallel safe as $$
  select replace(replace(translate(coalesce(p_base, ''), 'i0123456789', 'lolzeasbtbg'), 'rn', 'm'), 'vv', 'w');
$$;

-- The key two names are compared by.
create function public.woi_name_key(p text)
returns text language sql immutable parallel safe as $$
  select public.woi_name_fold(public.woi_name_base(p));
$$;

-- A lighter fold for the "contains" profanity check, so that folding cannot
-- invent a bad word inside an innocent one.
create function public.woi_name_light(p text)
returns text language sql immutable parallel safe as $$
  select translate(public.woi_name_base(p), '0134578', 'oieastb');
$$;

-- Strip the decorations impersonators add around a real name:
-- "therealelonmusk", "elonmusk_official", "iam_nasa", "teslahq".
-- p_mode: 'both', 'prefix' or 'suffix' (which ends to strip).
create function public.woi_name_core(p_base text, p_mode text default 'both')
returns text language plpgsql immutable parallel safe as $$
declare
  v text := coalesce(p_base, '');
  v_prev text;
  a text;
  prefixes constant text[] := array[
    'official', 'verified', 'original', 'authentic', 'genuine', 'contact', 'follow', 'hello',
    'real', 'true', 'team', 'join', 'the', 'iam', 'its', 'mrs', 'sir', 'hey', 'ask', 'not', 'fake',
    'mr', 'ms', 'dr', 'im'];
  suffixes constant text[] := array[
    'official', 'verified', 'updates', 'support', 'account', 'global', 'online', 'store',
    'team', 'news', 'help', 'page', 'shop', 'real', 'corp', 'inc', 'llc', 'app', 'usa', 'hq'];
begin
  for i in 1..4 loop
    v_prev := v;
    if p_mode in ('both', 'prefix') then
      foreach a in array prefixes loop
        if left(v, length(a)) = a and length(v) - length(a) >= 3 then
          v := substr(v, length(a) + 1);
        end if;
      end loop;
    end if;
    if p_mode in ('both', 'suffix') then
      foreach a in array suffixes loop
        if right(v, length(a)) = a and length(v) - length(a) >= 3 then
          v := left(v, length(v) - length(a));
        end if;
      end loop;
    end if;
    exit when v = v_prev;
  end loop;
  return v;
end $$;

-- Every key a name could be hiding behind: as typed, without decorations at
-- either or both ends, and without leading or trailing numbers ("elonmusk2024").
create function public.woi_name_variant_keys(p text)
returns text[] language sql immutable parallel safe as $$
  with b as (select public.woi_name_base(p) as base),
       t as (select b.base as s from b
             union select regexp_replace(b.base, '^[0-9]+|[0-9]+$', '', 'g') from b),
       c as (select s from t
             union select public.woi_name_core(t.s, m) from t, unnest(array['both', 'prefix', 'suffix']) m),
       v as (select s from c
             union select regexp_replace(c.s, '^[0-9]+|[0-9]+$', '', 'g') from c)
  select coalesce(array_agg(distinct public.woi_name_fold(s)) filter (where length(s) >= 2), '{}') from v;
$$;

-- The separate words of a name ("big_ideas", "Big Ideas" -> big, ideas), keyed.
create function public.woi_name_word_keys(p text)
returns text[] language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct public.woi_name_key(w)) filter (where public.woi_name_key(w) <> ''), '{}')
  from regexp_split_to_table(lower(normalize(coalesce(p, ''), NFKC)), '[\s_.\-]+') as w;
$$;

-- =============================================================================
-- 2. Protected names
-- =============================================================================
-- category  what it is
-- policy    blocked:   nobody may use it (staff words, profanity, site words)
--           reserved:  held back; staff can hand it out (single first names)
--           claimable: belongs to a real person or organisation, who can
--                      claim it through verification
-- match     exact:     only the name itself
--           variants:  also decorated and lookalike versions (real_x, x_hq, x2024)
--           contains:  anywhere inside the name (worst slurs only)
create table public.protected_names (
  key        text primary key,
  label      text not null,
  category   text not null check (category in
               ('offensive', 'staff', 'first_name', 'person', 'brand', 'government', 'organization', 'system')),
  policy     text not null check (policy in ('blocked', 'reserved', 'claimable')),
  match      text not null default 'exact' check (match in ('exact', 'variants', 'contains')),
  -- Also block it as a display name. Off for people with very common names
  -- (members of Congress such as "Mike Johnson"), whose handles stay
  -- protected but whose namesakes can still call themselves by their name.
  protect_display boolean not null default true,
  claimed_by uuid references public.profiles(id) on delete set null,
  note       text,
  created_at timestamptz not null default now()
);
create index idx_protected_names_claimed_by on public.protected_names (claimed_by) where claimed_by is not null;
create index idx_protected_names_contains on public.protected_names (match) where match = 'contains';

create function public.woi_protected_names_key()
returns trigger language plpgsql as $$
begin
  new.label := trim(new.label);
  new.key := public.woi_name_key(new.label);
  if new.key = '' then
    raise exception 'protected name "%" has no letters or digits', new.label;
  end if;
  return new;
end $$;

create trigger trg_protected_names_key
before insert or update of label on public.protected_names
for each row execute function public.woi_protected_names_key();

-- =============================================================================
-- 3. Profile columns
-- =============================================================================
alter table public.profiles
  add column handle            text,
  add column handle_key        text,
  add column handle_changed_at timestamptz,
  add column display_key       text,
  add column is_verified       boolean not null default false,
  add column verified_type     text check (verified_type in ('person', 'organization', 'government', 'creator', 'staff')),
  add column verified_name     text,
  add column verified_at       timestamptz,
  add column identity_status   text not null default 'ok' check (identity_status in ('ok', 'under_review'));

-- Handles given up in the last 30 days, held for their old owner.
create table public.handle_history (
  id          uuid primary key default gen_random_uuid(),
  handle_key  text not null,
  handle      text not null,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  released_at timestamptz not null default now()
);
create index idx_handle_history_key on public.handle_history (handle_key, released_at desc);

-- =============================================================================
-- 4. The checks
-- =============================================================================

-- Returns why p_text cannot be used as p_kind ('handle' or 'display_name') by
-- p_user, or null when it is fine. Checks profanity, protected names and
-- lookalikes of verified accounts. Handle format and uniqueness are checked
-- separately in woi_handle_problem.
create function public.woi_identity_problem(p_text text, p_user uuid, p_kind text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_key     text := public.woi_name_key(p_text);
  v_light   text := public.woi_name_light(p_text);
  v_keys    text[] := public.woi_name_variant_keys(p_text);
  v_words   text[] := public.woi_name_word_keys(p_text);
  v_staff   boolean := p_user is not null and public.woi_is_admin_or_moderator(p_user);
  v_my_name text;
  r         public.protected_names;
  v_other   text;
begin
  if v_key = '' then
    return null;
  end if;

  if exists (
    select 1 from public.protected_names p
    where p.category = 'offensive'
      and ((p.match = 'contains' and length(v_light) >= length(public.woi_name_light(p.label))
             and position(public.woi_name_light(p.label) in v_light) > 0)
        or (p.match <> 'contains' and (p.key = v_key or p.key = any(v_words))))
  ) then
    return 'That name has language that isn''t allowed on World of Ideas.';
  end if;

  select public.woi_name_key(verified_name) into v_my_name
  from public.profiles where id = p_user and is_verified;

  select p.* into r
  from public.protected_names p
  where p.category <> 'offensive'
    and ((p.match = 'exact' and p.key = v_key)
      or (p.match = 'variants' and p.key = any(v_keys))
      -- well-known people: also anything that starts or ends with their full
      -- name ("elonmusk_ideas", "fan_of_taylorswift")
      or (p.category = 'person' and p.protect_display and length(p.key) >= 8
          and (left(v_key, length(p.key)) = p.key or right(v_key, length(p.key)) = p.key)))
    -- display names may be first names and ordinary words; only people,
    -- organisations and staff words are protected there
    and (p_kind = 'handle'
         or (p.category in ('staff', 'person', 'brand', 'government', 'organization')
             and (p.protect_display or p.claimed_by is not null)))
    and (p.claimed_by is null or p.claimed_by is distinct from p_user)
    and not (p.category = 'staff' and v_staff)
    and not (v_my_name is not null and p.key = v_my_name)
  order by case p.policy when 'blocked' then 0 when 'claimable' then 1 else 2 end,
           case when p.key = v_key then 0 else 1 end
  limit 1;

  if found then
    return case
      when r.category = 'staff' then
        'That name is reserved for the World of Ideas team.'
      when r.category = 'system' then
        'That name is reserved by the site. Please pick another.'
      when r.category = 'first_name' then
        format('Single first names like "%s" are protected so nobody can pose as everyone called %s. Try adding something of your own, like %s_rivera or %s_builds.',
               r.label, r.label, lower(r.label), lower(r.label))
      when r.claimed_by is not null then
        format('"%s" belongs to a verified account.', r.label)
      else
        format('"%s" is a protected name. If it''s you or your organization, request verification to claim it.', r.label)
    end;
  end if;

  -- Too close to someone who is verified.
  select coalesce('@' || p.handle, p.display_name) into v_other
  from public.profiles p
  where p.is_verified
    and p.id is distinct from p_user
    and (p.handle_key = any(v_keys) or p.display_key = any(v_keys)
         or public.woi_name_key(p.verified_name) = any(v_keys))
  limit 1;
  if v_other is not null then
    return format('That looks too much like the verified account %s.', v_other);
  end if;

  return null;
end $$;

create function public.woi_handle_format_problem(p_handle text)
returns text language sql immutable as $$
  select case
    when p_handle is null or p_handle = '' then 'Pick a handle.'
    when length(p_handle) < 3 then 'Handles need at least 3 characters.'
    when length(p_handle) > 30 then 'Handles can be at most 30 characters.'
    when p_handle !~ '^[a-z0-9_]+$' then 'Handles can only use letters, numbers and underscores.'
    when p_handle ~ '^_|_$' then 'Handles can''t start or end with an underscore.'
    when p_handle ~ '__' then 'Handles can''t have two underscores in a row.'
    when p_handle ~ '^[0-9_]+$' then 'Handles need at least one letter.'
    else null
  end;
$$;

-- Why p_user cannot take p_handle, or null.
create function public.woi_handle_problem(p_handle text, p_user uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_handle text := lower(trim(coalesce(p_handle, '')));
  v_key    text;
  v_msg    text;
begin
  v_msg := public.woi_handle_format_problem(v_handle);
  if v_msg is not null then
    return v_msg;
  end if;
  v_key := public.woi_name_key(v_handle);

  if exists (select 1 from public.profiles where handle_key = v_key and id is distinct from p_user) then
    return 'That handle is taken, or looks too much like one that is.';
  end if;
  if exists (
    select 1 from public.handle_history
    where handle_key = v_key and user_id is distinct from p_user and released_at > now() - interval '30 days'
  ) then
    return 'That handle was in use recently and is on hold for 30 days.';
  end if;

  return public.woi_identity_problem(v_handle, p_user, 'handle');
end $$;

-- A free handle based on p_seed (usually the display name).
create function public.woi_pick_handle(p_seed text, p_user uuid)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_base text;
  v_try  text;
begin
  v_base := translate(lower(normalize(coalesce(p_seed, ''), NFKC)),
    'àáâãäåāăąǎçćĉċčďđèéêëēĕėęěĝğġģĥħìíîïĩīĭįıĵķĺļľŀłñńņňòóôõöøōŏőŕŗřśŝşšţťŧùúûüũūŭůűųŵýÿŷźżž',
    'aaaaaaaaaacccccddeeeeeeeeegggghhiiiiiiiiijklllllnnnnoooooooooorrrssssttttuuuuuuuuuuwyyyzzz');
  v_base := regexp_replace(v_base, '[^a-z0-9]+', '_', 'g');
  v_base := regexp_replace(v_base, '_+', '_', 'g');
  v_base := trim(both '_' from left(v_base, 24));
  if length(v_base) < 3 or v_base ~ '^[0-9_]+$' then
    v_base := 'user_' || left(replace(coalesce(p_user, gen_random_uuid())::text, '-', ''), 8);
  end if;

  if public.woi_handle_problem(v_base, p_user) is null then
    return v_base;
  end if;
  for i in 1..12 loop
    v_try := v_base || '_' || case when i <= 4 then (i + 1)::text else (100 + floor(random() * 9900))::int::text end;
    if public.woi_handle_problem(v_try, p_user) is null then
      return v_try;
    end if;
  end loop;
  return 'user_' || left(md5(coalesce(p_user::text, '') || clock_timestamp()::text || random()::text), 10);
end $$;

-- A free user_xxxxxxxxxx handle for an account being moved off its handle.
create function public.woi_fresh_handle(p_user uuid)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v_try text := 'user_' || left(replace(p_user::text, '-', ''), 10);
begin
  for i in 1..8 loop
    if public.woi_handle_problem(v_try, p_user) is null then
      return v_try;
    end if;
    v_try := 'user_' || left(md5(p_user::text || clock_timestamp()::text || random()::text), 10);
  end loop;
  return v_try;
end $$;

-- The fallback display name used when a chosen one is not allowed.
create function public.woi_fallback_display_name(p_user uuid)
returns text language sql immutable as $$
  select 'user_' || left(p_user::text, 8);
$$;

-- =============================================================================
-- 5. Guard trigger on profiles
-- =============================================================================
-- Runs after the existing profile triggers (they are named trg_profiles_p*/s*).
-- Staff functions set woi.identity_bypass for their own transaction.
create function public.woi_profiles_identity_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_client  boolean := current_user in ('authenticated', 'anon');
  v_person  boolean := auth.uid() is not null and auth.role() <> 'service_role';
  v_bypass  boolean := coalesce(current_setting('woi.identity_bypass', true), '') = 'on';
  v_problem text;
begin
  -- Handles, badges and review status only change inside the functions below.
  if v_client then
    if tg_op = 'UPDATE' then
      new.handle            := old.handle;
      new.handle_key        := old.handle_key;
      new.handle_changed_at := old.handle_changed_at;
      new.is_verified       := old.is_verified;
      new.verified_type     := old.verified_type;
      new.verified_name     := old.verified_name;
      new.verified_at       := old.verified_at;
      new.identity_status   := old.identity_status;
    else
      new.handle := null; new.handle_changed_at := null;
      new.is_verified := false; new.verified_type := null; new.verified_name := null; new.verified_at := null;
      new.identity_status := 'ok';
    end if;
  end if;

  if not v_bypass and (tg_op = 'INSERT' or new.display_name is distinct from old.display_name) then
    if tg_op = 'UPDATE' and v_person and old.is_verified then
      raise exception 'Verified accounts can''t change their name themselves. Ask the team and we''ll update it after a quick check.';
    end if;
    if tg_op = 'UPDATE' and v_person and old.identity_status = 'under_review' then
      raise exception 'This account is under review for impersonation, so its name can''t change until the review is done.';
    end if;
    v_problem := public.woi_identity_problem(new.display_name, new.id, 'display_name');
    if v_problem is not null then
      if v_person then
        raise exception '%', v_problem;
      end if;
      -- Sign-up hooks and maintenance scripts: fall back quietly instead.
      new.display_name := public.woi_fallback_display_name(new.id);
      new.username := new.display_name;
    end if;
  end if;
  new.display_key := public.woi_name_key(new.display_name);

  if new.handle is null or new.handle = '' then
    new.handle := public.woi_pick_handle(new.display_name, new.id);
  end if;
  new.handle := lower(new.handle);
  new.handle_key := public.woi_name_key(new.handle);
  return new;
end $$;

create trigger trg_profiles_zz_identity_guard
before insert or update on public.profiles
for each row execute function public.woi_profiles_identity_guard();

-- Give everyone who already has an account a handle, oldest account first.
do $$
declare r record;
begin
  for r in select id from public.profiles where handle is null order by created_at, id loop
    update public.profiles set handle = null where id = r.id;
  end loop;
end $$;

create unique index idx_profiles_handle_key on public.profiles (handle_key);
create unique index idx_profiles_handle on public.profiles (handle);
create index idx_profiles_display_key on public.profiles (display_key) where is_verified;
alter table public.profiles alter column handle set not null;
alter table public.profiles alter column handle_key set not null;

-- New sign-ups: a protected display name falls back to user_xxxxxxxx instead
-- of failing the sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  v_name := coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'username');
  if v_name is not null and public.woi_identity_problem(v_name, new.id, 'display_name') is not null then
    v_name := null;
  end if;
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, v_name, new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

-- =============================================================================
-- 6. Handles: check and change
-- =============================================================================

-- Live check for the handle box: {ok, handle, message, suggestions}.
create function public.check_handle(p_handle text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_handle text := lower(trim(coalesce(p_handle, '')));
  v_msg    text := public.woi_handle_problem(v_handle, auth.uid());
  v_sugg   text[] := '{}';
  v_try    text;
  v_stem   text := trim(both '_' from left(regexp_replace(v_handle, '[^a-z0-9_]+', '', 'g'), 22));
begin
  if v_msg is not null and length(v_stem) >= 2 then
    foreach v_try in array array[v_stem || '_builds', v_stem || '_ideas', v_stem || '_' || (10 + floor(random() * 89))::int, 'its_' || v_stem] loop
      if public.woi_handle_problem(v_try, auth.uid()) is null then
        v_sugg := v_sugg || v_try;
      end if;
    end loop;
  end if;
  return jsonb_build_object('ok', v_msg is null, 'handle', v_handle, 'message', v_msg, 'suggestions', to_jsonb(v_sugg));
end $$;

create function public.change_handle(p_handle text)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare
  v_me     public.profiles;
  v_handle text := lower(trim(coalesce(p_handle, '')));
  v_msg    text;
begin
  select * into v_me from public.profiles where id = auth.uid() for update;
  if not found then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  if v_handle = v_me.handle then return v_me; end if;
  if v_me.is_verified then
    raise exception 'Verified accounts change handles through the team, so the badge stays trustworthy.';
  end if;
  if v_me.identity_status = 'under_review' then
    raise exception 'This account is under review for impersonation, so its handle can''t change until the review is done.';
  end if;
  if v_me.handle_changed_at is not null and v_me.handle_changed_at > now() - interval '14 days' then
    raise exception 'You can change your handle once every 14 days. Next change: %',
      to_char(v_me.handle_changed_at + interval '14 days', 'Mon DD');
  end if;
  v_msg := public.woi_handle_problem(v_handle, v_me.id);
  if v_msg is not null then raise exception '%', v_msg; end if;

  insert into public.handle_history (handle_key, handle, user_id) values (v_me.handle_key, v_me.handle, v_me.id);
  update public.profiles set handle = v_handle, handle_changed_at = now() where id = v_me.id
  returning * into v_me;
  return v_me;
end $$;

-- Staff only: give p_handle to p_user, moving anyone holding it to a fresh
-- user_xxxx handle (they are told, and may pick a new one straight away).
create function public.woi_assign_handle(p_user uuid, p_handle text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_handle text := lower(trim(coalesce(p_handle, '')));
  v_key    text;
  v_holder public.profiles;
  v_new    text;
  v_msg    text;
begin
  v_msg := public.woi_handle_format_problem(v_handle);
  if v_msg is not null then raise exception '%', v_msg; end if;
  v_key := public.woi_name_key(v_handle);
  perform set_config('woi.identity_bypass', 'on', true);

  for v_holder in select * from public.profiles where handle_key = v_key and id <> p_user for update loop
    -- Free the handle first so the fresh one can't be counted as a clash.
    update public.profiles set handle = 'tmp_' || replace(v_holder.id::text, '-', '') where id = v_holder.id;
    v_new := public.woi_fresh_handle(v_holder.id);
    update public.profiles set handle = v_new, handle_changed_at = null where id = v_holder.id;
    insert into public.notifications (user_id, actor_id, type, message)
    values (v_holder.id, null, 'identity',
            format('Your handle @%s now belongs to its verified owner. Your new handle is @%s, and you can pick another in your profile.', v_holder.handle, v_new));
  end loop;

  delete from public.handle_history where handle_key = v_key;
  update public.profiles set handle = v_handle, handle_changed_at = now() where id = p_user;
end $$;

create function public.admin_set_handle(p_user_id uuid, p_handle text)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare v_row public.profiles;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  perform public.woi_assign_handle(p_user_id, p_handle);
  select * into v_row from public.profiles where id = p_user_id;
  return v_row;
end $$;

-- =============================================================================
-- 7. Verification
-- =============================================================================
create table public.identity_verifications (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind             text not null check (kind in ('person', 'organization', 'government', 'creator')),
  claimed_name     text not null check (length(claimed_name) between 2 and 120),
  requested_handle text check (requested_handle is null or length(requested_handle) <= 30),
  evidence         jsonb not null default '[]'::jsonb,   -- [{url, note}]
  message          text check (message is null or length(message) <= 2000),
  contact_email    text check (contact_email is null or length(contact_email) <= 254),
  -- manual_review today. id_document / domain_email are here so a paid ID
  -- check (e.g. Stripe Identity) can report its result into the same table.
  method           text not null default 'manual_review'
                     check (method in ('manual_review', 'domain_email', 'id_document', 'other')),
  provider_ref     text,
  status           text not null default 'pending'
                     check (status in ('pending', 'approved', 'rejected', 'revoked', 'withdrawn')),
  reviewer_id      uuid references public.profiles(id) on delete set null,
  reviewed_at      timestamptz,
  review_notes     text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index idx_identity_verifications_one_pending on public.identity_verifications (user_id) where status = 'pending';
create index idx_identity_verifications_status on public.identity_verifications (status, created_at);

create function public.request_verification(
  p_kind text, p_claimed_name text, p_evidence jsonb,
  p_requested_handle text default null, p_message text default null, p_contact_email text default null
)
returns public.identity_verifications language plpgsql security definer set search_path = public as $$
declare
  v_me       public.profiles;
  v_row      public.identity_verifications;
  v_evidence jsonb := '[]'::jsonb;
  v_item     jsonb;
  v_url      text;
  v_handle   text := nullif(lower(trim(coalesce(p_requested_handle, ''))), '');
  v_msg      text;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  if v_me.is_verified then raise exception 'This account is already verified.'; end if;
  if p_kind not in ('person', 'organization', 'government', 'creator') then
    raise exception 'Pick what kind of account this is.';
  end if;
  if length(trim(coalesce(p_claimed_name, ''))) < 2 then
    raise exception 'Enter the name you want to be verified as.';
  end if;
  if exists (select 1 from public.identity_verifications where user_id = v_me.id and status = 'pending') then
    raise exception 'You already have a request waiting for review.';
  end if;
  if (select count(*) from public.identity_verifications
      where user_id = v_me.id and created_at > now() - interval '30 days') >= 3 then
    raise exception 'You can send 3 verification requests a month. Please try again later.';
  end if;

  if jsonb_typeof(p_evidence) <> 'array' then
    raise exception 'Add at least one link that proves who you are.';
  end if;
  for v_item in select * from jsonb_array_elements(p_evidence) limit 10 loop
    v_url := trim(coalesce(case jsonb_typeof(v_item) when 'string' then v_item #>> '{}' else v_item->>'url' end, ''));
    if v_url = '' then continue; end if;
    if v_url !~* '^https://[^\s/$.?#].[^\s]*$' or length(v_url) > 500 then
      raise exception 'Evidence links must be full https:// addresses: %', left(v_url, 80);
    end if;
    v_evidence := v_evidence || jsonb_build_array(jsonb_build_object(
      'url', v_url,
      'note', left(coalesce(case when jsonb_typeof(v_item) = 'object' then v_item->>'note' end, ''), 300)));
  end loop;
  if jsonb_array_length(v_evidence) = 0 then
    raise exception 'Add at least one link that proves who you are.';
  end if;

  if v_handle is not null then
    v_msg := public.woi_handle_format_problem(v_handle);
    if v_msg is not null then raise exception '%', v_msg; end if;
  end if;
  if p_contact_email is not null and p_contact_email <> '' and p_contact_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That contact email doesn''t look right.';
  end if;

  insert into public.identity_verifications (user_id, kind, claimed_name, requested_handle, evidence, message, contact_email)
  values (v_me.id, p_kind, trim(p_claimed_name), v_handle, v_evidence,
          nullif(trim(coalesce(p_message, '')), ''), nullif(trim(coalesce(p_contact_email, '')), ''))
  returning * into v_row;

  insert into public.notifications (user_id, actor_id, type, message, link)
  select p.id, v_me.id, 'verification_request',
         format('%s asked to be verified as "%s".', v_me.display_name, v_row.claimed_name), '/admin'
  from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned
  limit 25;
  return v_row;
end $$;

create function public.withdraw_verification(p_request_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.identity_verifications set status = 'withdrawn', updated_at = now()
  where id = p_request_id and user_id = auth.uid() and status = 'pending';
end $$;

-- Staff review. Moderators can reject; approving takes an admin.
create function public.review_verification(
  p_request_id uuid, p_approve boolean, p_notes text default null,
  p_verified_type text default null, p_assign_handle boolean default true
)
returns public.identity_verifications language plpgsql security definer set search_path = public as $$
declare
  v_req  public.identity_verifications;
  v_type text;
  v_cat  text;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  if p_approve and auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: only an admin can approve verification';
  end if;
  select * into v_req from public.identity_verifications where id = p_request_id for update;
  if not found then raise exception 'unknown request'; end if;
  if v_req.status <> 'pending' then raise exception 'this request was already %', v_req.status; end if;
  if v_req.user_id = auth.uid() and auth.role() <> 'service_role' then
    raise exception 'staff can''t review their own request';
  end if;

  if not p_approve then
    update public.identity_verifications
    set status = 'rejected', reviewer_id = auth.uid(), reviewed_at = now(), review_notes = p_notes, updated_at = now()
    where id = v_req.id returning * into v_req;
    insert into public.notifications (user_id, actor_id, type, message)
    values (v_req.user_id, null, 'verification',
            'Your verification request wasn''t approved' || coalesce(': ' || nullif(trim(p_notes), ''), '.'));
    return v_req;
  end if;

  v_type := coalesce(p_verified_type, v_req.kind);
  if v_type not in ('person', 'organization', 'government', 'creator', 'staff') then
    raise exception 'unknown verified type %', v_type;
  end if;
  v_cat := case v_req.kind when 'organization' then 'organization' when 'government' then 'government' else 'person' end;

  perform set_config('woi.identity_bypass', 'on', true);
  update public.profiles
  set is_verified = true, verified_type = v_type, verified_name = v_req.claimed_name, verified_at = now(),
      display_name = v_req.claimed_name, identity_status = 'ok'
  where id = v_req.user_id;

  -- The name (and handle) now belong to this account.
  insert into public.protected_names (label, category, policy, match, claimed_by, note)
  values (v_req.claimed_name, v_cat, 'claimable', 'variants', v_req.user_id, 'claimed through verification')
  on conflict (key) do update set claimed_by = excluded.claimed_by, protect_display = true;
  if v_req.requested_handle is not null and p_assign_handle then
    perform public.woi_assign_handle(v_req.user_id, v_req.requested_handle);
    insert into public.protected_names (label, category, policy, match, claimed_by, note)
    values (v_req.requested_handle, v_cat, 'claimable', 'variants', v_req.user_id, 'claimed through verification')
    on conflict (key) do update set claimed_by = excluded.claimed_by;
  end if;

  update public.identity_verifications
  set status = 'approved', reviewer_id = auth.uid(), reviewed_at = now(), review_notes = p_notes, updated_at = now()
  where id = v_req.id returning * into v_req;
  insert into public.notifications (user_id, actor_id, type, message)
  values (v_req.user_id, null, 'verification', 'You''re verified. Your badge is now showing on your profile.');
  return v_req;
end $$;

create function public.revoke_verification(p_user_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  perform set_config('woi.identity_bypass', 'on', true);
  update public.profiles
  set is_verified = false, verified_type = null, verified_name = null, verified_at = null
  where id = p_user_id;
  update public.protected_names set claimed_by = null where claimed_by = p_user_id;
  update public.identity_verifications
  set status = 'revoked', review_notes = coalesce(p_reason, review_notes), reviewer_id = auth.uid(), updated_at = now()
  where user_id = p_user_id and status = 'approved';
  insert into public.notifications (user_id, actor_id, type, message)
  values (p_user_id, null, 'verification',
          'Your verified badge was removed' || coalesce(': ' || nullif(trim(p_reason), ''), '.'));
end $$;

-- =============================================================================
-- 8. Impersonation reports
-- =============================================================================
alter table public.reports add column evidence jsonb;
create index idx_reports_impersonation on public.reports (target_id, status) where reason = 'impersonation';

-- p_who: 'me' (they're pretending to be me), 'my_org', or 'someone_else'.
create function public.report_impersonation(
  p_target_user_id uuid, p_who text, p_impersonated_name text,
  p_details text default null, p_evidence_url text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me        public.profiles;
  v_target    public.profiles;
  v_id        uuid;
  v_reporters integer;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  select * into v_target from public.profiles where id = p_target_user_id;
  if not found then raise exception 'unknown account'; end if;
  if v_target.id = v_me.id then raise exception 'you can''t report yourself'; end if;
  if coalesce(p_who, '') not in ('me', 'my_org', 'someone_else') then
    raise exception 'Say who is being impersonated.';
  end if;
  if length(trim(coalesce(p_impersonated_name, ''))) < 2 then
    raise exception 'Say who this account is pretending to be.';
  end if;
  if p_evidence_url is not null and p_evidence_url <> '' and p_evidence_url !~* '^https://' then
    raise exception 'Evidence links must start with https://';
  end if;
  if exists (select 1 from public.reports where reporter_id = v_me.id and target_id = v_target.id::text
             and reason = 'impersonation' and status = 'open') then
    raise exception 'You''ve already reported this account. The team will look at it soon.';
  end if;
  if (select count(*) from public.reports where reporter_id = v_me.id and reason = 'impersonation'
      and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You''ve sent a lot of impersonation reports today. Please try again tomorrow.';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason, details, status, evidence)
  values (v_me.id, 'profile', v_target.id::text, 'impersonation', left(nullif(trim(coalesce(p_details, '')), ''), 2000), 'open',
          jsonb_build_object('who', p_who, 'impersonated_name', left(trim(p_impersonated_name), 120),
                             'evidence_url', nullif(trim(coalesce(p_evidence_url, '')), ''),
                             'reporter_verified', v_me.is_verified,
                             'target_handle', v_target.handle, 'target_display_name', v_target.display_name))
  returning id into v_id;

  -- Hold the account for review when three different people report it, or
  -- when a verified account says "this is pretending to be me". Verified
  -- accounts are never held automatically.
  select count(distinct reporter_id) into v_reporters from public.reports
  where target_id = v_target.id::text and reason = 'impersonation' and status = 'open';
  if not v_target.is_verified and (v_reporters >= 3 or (v_me.is_verified and p_who in ('me', 'my_org'))) then
    perform set_config('woi.identity_bypass', 'on', true);
    update public.profiles set identity_status = 'under_review' where id = v_target.id;
  end if;

  insert into public.notifications (user_id, actor_id, type, message, link)
  select p.id, v_me.id, 'impersonation_report',
         format('@%s was reported for impersonating "%s".', v_target.handle, left(trim(p_impersonated_name), 80)), '/admin'
  from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned
  limit 25;
  return v_id;
end $$;

-- p_action: 'dismiss' (no impersonation), 'reset_identity' (rename to
-- user_xxxx and keep the account), or 'ban'.
create function public.resolve_impersonation(p_report_id uuid, p_action text, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rep    public.reports;
  v_target uuid;
  v_new    text;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  select * into v_rep from public.reports where id = p_report_id and reason = 'impersonation';
  if not found then raise exception 'unknown impersonation report'; end if;
  v_target := v_rep.target_id::uuid;
  perform set_config('woi.identity_bypass', 'on', true);

  if p_action = 'dismiss' then
    update public.reports set status = 'dismissed', reviewed_by = auth.uid(), reviewed_at = now(), review_notes = p_notes
    where id = v_rep.id;
    if not exists (select 1 from public.reports where target_id = v_rep.target_id and reason = 'impersonation' and status = 'open') then
      update public.profiles set identity_status = 'ok' where id = v_target;
    end if;
    return;
  end if;

  if p_action = 'reset_identity' then
    v_new := public.woi_fresh_handle(v_target);
    update public.profiles
    set display_name = public.woi_fallback_display_name(v_target), handle = v_new, handle_changed_at = now(),
        identity_status = 'ok'
    where id = v_target;
    insert into public.notifications (user_id, actor_id, type, message)
    values (v_target, null, 'identity',
            'Your name and handle were reset because the account was confirmed to be impersonating someone. Repeat impersonation leads to a ban.');
  elsif p_action = 'ban' then
    perform public.set_user_banned_status(v_target, true, coalesce(nullif(trim(p_notes), ''), 'Impersonation'));
    update public.profiles set identity_status = 'ok' where id = v_target;
  else
    raise exception 'unknown action %', p_action;
  end if;

  update public.reports set status = 'resolved', reviewed_by = auth.uid(), reviewed_at = now(),
         review_notes = coalesce(p_notes, p_action)
  where target_id = v_rep.target_id and reason = 'impersonation' and status = 'open';
end $$;

-- =============================================================================
-- 9. Managing the protected list
-- =============================================================================
create function public.add_protected_name(p_label text, p_category text, p_policy text default null, p_match text default null)
returns public.protected_names language plpgsql security definer set search_path = public as $$
declare v_row public.protected_names;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  insert into public.protected_names (label, category, policy, match)
  values (p_label, p_category,
          coalesce(p_policy, case when p_category in ('offensive', 'staff', 'system') then 'blocked'
                                  when p_category = 'first_name' then 'reserved' else 'claimable' end),
          coalesce(p_match, case when p_category in ('first_name', 'system', 'offensive') then 'exact' else 'variants' end))
  on conflict (key) do update set label = excluded.label, category = excluded.category,
                                  policy = excluded.policy, match = excluded.match
  returning * into v_row;
  return v_row;
end $$;

create function public.remove_protected_name(p_label text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  delete from public.protected_names where key = public.woi_name_key(p_label);
end $$;

-- =============================================================================
-- 10. Security rules and grants
-- =============================================================================
alter table public.protected_names enable row level security;
alter table public.handle_history enable row level security;
alter table public.identity_verifications enable row level security;

create policy protected_names_select_staff on public.protected_names for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
create policy handle_history_select_staff on public.handle_history for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
create policy identity_verifications_select on public.identity_verifications for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

-- Written only by the functions above.
revoke all on public.protected_names, public.handle_history, public.identity_verifications from anon, authenticated;
grant select on public.protected_names, public.handle_history, public.identity_verifications to authenticated;
grant all on public.protected_names, public.handle_history, public.identity_verifications to service_role;

revoke execute on function
  public.woi_name_base(text), public.woi_name_fold(text), public.woi_name_key(text), public.woi_name_light(text),
  public.woi_name_core(text, text), public.woi_name_variant_keys(text), public.woi_name_word_keys(text),
  public.woi_protected_names_key(), public.woi_identity_problem(text, uuid, text),
  public.woi_handle_format_problem(text), public.woi_handle_problem(text, uuid), public.woi_pick_handle(text, uuid),
  public.woi_fallback_display_name(uuid), public.woi_profiles_identity_guard(), public.woi_assign_handle(uuid, text),
  public.woi_fresh_handle(uuid),
  public.check_handle(text), public.change_handle(text), public.admin_set_handle(uuid, text),
  public.request_verification(text, text, jsonb, text, text, text), public.withdraw_verification(uuid),
  public.review_verification(uuid, boolean, text, text, boolean), public.revoke_verification(uuid, text),
  public.report_impersonation(uuid, text, text, text, text), public.resolve_impersonation(uuid, text, text),
  public.add_protected_name(text, text, text, text), public.remove_protected_name(text)
from public, anon, authenticated;

-- The profile guard runs as the signed-in user, so it needs these helpers.
grant execute on function
  public.check_handle(text),
  public.woi_name_base(text), public.woi_name_fold(text), public.woi_name_key(text), public.woi_name_light(text),
  public.woi_name_core(text, text), public.woi_name_variant_keys(text), public.woi_name_word_keys(text),
  public.woi_identity_problem(text, uuid, text), public.woi_handle_format_problem(text),
  public.woi_handle_problem(text, uuid), public.woi_pick_handle(text, uuid), public.woi_fallback_display_name(uuid)
  to anon, authenticated;
grant execute on function
  public.change_handle(text), public.admin_set_handle(uuid, text),
  public.request_verification(text, text, jsonb, text, text, text), public.withdraw_verification(uuid),
  public.review_verification(uuid, boolean, text, text, boolean), public.revoke_verification(uuid, text),
  public.report_impersonation(uuid, text, text, text, text), public.resolve_impersonation(uuid, text, text),
  public.add_protected_name(text, text, text, text), public.remove_protected_name(text)
  to authenticated;

notify pgrst, 'reload schema';
