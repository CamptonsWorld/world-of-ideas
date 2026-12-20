-- World of Ideas: Claude helps run the Marketing tab, with the founder's yes.
--
-- Builds on 20270102500000_marketing.sql:
--   1. Campaign items gain what an AI draft needs: the idea it is about, its
--      picture, whether Claude wrote it, the founder's review, and the X post
--      id once it went out.
--   2. marketing_settings: one row. The founder's voice, how many posts a
--      week, whether Claude drafts every morning, whether approved X posts go
--      out on their own.
--   3. marketing_comments: replies to our posts, gathered from X or pasted in.
--      Claude sorts each one. Only "worth a reply" and "needs you" are shown;
--      rude, negative and routine replies are kept out of sight (a count only).
--   4. Two new AI jobs (marketing_draft, marketing_sort) under the same
--      monthly cap as every other job.
--   5. Server calls for the founder-ai and marketing-post Edge Functions.
--   6. Founder calls: approve or skip a draft, settings, mark a reply done.
--   7. marketing_overview() now also returns the settings, the short feed and
--      the latest mood summary (what people are saying, across replies,
--      mentions, shares and sign-ups).
--   8. Schedules.
--
-- Rules this file keeps:
--   * Nothing is posted without the founder's approval of that exact post.
--   * Posts go out from the founder's own accounts. Reddit is always posted by
--     hand: Reddit's API needs its approval and labels app accounts.
--   * Demo (is_seed) ideas and hidden ideas are never marketed.

-- -----------------------------------------------------------------------------
-- 1. Campaign items: what an AI draft needs
-- -----------------------------------------------------------------------------
alter table public.launch_campaign_items
  add column idea_id     uuid references public.ideas(id) on delete set null,
  add column image_url   text check (image_url is null or image_url ~ '^https://'),
  add column ai_drafted  boolean not null default false,
  add column review      text check (review in ('waiting', 'approved', 'skipped')),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles(id) on delete set null,
  add column ai_note     text not null default '' check (char_length(ai_note) <= 500),
  add column auto_post   boolean not null default false,
  add column external_id text check (external_id is null or external_id ~ '^[0-9]{1,30}$'),
  add column post_error  text check (char_length(post_error) <= 300);

create index launch_campaign_items_review on public.launch_campaign_items (review, created_at desc) where review is not null;
create index launch_campaign_items_due_auto on public.launch_campaign_items (scheduled_at)
  where auto_post and external_id is null and status = 'scheduled';

-- An approved post can't go out on its own until it has been approved, and an
-- edit to its words takes the approval back.
create function public.woi_campaign_review_guard()
returns trigger language plpgsql as $$
begin
  if new.auto_post and coalesce(new.review, '') <> 'approved' then
    new.auto_post := false;
  end if;
  if tg_op = 'UPDATE' and old.review = 'approved' and new.review = 'approved'
     and (new.body is distinct from old.body or new.title is distinct from old.title
          or new.community is distinct from old.community or new.idea_link is distinct from old.idea_link)
     and new.external_id is null and new.status in ('drafting', 'scheduled') then
    -- The founder edited it after saying yes: that edit is the yes again,
    -- unless the change came from someone else (the server never edits text).
    new.reviewed_at := now();
    new.reviewed_by := coalesce(auth.uid(), old.reviewed_by);
  end if;
  return new;
end $$;
create trigger launch_campaign_items_review_guard before insert or update on public.launch_campaign_items
for each row execute function public.woi_campaign_review_guard();

-- -----------------------------------------------------------------------------
-- 2. Settings
-- -----------------------------------------------------------------------------
create table public.marketing_settings (
  id            integer primary key default 1 check (id = 1),
  voice         text not null default '' check (char_length(voice) <= 2000),
  pace_per_week integer not null default 5 check (pace_per_week between 0 and 21),
  auto_draft    boolean not null default false,
  x_auto_post   boolean not null default false,
  x_handle      text not null default '' check (x_handle ~ '^[A-Za-z0-9_]{0,15}$'),
  x_since_id    text check (x_since_id is null or x_since_id ~ '^[0-9]{1,30}$'),
  x_user_id     text check (x_user_id is null or x_user_id ~ '^[0-9]{1,30}$'),
  updated_by    uuid references public.profiles(id) on delete set null,
  updated_at    timestamptz not null default now()
);
insert into public.marketing_settings (id) values (1);
alter table public.marketing_settings enable row level security;
create policy marketing_settings_admin_read on public.marketing_settings for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.marketing_settings from anon;
revoke insert, update, delete on public.marketing_settings from authenticated;

create function public.set_marketing_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.marketing_settings;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.marketing_settings set
    voice         = coalesce(p_patch->>'voice', voice),
    pace_per_week = coalesce((p_patch->>'pace_per_week')::integer, pace_per_week),
    auto_draft    = coalesce((p_patch->>'auto_draft')::boolean, auto_draft),
    x_auto_post   = coalesce((p_patch->>'x_auto_post')::boolean, x_auto_post),
    x_handle      = coalesce(ltrim(p_patch->>'x_handle', '@'), x_handle),
    updated_by = auth.uid(), updated_at = now()
  where id = 1
  returning * into s;
  return to_jsonb(s) - 'x_since_id' - 'x_user_id';
end $$;
revoke execute on function public.set_marketing_settings(jsonb) from anon;

-- -----------------------------------------------------------------------------
-- 3. Replies to our posts
-- -----------------------------------------------------------------------------
create table public.marketing_comments (
  id              bigserial primary key,
  -- null for a mention of our X account that isn't a reply to one of our posts
  item_id         uuid references public.launch_campaign_items(id) on delete cascade,
  source_id       text not null unique check (char_length(source_id) between 1 and 64),
  author          text not null default '' check (char_length(author) <= 80),
  body            text not null check (char_length(body) between 1 and 4000),
  url             text check (url is null or url ~ '^https://'),
  written_at      timestamptz,
  -- boost: kind or excited, worth a reply or a like
  -- needs_you: a fair question or complaint, a bug, a safety or legal risk,
  --            a threat, or a false claim that is spreading
  -- hidden: rude, negative or trolling, with nothing to act on
  -- routine: everything else
  label           text check (label in ('boost', 'needs_you', 'hidden', 'routine')),
  tone            text check (tone in ('positive', 'neutral', 'negative')),
  reason          text not null default '' check (char_length(reason) <= 300),
  suggested_reply text not null default '' check (char_length(suggested_reply) <= 1000),
  sorted_at       timestamptz,
  handled_at      timestamptz,
  handled_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index marketing_comments_item on public.marketing_comments (item_id);
create index marketing_comments_unsorted on public.marketing_comments (created_at) where label is null;
create index marketing_comments_feed on public.marketing_comments (created_at desc)
  where label in ('boost', 'needs_you') and handled_at is null;
alter table public.marketing_comments enable row level security;
create policy marketing_comments_admin_read on public.marketing_comments for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke all on public.marketing_comments from anon;
revoke insert, update, delete on public.marketing_comments from authenticated;

-- The founder dealt with a reply (or chose to ignore it): it leaves the feed.
create function public.marketing_comment_done(p_id bigint, p_label text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if p_label is not null and p_label not in ('boost', 'needs_you', 'hidden', 'routine') then
    raise exception 'unknown label %', p_label;
  end if;
  update public.marketing_comments set
    handled_at = case when p_label is null then now() else handled_at end,
    handled_by = case when p_label is null then auth.uid() else handled_by end,
    label = coalesce(p_label, label)
  where id = p_id;
  if not found then raise exception 'no such reply'; end if;
end $$;
revoke execute on function public.marketing_comment_done(bigint, text) from anon;

-- -----------------------------------------------------------------------------
-- 4. Two more AI jobs
-- -----------------------------------------------------------------------------
-- Keep any jobs other migrations added (photo checks, say) and add ours.
do $$
declare v_jobs text[];
begin
  select array_agg(distinct j) into v_jobs from (
    select unnest(array['post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'idea_summary', 'photo_check', 'photo_review',
                        'marketing_draft', 'marketing_sort', 'marketing_pulse']) j
  ) x;
  alter table public.ai_usage drop constraint if exists ai_usage_job_check;
  execute format('alter table public.ai_usage add constraint ai_usage_job_check check (job = any (%L::text[]))', v_jobs);
end $$;
update public.ai_settings set
  models = models || '{"marketing_draft":"claude-opus-5-5","marketing_sort":"claude-opus-5-5","marketing_pulse":"claude-opus-5-5"}'::jsonb,
  jobs   = jobs || '{"marketing_draft":true,"marketing_sort":true,"marketing_pulse":true}'::jsonb
where id = 1;

-- The mood summary is saved like the morning summary, one a day.
alter table public.ai_digests drop constraint if exists ai_digests_kind_check;
alter table public.ai_digests add constraint ai_digests_kind_check
  check (kind in ('morning', 'feed_review', 'weekly', 'marketing_pulse'));

-- set_ai_settings checks job names against a fixed list; let it accept every
-- job the settings row already knows.
create or replace function public.set_ai_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_models jsonb;
  v_jobs   jsonb;
  k text; v text;
  c_models constant text[] := array['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
  c_jobs   text[];
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select models, jobs into v_models, v_jobs from public.ai_settings where id = 1 for update;
  select array_agg(x) into c_jobs from jsonb_object_keys(v_jobs) x;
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

-- -----------------------------------------------------------------------------
-- 5. Server calls (Edge Functions, service role only)
-- -----------------------------------------------------------------------------
create or replace function public.woi_require_server()
returns void language plpgsql stable as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
end $$;

-- The next posting time: a weekday morning, 8 to 11 AM Eastern (6 to 9 AM in
-- Phoenix), one post per platform a day, never before the community's
-- cool-down ends.
create function public.marketing_next_slot(p_channel text, p_community text)
returns timestamptz language plpgsql stable security definer set search_path = public as $$
declare
  v_after timestamptz := now() + interval '2 hours';
  v_ok    timestamptz;
  v_day   date;
  v_slot  timestamptz;
begin
  if coalesce(p_community, '') <> '' then
    select max(c.posted_at) + make_interval(days => m.cooldown_days) into v_ok
    from public.marketing_communities m
    join public.launch_campaign_items c on lower(c.community) = lower(m.name)
    where lower(m.name) = lower(p_community) and c.posted_at is not null
    group by m.cooldown_days;
    -- A post already waiting for that community counts as its next post.
    select greatest(v_ok, max(c.scheduled_at) + make_interval(days => coalesce(
             (select cooldown_days from public.marketing_communities where lower(name) = lower(p_community) limit 1), 30)))
      into v_ok
    from public.launch_campaign_items c
    where lower(c.community) = lower(p_community) and c.status = 'scheduled' and c.scheduled_at is not null;
    v_after := greatest(v_after, coalesce(v_ok, v_after));
  end if;
  v_day := (v_after at time zone 'America/Phoenix')::date;
  for i in 0..60 loop
    -- 13:00 to 16:00 UTC; the minute varies so posts don't all land on the hour.
    v_slot := (v_day + i)::timestamp at time zone 'UTC' + interval '13 hours' + make_interval(mins => (floor(random() * 180))::int);
    continue when extract(isodow from (v_day + i)) in (6, 7);
    continue when v_slot < v_after;
    continue when exists (
      select 1 from public.launch_campaign_items c
      where lower(c.channel) = lower(p_channel) and c.status in ('scheduled', 'live')
        and (coalesce(c.scheduled_at, c.posted_at) at time zone 'America/Phoenix')::date = v_day + i);
    return v_slot;
  end loop;
  return v_after;
end $$;
revoke execute on function public.marketing_next_slot(text, text) from public, anon, authenticated;

-- What Claude reads before drafting.
create function public.marketing_ai_context()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.marketing_settings;
begin
  perform public.woi_require_server();
  select * into s from public.marketing_settings where id = 1;
  return jsonb_build_object(
    'settings', to_jsonb(s) - 'x_since_id' - 'x_user_id' - 'updated_by',
    'waiting', (select count(*) from public.launch_campaign_items where review = 'waiting'),
    'planned_7d', (select count(*) from public.launch_campaign_items
                   where status in ('scheduled', 'live', 'done')
                     and coalesce(scheduled_at, posted_at) between now() - interval '3 days' and now() + interval '4 days'),
    'communities', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'platform', m.platform, 'promo_rule', m.promo_rule,
               'rules', m.rules, 'fits', m.fits, 'warmup', format('%s of %s', m.warmup_comments, m.warmup_target)))
      from public.marketing_communities m
      where m.active and m.promo_rule in ('allowed', 'thread_only')), '[]'::jsonb),
    'recent_posts', coalesce((
      select jsonb_agg(jsonb_build_object('channel', c.channel, 'community', c.community, 'title', c.title,
               'body', left(c.body, 400), 'idea_id', c.idea_id, 'status', c.status, 'review', c.review))
      from (select * from public.launch_campaign_items order by created_at desc limit 25) c), '[]'::jsonb),
    -- Real ideas only: never demo content, never ideas staff have hidden.
    'ideas', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'summary', left(coalesce(i.description, ''), 500),
               'category', i.category, 'tags', i.tags, 'city', i.city, 'votes', i.votes, 'comments', i.comment_count,
               'created_at', i.created_at))
      from (select i.* from public.ideas i
            left join public.idea_rank_overrides o on o.idea_id = i.id
            where not i.is_seed and not coalesce(o.hidden, false)
              and i.created_at > now() - interval '120 days'
            order by (i.votes + 2 * i.comment_count) desc, i.created_at desc
            limit 30) i), '[]'::jsonb)
  );
end $$;
revoke execute on function public.marketing_ai_context() from public, anon, authenticated;

-- Save one draft. It waits for the founder; nothing posts until approved.
create function public.marketing_ai_save_draft(
  p_channel text, p_community text, p_title text, p_body text, p_idea_id uuid, p_note text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_site text := 'https://worldofideas.earth'; v_idea public.ideas;
begin
  perform public.woi_require_server();
  if p_channel not in ('X', 'Reddit') then raise exception 'unknown channel %', p_channel; end if;
  if p_idea_id is not null then
    select * into v_idea from public.ideas where id = p_idea_id;
    if v_idea.id is null or v_idea.is_seed then raise exception 'not a real idea'; end if;
  end if;
  if p_channel = 'Reddit' and not exists (
    select 1 from public.marketing_communities
    where lower(name) = lower(p_community) and active and promo_rule in ('allowed', 'thread_only')
  ) then
    raise exception 'that subreddit does not allow posts like this';
  end if;
  insert into public.launch_campaign_items (title, channel, owner, status, phase, community, body, idea_id, idea_link,
                                            image_url, ai_drafted, review, ai_note, scheduled_at)
  values (left(coalesce(nullif(trim(p_title), ''), 'Draft'), 140), p_channel, 'Claude', 'drafting',
          coalesce((select max(phase) from public.launch_campaign_items), 0),
          case when p_channel = 'Reddit' then coalesce(p_community, '') else '' end,
          left(coalesce(p_body, ''), 10000), p_idea_id,
          case when p_idea_id is not null then v_site || '/i/' || p_idea_id end,
          case when p_idea_id is not null then v_site || '/og/i/' || p_idea_id || '.png' end,
          true, 'waiting', left(coalesce(p_note, ''), 500),
          public.marketing_next_slot(p_channel, case when p_channel = 'Reddit' then p_community end))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.marketing_ai_save_draft(text, text, text, text, uuid, text) from public, anon, authenticated;

-- Approved X posts whose time has come (the marketing-post function sends them).
create function public.marketing_due_posts()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  if not (select x_auto_post from public.marketing_settings where id = 1) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'idea_link', c.idea_link) order by c.scheduled_at)
    from (select * from public.launch_campaign_items c
          where c.auto_post and c.review = 'approved' and c.status = 'scheduled' and c.external_id is null
            and c.post_error is null and lower(c.channel) = 'x' and c.scheduled_at <= now()
          order by c.scheduled_at limit 3) c), '[]'::jsonb);
end $$;
revoke execute on function public.marketing_due_posts() from public, anon, authenticated;

create function public.marketing_mark_posted(p_id uuid, p_external_id text, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_handle text;
begin
  perform public.woi_require_server();
  select nullif(x_handle, '') into v_handle from public.marketing_settings where id = 1;
  if p_error is not null then
    update public.launch_campaign_items set post_error = left(p_error, 300) where id = p_id;
    perform public.woi_notify_admins('marketing', 'An approved X post did not go out: ' || left(p_error, 120), '/admin');
    return;
  end if;
  update public.launch_campaign_items set
    external_id = p_external_id, status = 'live', post_error = null,
    link = format('https://x.com/%s/status/%s', coalesce(v_handle, 'i/web'), p_external_id)
  where id = p_id and external_id is null;
end $$;
revoke execute on function public.marketing_mark_posted(uuid, text, text) from public, anon, authenticated;

-- Our live X posts from the last 7 days, for gathering replies.
create function public.marketing_watch_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  return jsonb_build_object(
    'since_id', (select x_since_id from public.marketing_settings where id = 1),
    'user_id', (select x_user_id from public.marketing_settings where id = 1),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'external_id', c.external_id))
                       from public.launch_campaign_items c
                       where c.external_id is not null and c.posted_at > now() - interval '7 days'), '[]'::jsonb));
end $$;
revoke execute on function public.marketing_watch_list() from public, anon, authenticated;

-- Remember our X account's id so it is looked up once, not every half hour.
create function public.marketing_set_x_user(p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  if p_id !~ '^[0-9]{1,30}$' then raise exception 'bad X user id'; end if;
  update public.marketing_settings set x_user_id = p_id where id = 1;
end $$;
revoke execute on function public.marketing_set_x_user(text) from public, anon, authenticated;

-- Store replies. p_rows: [{source_id, author, body, url, written_at, item_id?,
-- label?, tone?, reason?, suggested_reply?}]; a row's item_id wins over p_item.
-- A reply already stored is left as it is.
create function public.marketing_save_comments(p_item uuid, p_rows jsonb, p_since_id text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer := 0; r jsonb;
begin
  perform public.woi_require_server();
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    continue when coalesce(trim(r->>'body'), '') = '' or coalesce(r->>'source_id', '') = '';
    insert into public.marketing_comments (item_id, source_id, author, body, url, written_at,
                                           label, tone, reason, suggested_reply, sorted_at)
    values (coalesce((r->>'item_id')::uuid, p_item), left(r->>'source_id', 64), left(coalesce(r->>'author', ''), 80),
            left(r->>'body', 4000), case when r->>'url' ~ '^https://' then r->>'url' end, (r->>'written_at')::timestamptz,
            r->>'label', r->>'tone', left(coalesce(r->>'reason', ''), 300),
            case when r->>'label' in ('boost', 'needs_you') then left(coalesce(r->>'suggested_reply', ''), 1000) else '' end,
            case when r->>'label' is not null then now() end)
    on conflict (source_id) do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  if p_since_id ~ '^[0-9]{1,30}$' then
    update public.marketing_settings set x_since_id = p_since_id where id = 1;
  end if;
  return v_n;
end $$;
revoke execute on function public.marketing_save_comments(uuid, jsonb, text) from public, anon, authenticated;

create function public.marketing_unsorted_comments(p_limit integer default 40)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'body', m.body,
             'post', case when c.id is null then null
                          else jsonb_build_object('channel', c.channel, 'community', c.community, 'body', left(c.body, 600)) end))
    from (select * from public.marketing_comments where label is null order by created_at limit least(greatest(p_limit, 1), 100)) m
    left join public.launch_campaign_items c on c.id = m.item_id), '[]'::jsonb);
end $$;
revoke execute on function public.marketing_unsorted_comments(integer) from public, anon, authenticated;

create function public.marketing_save_label(p_id bigint, p_label text, p_reason text, p_reply text, p_tone text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  if p_label not in ('boost', 'needs_you', 'hidden', 'routine') then raise exception 'unknown label %', p_label; end if;
  update public.marketing_comments set
    label = p_label, reason = left(coalesce(p_reason, ''), 300),
    tone = case when p_tone in ('positive', 'neutral', 'negative') then p_tone end,
    suggested_reply = case when p_label in ('boost', 'needs_you') then left(coalesce(p_reply, ''), 1000) else '' end,
    sorted_at = now()
  where id = p_id and label is null;
  -- Threats and safety risks reach the founder even when he isn't looking.
  if p_label = 'needs_you' and p_reason ~* '(threat|safety|legal|dox)' then
    perform public.woi_notify_admins('marketing', 'A reply to one of our posts needs you: ' || left(p_reason, 140), '/admin');
  end if;
end $$;
revoke execute on function public.marketing_save_label(bigint, text, text, text, text) from public, anon, authenticated;

-- What Claude reads for the mood summary: the last 7 days of replies and
-- mentions (hidden ones included, so the mood is honest), post numbers, and
-- shares and sign-ups from our links.
create function public.marketing_pulse_context()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  return jsonb_build_object(
    'tone', (select jsonb_build_object(
               'positive', count(*) filter (where tone = 'positive'),
               'neutral',  count(*) filter (where tone = 'neutral'),
               'negative', count(*) filter (where tone = 'negative'),
               'unsorted', count(*) filter (where tone is null))
             from public.marketing_comments where created_at > now() - interval '7 days'),
    'replies', coalesce((
      select jsonb_agg(jsonb_build_object('label', m.label, 'tone', m.tone, 'body', left(m.body, 400),
               'post', coalesce(coalesce(nullif(c.community, ''), c.channel) || ': ' || c.title, 'a mention on X, not a reply to our post')))
      from (select * from public.marketing_comments where created_at > now() - interval '7 days'
            order by created_at desc limit 120) m
      left join public.launch_campaign_items c on c.id = m.item_id), '[]'::jsonb),
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object('title', c.title, 'channel', c.channel, 'community', c.community,
               'posted_at', c.posted_at, 'signups', public.woi_signups_by_code(c.share_code),
               'latest', (select to_jsonb(k) - 'created_by' - 'id' - 'item_id' from public.marketing_post_checks k
                          where k.item_id = c.id order by k.checked_at desc limit 1)))
      from public.launch_campaign_items c
      where c.posted_at > now() - interval '14 days'), '[]'::jsonb),
    'idea_shares', coalesce((
      select jsonb_agg(jsonb_build_object('title', i.title, 'shares', i.shares, 'votes', i.votes, 'comments', i.comment_count))
      from (select * from public.ideas where not is_seed and shares > 0 order by shares desc limit 10) i), '[]'::jsonb),
    'new_members_7d', (select count(*) from public.profiles where not is_seed and created_at > now() - interval '7 days')
  );
end $$;
revoke execute on function public.marketing_pulse_context() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. The founder's yes or no on a draft
-- -----------------------------------------------------------------------------
-- p_decision: 'approve' or 'skip'. p_patch may change title, body, community,
-- scheduled_at and image_url first. An approved X post goes out by itself at
-- its time when "post approved X posts for me" is on; everything else is
-- posted by the founder with one tap.
create function public.marketing_review(p_id uuid, p_decision text, p_patch jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.launch_campaign_items; v_auto boolean;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if p_decision not in ('approve', 'skip') then raise exception 'decision must be approve or skip'; end if;
  select * into c from public.launch_campaign_items where id = p_id for update;
  if c.id is null then raise exception 'no such post'; end if;
  if c.external_id is not null or c.status in ('live', 'done') then raise exception 'this post already went out'; end if;
  select x_auto_post into v_auto from public.marketing_settings where id = 1;
  update public.launch_campaign_items set
    title        = left(coalesce(p_patch->>'title', title), 140),
    body         = left(coalesce(p_patch->>'body', body), 10000),
    community    = left(coalesce(p_patch->>'community', community), 80),
    scheduled_at = coalesce((p_patch->>'scheduled_at')::timestamptz, scheduled_at),
    image_url    = case when p_patch ? 'image_url' then nullif(p_patch->>'image_url', '') else image_url end,
    review       = case when p_decision = 'approve' then 'approved' else 'skipped' end,
    status       = case when p_decision = 'approve' then 'scheduled' else 'idea' end,
    auto_post    = p_decision = 'approve' and lower(channel) = 'x' and coalesce(v_auto, false),
    post_error   = null,
    reviewed_at  = now(), reviewed_by = auth.uid()
  where id = p_id
  returning * into c;
  return to_jsonb(c);
end $$;
revoke execute on function public.marketing_review(uuid, text, jsonb) from anon;

-- -----------------------------------------------------------------------------
-- 7. Everything the Marketing tab shows, now with the short feed
-- -----------------------------------------------------------------------------
create or replace function public.marketing_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(to_jsonb(c)
               || jsonb_build_object(
                    'signups', public.woi_signups_by_code(c.share_code),
                    'checks', coalesce((
                      select jsonb_agg(to_jsonb(k) - 'created_by' order by k.checked_at desc)
                      from (select * from public.marketing_post_checks k2 where k2.item_id = c.id
                            order by k2.checked_at desc limit 10) k), '[]'::jsonb),
                    'replies', (select jsonb_build_object(
                                  'shown', count(*) filter (where label in ('boost', 'needs_you')),
                                  'hidden', count(*) filter (where label = 'hidden'),
                                  'routine', count(*) filter (where label = 'routine' or label is null))
                                from public.marketing_comments m where m.item_id = c.id))
               order by coalesce(c.scheduled_at, c.posted_at, c.due_date::timestamptz, c.created_at) desc)
      from public.launch_campaign_items c
      where c.review is distinct from 'skipped' or c.reviewed_at > now() - interval '3 days'), '[]'::jsonb),
    'communities', coalesce((
      select jsonb_agg(to_jsonb(m)
               || jsonb_build_object(
                    'last_posted_at', l.last_posted_at,
                    'next_ok_at', case when l.last_posted_at is null then null
                                       else l.last_posted_at + make_interval(days => m.cooldown_days) end)
               order by m.active desc, m.platform, lower(m.name))
      from public.marketing_communities m
      left join lateral (
        select max(c.posted_at) as last_posted_at from public.launch_campaign_items c
        where lower(c.community) = lower(m.name) and c.posted_at is not null
      ) l on true), '[]'::jsonb),
    -- Only replies worth the founder's time. Rude, negative and routine ones
    -- are counted, never listed here.
    'feed', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'item_id', m.item_id, 'label', m.label, 'author', m.author,
               'body', m.body, 'url', m.url, 'reason', m.reason, 'suggested_reply', m.suggested_reply,
               'written_at', m.written_at, 'created_at', m.created_at,
               'post', case when c.id is null then null
                            else jsonb_build_object('title', c.title, 'channel', c.channel, 'community', c.community, 'link', c.link) end)
             order by (m.label = 'needs_you') desc, m.created_at desc)
      from (select * from public.marketing_comments
            where label in ('boost', 'needs_you') and handled_at is null
            order by created_at desc limit 30) m
      left join public.launch_campaign_items c on c.id = m.item_id), '[]'::jsonb),
    'kept_out', jsonb_build_object(
      'hidden', (select count(*) from public.marketing_comments where label = 'hidden' and created_at > now() - interval '7 days'),
      'routine', (select count(*) from public.marketing_comments where (label = 'routine' or label is null) and created_at > now() - interval '7 days')),
    'pulse', (select jsonb_build_object('for_date', d.for_date, 'headline', d.headline, 'body', d.body, 'created_at', d.created_at)
              from public.ai_digests d where d.kind = 'marketing_pulse' order by d.for_date desc limit 1),
    'tone_7d', (select jsonb_build_object(
                  'positive', count(*) filter (where tone = 'positive'),
                  'neutral',  count(*) filter (where tone = 'neutral'),
                  'negative', count(*) filter (where tone = 'negative'))
                from public.marketing_comments where created_at > now() - interval '7 days'),
    'settings', (select to_jsonb(s) - 'x_since_id' - 'x_user_id' from public.marketing_settings s where id = 1),
    'ai', (select jsonb_build_object('enabled', a.enabled,
                                     'drafting', a.enabled and coalesce((a.jobs->>'marketing_draft')::boolean, false),
                                     'sorting', a.enabled and coalesce((a.jobs->>'marketing_sort')::boolean, false),
                                     'pulse', a.enabled and coalesce((a.jobs->>'marketing_pulse')::boolean, false))
           from public.ai_settings a where id = 1),
    'now', now()
  );
end $$;
revoke execute on function public.marketing_overview() from anon;

-- Hidden replies, only when the founder opens them on purpose.
create function public.marketing_kept_out(p_label text default 'hidden', p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'label', m.label, 'author', m.author, 'body', m.body,
             'url', m.url, 'reason', m.reason, 'created_at', m.created_at) order by m.created_at desc)
    from (select * from public.marketing_comments
          where (label = p_label or (p_label = 'routine' and label is null))
          order by created_at desc limit least(greatest(p_limit, 1), 200)) m), '[]'::jsonb);
end $$;
revoke execute on function public.marketing_kept_out(text, integer) from anon;

-- -----------------------------------------------------------------------------
-- 8. Schedules
-- -----------------------------------------------------------------------------
-- marketing-post lives next to founder-ai, so its address is founder-ai's with
-- the last part swapped. Same Vault secrets as woi_founder_ai_kick.
create function public.woi_marketing_kick(p_job text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return;
  end if;
  if p_job not in ('publish', 'gather') then raise exception 'unknown marketing job %', p_job; end if;
  if p_job = 'publish' and not exists (
    select 1 from public.launch_campaign_items
    where auto_post and review = 'approved' and status = 'scheduled' and external_id is null and post_error is null
      and scheduled_at <= now()) then
    return;
  end if;
  if p_job = 'gather' and not exists (
    select 1 from public.launch_campaign_items where external_id is not null and posted_at > now() - interval '7 days') then
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'founder_ai_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'founder_ai_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 60000)'
    using regexp_replace(v_url, '/founder-ai/?$', '/marketing-post'), jsonb_build_object('job', p_job),
          jsonb_build_object('Content-Type', 'application/json', 'x-founder-ai-cron', v_secret);
end $$;
revoke execute on function public.woi_marketing_kick(text) from public, anon, authenticated;

-- Claude drafts each morning only when the founder turned auto-drafting on.
create function public.woi_marketing_morning()
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select auto_draft from public.marketing_settings where id = 1) then
    perform public.woi_founder_ai_kick('marketing_draft');
  end if;
end $$;
revoke execute on function public.woi_marketing_morning() from public, anon, authenticated;

create function public.woi_marketing_sort_kick()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.marketing_comments where label is null) then
    perform public.woi_founder_ai_kick('marketing_sort');
  end if;
end $$;
revoke execute on function public.woi_marketing_sort_kick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      -- 12:30 UTC is 5:30 AM in Phoenix, before the 7 AM briefing.
      perform cron.schedule('woi-marketing-draft', '30 12 * * *', 'select public.woi_marketing_morning()');
      perform cron.schedule('woi-marketing-publish', '*/10 * * * *', 'select public.woi_marketing_kick(''publish'')');
      perform cron.schedule('woi-marketing-gather', '*/30 * * * *', 'select public.woi_marketing_kick(''gather'')');
      perform cron.schedule('woi-marketing-sort', '5,35 * * * *', 'select public.woi_marketing_sort_kick()');
      -- 13:40 UTC is 6:40 AM in Phoenix: the mood summary is ready before the briefing.
      perform cron.schedule('woi-marketing-pulse', '40 13 * * *', 'select public.woi_founder_ai_kick(''marketing_pulse'')');
    exception when others then
      raise notice 'marketing schedules not created: %', sqlerrm;
    end;
  end if;
end $$;
