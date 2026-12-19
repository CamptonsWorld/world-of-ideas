-- World of Ideas: trust and safety.
--
-- Builds on the report button and moderation queue (20261219150000) and the
-- identity rules (20261219140000). The policy it enforces is the community
-- rules page (src/safety/CommunityRules.jsx). In short: protect people, not
-- opinions. Machines never delete anything; they flag for a person, or hold a
-- few clear-cut cases out of view until a moderator decides.
--
--   1. Safety rules: patterns for threats, doxxing, scams, child safety,
--      harassment, hate and self-harm. Matching text is flagged for review;
--      the clearest cases are also held (hidden from everyone but the author
--      and staff); self-harm gets the author support resources, not a penalty.
--   2. Report escalation: one child-safety report, two threat/doxxing reports,
--      or five reports of anything from established accounts (older than three
--      days) hold the post until review, so throwaway accounts can't hide posts.
--   3. Graduated enforcement: warning, 24 hours without posting, 7 days, ban.
--      Strikes expire after 90 days; severe cases go straight to a ban.
--   4. Appeals, reviewed by a different moderator than the one who acted.
--   5. Reporters hear what happened; authors are told which rule and why.
--   6. A public monthly transparency report.
--   7. Direct messages, club posts and chats can now be reported too.

-- =============================================================================
-- 1. Categories
-- =============================================================================
create function public.woi_safety_severity(p_category text)
returns integer language sql immutable as $$
  select case p_category
    when 'child_safety' then 5
    when 'violence' then 4 when 'doxxing' then 4
    when 'self_harm' then 3 when 'harassment' then 3 when 'hate' then 3 when 'scam' then 3 when 'dangerous' then 3
    when 'sexual' then 2 when 'impersonation' then 2
    else 1
  end;
$$;

create function public.woi_safety_label(p_category text)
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
    else 'our community rules'
  end;
$$;

-- Report reasons are the words people pick in the app; map them to a category.
create function public.woi_report_category(p_reason text)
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
    when r like '%spam%' then 'spam'
    when r like '%graphic%' or r like '%gore%' then 'graphic'
    when r like '%voting%' then 'civic'
    when r like '%misinfo%' then 'misinformation'
    when r like '%copyright%' or r like '%stolen%' then 'copyright'
    else 'other'
  end
  from (select lower(coalesce(p_reason, '')) r) x;
$$;

-- =============================================================================
-- 2. Holds: hide a post from everyone but its author and staff
-- =============================================================================
-- Conversation surfaces only. Ideas, guides and clubs are long-form and go
-- through the feed's own functions, so they are flagged for review instead.

-- The browser can't unhide (or hide) a post by writing held_at itself.
create function public.woi_held_guard()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.held_at := old.held_at;
    new.held_reason := old.held_reason;
  end if;
  return new;
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    ('idea_comments', 'user_id'), ('discussions', 'author_id'), ('discussion_comments', 'user_id'),
    ('guide_comments', 'user_id'), ('group_posts', 'author_id'), ('group_chat_messages', 'user_id'),
    ('chat_messages', 'user_id'), ('messages', 'from_id')
  ) v(tbl, author) loop
    execute format('alter table public.%I add column held_at timestamptz, add column held_reason text', t.tbl);
    -- RESTRICTIVE: applies on top of every existing read rule.
    execute format(
      'create policy %I on public.%I as restrictive for select using (held_at is null or %I = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()))',
      t.tbl || '_hide_held', t.tbl, t.author);
    execute format('create index %I on public.%I (held_at) where held_at is not null', 'idx_' || t.tbl || '_held', t.tbl);
    -- Named so it runs before the safety scan, which may set a new hold.
    execute format('create trigger %I before update of held_at, held_reason on public.%I for each row execute function public.woi_held_guard()',
      'trg_' || t.tbl || '_held_guard', t.tbl);
  end loop;
end $$;

-- Which table, author column and text a reportable thing lives in.
create function public.woi_safety_target_table(p_type text)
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
    ('profile', 'profiles', 'id', false, 'profile')
  ) v(t, tbl, author_col, holdable, noun) where v.t = p_type;
$$;

-- Extend the moderation queue's view of a reported thing to the new types.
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
      select m.from_id, p.display_name, left(m.text, 300), to_jsonb(m)
      from messages m left join profiles p on p.id = m.from_id where m.id = v_uuid;
    when 'profile' then return query
      select p.id, p.display_name, coalesce(p.display_name, '') || coalesce(': ' || left(p.bio, 200), ''),
             jsonb_build_object('id', p.id, 'display_name', p.display_name, 'bio', p.bio, 'avatar_url', p.avatar_url)
      from profiles p where p.id = v_uuid;
    else return;
  end case;
end $$;
revoke execute on function public.woi_report_target(text, text) from public, anon, authenticated;

-- moderation_actions gains a category and more kinds of action.
alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check
  check (action in ('remove', 'dismiss', 'hold', 'release', 'strike', 'appeal_upheld', 'appeal_overturned'));
alter table public.moderation_actions add column if not exists category text;

-- Hold a post. Returns true if it was newly held. p_actor null means "the system".
create function public.woi_hold_target(p_type text, p_id text, p_reason text, p_category text, p_actor uuid default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  t record;
  v_uuid uuid;
  v_author uuid;
  v_n integer;
begin
  select * into t from public.woi_safety_target_table(p_type);
  if not found or not t.holdable then return false; end if;
  begin v_uuid := p_id::uuid; exception when others then return false; end;
  execute format('update public.%I set held_at = now(), held_reason = $1 where id = $2 and held_at is null returning %I', t.tbl, t.author_col)
    into v_author using left(p_reason, 200), v_uuid;
  get diagnostics v_n = row_count;
  if v_n = 0 then return false; end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
  values (p_actor, 'hold', p_type, p_id, v_author, p_reason, p_category);
  if v_author is not null then
    insert into public.notifications (user_id, actor_id, type, message)
    values (v_author, null, 'safety',
            format('Your %s is hidden while a moderator reviews it, because it may break the rule on %s. You''ll hear back once it''s checked.',
                   t.noun, public.woi_safety_label(p_category)));
  end if;
  return true;
end $$;

-- =============================================================================
-- 3. Safety rules and automatic flags
-- =============================================================================
-- action: flag     -> a moderator looks at it; nothing changes for anyone else
--         hold     -> also hidden until reviewed (only for clear-cut cases)
--         support  -> the author is sent support resources; a moderator may check in
create table public.safety_rules (
  id                uuid primary key default gen_random_uuid(),
  category          text not null,
  label             text not null,
  pattern           text not null check (length(pattern) <= 600),   -- POSIX regex, case-insensitive
  action            text not null default 'flag' check (action in ('flag', 'hold', 'support')),
  applies_to        text[],             -- null = every content type
  new_accounts_only boolean not null default false,  -- only for accounts under 24 hours old
  enabled           boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create function public.woi_safety_rules_check()
returns trigger language plpgsql as $$
begin
  begin
    perform '' ~* new.pattern;
  exception when others then
    raise exception 'That pattern isn''t a valid regular expression: %', sqlerrm;
  end;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_safety_rules_check before insert or update on public.safety_rules
for each row execute function public.woi_safety_rules_check();

create table public.content_flags (
  id          uuid primary key default gen_random_uuid(),
  target_type text not null,
  target_id   text not null,
  author_id   uuid references public.profiles(id) on delete cascade,
  rule_id     uuid references public.safety_rules(id) on delete set null,
  category    text not null,
  action      text not null,
  excerpt     text,
  status      text not null default 'open' check (status in ('open', 'cleared', 'actioned')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index content_flags_one_open on public.content_flags (target_type, target_id, rule_id) where status = 'open';
create index idx_content_flags_open on public.content_flags (status, created_at) where status = 'open';

-- Support message for someone who may be thinking about self-harm. At most
-- one a day per person.
create function public.woi_send_support(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  if exists (select 1 from public.notifications where user_id = p_user and type = 'safety_support'
             and created_at > now() - interval '24 hours') then
    return;
  end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_user, null, 'safety_support',
          'It sounds like things might be really hard right now. You''re not alone. In the US you can call or text 988 any time to talk to someone. Elsewhere, findahelpline.com lists free, confidential helplines. If you''re in immediate danger, call your local emergency number.',
          'https://findahelpline.com');
end $$;

-- Match text against the enabled rules, record flags, send support. Returns
-- the category to hold for, or null. Called by the scan trigger below.
create function public.woi_safety_match(p_type text, p_id text, p_author uuid, p_text text)
returns text language plpgsql security definer set search_path = public as $$
declare
  r          public.safety_rules;
  v_new      boolean;
  v_hold     text;
  v_hold_sev integer := 0;
  v_support  boolean := false;
begin
  -- Only scan people's own words. Staff edits, seeds and server jobs are skipped.
  if auth.uid() is null or p_author is distinct from auth.uid() then
    return null;
  end if;
  if length(trim(coalesce(p_text, ''))) < 3 then
    return null;
  end if;
  select coalesce(p.created_at > now() - interval '24 hours', false) into v_new from public.profiles p where p.id = p_author;
  v_new := coalesce(v_new, false);

  for r in
    select * from public.safety_rules
    where enabled and (applies_to is null or p_type = any(applies_to)) and (not new_accounts_only or v_new)
  loop
    if p_text ~* r.pattern then
      insert into public.content_flags (target_type, target_id, author_id, rule_id, category, action, excerpt)
      values (p_type, p_id, p_author, r.id, r.category, r.action, left(p_text, 300))
      on conflict do nothing;
      if r.action = 'hold' and public.woi_safety_severity(r.category) > v_hold_sev then
        v_hold := r.category;
        v_hold_sev := public.woi_safety_severity(r.category);
      elsif r.action = 'support' then
        v_support := true;
      end if;
    end if;
  end loop;

  if v_support then
    perform public.woi_send_support(p_author);
  end if;
  if v_hold = 'child_safety' then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'safety_urgent', 'Urgent: a post was held by the child-safety check. Please review it now.', '/admin'
    from public.profiles p where p.role = 'admin' and not p.is_banned limit 25;
  end if;
  return v_hold;
end $$;

-- BEFORE INSERT/UPDATE on content. Arguments: target type, author column,
-- holdable ('true'/'false'), then the text columns to read.
create function public.woi_safety_scan()
returns trigger language plpgsql set search_path = public as $$
declare
  v_row      jsonb := to_jsonb(new);
  v_old      jsonb;
  v_type     text := tg_argv[0];
  v_author   uuid := nullif(v_row->>tg_argv[1], '')::uuid;
  v_holdable boolean := tg_argv[2] = 'true';
  v_text     text := '';
  v_old_text text := '';
  v_until    timestamptz;
  v_hold     text;
begin
  -- Suspended accounts can't post. Covers the app's server functions too.
  if tg_op = 'INSERT' and v_author is not null and v_author = auth.uid() then
    select posting_suspended_until into v_until from public.profiles where id = v_author;
    if v_until is not null and v_until > now() then
      raise exception 'Your account can''t post until %. You can appeal from your safety page.', to_char(v_until at time zone 'UTC', 'Mon DD, HH24:MI "UTC"');
    end if;
  end if;

  if coalesce(v_row->>'is_seed', 'false') = 'true' then
    return new;
  end if;
  for i in 3 .. tg_nargs - 1 loop
    v_text := v_text || ' ' || coalesce(v_row->>tg_argv[i], '');
  end loop;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    for i in 3 .. tg_nargs - 1 loop
      v_old_text := v_old_text || ' ' || coalesce(v_old->>tg_argv[i], '');
    end loop;
    if v_old_text = v_text then
      return new;
    end if;
  end if;

  v_hold := public.woi_safety_match(v_type, v_row->>'id', v_author, v_text);
  if v_hold is not null and v_holdable and (to_jsonb(new)->>'held_at') is null then
    new := jsonb_populate_record(new, jsonb_build_object(
      'held_at', now(), 'held_reason', 'Automatic check: ' || public.woi_safety_label(v_hold)));
    if v_author is not null then
      perform public.woi_safety_hold_notice(v_type, v_author, v_hold);
    end if;
  end if;
  return new;
end $$;

-- Logged and told separately, because the row doesn't exist yet during INSERT.
create function public.woi_safety_hold_notice(p_type text, p_author uuid, p_category text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_author is distinct from auth.uid() then return; end if;
  insert into public.notifications (user_id, actor_id, type, message)
  values (p_author, null, 'safety',
          format('Your %s is hidden while a moderator reviews it, because it may break the rule on %s. If it doesn''t, it will be visible again soon.',
                 coalesce((select noun from public.woi_safety_target_table(p_type)), 'post'), public.woi_safety_label(p_category)));
end $$;

create trigger trg_ideas_safety_scan before insert or update of title, description, markdown_body on public.ideas
  for each row execute function public.woi_safety_scan('idea', 'author_id', 'false', 'title', 'description', 'markdown_body');
create trigger trg_idea_comments_safety_scan before insert or update of text on public.idea_comments
  for each row execute function public.woi_safety_scan('idea_comment', 'user_id', 'true', 'text');
create trigger trg_discussions_safety_scan before insert or update of title, body on public.discussions
  for each row execute function public.woi_safety_scan('discussion', 'author_id', 'true', 'title', 'body');
create trigger trg_discussion_comments_safety_scan before insert or update of content on public.discussion_comments
  for each row execute function public.woi_safety_scan('discussion_comment', 'user_id', 'true', 'content');
create trigger trg_guides_safety_scan before insert or update of title, snippet, content on public.guides
  for each row execute function public.woi_safety_scan('guide', 'author_id', 'false', 'title', 'snippet', 'content');
create trigger trg_guide_comments_safety_scan before insert or update of text on public.guide_comments
  for each row execute function public.woi_safety_scan('guide_comment', 'user_id', 'true', 'text');
create trigger trg_group_posts_safety_scan before insert or update of title, body on public.group_posts
  for each row execute function public.woi_safety_scan('group_post', 'author_id', 'true', 'title', 'body');
create trigger trg_group_chat_messages_safety_scan before insert or update of text on public.group_chat_messages
  for each row execute function public.woi_safety_scan('group_chat_message', 'user_id', 'true', 'text');
create trigger trg_chat_messages_safety_scan before insert or update of text on public.chat_messages
  for each row execute function public.woi_safety_scan('chat_message', 'user_id', 'true', 'text');
create trigger trg_messages_safety_scan before insert or update of text on public.messages
  for each row execute function public.woi_safety_scan('message', 'from_id', 'true', 'text');
create trigger trg_profiles_safety_scan before update of bio on public.profiles
  for each row execute function public.woi_safety_scan('profile', 'id', 'false', 'bio');

-- Starting rules. Deliberately narrow: they look for direct threats, ID
-- numbers and known scam lines, not for topics, so people can still discuss
-- violence, scams or abuse in order to fight them. Staff can edit them in the
-- app; supabase/tests/safety.test.mjs lists phrases each one must and must
-- not catch.
insert into public.safety_rules (category, label, pattern, action, applies_to, new_accounts_only) values
  -- threats and violence
  ('violence', 'Direct threat to kill or hurt someone',
   '\m(i|we|i''ll|we''ll|ima|imma|i''m\s+(gonna|going\s+to)|we''re\s+(gonna|going\s+to))(\s+(will|would|am\s+going\s+to|are\s+going\s+to|gonna|am\s+gonna|wanna|want\s+to))?\s+(kill|shoot|stab|murder|strangle|behead|rape|hurt|bomb)\s+(you|u|ya|y''all|your\s+(family|kids|children|wife|husband|mom|mother|dad|father))\M(?!\s+(an?|the|some|over|back|my|our|this|that|it)\M)',
   'hold', null, false),
  ('violence', '"I know where you live" intimidation',
   '\m(i|we)\s+know\s+where\s+(you|u|your\s+(kids|family|children))\s+(live|lives|sleep|sleeps|go\s+to\s+school)\M', 'hold', null, false),
  ('violence', '"You''re going to die" / "you''re dead meat"',
   '\m(you|u)(''re|\s+are|r)?\s+(going\s+to|gonna)\s+die\M|\m(you|u)(''re|\s+are)\s+dead\s+meat\M', 'flag', null, false),
  ('violence', 'Attack on a school, place of worship or crowd',
   '\m(shoot\s+up|bomb|blow\s+up|attack|massacre)\s+(the|a|this|that|every|our|your)\s+(school|church|mosque|synagogue|temple|mall|concert|rally|parade|hospital|campus)\M',
   'flag', null, false),
  -- harassment
  ('harassment', 'Telling someone to kill themselves',
   '\m(go|just|pls|please|you\s+should|u\s+should|why\s+don''t\s+you)\s+(kill\s+(yo)?urself|kys)\M|\mkys\M|\mgo\s+die\M|\mdrink\s+bleach\M|\mhope\s+(you|u)\s+(die|get\s+cancer)\M',
   'hold', null, false),
  ('harassment', '"Kill yourself" (needs a look, often an idiom)',
   '\mkill\s+(yo)?urself\M', 'flag', null, false),
  -- doxxing
  ('doxxing', 'US Social Security number',
   '\m[0-9]{3}-[0-9]{2}-[0-9]{4}\M', 'hold', null, false),
  ('doxxing', 'Payment card number',
   '\m[0-9]{4}[ -][0-9]{4}[ -][0-9]{4}[ -][0-9]{4}\M', 'hold', null, false),
  ('doxxing', 'Someone else''s home address',
   '\m(lives\s+at|(his|her|their|your|ur)\s+(home\s+)?address\s+is)\M[^.!?]{0,30}\m[0-9]{1,6}\s+([a-z0-9.''-]+\s+){1,3}(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|ct|court|way|pl|place|ter|terrace|cir|circle|hwy|highway|pkwy|parkway)\M',
   'hold', null, false),
  -- scams
  ('scam', 'Asking to be paid in gift cards',
   '\m(send|pay|buy|get)\s+(me|us)\s+(a\s+|some\s+|the\s+|\$?[0-9]+\s+(in\s+)?)?(gift\s*cards?|itunes\s+cards?|google\s+play\s+cards?|steam\s+cards?)\M',
   'hold', null, false),
  ('scam', 'Paying with gift cards',
   '\mpay\s+(with|in|by|via|using)\s+(a\s+)?(gift\s*cards?|itunes|google\s+play|steam\s+cards?)\M', 'flag', null, false),
  ('scam', 'Asking for a wallet seed phrase or private key',
   '\m(send|dm|give|tell|show|share\s+with|message)\s+(me|us)\s+(your|ur|the)\s+(wallet\s+)?((seed|recovery|secret|backup)\s+(phrase|words)|private\s+key)\M|\m(enter|type|paste|submit)\s+(your|ur)\s+(wallet\s+)?((seed|recovery|secret)\s+phrase|private\s+key)\M',
   'hold', null, false),
  ('scam', '"Double your money" offers',
   '\m(double|triple|10x|100x)\s+your\s+(money|crypto|bitcoin|btc|eth|investment|deposit)\M', 'flag', null, false),
  ('scam', 'Guaranteed returns',
   '\m(guaranteed|risk[- ]?free)\s+(returns?|profits?|income|roi)\M', 'flag', null, false),
  ('scam', 'Move to a private chat app',
   '\m(dm|message|text|contact|add|reach)\s+me\s+(on|via|at)\s+(telegram|whatsapp|signal|wechat|kik)\M', 'flag', null, false),
  ('scam', 'Crypto wallet address',
   '\m0x[0-9a-f]{40}\M|\mbc1[a-z0-9]{25,59}\M', 'flag', null, false),
  -- spam
  ('spam', 'Link shortener',
   '\m(bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|is\.gd|rb\.gy|shorturl\.at)/', 'flag', null, false),
  ('spam', 'Link from an account under a day old',
   'https?://', 'flag', array['idea_comment', 'discussion_comment', 'guide_comment', 'chat_message', 'group_chat_message', 'message'], true),
  -- child safety
  ('child_safety', 'Sexual content involving children',
   '\m(child|children|kid|kids|preteen|pre-teen|underage|minor|minors|toddler|[0-9]{1,2}\s*(yo|y/o|year[- ]old))\s+(porn|nudes?|naked\s+(pics|photos|videos?)|xxx)\M|\m(pthc|hussyfan|lolicon|shotacon|jailbait)\M|\mcp\s+(trade|trading|links?|for\s+sale)\M',
   'hold', null, false),
  ('child_safety', 'Asking someone to keep a secret from their parents',
   '\m(don''t|dont|do\s+not|never)\s+tell\s+(your|ur)\s+(parents|mom|mum|dad|mother|father)\M',
   'flag', array['message', 'chat_message', 'group_chat_message'], false),
  ('sexual', 'Asking for nude photos',
   '\msend\s+(me\s+)?(your\s+|some\s+)?(nudes|noods|naked\s+(pics|photos))\M', 'flag', null, false),
  -- hate
  ('hate', 'Slur',
   '\m(n[i1!]gg(er|a|az)s?|f[a@]gg?[o0]ts?|k[i1]kes?|sp[i1]cs?|wetbacks?|tr[a@]nn(y|ies)|r[a@]gheads?|towelheads?)\M', 'flag', null, false),
  -- dangerous instructions
  ('dangerous', 'How to make a weapon, explosive or drug',
   '\mhow\s+to\s+(make|build|cook|synthesi[sz]e)\s+(a\s+)?(pipe\s+bomb|bomb|explosives?|ied|napalm|nerve\s+agent|sarin|ricin|ghost\s+gun|meth)\M', 'flag', null, false),
  -- self-harm: support, never a penalty
  ('self_harm', 'Someone may be thinking about suicide or self-harm',
   '\mi\s+(want|wanna|am\s+going|''m\s+going|plan|need)\s+to\s+(kill\s+myself|end\s+my\s+life|end\s+it\s+all)\M|\mi\s+(want|wanna)\s+to\s+die\M(?!\s+(on|laughing|of))|\mi(''m|\s+am)\s+(suicidal|going\s+to\s+kill\s+myself)\M|\mi(''m|\s+am|\s+keep|\s+have\s+been|''ve\s+been)\s+(cutting|hurting|harming)\s+myself\M|\mi\s+(have|see|got)\s+no\s+reason\s+to\s+(live|go\s+on)\M|\mi(''d|\s+would)?\s+be\s+better\s+off\s+dead\M|\m(everyone|everybody)\s+would\s+be\s+better\s+off\s+without\s+me\M',
   'support', null, false),
  -- voting (narrow)
  ('civic', 'Wrong voting date or method',
   '\m(vote|voting)\s+(by\s+text|by\s+phone|online\s+at)\M|\m(republicans?|democrats?)\s+vote\s+on\s+(wednesday|thursday)\M', 'flag', null, false);

-- =============================================================================
-- 4. Report escalation
-- =============================================================================
create function public.woi_reports_safety()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cat        text := public.woi_report_category(new.reason);
  t            record;
  v_author     uuid;
  v_threat     integer;
  v_all        integer;
  v_held       boolean := false;
begin
  if new.reason = 'impersonation' then
    return null;
  end if;
  select * into t from public.woi_safety_target_table(new.target_type);
  if not found or new.target_type = 'profile' then
    return null;
  end if;
  select author_id into v_author from public.woi_report_target(new.target_type, new.target_id);

  if v_cat = 'self_harm' then
    perform public.woi_send_support(v_author);
    return null;
  end if;

  if v_cat = 'child_safety' then
    v_held := public.woi_hold_target(new.target_type, new.target_id, 'Reported for child safety', 'child_safety');
    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'safety_urgent',
           format('Urgent: a %s was reported for child safety%s. Please review it now.', t.noun, case when v_held then ' and has been hidden' else '' end),
           '/admin'
    from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned limit 25;
    return null;
  end if;

  -- Only established, unbanned accounts count toward a hold.
  select count(distinct r.reporter_id) filter (where public.woi_report_category(r.reason) in ('violence', 'doxxing')),
         count(distinct r.reporter_id)
    into v_threat, v_all
  from public.reports r join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and r.reason is distinct from 'impersonation'
    and p.created_at < now() - interval '3 days' and not p.is_banned;

  if v_threat >= 2 then
    perform public.woi_hold_target(new.target_type, new.target_id, 'Reported as a threat or doxxing', v_cat);
  elsif v_all >= 5 then
    perform public.woi_hold_target(new.target_type, new.target_id, 'Reported by several people', v_cat);
  end if;
  return null;
end $$;

-- Only the person a direct message was sent to can report it.
create function public.woi_reports_check_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.target_type = 'message' and not exists (
    select 1 from public.messages m where m.id::text = new.target_id and m.to_id = new.reporter_id
  ) then
    raise exception 'You can only report messages sent to you.';
  end if;
  return new;
end $$;

create trigger trg_reports_check_message before insert on public.reports
  for each row execute function public.woi_reports_check_message();
create trigger trg_reports_safety after insert on public.reports
  for each row execute function public.woi_reports_safety();

-- =============================================================================
-- 5. Strikes and suspensions
-- =============================================================================
alter table public.profiles add column posting_suspended_until timestamptz;

-- The browser can't lift its own suspension.
create function public.woi_profiles_safety_guard()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.posting_suspended_until := old.posting_suspended_until;
  end if;
  return new;
end $$;
create trigger trg_profiles_zz_safety_guard before update on public.profiles
  for each row execute function public.woi_profiles_safety_guard();

-- Insert rules use this; suspended accounts now count as unable to post.
create or replace function public.woi_can_post()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and (p.is_banned or coalesce(p.posting_suspended_until > now(), false))
  );
$$;

create table public.user_strikes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  category      text not null,
  severe        boolean not null default false,
  reason        text,
  target_type   text,
  target_id     text,
  snapshot      jsonb,
  outcome       text not null check (outcome in ('warning', 'suspended_24h', 'suspended_7d', 'banned')),
  issued_by     uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '90 days',
  revoked_at    timestamptz,
  revoked_by    uuid references public.profiles(id) on delete set null,
  revoke_reason text
);
create index idx_user_strikes_user on public.user_strikes (user_id, created_at desc);

create function public.woi_outcome_text(p_outcome text)
returns text language sql immutable as $$
  select case p_outcome
    when 'warning' then 'This is a warning; nothing else changes.'
    when 'suspended_24h' then 'You can''t post for 24 hours.'
    when 'suspended_7d' then 'You can''t post for 7 days.'
    when 'banned' then 'Your account has been banned.'
  end;
$$;

-- Give someone a strike and apply the next step on the ladder.
create function public.issue_strike(
  p_user_id uuid, p_category text, p_reason text default null, p_severe boolean default false,
  p_target_type text default null, p_target_id text default null
)
returns public.user_strikes language plpgsql security definer set search_path = public as $$
declare
  v_me      uuid := auth.uid();
  v_active  integer;
  v_outcome text;
  v_row     public.user_strikes;
  v_snap    jsonb;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(v_me) then
    raise exception 'forbidden: staff only';
  end if;
  if p_user_id = v_me then raise exception 'you can''t give yourself a strike'; end if;
  if public.woi_is_admin_or_moderator(p_user_id) and auth.role() <> 'service_role' and not public.woi_is_admin(v_me) then
    raise exception 'forbidden: only an admin can give staff a strike';
  end if;

  select count(*) into v_active from public.user_strikes
  where user_id = p_user_id and revoked_at is null and expires_at > now();
  v_outcome := case
    when p_severe then 'banned'
    when v_active = 0 then 'warning'
    when v_active = 1 then 'suspended_24h'
    when v_active = 2 then 'suspended_7d'
    else 'banned'
  end;
  if p_target_type is not null then
    select snapshot into v_snap from public.woi_report_target(p_target_type, p_target_id);
  end if;

  insert into public.user_strikes (user_id, category, severe, reason, target_type, target_id, snapshot, outcome, issued_by)
  values (p_user_id, coalesce(p_category, 'other'), coalesce(p_severe, false), p_reason, p_target_type, p_target_id, v_snap, v_outcome, v_me)
  returning * into v_row;

  if v_outcome = 'suspended_24h' then
    update public.profiles set posting_suspended_until = greatest(coalesce(posting_suspended_until, now()), now() + interval '24 hours') where id = p_user_id;
  elsif v_outcome = 'suspended_7d' then
    update public.profiles set posting_suspended_until = greatest(coalesce(posting_suspended_until, now()), now() + interval '7 days') where id = p_user_id;
  elsif v_outcome = 'banned' then
    update public.profiles
    set is_banned = true, status = 'banned', banned_at = now(),
        ban_reason = 'Broke the rule on ' || public.woi_safety_label(p_category)
    where id = p_user_id;
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
  values (v_me, 'strike', coalesce(p_target_type, 'profile'), coalesce(p_target_id, p_user_id::text), p_user_id,
          v_outcome || coalesce(': ' || p_reason, ''), p_category);
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_user_id, null, 'safety_strike',
          format('You received a strike for breaking the rule on %s%s. %s Strikes expire after 90 days. If you think this is wrong, you can appeal it.',
                 public.woi_safety_label(p_category), coalesce(' (' || nullif(trim(p_reason), '') || ')', ''), public.woi_outcome_text(v_outcome)),
          '/safety');
  return v_row;
end $$;

-- =============================================================================
-- 6. One staff action for a reported or flagged thing
-- =============================================================================
-- p_action: remove (delete it) or release (leave it up, unhide it, close reports and flags)
-- p_strike: none, strike, or severe (straight to a ban)
create function public.moderate_content(
  p_target_type text, p_target_id text, p_action text,
  p_category text default null, p_strike text default 'none', p_notes text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me        uuid := auth.uid();
  t           record;
  v_target    record;
  v_uuid      uuid;
  v_cat       text;
  v_reporters uuid[];
  v_pr10      boolean := p_target_type in ('idea', 'idea_comment', 'discussion', 'discussion_comment', 'guide', 'guide_comment', 'group', 'profile');
  v_strike    public.user_strikes;
begin
  if not public.woi_is_admin_or_moderator(v_me) then
    raise exception 'forbidden: moderators only';
  end if;
  if p_action not in ('remove', 'release') then raise exception 'unknown action %', p_action; end if;
  if coalesce(p_strike, 'none') not in ('none', 'strike', 'severe') then raise exception 'unknown strike level %', p_strike; end if;
  select * into t from public.woi_safety_target_table(p_target_type);
  if not found then raise exception 'unknown content type %', p_target_type; end if;
  select * into v_target from public.woi_report_target(p_target_type, p_target_id);
  if v_target.author_id is not null and v_target.author_id = v_me then
    raise exception 'staff can''t moderate their own posts';
  end if;

  -- The most serious category anyone raised, unless staff picked one.
  select coalesce(p_category, (
    select c from (
      select public.woi_report_category(reason) c from public.reports
      where target_type = p_target_type and target_id = p_target_id and status = 'open' and reason is distinct from 'impersonation'
      union all
      select category from public.content_flags where target_type = p_target_type and target_id = p_target_id and status = 'open'
    ) x order by public.woi_safety_severity(c) desc limit 1), 'other') into v_cat;

  select array_agg(distinct reporter_id) into v_reporters from public.reports
  where target_type = p_target_type and target_id = p_target_id and status = 'open'
    and reason is distinct from 'impersonation' and reporter_id is not null;

  if p_action = 'remove' then
    if p_target_type = 'profile' then
      raise exception 'profiles are not removed here: give a strike or ban the account instead';
    end if;
    if v_pr10 then
      perform public.moderate_target(p_target_type, p_target_id, 'remove', p_notes);
    else
      v_uuid := p_target_id::uuid;
      execute format('delete from public.%I where id = $1', t.tbl) using v_uuid;
      update public.reports set status = 'resolved', reviewed_by = v_me, reviewed_at = now(), review_notes = coalesce(p_notes, 'Content removed')
      where target_type = p_target_type and target_id = p_target_id and status = 'open';
      insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, snapshot, notes)
      values (v_me, 'remove', p_target_type, p_target_id, v_target.author_id, coalesce(v_target.snapshot, '{}'::jsonb), p_notes);
    end if;
    update public.moderation_actions set category = v_cat
    where id = (select id from public.moderation_actions where actor_id = v_me and action = 'remove'
                and target_type = p_target_type and target_id = p_target_id order by created_at desc limit 1);
  else
    if t.holdable then
      execute format('update public.%I set held_at = null, held_reason = null where id = $1 and held_at is not null', t.tbl)
        using p_target_id::uuid;
    end if;
    if v_pr10 then
      perform public.moderate_target(p_target_type, p_target_id, 'dismiss', p_notes);
    else
      update public.reports set status = 'dismissed', reviewed_by = v_me, reviewed_at = now(), review_notes = coalesce(p_notes, 'Dismissed')
      where target_type = p_target_type and target_id = p_target_id and status = 'open';
    end if;
    insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
    values (v_me, 'release', p_target_type, p_target_id, v_target.author_id, p_notes, v_cat);
  end if;

  update public.content_flags
  set status = case when p_action = 'remove' then 'actioned' else 'cleared' end, reviewed_by = v_me, reviewed_at = now()
  where target_type = p_target_type and target_id = p_target_id and status = 'open';

  -- Tell the people who reported it what happened.
  insert into public.notifications (user_id, actor_id, type, message)
  select r, null, 'report_update',
         case when p_action = 'remove'
              then format('Thanks for your report. We removed the %s you reported for breaking the rule on %s.', t.noun, public.woi_safety_label(v_cat))
              else format('Thanks for your report. A moderator reviewed the %s and decided it doesn''t break our rules.', t.noun) end
  from unnest(coalesce(v_reporters, '{}')) r
  limit 50;

  if coalesce(p_strike, 'none') <> 'none' and v_target.author_id is not null then
    v_strike := public.issue_strike(v_target.author_id, v_cat, p_notes, p_strike = 'severe', p_target_type, p_target_id);
  elsif v_target.author_id is not null and p_action = 'remove' then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_target.author_id, null, 'safety',
            format('Your %s was removed because it broke the rule on %s%s.', t.noun, public.woi_safety_label(v_cat),
                   coalesce(' (' || nullif(trim(p_notes), '') || ')', '')), '/rules');
  elsif v_target.author_id is not null and p_action = 'release' and t.holdable then
    insert into public.notifications (user_id, actor_id, type, message)
    select v_target.author_id, null, 'safety', format('A moderator checked your %s. It''s visible again.', t.noun)
    where exists (select 1 from public.moderation_actions where action = 'hold' and target_type = p_target_type and target_id = p_target_id);
  end if;

  return jsonb_build_object('category', v_cat, 'reporters_told', coalesce(array_length(v_reporters, 1), 0),
                            'strike', case when v_strike.id is null then null else v_strike.outcome end);
end $$;

-- The safety queue: every reported or flagged thing, most serious first.
create function public.safety_queue(p_limit integer default 100)
returns table (
  target_type text, target_id text, severity integer, categories text[],
  report_count integer, reasons text[], details text[], flag_rules text[],
  held boolean, held_reason text, first_at timestamptz, last_at timestamptz,
  author_id uuid, author_name text, author_handle text, author_banned boolean, author_active_strikes integer,
  preview text, still_exists boolean, idea_id text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: moderators only';
  end if;
  return query
  with items as (
    select r.target_type tt, r.target_id ti, public.woi_report_category(r.reason) cat, r.reason, r.details, null::text rule_label,
           r.created_at ts, 1 is_report
    from public.reports r
    where r.status = 'open' and r.reason is distinct from 'impersonation'
      and r.target_type in (select t from unnest(array['idea', 'idea_comment', 'discussion', 'discussion_comment', 'guide', 'guide_comment',
                                                         'group', 'group_post', 'group_chat_message', 'chat_message', 'message', 'profile']) t)
    union all
    select f.target_type, f.target_id, f.category, null, f.excerpt, coalesce(s.label, f.category), f.created_at, 0
    from public.content_flags f left join public.safety_rules s on s.id = f.rule_id
    where f.status = 'open'
  ), grouped as (
    select tt, ti, max(public.woi_safety_severity(cat)) sev, array_agg(distinct cat) cats,
           sum(is_report)::int n_reports,
           array_agg(distinct reason) filter (where reason is not null) reasons,
           (array_agg(details order by ts desc) filter (where coalesce(details, '') <> '' and is_report = 1))[1:5] dets,
           array_agg(distinct rule_label) filter (where rule_label is not null) rules,
           min(ts) first_at, max(ts) last_at
    from items group by tt, ti
  )
  select g.tt, g.ti, g.sev, g.cats, g.n_reports, coalesce(g.reasons, '{}'), coalesce(g.dets, '{}'), coalesce(g.rules, '{}'),
         coalesce((tg.snapshot->>'held_at') is not null, false), tg.snapshot->>'held_reason',
         g.first_at, g.last_at,
         tg.author_id, tg.author_name, p.handle, coalesce(p.is_banned, false),
         (select count(*)::int from public.user_strikes s where s.user_id = tg.author_id and s.revoked_at is null and s.expires_at > now()),
         tg.preview, tg.snapshot is not null,
         case g.tt when 'idea' then g.ti when 'idea_comment' then tg.snapshot->>'idea_id' end
  from grouped g
  left join lateral public.woi_report_target(g.tt, g.ti) tg on true
  left join public.profiles p on p.id = tg.author_id
  order by g.sev desc, (tg.snapshot->>'held_at') is not null desc, g.n_reports desc, g.last_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- =============================================================================
-- 7. Appeals
-- =============================================================================
create table public.appeals (
  id             uuid primary key default gen_random_uuid(),
  strike_id      uuid not null unique references public.user_strikes(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  message        text not null check (length(message) between 1 and 2000),
  status         text not null default 'pending' check (status in ('pending', 'upheld', 'overturned')),
  reviewer_id    uuid references public.profiles(id) on delete set null,
  decided_at     timestamptz,
  decision_notes text,
  created_at     timestamptz not null default now()
);
create index idx_appeals_pending on public.appeals (created_at) where status = 'pending';

create function public.file_appeal(p_strike_id uuid, p_message text)
returns public.appeals language plpgsql security definer set search_path = public as $$
declare
  v_strike public.user_strikes;
  v_row    public.appeals;
begin
  select * into v_strike from public.user_strikes where id = p_strike_id;
  if not found or v_strike.user_id is distinct from auth.uid() then raise exception 'unknown strike'; end if;
  if v_strike.revoked_at is not null then raise exception 'This strike was already lifted.'; end if;
  if v_strike.created_at < now() - interval '30 days' then raise exception 'Strikes can be appealed for 30 days.'; end if;
  if exists (select 1 from public.appeals where strike_id = p_strike_id) then
    raise exception 'You''ve already appealed this strike.';
  end if;
  if length(trim(coalesce(p_message, ''))) < 10 then
    raise exception 'Tell us in a sentence or two why this was a mistake.';
  end if;

  insert into public.appeals (strike_id, user_id, message) values (p_strike_id, v_strike.user_id, left(trim(p_message), 2000))
  returning * into v_row;
  insert into public.notifications (user_id, actor_id, type, message, link)
  select p.id, null, 'appeal', 'A strike was appealed and needs a second moderator.', '/admin'
  from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned and p.id is distinct from v_strike.issued_by
  limit 25;
  return v_row;
end $$;

-- A different moderator from the one who gave the strike decides.
create function public.decide_appeal(p_appeal_id uuid, p_overturn boolean, p_notes text default null)
returns public.appeals language plpgsql security definer set search_path = public as $$
declare
  v_me     uuid := auth.uid();
  v_appeal public.appeals;
  v_strike public.user_strikes;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(v_me) then
    raise exception 'forbidden: staff only';
  end if;
  select * into v_appeal from public.appeals where id = p_appeal_id for update;
  if not found then raise exception 'unknown appeal'; end if;
  if v_appeal.status <> 'pending' then raise exception 'this appeal was already decided'; end if;
  select * into v_strike from public.user_strikes where id = v_appeal.strike_id;
  if auth.role() <> 'service_role' and v_strike.issued_by = v_me then
    raise exception 'A different moderator has to review this appeal.';
  end if;

  if p_overturn then
    update public.user_strikes set revoked_at = now(), revoked_by = v_me, revoke_reason = coalesce(p_notes, 'Appeal granted')
    where id = v_strike.id;
    if v_strike.outcome in ('suspended_24h', 'suspended_7d') then
      update public.profiles set posting_suspended_until = null where id = v_strike.user_id;
    elsif v_strike.outcome = 'banned' then
      update public.profiles set is_banned = false, status = 'active', ban_reason = null, banned_at = null
      where id = v_strike.user_id;
    end if;
  end if;

  update public.appeals
  set status = case when p_overturn then 'overturned' else 'upheld' end,
      reviewer_id = v_me, decided_at = now(), decision_notes = p_notes
  where id = v_appeal.id returning * into v_appeal;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
  values (v_me, case when p_overturn then 'appeal_overturned' else 'appeal_upheld' end,
          coalesce(v_strike.target_type, 'profile'), coalesce(v_strike.target_id, v_strike.user_id::text), v_strike.user_id, p_notes, v_strike.category);
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_strike.user_id, null, 'appeal',
          case when p_overturn
               then 'Your appeal was granted. The strike was removed' ||
                    case when v_strike.outcome = 'warning' then '.' else ' and its penalty lifted.' end ||
                    case when v_strike.target_type is not null and v_strike.target_type not in ('profile') then ' We can''t bring back removed posts automatically, so you''re welcome to post it again.' else '' end
               else 'A second moderator reviewed your appeal and the strike stands' || coalesce(': ' || nullif(trim(p_notes), ''), '.') end,
          '/safety');
  return v_appeal;
end $$;

-- =============================================================================
-- 8. Transparency
-- =============================================================================
-- Public monthly totals. Counts only, never content or names.
create function public.transparency_report(p_months integer default 6)
returns table (month date, category text, reports integer, auto_flags integer, removals integer,
               strikes integer, bans integer, appeals integer, overturned integer)
language sql stable security definer set search_path = public as $$
  with since as (select date_trunc('month', now()) - make_interval(months => least(greatest(coalesce(p_months, 6), 1), 24) - 1) d),
  ev as (
    select date_trunc('month', created_at)::date m, public.woi_report_category(reason) c, 1 rep, 0 fl, 0 rem, 0 st, 0 ban, 0 ap, 0 ov
      from public.reports where created_at >= (select d from since) and reason is not null
        and target_type not in ('feedback', 'ban_review', 'role_request')
    union all select date_trunc('month', created_at)::date, category, 0, 1, 0, 0, 0, 0, 0
      from public.content_flags where created_at >= (select d from since)
    union all select date_trunc('month', created_at)::date, coalesce(category, 'other'), 0, 0, 1, 0, 0, 0, 0
      from public.moderation_actions where action = 'remove' and created_at >= (select d from since)
    union all select date_trunc('month', created_at)::date, category, 0, 0, 0, 1, (outcome = 'banned')::int, 0, 0
      from public.user_strikes where created_at >= (select d from since)
    union all select date_trunc('month', a.created_at)::date, s.category, 0, 0, 0, 0, 0, 1, (a.status = 'overturned')::int
      from public.appeals a join public.user_strikes s on s.id = a.strike_id where a.created_at >= (select d from since)
  )
  select m, c, sum(rep)::int, sum(fl)::int, sum(rem)::int, sum(st)::int, sum(ban)::int, sum(ap)::int, sum(ov)::int
  from ev group by m, c order by m desc, c;
$$;

-- =============================================================================
-- 9. Managing rules
-- =============================================================================
create function public.save_safety_rule(
  p_id uuid, p_category text, p_label text, p_pattern text, p_action text,
  p_applies_to text[] default null, p_new_accounts_only boolean default false, p_enabled boolean default true
)
returns public.safety_rules language plpgsql security definer set search_path = public as $$
declare v_row public.safety_rules;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  if p_id is null then
    insert into public.safety_rules (category, label, pattern, action, applies_to, new_accounts_only, enabled)
    values (p_category, p_label, p_pattern, p_action, p_applies_to, coalesce(p_new_accounts_only, false), coalesce(p_enabled, true))
    returning * into v_row;
  else
    update public.safety_rules
    set category = p_category, label = p_label, pattern = p_pattern, action = p_action, applies_to = p_applies_to,
        new_accounts_only = coalesce(p_new_accounts_only, false), enabled = coalesce(p_enabled, true)
    where id = p_id returning * into v_row;
  end if;
  return v_row;
end $$;

create function public.test_safety_text(p_text text)
returns table (category text, label text, action text)
language sql stable security definer set search_path = public as $$
  select s.category, s.label, s.action from public.safety_rules s
  where public.woi_is_admin_or_moderator(auth.uid()) and s.enabled and p_text ~* s.pattern;
$$;

-- =============================================================================
-- 10. Security rules and grants
-- =============================================================================
alter table public.safety_rules enable row level security;
alter table public.content_flags enable row level security;
alter table public.user_strikes enable row level security;
alter table public.appeals enable row level security;

create policy safety_rules_staff on public.safety_rules for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
create policy content_flags_staff on public.content_flags for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
create policy user_strikes_select on public.user_strikes for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
create policy appeals_select on public.appeals for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

revoke all on public.safety_rules, public.content_flags, public.user_strikes, public.appeals from anon, authenticated;
grant select on public.safety_rules, public.content_flags, public.user_strikes, public.appeals to authenticated;
grant all on public.safety_rules, public.content_flags, public.user_strikes, public.appeals to service_role;

revoke execute on function
  public.woi_safety_severity(text), public.woi_safety_label(text), public.woi_report_category(text),
  public.woi_safety_target_table(text), public.woi_hold_target(text, text, text, text, uuid),
  public.woi_safety_rules_check(), public.woi_send_support(uuid), public.woi_safety_match(text, text, uuid, text),
  public.woi_safety_scan(), public.woi_safety_hold_notice(text, uuid, text), public.woi_held_guard(),
  public.woi_reports_safety(), public.woi_reports_check_message(), public.woi_profiles_safety_guard(),
  public.woi_outcome_text(text), public.issue_strike(uuid, text, text, boolean, text, text),
  public.moderate_content(text, text, text, text, text, text), public.safety_queue(integer),
  public.file_appeal(uuid, text), public.decide_appeal(uuid, boolean, text), public.transparency_report(integer),
  public.save_safety_rule(uuid, text, text, text, text, text[], boolean, boolean), public.test_safety_text(text)
from public, anon, authenticated;

-- The scan trigger runs as the person posting, so it needs these.
grant execute on function
  public.woi_safety_match(text, text, uuid, text), public.woi_safety_hold_notice(text, uuid, text),
  public.woi_safety_label(text), public.woi_safety_severity(text), public.woi_safety_target_table(text),
  public.woi_report_category(text), public.woi_can_post()
  to anon, authenticated;
grant execute on function public.transparency_report(integer) to anon, authenticated;
grant execute on function
  public.issue_strike(uuid, text, text, boolean, text, text), public.moderate_content(text, text, text, text, text, text),
  public.safety_queue(integer), public.file_appeal(uuid, text), public.decide_appeal(uuid, boolean, text),
  public.save_safety_rule(uuid, text, text, text, text, text[], boolean, boolean), public.test_safety_text(text)
  to authenticated;

notify pgrst, 'reload schema';
