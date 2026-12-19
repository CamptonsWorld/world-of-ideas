-- =============================================================================
-- World of Ideas: Spread, a score for bringing people to ideas
-- =============================================================================
-- Spread sits next to impact points. It rewards getting ideas in front of
-- people who then take part, and writing comments other members find useful.
-- Like impact points it can't be bought, sent or turned into coins. It does not
-- count toward Trust: Trust stays confirmed work only.
--
-- What earns Spread, and why each rule is hard to farm:
--  * share_engaged (3): someone opened your share link and within 7 days voted
--    for, commented on or joined that idea or club. Only accounts at least 7
--    days old count, one credit per person per idea or club (the latest link
--    they opened wins), and one person can earn you this at most 3 times in 30
--    days.
--  * member_brought (25): someone who made their account after opening your link
--    gets their first confirmed work, confirmed by someone other than you.
--  * comment_upvoted (1): an account at least 3 days old upvoted your comment.
--    Up to 10 a comment and 5 from the same person in 30 days. Taking the vote
--    back (or the comment being deleted) takes the point back.
-- Daily caps: 30 from shares and 30 from comment upvotes. Clicks, views and
-- share-button taps never count. Blocked pairs and banned accounts never earn.
-- Demo events (is_seed) never use up anyone's limits.
--
--   share_codes     each member's short code for their share links (?r=<code>)
--   share_arrivals  "this member opened that member's link to this idea"
--   spread_events   append-only record of every point, reversible
--   profiles.spread_points  cached all-time total (the events are the truth)
-- =============================================================================

create table public.share_codes (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  code       text not null unique check (code ~ '^[a-z0-9]{6,16}$'),
  created_at timestamptz not null default now()
);

create table public.share_arrivals (
  id          uuid primary key default gen_random_uuid(),
  sharer_id   uuid not null references public.profiles(id) on delete cascade,
  visitor_id  uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('idea', 'club', 'profile')),
  target_id   uuid not null,
  new_member  boolean not null default false,
  engaged_at  timestamptz,
  created_at  timestamptz not null default now(),
  unique (sharer_id, visitor_id, kind, target_id),
  check (sharer_id <> visitor_id)
);
create index idx_share_arrivals_visitor on public.share_arrivals (visitor_id, kind, target_id, created_at desc);
create index idx_share_arrivals_sharer on public.share_arrivals (sharer_id, created_at desc);

create table public.spread_events (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  kind           text not null check (kind in ('share_engaged', 'member_brought', 'comment_upvoted')),
  points         integer not null check (points > 0),
  source_type    text not null,
  source_id      uuid not null,
  actor_id       uuid not null references public.profiles(id) on delete cascade,
  idea_id        uuid references public.ideas(id) on delete set null,
  is_seed        boolean not null default false,
  reversed_at    timestamptz,
  reverse_reason text,
  created_at     timestamptz not null default now(),
  unique (user_id, kind, source_type, source_id, actor_id)
);
create index idx_spread_events_user on public.spread_events (user_id, created_at desc) where reversed_at is null;
create index idx_spread_events_recent on public.spread_events (created_at desc) where reversed_at is null;
create index idx_spread_events_source on public.spread_events (source_type, source_id);
create index idx_spread_events_actor on public.spread_events (actor_id, user_id, created_at desc);

alter table public.profiles add column spread_points integer not null default 0;

-- The browser can't write the cached total.
create function public.woi_protect_profile_spread()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.spread_points := 0; else new.spread_points := old.spread_points; end if;
  end if;
  return new;
end $$;
create trigger trg_profiles_protect_spread
  before insert or update on public.profiles
  for each row execute function public.woi_protect_profile_spread();

-- --- Awards ---------------------------------------------------------------------
create function public.woi_award_spread(
  p_user uuid, p_kind text, p_points integer, p_source_type text, p_source_id uuid, p_actor uuid, p_idea_id uuid default null
) returns integer language plpgsql security definer set search_path = public as $$
declare v_today integer; v_pair integer; v_max_pair integer; v_points integer;
begin
  if p_user is null or p_actor is null or p_user = p_actor or coalesce(p_points, 0) <= 0 then return 0; end if;
  if exists (select 1 from public.profiles where id in (p_user, p_actor) and is_banned) then return 0; end if;
  if exists (select 1 from public.user_blocks
             where (blocker_id = p_user and blocked_id = p_actor) or (blocker_id = p_actor and blocked_id = p_user)) then
    return 0;
  end if;
  -- The same person can only do so much for you in 30 days.
  if p_kind in ('share_engaged', 'comment_upvoted') then
    select count(*) into v_pair from public.spread_events
    where user_id = p_user and actor_id = p_actor and kind = p_kind and reversed_at is null and not is_seed
      and created_at > now() - interval '30 days';
    v_max_pair := case p_kind when 'share_engaged' then 3 else 5 end;
    if v_pair >= v_max_pair then return 0; end if;
    -- Daily cap for each kind (member_brought needs confirmed work, so it has none).
    select coalesce(sum(points), 0) into v_today from public.spread_events
    where user_id = p_user and kind = p_kind and reversed_at is null and not is_seed and created_at > now() - interval '1 day';
    if v_today + p_points > 30 then return 0; end if;
  end if;

  insert into public.spread_events (user_id, kind, points, source_type, source_id, actor_id, idea_id)
  values (p_user, p_kind, p_points, p_source_type, p_source_id, p_actor, p_idea_id)
  on conflict (user_id, kind, source_type, source_id, actor_id) do update
    set reversed_at = null, reverse_reason = null, points = excluded.points, created_at = now()
    where public.spread_events.reversed_at is not null
  returning points into v_points;
  if v_points is null then return 0; end if;
  update public.profiles set spread_points = spread_points + v_points where id = p_user;
  return v_points;
end $$;

create function public.woi_reverse_spread(p_where_kind text, p_source_type text, p_source_id uuid, p_actor uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  with r as (
    update public.spread_events set reversed_at = now(), reverse_reason = p_reason
    where kind = p_where_kind and source_type = p_source_type and source_id = p_source_id
      and (p_actor is null or actor_id = p_actor) and reversed_at is null
    returning user_id, points
  )
  update public.profiles p set spread_points = greatest(0, p.spread_points - s.total)
  from (select user_id, sum(points) total from r group by user_id) s where p.id = s.user_id;
end $$;

-- Moderators take back points that were gamed.
create function public.reverse_spread(p_event_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.spread_events;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only moderators can take back points'; end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'write a short reason'; end if;
  update public.spread_events set reversed_at = now(), reverse_reason = trim(p_reason)
  where id = p_event_id and reversed_at is null returning * into v;
  if v.id is null then raise exception 'nothing to take back'; end if;
  update public.profiles set spread_points = greatest(0, spread_points - v.points) where id = v.user_id;
end $$;

-- --- Share links -------------------------------------------------------------------
create function public.get_my_share_code()
returns text language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if auth.uid() is null then return null; end if;
  select code into v from public.share_codes where user_id = auth.uid();
  while v is null loop
    begin
      insert into public.share_codes (user_id, code) values (auth.uid(), substr(md5(gen_random_uuid()::text), 1, 8))
      returning code into v;
    exception when unique_violation then
      select code into v from public.share_codes where user_id = auth.uid();
    end;
  end loop;
  return v;
end $$;

-- Called by the browser once someone signed in has opened a link with ?r=<code>
-- (straight away, or after they sign up). p_seen_at is when they first opened
-- it; it only decides whether they count as a new member.
create function public.record_share_arrival(p_code text, p_kind text, p_target uuid, p_seen_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_sharer uuid; v_seen timestamptz; v_created timestamptz; v_new boolean; v_id uuid; v_exists boolean;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select user_id into v_sharer from public.share_codes where code = lower(trim(coalesce(p_code, '')));
  if v_sharer is null or v_sharer = auth.uid() or p_target is null or p_kind not in ('idea', 'club', 'profile') then
    return jsonb_build_object('recorded', false);
  end if;
  v_exists := case p_kind
                when 'idea' then exists (select 1 from public.ideas where id = p_target)
                when 'club' then exists (select 1 from public.groups where id = p_target)
                else exists (select 1 from public.profiles where id = p_target) end;
  if not v_exists then return jsonb_build_object('recorded', false); end if;
  if (select count(*) from public.share_arrivals where visitor_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('recorded', false);
  end if;

  v_seen := least(now(), greatest(coalesce(p_seen_at, now()), now() - interval '7 days'));
  select created_at into v_created from public.profiles where id = auth.uid();
  v_new := v_created >= v_seen - interval '10 minutes'
           and not exists (select 1 from public.share_arrivals where visitor_id = auth.uid() and new_member);

  insert into public.share_arrivals (sharer_id, visitor_id, kind, target_id, new_member)
  values (v_sharer, auth.uid(), p_kind, p_target, v_new)
  on conflict (sharer_id, visitor_id, kind, target_id) do update set created_at = now(), engaged_at = null
    where public.share_arrivals.engaged_at is null
  returning id into v_id;

  if v_id is not null and v_new then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_sharer, null, 'spread_new_member',
      'Someone joined World of Ideas through your link. When they finish their first confirmed task, you get 25 Spread points.',
      '/?board=spread');
  end if;
  return jsonb_build_object('recorded', v_id is not null, 'new_member', v_id is not null and v_new);
end $$;

-- Someone took part in an idea or club: credit the latest link that brought them.
create function public.woi_spread_engage(p_user uuid, p_kind text, p_target uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.share_arrivals; v_age interval; v_title text; v_points integer;
begin
  if p_user is null or p_target is null then return; end if;
  select * into a from public.share_arrivals
  where visitor_id = p_user and kind = p_kind and target_id = p_target and engaged_at is null
    and created_at > now() - interval '7 days'
  order by created_at desc limit 1;
  if a.id is null then return; end if;
  update public.share_arrivals set engaged_at = now()
  where visitor_id = p_user and kind = p_kind and target_id = p_target and engaged_at is null;

  select now() - created_at into v_age from public.profiles where id = p_user;
  if v_age < interval '7 days' then return; end if; -- new accounts pay out through member_brought instead
  v_points := public.woi_award_spread(a.sharer_id, 'share_engaged', 3, 'share_arrival', a.id, p_user,
                                      case when p_kind = 'idea' then p_target end);
  if v_points > 0 then
    if p_kind = 'idea' then select title into v_title from public.ideas where id = p_target;
    else select name into v_title from public.groups where id = p_target; end if;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (a.sharer_id, null, 'spread_points',
      'Someone you shared "' || coalesce(v_title, 'an idea') || '" with joined in. +' || v_points || ' Spread.',
      case when p_kind = 'idea' then '/?idea=' || p_target else '/?club=' || p_target end);
  end if;
end $$;

create function public.woi_spread_on_idea_vote()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.direction = 1 and (tg_op = 'INSERT' or old.direction is distinct from 1) then
    perform public.woi_spread_engage(new.user_id, 'idea', new.idea_id);
  end if;
  return null;
end $$;
create trigger trg_idea_votes_spread after insert or update of direction on public.idea_votes
  for each row execute function public.woi_spread_on_idea_vote();

create function public.woi_spread_on_idea_comment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_spread_engage(new.user_id, 'idea', new.idea_id);
  return null;
end $$;
create trigger trg_idea_comments_spread after insert on public.idea_comments
  for each row execute function public.woi_spread_on_idea_comment();

create function public.woi_spread_on_commitment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_spread_engage(new.user_id, case new.space_type when 'group' then 'club' else 'idea' end, new.space_id);
  return null;
end $$;
create trigger trg_commitments_spread after insert on public.commitments
  for each row execute function public.woi_spread_on_commitment();

-- A new member's first confirmed work pays whoever brought them.
create function public.woi_spread_on_impact()
returns trigger language plpgsql security definer set search_path = public as $$
declare a public.share_arrivals; v_points integer; v_name text;
begin
  if new.confirmed_by is null or new.points <= 0 then return null; end if;
  select * into a from public.share_arrivals where visitor_id = new.user_id and new_member order by created_at limit 1;
  if a.id is null or a.sharer_id = new.confirmed_by then return null; end if;
  v_points := public.woi_award_spread(a.sharer_id, 'member_brought', 25, 'member', new.user_id, new.user_id, new.idea_id);
  if v_points > 0 then
    select display_name into v_name from public.profiles where id = new.user_id;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (a.sharer_id, new.user_id, 'spread_points',
      coalesce(v_name, 'Someone') || ', who joined through your link, finished their first confirmed task. +' || v_points || ' Spread.',
      '/?board=spread');
  end if;
  return null;
end $$;
create trigger trg_impact_events_spread after insert on public.impact_events
  for each row execute function public.woi_spread_on_impact();

-- --- Comment upvotes ------------------------------------------------------------------
-- One trigger for both comment tables (idea comments vote with `direction`,
-- discussion comments with `vote_type`).
create function public.woi_spread_on_comment_vote()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_src text := tg_argv[0];
  v_new_up boolean := false; v_old_up boolean := false;
  v_voter uuid; v_comment uuid; v_author uuid; v_idea uuid; v_age interval; v_on_comment integer;
begin
  if tg_op <> 'DELETE' then
    v_new_up := coalesce((to_jsonb(new) ->> 'direction'), (to_jsonb(new) ->> 'vote_type'))::integer = 1;
    v_voter := new.user_id; v_comment := new.comment_id;
  end if;
  if tg_op <> 'INSERT' then
    v_old_up := coalesce((to_jsonb(old) ->> 'direction'), (to_jsonb(old) ->> 'vote_type'))::integer = 1;
    v_voter := old.user_id; v_comment := old.comment_id;
  end if;
  if v_old_up and not v_new_up then
    perform public.woi_reverse_spread('comment_upvoted', v_src, v_comment, v_voter, 'vote taken back');
  elsif v_new_up and not v_old_up then
    if v_src = 'idea_comment' then
      select user_id, idea_id into v_author, v_idea from public.idea_comments where id = v_comment;
    else
      select user_id into v_author from public.discussion_comments where id = v_comment;
    end if;
    select now() - created_at into v_age from public.profiles where id = v_voter;
    if v_author is null or coalesce(v_age, interval '0') < interval '3 days' then return null; end if;
    select count(*) into v_on_comment from public.spread_events
    where kind = 'comment_upvoted' and source_type = v_src and source_id = v_comment and reversed_at is null and not is_seed;
    if v_on_comment >= 10 then return null; end if;
    perform public.woi_award_spread(v_author, 'comment_upvoted', 1, v_src, v_comment, v_voter, v_idea);
  end if;
  return null;
end $$;
create trigger trg_idea_comment_votes_spread after insert or update or delete on public.idea_comment_votes
  for each row execute function public.woi_spread_on_comment_vote('idea_comment');
create trigger trg_discussion_comment_votes_spread after insert or update or delete on public.discussion_comment_votes
  for each row execute function public.woi_spread_on_comment_vote('discussion_comment');

-- --- Reading -----------------------------------------------------------------------------
create function public.get_spread_board(p_period text default 'week', p_limit integer default 50)
returns table (rank integer, id text, name text, avatar text, points integer, brought integer, upvotes integer)
language sql stable security definer set search_path = public as $$
  with board as (
    select e.user_id, sum(e.points)::integer as points,
           count(*) filter (where e.kind in ('share_engaged', 'member_brought'))::integer as brought,
           count(*) filter (where e.kind = 'comment_upvoted')::integer as upvotes
    from public.spread_events e
    join public.profiles p on p.id = e.user_id and not p.is_banned
    where e.reversed_at is null
      and e.created_at > case p_period when 'week' then now() - interval '7 days'
                                       when 'month' then now() - interval '30 days'
                                       else '-infinity'::timestamptz end
    group by e.user_id
  )
  select (row_number() over (order by b.points desc, b.brought desc, p.display_name))::integer,
         b.user_id::text, p.display_name, p.avatar_url, b.points, b.brought, b.upvotes
  from board b join public.profiles p on p.id = b.user_id
  order by b.points desc, b.brought desc, p.display_name
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

-- The signed-in person's Spread: total, rank in the period, what it came from,
-- people on their way (joined through a link, no confirmed work yet), and the
-- recent events without saying who the other person was.
create function public.get_my_spread(p_period text default 'week')
returns jsonb language sql stable security definer set search_path = public as $$
  with totals as (
    select e.user_id, sum(e.points)::integer as points
    from public.spread_events e join public.profiles p on p.id = e.user_id and not p.is_banned
    where e.reversed_at is null
      and e.created_at > case p_period when 'week' then now() - interval '7 days'
                                       when 'month' then now() - interval '30 days'
                                       else '-infinity'::timestamptz end
    group by e.user_id
  ), mine as (select points from totals where user_id = auth.uid())
  select case when auth.uid() is null then null else jsonb_build_object(
    'points', coalesce((select points from mine), 0),
    'rank', case when exists (select 1 from mine) then (select 1 + count(*) from totals where points > (select points from mine)) end,
    'ranked', (select count(*) from totals),
    'total', (select spread_points from public.profiles where id = auth.uid()),
    'counts', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (
                 select kind, count(*) n from public.spread_events
                 where user_id = auth.uid() and reversed_at is null group by kind) k),
    'on_their_way', (select count(*) from public.share_arrivals a
                     where a.sharer_id = auth.uid() and a.new_member
                       and not exists (select 1 from public.spread_events e where e.user_id = auth.uid()
                                       and e.kind = 'member_brought' and e.actor_id = a.visitor_id)),
    'recent', (select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) from (
                 select e.kind, e.points, e.created_at, e.idea_id, i.title as idea_title
                 from public.spread_events e left join public.ideas i on i.id = e.idea_id
                 where e.user_id = auth.uid() and e.reversed_at is null
                 order by e.created_at desc limit 10) r)
  ) end;
$$;

-- Moderators checking a score for gaming see every event, with who triggered it.
create function public.list_spread_events(p_user_id uuid, p_limit integer default 50)
returns table (id uuid, kind text, points integer, created_at timestamptz, actor_id uuid, actor_name text,
               actor_joined timestamptz, idea_id uuid, reversed_at timestamptz, reverse_reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only moderators can see this'; end if;
  return query
    select e.id, e.kind, e.points, e.created_at, e.actor_id, a.display_name, a.created_at, e.idea_id, e.reversed_at, e.reverse_reason
    from public.spread_events e join public.profiles a on a.id = e.actor_id
    where e.user_id = p_user_id
    order by e.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- --- Security --------------------------------------------------------------------------------
-- No direct reads: the tables say who opened whose link. The functions above
-- return totals and the person's own events without the other person's name.
alter table public.share_codes enable row level security;
alter table public.share_arrivals enable row level security;
alter table public.spread_events enable row level security;
create policy share_codes_select_own on public.share_codes for select using (user_id = auth.uid());
revoke all on public.share_codes, public.share_arrivals, public.spread_events from anon, authenticated;
grant select on public.share_codes to authenticated;
grant all on public.share_codes, public.share_arrivals, public.spread_events to service_role;

revoke execute on function
  public.woi_protect_profile_spread(),
  public.woi_award_spread(uuid, text, integer, text, uuid, uuid, uuid),
  public.woi_reverse_spread(text, text, uuid, uuid, text),
  public.reverse_spread(uuid, text), public.get_my_share_code(),
  public.record_share_arrival(text, text, uuid, timestamptz),
  public.woi_spread_engage(uuid, text, uuid),
  public.woi_spread_on_idea_vote(), public.woi_spread_on_idea_comment(), public.woi_spread_on_commitment(),
  public.woi_spread_on_impact(), public.woi_spread_on_comment_vote(),
  public.get_spread_board(text, integer), public.get_my_spread(text), public.list_spread_events(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.get_spread_board(text, integer), public.get_my_spread(text) to anon, authenticated;
grant execute on function
  public.reverse_spread(uuid, text), public.get_my_share_code(), public.record_share_arrival(text, text, uuid, timestamptz),
  public.list_spread_events(uuid, integer)
  to authenticated;
