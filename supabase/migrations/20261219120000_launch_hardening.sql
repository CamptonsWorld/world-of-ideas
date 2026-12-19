-- =============================================================================
-- World of Ideas: launch hardening
--
-- The first migration's posting limits (can_create_idea, can_create_comment)
-- only ran when the app called them first. Anyone holding the public anon key
-- could skip them and insert straight into the tables. This file moves the
-- limits into the tables themselves, so they hold however a row arrives.
--
--   1. Per-user rate limits, enforced by insert triggers
--   2. Length caps on user-written text
--   3. Upload size and type limits on the storage buckets
--
-- Staff (admin, moderator) and server-side writes (service role, seed scripts,
-- anything with no signed-in user) are exempt.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Rate limits
-- -----------------------------------------------------------------------------

-- The single place the numbers live. Change a row here to tune a limit; no
-- code change needed. bucket groups tables that share one allowance (all
-- comment tables share 'comment', so 30 comments a day means 30 in total).
create table public.rate_limits (
  bucket       text not null,
  window_secs  integer not null check (window_secs > 0),
  max_count    integer not null check (max_count > 0),
  primary key (bucket, window_secs)
);
alter table public.rate_limits enable row level security;
create policy rate_limits_read on public.rate_limits for select using (true);
revoke insert, update, delete on public.rate_limits from anon, authenticated;

insert into public.rate_limits (bucket, window_secs, max_count) values
  -- posting
  ('idea',          60,     2), ('idea',          86400,   5),
  ('discussion',    60,     2), ('discussion',    86400,  10),
  ('guide',         60,     2), ('guide',         86400,   5),
  ('comment',       60,     6), ('comment',       86400,  30),
  ('wiki',          60,     5), ('wiki',          86400,  40),
  ('group_post',    60,     3), ('group_post',    86400,  30),
  ('ama',           60,     3), ('ama',           86400,  20),
  ('red_team',      60,     2), ('red_team',      86400,  10),
  ('application',   60,     3), ('application',   86400,  20),
  ('resource',      60,     5), ('resource',      86400,  40),
  -- chat and messages
  ('chat',          60,    20), ('chat',          86400, 1000),
  ('dm',            60,    10), ('dm',            86400,  200),
  -- reactions and social
  ('vote',          60,    60), ('vote',          86400, 2000),
  ('follow',        60,    20), ('follow',        86400,  300),
  ('save',          60,    30), ('save',          86400,  500),
  ('report',        60,     5), ('report',        86400,   30),
  ('category_req',  86400,  5),
  ('group',         86400,  3),
  ('action_event',  60,   120), ('action_event',  86400, 5000);

-- Counts this user's rows in every table of the bucket inside the window.
-- Written out per bucket rather than with dynamic SQL so the planner can use
-- the (user, created_at) indexes below.
create function public.woi_rate_used(p_bucket text, p_user uuid, p_since timestamptz)
returns integer language plpgsql stable security definer set search_path = public as $$
declare n integer := 0;
begin
  case p_bucket
    when 'idea'       then select count(*) into n from ideas where author_id = p_user and created_at > p_since;
    when 'discussion' then select count(*) into n from discussions where author_id = p_user and created_at > p_since;
    when 'guide'      then select count(*) into n from guides where author_id = p_user and created_at > p_since;
    when 'comment'    then
      select (select count(*) from idea_comments       where user_id = p_user and created_at > p_since)
           + (select count(*) from discussion_comments where user_id = p_user and created_at > p_since)
           + (select count(*) from guide_comments      where user_id = p_user and created_at > p_since)
      into n;
    when 'wiki'       then select count(*) into n from idea_wiki_entries where user_id = p_user and created_at > p_since;
    when 'group_post' then select count(*) into n from group_posts where author_id = p_user and created_at > p_since;
    when 'ama'        then select count(*) into n from ama_questions where asker_id = p_user and created_at > p_since;
    when 'red_team'   then select count(*) into n from red_team_analyses where user_id = p_user and created_at > p_since;
    when 'application' then select count(*) into n from applications where applicant_id = p_user and created_at > p_since;
    when 'resource'   then select count(*) into n from resources where pledged_by = p_user and created_at > p_since;
    when 'chat'       then
      select (select count(*) from chat_messages       where user_id = p_user and created_at > p_since)
           + (select count(*) from group_chat_messages where user_id = p_user and created_at > p_since)
      into n;
    when 'dm'         then select count(*) into n from messages where from_id = p_user and created_at > p_since;
    when 'vote'       then
      select (select count(*) from idea_votes               where user_id = p_user and created_at > p_since)
           + (select count(*) from idea_comment_votes       where user_id = p_user and created_at > p_since)
           + (select count(*) from discussion_votes         where user_id = p_user and created_at > p_since)
           + (select count(*) from discussion_comment_votes where user_id = p_user and created_at > p_since)
           + (select count(*) from guide_votes              where user_id = p_user and created_at > p_since)
           + (select count(*) from feasibility_votes        where user_id = p_user and created_at > p_since)
      into n;
    when 'follow'     then select count(*) into n from follows where follower_id = p_user and created_at > p_since;
    when 'save'       then select count(*) into n from saved_ideas where user_id = p_user and created_at > p_since;
    when 'report'     then select count(*) into n from reports where reporter_id = p_user and created_at > p_since;
    when 'category_req' then select count(*) into n from category_requests where requester_id = p_user and created_at > p_since;
    when 'group'      then select count(*) into n from groups where leader_id = p_user and created_at > p_since;
    when 'action_event' then select count(*) into n from user_action_events where user_id = p_user and created_at > p_since;
    else n := 0;
  end case;
  return coalesce(n, 0);
end $$;

-- Raises if p_user is over any window of p_bucket. Takes a per-user, per-bucket
-- lock first so ten requests fired at the same instant are counted one after
-- another instead of all seeing the same "4 of 5 used".
create function public.woi_check_rate(p_bucket text, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_used integer;
begin
  if p_user is null or auth.uid() is null or auth.role() = 'service_role' then
    return;  -- server-side write or seed script
  end if;
  if public.woi_is_admin_or_moderator(p_user) then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('woi_rate:' || p_bucket), hashtext(p_user::text));
  for r in select window_secs, max_count from public.rate_limits where bucket = p_bucket order by window_secs loop
    v_used := public.woi_rate_used(p_bucket, p_user, now() - make_interval(secs => r.window_secs));
    if v_used >= r.max_count then
      raise exception using
        errcode = 'P0429',
        message = format('rate limit: you can add up to %s %s per %s. Please try again later.', r.max_count,
                         case p_bucket
                              when 'idea' then 'ideas' when 'discussion' then 'discussions' when 'guide' then 'guides'
                              when 'comment' then 'comments' when 'wiki' then 'wiki entries' when 'group_post' then 'club posts'
                              when 'ama' then 'questions' when 'red_team' then 'red-team reviews' when 'application' then 'applications'
                              when 'resource' then 'pledges' when 'chat' then 'chat messages' when 'dm' then 'messages'
                              when 'vote' then 'votes' when 'follow' then 'follows' when 'save' then 'saves'
                              when 'report' then 'reports' when 'category_req' then 'category requests' when 'group' then 'clubs'
                              else 'actions' end,
                         case when r.window_secs = 60 then 'minute'
                              when r.window_secs = 3600 then 'hour'
                              when r.window_secs = 86400 then 'day'
                              else r.window_secs || ' seconds' end),
        hint = 'Slow down and try again later.';
    end if;
  end loop;
end $$;

-- Trigger body: TG_ARGV[0] is the bucket, TG_ARGV[1] the column holding the
-- acting user's id.
create function public.woi_rate_limit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  v_user := (to_jsonb(new) ->> tg_argv[1])::uuid;
  perform public.woi_check_rate(tg_argv[0], coalesce(v_user, auth.uid()));
  return new;
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    ('ideas',                    'idea',         'author_id'),
    ('discussions',              'discussion',   'author_id'),
    ('guides',                   'guide',        'author_id'),
    ('idea_comments',            'comment',      'user_id'),
    ('discussion_comments',      'comment',      'user_id'),
    ('guide_comments',           'comment',      'user_id'),
    ('idea_wiki_entries',        'wiki',         'user_id'),
    ('group_posts',              'group_post',   'author_id'),
    ('ama_questions',            'ama',          'asker_id'),
    ('red_team_analyses',        'red_team',     'user_id'),
    ('applications',             'application',  'applicant_id'),
    ('resources',                'resource',     'pledged_by'),
    ('chat_messages',            'chat',         'user_id'),
    ('group_chat_messages',      'chat',         'user_id'),
    ('messages',                 'dm',           'from_id'),
    ('idea_votes',               'vote',         'user_id'),
    ('idea_comment_votes',       'vote',         'user_id'),
    ('discussion_votes',         'vote',         'user_id'),
    ('discussion_comment_votes', 'vote',         'user_id'),
    ('guide_votes',              'vote',         'user_id'),
    ('feasibility_votes',        'vote',         'user_id'),
    ('follows',                  'follow',       'follower_id'),
    ('saved_ideas',              'save',         'user_id'),
    ('reports',                  'report',       'reporter_id'),
    ('category_requests',        'category_req', 'requester_id'),
    ('groups',                   'group',        'leader_id'),
    ('user_action_events',       'action_event', 'user_id')
  ) as v(tbl, bucket, col) loop
    execute format('create trigger trg_%s_rate_limit before insert on public.%I
                    for each row execute function public.woi_rate_limit_trigger(%L, %L)',
                   t.tbl, t.tbl, t.bucket, t.col);
    execute format('create index if not exists idx_%s_rate on public.%I (%I, created_at desc)',
                   t.tbl, t.tbl, t.col);
  end loop;
end $$;

-- The old advisory functions now read the same table, so the app's "N left
-- today" hints match what the database enforces.
create or replace function public.can_create_idea(p_user_id uuid)
returns table (allowed boolean, remaining integer, limit_count integer, used_count integer)
language plpgsql security definer set search_path = public as $$
declare v_limit integer; v_used integer;
begin
  perform public.woi_assert_actor(p_user_id);
  select max_count into v_limit from public.rate_limits where bucket = 'idea' and window_secs = 86400;
  if public.woi_is_admin_or_moderator(p_user_id) then
    return query select true, 9999, v_limit, 0; return;
  end if;
  v_used := public.woi_rate_used('idea', p_user_id, now() - interval '24 hours');
  return query select (v_used < v_limit), greatest(v_limit - v_used, 0), v_limit, v_used;
end $$;

create or replace function public.can_create_comment(p_user_id uuid)
returns table (allowed boolean, remaining integer, limit_count integer, used_count integer)
language plpgsql security definer set search_path = public as $$
declare v_limit integer; v_used integer;
begin
  perform public.woi_assert_actor(p_user_id);
  select max_count into v_limit from public.rate_limits where bucket = 'comment' and window_secs = 86400;
  if public.woi_is_admin_or_moderator(p_user_id) then
    return query select true, 9999, v_limit, 0; return;
  end if;
  v_used := public.woi_rate_used('comment', p_user_id, now() - interval '24 hours');
  return query select (v_used < v_limit), greatest(v_limit - v_used, 0), v_limit, v_used;
end $$;

revoke execute on function public.woi_rate_used(text, uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.woi_check_rate(text, uuid) from public, anon, authenticated;
revoke execute on function public.woi_rate_limit_trigger() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Length caps
--
-- NOT VALID: existing rows (the demo seed) are left alone; every new or
-- edited row is checked. Image/url fields allow up to 2 MB because the wiki
-- can still store small pasted images inline as data: URLs.
-- -----------------------------------------------------------------------------
do $$
declare c record;
begin
  for c in select * from (values
    ('profiles',            'display_name',  60),
    ('profiles',            'username',      60),
    ('profiles',            'bio',         2000),
    ('profiles',            'job',          120),
    ('profiles',            'location',     120),
    ('profiles',            'avatar_url',  2048),
    ('ideas',               'title',        200),
    ('ideas',               'description', 5000),
    ('ideas',               'markdown_body', 100000),
    ('ideas',               'author_name',   60),
    ('ideas',               'city',         120),
    ('ideas',               'title_image', 2000000),
    ('ideas',               'thumbnail_url', 2000000),
    ('idea_comments',       'text',        5000),
    ('discussion_comments', 'content',     5000),
    ('guide_comments',      'text',        5000),
    ('discussions',         'title',        300),
    ('discussions',         'body',       20000),
    ('guides',              'title',        200),
    ('guides',              'snippet',     1000),
    ('guides',              'content',   100000),
    ('idea_wiki_entries',   'title',        200),
    ('idea_wiki_entries',   'content',    20000),
    ('idea_wiki_entries',   'url',      2000000),
    ('chat_messages',       'text',        2000),
    ('group_chat_messages', 'text',        2000),
    ('messages',            'text',        5000),
    ('group_posts',         'title',        200),
    ('group_posts',         'body',       20000),
    ('ama_questions',       'question',    2000),
    ('ama_questions',       'answer',     10000),
    ('reports',             'reason',       200),
    ('reports',             'details',     5000)
  ) as v(tbl, col, max_len) loop
    execute format('alter table public.%I add constraint %I check (char_length(%I) <= %s) not valid',
                   c.tbl, c.tbl || '_' || c.col || '_len', c.col, c.max_len);
  end loop;
end $$;

-- People-supplied links must be web links or inline images: a javascript:
-- URL here would run in a visitor's browser when clicked.
alter table public.idea_wiki_entries add constraint idea_wiki_entries_url_scheme
  check (url is null or url = '' or url ~* '^(https?://|data:image/)') not valid;

-- Big JSON blobs the submission form writes.
alter table public.ideas add constraint ideas_idea_data_size
  check (pg_column_size(idea_data) <= 500000) not valid;
alter table public.ideas add constraint ideas_tags_count
  check (cardinality(tags) <= 20) not valid;

-- -----------------------------------------------------------------------------
-- 3. Storage: images only, 5 MB each
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    raise notice 'storage schema not found; skipping bucket limits';
    return;
  end if;
  update storage.buckets
     set file_size_limit = 5 * 1024 * 1024,
         allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']
   where id in ('avatars', 'idea-images');

end $$;

notify pgrst, 'reload schema';
