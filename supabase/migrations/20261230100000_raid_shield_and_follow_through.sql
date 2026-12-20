-- =============================================================================
-- World of Ideas: Raid Shield and follow-through
-- =============================================================================
-- Part A. Raid Shield
--   One person can't do much harm here already (rate limits, report weighting,
--   brigade checks, frozen vote rolls). This part handles many new accounts
--   arriving at one page at once, for example from a Reddit thread or a hostile
--   group chat.
--
--   * raid_shields: a 24-hour shield on one idea, discussion, guide or club.
--     While it is on:
--       - posts and comments there from accounts younger than 7 days are held
--         (held_reason 'raid_shield'): the author sees theirs, nobody else does
--         until a member with Helper Trust, a leader of that page or a
--         moderator releases it;
--       - slow mode: one post per person every 5 minutes there.
--     Staff and the page's own leaders are exempt.
--   * woi_detect_raids() runs every 5 minutes. A surge is at least 10 accounts
--     younger than 7 days acting on one page in 15 minutes, at 5 times or more
--     that page's usual rate. It turns the shield on for 24 hours, tells staff
--     and the page's owner, and ends by itself. It also warns staff about
--     sign-up surges (it never pauses sign-ups by itself).
--   * Calm mode: a page's own leaders can turn the same shield on for 24
--     hours, up to 3 times in 30 days. Staff can turn it on or off anywhere.
--   * Votes on ideas from accounts younger than 7 days when they voted count
--     0 in the For You score, always. They are still recorded and shown.
--
--   Lines it never crosses: no shadow bans (authors see their own held post and
--   why), nothing is deleted, and nobody is judged for a view. Holds from the
--   safety checks keep their own reason and can't be released from here.
--
-- Part B. Follow-through
--   * A claimed task gets a due date: 7 days for an hour task, 14 for a day,
--     30 for a week. The person doing it can check in: on track, need help
--     (tells the stewards) or let it go (releases it, no penalty).
--   * woi_follow_through_housekeeping() runs hourly: a halfway nudge, a
--     "still on it?" nudge at the due date, and after 7 more quiet days the
--     task is released so someone else can take it. Releases are logged.
--   * An idea with a plan and no confirmed work for 21 days: its stewards get
--     one nudge (again every 21 days). At 45 days it shows as quiet
--     (fetch_idea_follow_through). Starter (seed) plans are skipped.
--
-- Builds on 20261221000000_trust_and_safety.sql (held_at columns and holds),
-- 20261220000000_plans_and_commitments.sql (tasks, proofs) and
-- 20261225100000_best_ideas_rise.sql (the feed scorer, redefined here with the
-- same signature).
-- =============================================================================

-- =============================================================================
-- A1. Settings and helpers
-- =============================================================================
create table public.raid_shield_settings (
  id                    boolean primary key default true check (id),
  auto_enabled          boolean not null default true,
  window_minutes        integer not null default 15 check (window_minutes between 5 and 120),
  min_new_accounts      integer not null default 10 check (min_new_accounts between 3 and 1000),
  surge_multiple        numeric not null default 5 check (surge_multiple between 1.5 and 100),
  new_account_days      integer not null default 7 check (new_account_days between 1 and 90),
  shield_hours          integer not null default 24 check (shield_hours between 1 and 168),
  slow_mode_minutes     integer not null default 5 check (slow_mode_minutes between 0 and 60),
  calm_per_30_days      integer not null default 3 check (calm_per_30_days between 0 and 30),
  release_trust         integer not null default 50 check (release_trust >= 0),
  release_account_days  integer not null default 30 check (release_account_days between 0 and 365),
  signup_surge_multiple numeric not null default 3 check (signup_surge_multiple between 1.5 and 100),
  signup_surge_min      integer not null default 20 check (signup_surge_min >= 1),
  updated_at            timestamptz not null default now()
);
insert into public.raid_shield_settings (id) values (true) on conflict do nothing;
alter table public.raid_shield_settings enable row level security;
create policy raid_shield_settings_read on public.raid_shield_settings for select using (true);
create policy raid_shield_settings_admin on public.raid_shield_settings for update to authenticated
  using (public.woi_is_admin(auth.uid())) with check (public.woi_is_admin(auth.uid()));

create function public.woi_raid_settings()
returns public.raid_shield_settings language sql stable security definer set search_path = public as $$
  select * from public.raid_shield_settings limit 1;
$$;

-- A real account younger than the setting (7 days). Demo accounts never count.
create function public.woi_is_new_account(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select not p.is_seed and p.created_at > now() - make_interval(days => (public.woi_raid_settings()).new_account_days)
    from public.profiles p where p.id = p_user_id
  ), false);
$$;

-- =============================================================================
-- A2. Shields
-- =============================================================================
create table public.raid_shields (
  id          uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('idea', 'discussion', 'guide', 'group')),
  target_id   uuid not null,
  kind        text not null check (kind in ('auto', 'calm', 'staff')),
  reason      text not null default '',
  signals     jsonb not null default '{}'::jsonb,
  started_by  uuid references public.profiles(id) on delete set null,
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz not null,
  ended_at    timestamptz,
  ended_by    uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index idx_raid_shields_target on public.raid_shields (target_type, target_id, ends_at desc);
create index idx_raid_shields_live on public.raid_shields (ends_at) where ended_at is null;
alter table public.raid_shields enable row level security;
-- Public, so the page can show its banner. No names of who triggered it.
create policy raid_shields_read on public.raid_shields for select using (true);

create function public.woi_shield_active(p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.raid_shields s
    where s.target_type = p_type and s.target_id = p_id
      and s.ended_at is null and s.starts_at <= now() and s.ends_at > now()
  );
$$;

-- Who runs a page: staff, idea stewards, club leaders and co-leads, and the
-- author of a discussion or guide.
create function public.woi_shield_can_manage(p_type text, p_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    public.woi_is_admin_or_moderator(p_user_id)
    or (p_type = 'idea' and public.woi_can_edit_plan(p_id, p_user_id))
    or (p_type = 'group' and public.woi_can_lead_group(p_id, p_user_id))
    or (p_type = 'discussion' and exists (select 1 from public.discussions d where d.id = p_id and d.author_id = p_user_id))
    or (p_type = 'guide' and exists (select 1 from public.guides g where g.id = p_id and g.author_id = p_user_id))
  );
$$;

-- Who can release a held newcomer's post: those who run the page, plus any
-- member with Helper Trust (50) whose account is 30+ days old.
create function public.woi_shield_can_release(p_type text, p_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    public.woi_shield_can_manage(p_type, p_id, p_user_id)
    or exists (
      select 1 from public.profiles p, public.raid_shield_settings s
      where p.id = p_user_id and not p.is_banned
        and p.created_at <= now() - make_interval(days => s.release_account_days)
        and public.woi_trust_score(p_user_id) >= s.release_trust
    )
  );
$$;

-- Holds and slow mode on the shielded page. Runs after the safety scan (trigger
-- names sort later), and never replaces a hold the scan already made.
--   tg_argv: target type, target id column, author column
create function public.woi_raid_shield_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row    jsonb := to_jsonb(new);
  v_type   text := tg_argv[0];
  v_target uuid := nullif(v_row->>tg_argv[1], '')::uuid;
  v_author uuid := nullif(v_row->>tg_argv[2], '')::uuid;
  v_set    public.raid_shield_settings;
  v_last   timestamptz;
begin
  if v_author is null or auth.uid() is null or v_author is distinct from auth.uid() then return new; end if;
  if coalesce(v_row->>'is_seed', 'false') = 'true' then return new; end if;
  if v_target is null or not public.woi_shield_active(v_type, v_target) then return new; end if;
  if public.woi_shield_can_manage(v_type, v_target, v_author) then return new; end if;

  v_set := public.woi_raid_settings();
  if v_set.slow_mode_minutes > 0 then
    execute format('select max(created_at) from public.%I where %I = $1 and %I = $2', tg_table_name, tg_argv[1], tg_argv[2])
      into v_last using v_target, v_author;
    if v_last is not null and v_last > now() - make_interval(mins => v_set.slow_mode_minutes) then
      raise exception 'Slow mode is on here for now: one post every % minutes. Please try again shortly.', v_set.slow_mode_minutes;
    end if;
  end if;

  if public.woi_is_new_account(v_author) and (v_row->>'held_at') is null then
    new := jsonb_populate_record(new, jsonb_build_object('held_at', now(), 'held_reason', 'raid_shield'));
  end if;
  return new;
end $$;

create trigger trg_idea_comments_zz_raid_shield before insert on public.idea_comments
  for each row execute function public.woi_raid_shield_write('idea', 'idea_id', 'user_id');
create trigger trg_discussion_comments_zz_raid_shield before insert on public.discussion_comments
  for each row execute function public.woi_raid_shield_write('discussion', 'discussion_id', 'user_id');
create trigger trg_guide_comments_zz_raid_shield before insert on public.guide_comments
  for each row execute function public.woi_raid_shield_write('guide', 'guide_id', 'user_id');
create trigger trg_group_posts_zz_raid_shield before insert on public.group_posts
  for each row execute function public.woi_raid_shield_write('group', 'group_id', 'author_id');
create trigger trg_group_chat_messages_zz_raid_shield before insert on public.group_chat_messages
  for each row execute function public.woi_raid_shield_write('group', 'group_id', 'user_id');

-- Where each held kind of post lives, for the release queue.
create function public.woi_shield_sources()
returns table (post_type text, tbl text, target_type text, target_col text, author_col text, text_col text)
language sql immutable as $$
  select * from (values
    ('idea_comment', 'idea_comments', 'idea', 'idea_id', 'user_id', 'text'),
    ('discussion_comment', 'discussion_comments', 'discussion', 'discussion_id', 'user_id', 'content'),
    ('guide_comment', 'guide_comments', 'guide', 'guide_id', 'user_id', 'text'),
    ('group_post', 'group_posts', 'group', 'group_id', 'author_id', 'body'),
    ('group_chat_message', 'group_chat_messages', 'group', 'group_id', 'user_id', 'text')
  ) v(post_type, tbl, target_type, target_col, author_col, text_col);
$$;

-- The page's current shield, how many newcomer posts wait, and what the
-- caller may do. Anyone can call it; counts only, no text.
create function public.fetch_raid_shield(p_type text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_shield public.raid_shields;
  v_waiting integer := 0;
  v_n integer;
  src record;
  v_set public.raid_shield_settings := public.woi_raid_settings();
  v_calm_used integer;
begin
  select * into v_shield from public.raid_shields s
  where s.target_type = p_type and s.target_id = p_id and s.ended_at is null and s.starts_at <= now() and s.ends_at > now()
  order by s.ends_at desc limit 1;
  for src in select * from public.woi_shield_sources() where target_type = p_type loop
    execute format('select count(*) from public.%I where %I = $1 and held_reason = ''raid_shield''', src.tbl, src.target_col)
      into v_n using p_id;
    v_waiting := v_waiting + v_n;
  end loop;
  select count(*) into v_calm_used from public.raid_shields s
  where s.target_type = p_type and s.target_id = p_id and s.kind = 'calm' and s.created_at > now() - interval '30 days';
  return jsonb_build_object(
    'active', v_shield.id is not null,
    'id', v_shield.id,
    'kind', v_shield.kind,
    'ends_at', v_shield.ends_at,
    'waiting', v_waiting,
    'slow_mode_minutes', v_set.slow_mode_minutes,
    'new_account_days', v_set.new_account_days,
    'can_manage', public.woi_shield_can_manage(p_type, p_id, auth.uid()),
    'can_release', public.woi_shield_can_release(p_type, p_id, auth.uid()),
    'calm_left', greatest(v_set.calm_per_30_days - v_calm_used, 0),
    'is_new_account', public.woi_is_new_account(auth.uid())
  );
end $$;

-- Held newcomer posts on a page, for the people who may release them.
create function public.fetch_shield_queue(p_type text, p_id uuid)
returns table (post_type text, post_id uuid, author_id uuid, author_name text, excerpt text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare src record;
begin
  if not public.woi_shield_can_release(p_type, p_id, auth.uid()) then
    raise exception 'only leaders of this page and members with Helper Trust can review held posts';
  end if;
  for src in select * from public.woi_shield_sources() where target_type = p_type loop
    return query execute format(
      'select %L::text, x.id, x.%I, p.display_name, left(x.%I, 500), x.created_at
         from public.%I x left join public.profiles p on p.id = x.%I
        where x.%I = $1 and x.held_reason = ''raid_shield''
        order by x.created_at limit 200',
      src.post_type, src.author_col, src.text_col, src.tbl, src.author_col, src.target_col)
    using p_id;
  end loop;
end $$;

-- Release one held newcomer post. Only 'raid_shield' holds; safety holds stay
-- with moderators.
create function public.release_shield_post(p_post_type text, p_post_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare src record; v_target uuid; v_author uuid; v_reason text;
begin
  select * into src from public.woi_shield_sources() where post_type = p_post_type;
  if not found then raise exception 'unknown post type'; end if;
  execute format('select %I, %I, held_reason from public.%I where id = $1', src.target_col, src.author_col, src.tbl)
    into v_target, v_author, v_reason using p_post_id;
  if v_target is null then raise exception 'post not found'; end if;
  if v_reason is distinct from 'raid_shield' then raise exception 'this post is not waiting for a newcomer review'; end if;
  if not public.woi_shield_can_release(src.target_type, v_target, auth.uid()) then
    raise exception 'only leaders of this page and members with Helper Trust can release held posts';
  end if;
  if v_author = auth.uid() then raise exception 'someone else has to release your post'; end if;
  execute format('update public.%I set held_at = null, held_reason = null where id = $1 and held_reason = ''raid_shield''', src.tbl)
    using p_post_id;
  insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
  values (auth.uid(), 'release', p_post_type, p_post_id::text, v_author, 'Released from newcomer review (Raid Shield)', 'raid_shield');
  return true;
end $$;

-- Turn a shield on or off.
--   Page leaders: 'calm' for 24 hours (the setting), a limited number of times.
--   Staff: any length from 1 hour to 7 days, anywhere; staff can also end
--   automatic shields.
create function public.set_calm_mode(p_type text, p_id uuid, p_on boolean, p_hours integer default null, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_staff boolean := public.woi_is_admin_or_moderator(auth.uid());
  v_set public.raid_shield_settings := public.woi_raid_settings();
  v_used integer;
  v_hours integer;
  v_live public.raid_shields;
begin
  if p_type not in ('idea', 'discussion', 'guide', 'group') then raise exception 'unknown page type'; end if;
  if not public.woi_shield_can_manage(p_type, p_id, v_me) then
    raise exception 'only the leaders of this page can change Calm mode';
  end if;
  select * into v_live from public.raid_shields s
  where s.target_type = p_type and s.target_id = p_id and s.ended_at is null and s.ends_at > now()
  order by s.ends_at desc limit 1;

  if p_on then
    if v_live.id is not null then return public.fetch_raid_shield(p_type, p_id); end if;
    if v_staff then
      v_hours := least(greatest(coalesce(p_hours, v_set.shield_hours), 1), 168);
    else
      select count(*) into v_used from public.raid_shields s
      where s.target_type = p_type and s.target_id = p_id and s.kind = 'calm' and s.created_at > now() - interval '30 days';
      if v_used >= v_set.calm_per_30_days then
        raise exception 'Calm mode has been used % times here in the last 30 days. Ask a moderator if you need it again.', v_used;
      end if;
      v_hours := v_set.shield_hours;
    end if;
    insert into public.raid_shields (target_type, target_id, kind, reason, started_by, ends_at)
    values (p_type, p_id, case when v_staff and not public.woi_shield_can_manage_own(p_type, p_id, v_me) then 'staff' else 'calm' end,
            left(coalesce(p_reason, ''), 300), v_me, now() + make_interval(hours => v_hours));
  else
    if v_live.id is null then return public.fetch_raid_shield(p_type, p_id); end if;
    if v_live.kind <> 'calm' and not v_staff then
      raise exception 'this shield was turned on by the system or by staff; a moderator can end it';
    end if;
    update public.raid_shields set ended_at = now(), ended_by = v_me where id = v_live.id;
  end if;
  return public.fetch_raid_shield(p_type, p_id);
end $$;

-- Leaders of the page itself, not counting site staff (used to label a
-- shield 'calm' when staff turn it on for their own page).
create function public.woi_shield_can_manage_own(p_type text, p_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and (
    (p_type = 'idea' and (exists (select 1 from public.ideas i where i.id = p_id and i.author_id = p_user_id)
                          or exists (select 1 from public.commitments c where c.space_type = 'idea' and c.space_id = p_id
                                     and c.user_id = p_user_id and c.level = 'steward')))
    or (p_type = 'group' and public.woi_can_lead_group(p_id, p_user_id))
    or (p_type = 'discussion' and exists (select 1 from public.discussions d where d.id = p_id and d.author_id = p_user_id))
    or (p_type = 'guide' and exists (select 1 from public.guides g where g.id = p_id and g.author_id = p_user_id))
  );
$$;

-- Staff list of shields in the last 7 days.
create function public.admin_raid_shields()
returns table (id uuid, target_type text, target_id uuid, kind text, reason text, signals jsonb,
               starts_at timestamptz, ends_at timestamptz, ended_at timestamptz, live boolean, waiting integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return query
    select s.id, s.target_type, s.target_id, s.kind, s.reason, s.signals, s.starts_at, s.ends_at, s.ended_at,
           (s.ended_at is null and s.ends_at > now()),
           coalesce((public.fetch_raid_shield(s.target_type, s.target_id)->>'waiting')::integer, 0)
    from public.raid_shields s
    where s.created_at > now() - interval '7 days'
    order by (s.ended_at is null and s.ends_at > now()) desc, s.starts_at desc;
end $$;

-- When a shield ends, posts still waiting stay waiting: a leader, a Helper or
-- a moderator still decides each one. Nothing is released in bulk.

-- =============================================================================
-- A3. The surge detector
-- =============================================================================
create function public.woi_detect_raids()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_set     public.raid_shield_settings := public.woi_raid_settings();
  v_win     interval := make_interval(mins => v_set.window_minutes);
  v_windows numeric := (7 * 24 * 60.0) / v_set.window_minutes;
  r         record;
  v_started integer := 0;
  v_title   text;
  v_owner   uuid;
  v_signups integer;
  v_base    numeric;
begin
  if not v_set.auto_enabled then return 0; end if;

  for r in
    with acts as (
      select 'idea'::text t, c.idea_id id, c.user_id u, c.created_at at from public.idea_comments c where c.created_at > now() - interval '7 days'
      union all select 'idea', v.idea_id, v.user_id, v.created_at from public.idea_votes v where v.created_at > now() - interval '7 days'
      union all select 'discussion', c.discussion_id, c.user_id, c.created_at from public.discussion_comments c where c.created_at > now() - interval '7 days'
      union all select 'guide', c.guide_id, c.user_id, c.created_at from public.guide_comments c where c.created_at > now() - interval '7 days'
      union all select 'group', p.group_id, p.author_id, p.created_at from public.group_posts p where p.created_at > now() - interval '7 days'
      union all select 'group', m.group_id, m.user_id, m.created_at from public.group_chat_messages m where m.created_at > now() - interval '7 days'
      union all select 'group', m.group_id, m.user_id, m.joined_at from public.group_members m where m.joined_at > now() - interval '7 days'
      union all
        select case rp.target_type when 'idea' then 'idea' when 'discussion' then 'discussion' when 'guide' then 'guide' when 'group' then 'group' end,
               case when rp.target_id ~* '^[0-9a-f-]{36}$' then rp.target_id::uuid end, rp.reporter_id, rp.created_at
        from public.reports rp
        where rp.created_at > now() - interval '7 days' and rp.target_type in ('idea', 'discussion', 'guide', 'group')
    ),
    hot as (
      select a.t, a.id,
             count(*) filter (where a.at > now() - v_win) as recent,
             count(distinct a.u) filter (where a.at > now() - v_win and public.woi_is_new_account(a.u)) as new_actors,
             count(*) filter (where a.at <= now() - v_win) as before
      from acts a
      where a.id is not null and a.u is not null
      group by a.t, a.id
      having count(*) filter (where a.at > now() - v_win) >= v_set.min_new_accounts
    )
    select h.*, (h.before / v_windows) as baseline from hot h
    where h.new_actors >= v_set.min_new_accounts
      and h.recent >= v_set.surge_multiple * greatest(h.before / v_windows, 1)
      and not public.woi_shield_active(h.t, h.id)
  loop
    insert into public.raid_shields (target_type, target_id, kind, reason, signals, ends_at)
    values (r.t, r.id, 'auto',
            format('%s new accounts acted here in %s minutes', r.new_actors, v_set.window_minutes),
            jsonb_build_object('recent', r.recent, 'new_accounts', r.new_actors, 'usual_per_window', round(r.baseline, 2),
                               'window_minutes', v_set.window_minutes),
            now() + make_interval(hours => v_set.shield_hours));
    v_started := v_started + 1;

    v_title := case r.t
      when 'idea' then (select title from public.ideas where id = r.id)
      when 'discussion' then (select title from public.discussions where id = r.id)
      when 'guide' then (select title from public.guides where id = r.id)
      when 'group' then (select name from public.groups where id = r.id) end;
    v_owner := case r.t
      when 'idea' then (select author_id from public.ideas where id = r.id)
      when 'discussion' then (select author_id from public.discussions where id = r.id)
      when 'guide' then (select author_id from public.guides where id = r.id)
      when 'group' then (select leader_id from public.groups where id = r.id) end;

    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'raid_shield',
           format('Raid Shield turned on for "%s" (%s): %s new accounts in %s minutes. It ends by itself in %s hours.',
                  left(coalesce(v_title, 'a page'), 80), r.t, r.new_actors, v_set.window_minutes, v_set.shield_hours),
           '/admin'
    from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned;

    if v_owner is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (v_owner, null, 'raid_shield',
              format('Lots of new accounts just arrived at "%s", so Calm mode is on for %s hours: newcomers'' comments wait for a member to release them. Nothing was removed.',
                     left(coalesce(v_title, 'your page'), 80), v_set.shield_hours),
              case r.t when 'idea' then '/?idea=' || r.id::text else null end);
    end if;
  end loop;

  -- Sign-up surge: warn staff at most once an hour. Never pauses sign-ups.
  select count(*) into v_signups from public.profiles where not is_seed and created_at > now() - v_win;
  select count(*) / v_windows into v_base from public.profiles
  where not is_seed and created_at > now() - interval '7 days' and created_at <= now() - v_win;
  if v_signups >= v_set.signup_surge_min and v_signups >= v_set.signup_surge_multiple * greatest(v_base, 1)
     and not exists (select 1 from public.notifications n where n.type = 'signup_surge' and n.created_at > now() - interval '1 hour') then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'signup_surge',
           format('Sign-up surge: %s new accounts in %s minutes (usual: about %s). Check Founder home; you can pause sign-ups or go invite-only there.',
                  v_signups, v_set.window_minutes, round(v_base, 1)),
           '/admin'
    from public.profiles p where p.role = 'admin' and not p.is_banned;
  end if;

  return v_started;
end $$;
revoke execute on function public.woi_detect_raids() from public, anon, authenticated;

-- =============================================================================
-- A4. New accounts' votes count 0 in the For You score
-- =============================================================================
-- Same signature and body as 20261225100000_best_ideas_rise.sql, except that
-- engagement subtracts votes cast while the voter's account was younger than
-- the new-account setting (demo accounts excepted).
create or replace function public.woi_idea_rank_scores(p_category text default null)
returns table (
  idea_id          uuid,
  score            numeric,
  pinned           boolean,
  hidden           boolean,
  engagement       numeric,
  quality_pts      numeric,
  completeness_pts numeric,
  reputation_pts   numeric,
  new_author_pts   numeric,
  progress_pts     numeric,
  progress_people  integer,
  last_work_hours  numeric,
  age_hours        numeric,
  time_decay       numeric,
  boost            numeric,
  spam_mult        numeric,
  diversity_mult   numeric
)
language sql stable security definer set search_path = public as $$
  with w as (
    select
      coalesce(max(value) filter (where key = 'base'), 1)              as base,
      coalesce(max(value) filter (where key = 'votes'), 1)             as votes,
      coalesce(max(value) filter (where key = 'comments'), 2)          as comments,
      coalesce(max(value) filter (where key = 'shares'), 3)            as shares,
      coalesce(max(value) filter (where key = 'saves'), 2)             as saves,
      coalesce(max(value) filter (where key = 'views'), 0.02)          as views,
      coalesce(max(value) filter (where key = 'quality'), 20)          as quality,
      coalesce(max(value) filter (where key = 'completeness'), 10)     as completeness,
      coalesce(max(value) filter (where key = 'reputation'), 5)        as reputation,
      coalesce(max(value) filter (where key = 'new_author'), 3)        as new_author,
      coalesce(max(value) filter (where key = 'progress'), 4)          as progress,
      coalesce(max(value) filter (where key = 'work_freshness'), 1)    as work_freshness,
      coalesce(max(value) filter (where key = 'gravity'), 1.5)         as gravity,
      coalesce(max(value) filter (where key = 'age_offset_hours'), 2)  as age_offset,
      coalesce(max(value) filter (where key = 'spam_penalty'), 0.9)    as spam_penalty,
      coalesce(max(value) filter (where key = 'author_repeat'), 0.3)   as author_repeat,
      coalesce(max(value) filter (where key = 'category_repeat'), 0.08) as category_repeat
    from public.feed_ranking_weights
  ),
  top_influence as (
    select greatest(coalesce(max(influence), 0), 1)::numeric as m from public.profiles
  ),
  saves as (
    select s.idea_id, count(*)::numeric as n from public.saved_ideas s group by s.idea_id
  ),
  newcomer_votes as (
    select v.idea_id, sum(v.direction)::numeric as n
    from public.idea_votes v
    join public.profiles p on p.id = v.user_id
    where not p.is_seed
      and v.created_at < p.created_at + make_interval(days => (public.woi_raid_settings()).new_account_days)
    group by v.idea_id
  ),
  progress as (
    select g.idea_id, least(g.people, 10) as people, g.last_work_at from public.woi_idea_progress() g
  ),
  parts as (
    select
      i.id,
      coalesce(i.author_id, i.id) as author_key,
      i.category,
      coalesce(o.pinned and (o.pin_until is null or o.pin_until > now()), false) as pinned,
      coalesce(o.hidden, false) as hidden,
      greatest(
        (i.votes - coalesce(nv.n, 0)) * w.votes + i.comment_count * w.comments + i.shares * w.shares
        + coalesce(sv.n, 0) * w.saves + i.view_count * w.views, 0)::numeric as engagement,
      (coalesce(a.quality, 0) * w.quality)::numeric as quality_pts,
      (public.woi_idea_completeness(i) * w.completeness)::numeric as completeness_pts,
      (ln(1 + greatest(coalesce(p.influence, 0), 0)) / ln(1 + t.m) * w.reputation)::numeric as reputation_pts,
      (case when p.id is not null and p.submissions <= 3 then w.new_author else 0 end)::numeric as new_author_pts,
      (coalesce(g.people, 0) * w.progress)::numeric as progress_pts,
      coalesce(g.people, 0)::integer as progress_people,
      (case when g.last_work_at is null then null
            else greatest(extract(epoch from (now() - g.last_work_at)) / 3600.0, 0) end)::numeric as last_work_hours,
      greatest(extract(epoch from (now() - i.created_at)) / 3600.0, 0)::numeric as age_hours,
      coalesce(o.boost, 1)::numeric as boost,
      (1 - coalesce(a.spam_risk, 0) * w.spam_penalty)::numeric as spam_mult,
      w.base, w.gravity, w.age_offset, w.work_freshness, w.author_repeat, w.category_repeat
    from public.ideas i
    cross join w
    cross join top_influence t
    left join saves sv on sv.idea_id = i.id
    left join newcomer_votes nv on nv.idea_id = i.id
    left join progress g on g.idea_id = i.id
    left join public.profiles p on p.id = i.author_id
    left join public.idea_rank_overrides o on o.idea_id = i.id
    left join public.idea_ai_signals a on a.idea_id = i.id
    where p_category is null or i.category = p_category
  ),
  aged as (
    select x.*,
      (x.age_hours
        - case when x.last_work_hours is null then 0
               else x.work_freshness * least(x.progress_people, 3) / 3.0
                    * greatest(x.age_hours - x.last_work_hours, 0) end)::numeric as decay_age
    from parts x
  ),
  scored as (
    select x.*,
      (1 / power(greatest(x.decay_age + x.age_offset, 0.1), x.gravity))::numeric as time_decay
    from aged x
  ),
  pre as (
    select s.*,
      (s.base + s.engagement + s.quality_pts + s.completeness_pts + s.reputation_pts + s.new_author_pts + s.progress_pts)
        * s.time_decay * s.boost * s.spam_mult as pre_score
    from scored s
  ),
  diversified as (
    select d.*,
      (power(1 - d.author_repeat, (row_number() over (partition by d.author_key order by d.pre_score desc) - 1)::numeric)
       * power(1 - d.category_repeat, (row_number() over (partition by d.category order by d.pre_score desc) - 1)::numeric))::numeric
        as diversity_mult
    from pre d
    where not d.hidden
    union all
    select d.*, 1::numeric from pre d where d.hidden
  )
  select id, pre_score * diversity_mult, pinned, hidden, engagement, quality_pts, completeness_pts,
         reputation_pts, new_author_pts, progress_pts, progress_people, last_work_hours,
         age_hours, time_decay, boost, spam_mult, diversity_mult
  from diversified;
$$;
revoke execute on function public.woi_idea_rank_scores(text) from public, anon, authenticated;

-- =============================================================================
-- B1. Due dates and check-ins on claimed tasks
-- =============================================================================
alter table public.plan_tasks
  add column due_at         timestamptz,
  add column checkin_at     timestamptz,
  add column checkin_status text check (checkin_status in ('on_track', 'need_help')),
  add column nudged_half_at timestamptz,
  add column nudged_due_at  timestamptz;
create index idx_plan_tasks_due on public.plan_tasks (due_at) where status = 'claimed';

create function public.woi_task_due_days(p_size text)
returns integer language sql immutable as $$
  select case p_size when 'week' then 30 when 'day' then 14 else 7 end;
$$;

-- Runs after trg_plan_tasks_protect (names sort later), so status is final.
-- The browser can't set these columns; claiming sets the due date.
create function public.woi_task_follow_through_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.due_at := null; new.checkin_at := null; new.checkin_status := null;
      new.nudged_half_at := null; new.nudged_due_at := null;
    else
      new.due_at := old.due_at; new.checkin_at := old.checkin_at; new.checkin_status := old.checkin_status;
      new.nudged_half_at := old.nudged_half_at; new.nudged_due_at := old.nudged_due_at;
    end if;
  end if;
  if new.status = 'claimed' and new.claimed_at is not null
     and (tg_op = 'INSERT' or old.status is distinct from 'claimed' or old.claimed_by is distinct from new.claimed_by
          or old.claimed_at is distinct from new.claimed_at) then
    new.due_at := new.claimed_at + make_interval(days => public.woi_task_due_days(new.size));
    new.checkin_at := null; new.checkin_status := null; new.nudged_half_at := null; new.nudged_due_at := null;
  elsif new.status = 'open' then
    new.due_at := null; new.checkin_at := null; new.checkin_status := null;
    new.nudged_half_at := null; new.nudged_due_at := null;
  end if;
  return new;
end $$;

create trigger trg_plan_tasks_zz_follow_through
before insert or update on public.plan_tasks
for each row execute function public.woi_task_follow_through_columns();

-- Tasks already claimed before this migration get their due date from now.
update public.plan_tasks
set due_at = greatest(claimed_at, now()) + make_interval(days => public.woi_task_due_days(size))
where status = 'claimed' and due_at is null;

create table public.task_releases (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid references public.plan_tasks(id) on delete set null,
  idea_id    uuid references public.ideas(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete cascade,
  reason     text not null check (reason in ('let_go', 'quiet')),
  created_at timestamptz not null default now()
);
create index idx_task_releases_user on public.task_releases (user_id, created_at desc);
alter table public.task_releases enable row level security;
-- Your own record, and staff. Shown later as plain counts on the Work Record.
create policy task_releases_read on public.task_releases for select
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

-- The person doing a task checks in: 'on_track', 'need_help' or 'let_go'.
create function public.task_checkin(p_task_id uuid, p_status text, p_note text default '')
returns public.plan_tasks language plpgsql security definer set search_path = public as $$
declare v_task public.plan_tasks;
begin
  select * into v_task from public.plan_tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if v_task.claimed_by is distinct from auth.uid() or v_task.status not in ('claimed', 'review') then
    raise exception 'only the person doing this task can check in';
  end if;
  if p_status = 'let_go' then
    insert into public.task_releases (task_id, idea_id, user_id, reason) values (v_task.id, v_task.idea_id, auth.uid(), 'let_go');
    v_task := public.release_task(p_task_id);
    perform public.woi_notify_stewards(v_task.idea_id, 'task_released',
      format('"%s" is open again: the person doing it let it go. Someone else can take it now.', left(v_task.title, 120)), auth.uid());
    return v_task;
  elsif p_status not in ('on_track', 'need_help') then
    raise exception 'check in as on_track, need_help or let_go';
  end if;
  update public.plan_tasks set checkin_at = now(), checkin_status = p_status where id = p_task_id returning * into v_task;
  if p_status = 'need_help' then
    perform public.woi_notify_stewards(v_task.idea_id, 'task_help',
      format('Help wanted on "%s"%s', left(v_task.title, 120),
             case when coalesce(trim(p_note), '') <> '' then ': ' || left(trim(p_note), 300) else '.' end), auth.uid());
  end if;
  return v_task;
end $$;

-- =============================================================================
-- B2. Stalled ideas
-- =============================================================================
create table public.idea_stall_nudges (
  idea_id    uuid primary key references public.ideas(id) on delete cascade,
  nudged_at  timestamptz not null default now()
);
alter table public.idea_stall_nudges enable row level security;
-- No browser policies: the housekeeping job writes it.

-- Last confirmed work on an idea (task or milestone proof), else when its plan began.
create function public.woi_idea_last_work(p_idea_id uuid)
returns timestamptz language sql stable security definer set search_path = public as $$
  select coalesce(
    (select max(pr.reviewed_at) from public.proofs pr where pr.idea_id = p_idea_id and pr.status = 'confirmed'),
    (select pl.created_at from public.plans pl where pl.idea_id = p_idea_id));
$$;

-- What the idea page shows about follow-through. Public.
create function public.fetch_idea_follow_through(p_idea_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'last_work_at', public.woi_idea_last_work(p_idea_id),
    'quiet_days', floor(extract(epoch from (now() - public.woi_idea_last_work(p_idea_id))) / 86400),
    'is_quiet', coalesce(public.woi_idea_last_work(p_idea_id) < now() - interval '45 days', false)
                and not coalesce((select paused or is_seed from public.plans where idea_id = p_idea_id), true),
    'open_tasks', (select count(*) from public.plan_tasks where idea_id = p_idea_id and status = 'open'),
    'in_progress', (select count(*) from public.plan_tasks where idea_id = p_idea_id and status in ('claimed', 'review')),
    'overdue', (select count(*) from public.plan_tasks where idea_id = p_idea_id and status = 'claimed' and due_at < now())
  );
$$;

-- =============================================================================
-- B3. Hourly housekeeping
-- =============================================================================
create function public.woi_follow_through_housekeeping()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t record;
  v_half integer := 0; v_due integer := 0; v_released integer := 0; v_stalled integer := 0;
  v_titles text;
begin
  -- Halfway nudge, unless they already checked in.
  for t in
    select * from public.plan_tasks
    where status = 'claimed' and due_at is not null and claimed_at is not null and claimed_by is not null
      and nudged_half_at is null and checkin_at is null
      and now() >= claimed_at + (due_at - claimed_at) / 2 and now() < due_at
  loop
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (t.claimed_by, null, 'task_checkin',
            format('Halfway check-in for "%s": on track, need help, or let it go? One tap on the task.', left(t.title, 120)),
            '/?idea=' || t.idea_id::text);
    update public.plan_tasks set nudged_half_at = now() where id = t.id;
    v_half := v_half + 1;
  end loop;

  -- Due date: one "still on it?".
  for t in
    select * from public.plan_tasks
    where status = 'claimed' and due_at is not null and claimed_by is not null and nudged_due_at is null and now() >= due_at
  loop
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (t.claimed_by, null, 'task_checkin',
            format('Still on "%s"? It was due today. Check in within 7 days or it opens up for someone else (no penalty).', left(t.title, 120)),
            '/?idea=' || t.idea_id::text);
    update public.plan_tasks set nudged_due_at = now() where id = t.id;
    v_due := v_due + 1;
  end loop;

  -- Seven quiet days after the due date: release, unless they checked in
  -- after it was due or proof is waiting.
  for t in
    select * from public.plan_tasks pt
    where pt.status = 'claimed' and pt.due_at is not null and pt.claimed_by is not null
      and now() >= pt.due_at + interval '7 days'
      and (pt.checkin_at is null or pt.checkin_at < pt.due_at)
      and not exists (select 1 from public.proofs pr where pr.task_id = pt.id and pr.status = 'pending')
  loop
    insert into public.task_releases (task_id, idea_id, user_id, reason) values (t.id, t.idea_id, t.claimed_by, 'quiet');
    update public.plan_tasks set status = 'open', claimed_by = null, claimed_at = null where id = t.id;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (t.claimed_by, null, 'task_released',
            format('"%s" is open again so someone else can pick it up. No penalty; you can claim it again any time.', left(t.title, 120)),
            '/?idea=' || t.idea_id::text);
    perform public.woi_notify_stewards(t.idea_id, 'task_released',
      format('"%s" went quiet past its due date and is open again.', left(t.title, 120)), t.claimed_by);
    v_released := v_released + 1;
  end loop;

  -- Ideas with a real plan and no confirmed work for 21 days: one nudge to the
  -- stewards every 21 days, with up to three open tasks to suggest.
  for t in
    select pl.idea_id, i.title from public.plans pl join public.ideas i on i.id = pl.idea_id
    where not pl.is_seed and not pl.paused
      and i.stage in ('planned', 'active', 'proven')
      and public.woi_idea_last_work(pl.idea_id) < now() - interval '21 days'
      and not exists (select 1 from public.idea_stall_nudges n where n.idea_id = pl.idea_id and n.nudged_at > now() - interval '21 days')
  loop
    select string_agg('"' || left(x.title, 60) || '"', ', ') into v_titles
    from (select title from public.plan_tasks where idea_id = t.idea_id and status = 'open' order by position limit 3) x;
    perform public.woi_notify_stewards(t.idea_id, 'idea_stalled',
      format('"%s" has had no confirmed work for 3 weeks. %s', left(t.title, 80),
             case when v_titles is null then 'Add a small task someone could do in an hour.'
                  else 'Ask someone to pick up ' || v_titles || '.' end));
    insert into public.idea_stall_nudges (idea_id, nudged_at) values (t.idea_id, now())
    on conflict (idea_id) do update set nudged_at = excluded.nudged_at;
    v_stalled := v_stalled + 1;
  end loop;

  return jsonb_build_object('halfway', v_half, 'due', v_due, 'released', v_released, 'stalled', v_stalled);
end $$;
revoke execute on function public.woi_follow_through_housekeeping() from public, anon, authenticated;

-- =============================================================================
-- Grants and schedules
-- =============================================================================
revoke execute on function public.woi_raid_shield_write() from public, anon, authenticated;
revoke execute on function public.woi_task_follow_through_columns() from public, anon, authenticated;
revoke execute on function public.woi_shield_can_manage_own(text, uuid, uuid) from public, anon;
revoke execute on function public.fetch_shield_queue(text, uuid) from public, anon;
revoke execute on function public.release_shield_post(text, uuid) from public, anon;
revoke execute on function public.set_calm_mode(text, uuid, boolean, integer, text) from public, anon;
revoke execute on function public.admin_raid_shields() from public, anon;
revoke execute on function public.task_checkin(uuid, text, text) from public, anon;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-detect-raids', '*/5 * * * *', 'select public.woi_detect_raids()');
    perform cron.schedule('woi-follow-through', '17 * * * *', 'select public.woi_follow_through_housekeeping()');
  end if;
exception when others then
  raise notice 'pg_cron schedules not created: %', sqlerrm;
end $$;
