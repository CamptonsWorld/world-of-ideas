-- =============================================================================
-- World of Ideas: the best ideas rise
-- =============================================================================
-- Votes and comments say people like an idea. Confirmed work says people are
-- building it. This migration lets the second count in the "For You" feed, and
-- shows who built an idea and what it built on.
--
--  * Two new feed weights (admins can change both on the Feed Ranking tab):
--      progress        points per person whose work on the idea someone else
--                      confirmed in the last 30 days, up to 10 people
--      work_freshness  how far confirmed work turns back an idea's clock
--    Work counts when: it is a done task, milestone, volunteer shift or
--    volunteer role; someone other than the worker confirmed it; it was not
--    reversed; and the worker's account is at least 7 days old and not banned.
--    People, not pieces of work, are counted, so one busy pair cannot push an
--    idea up on their own, and the clock only turns all the way back once 3 or
--    more different people are doing confirmed work.
--  * woi_idea_rank_scores and admin_feed_ranking_preview gain the new parts.
--  * get_idea_credits: everyone with confirmed work on an idea.
--  * get_idea_lineage: the chain of ideas a fork builds on, with each author
--    and license.
--
-- src/utils/feedRanking.js mirrors the score for the offline feed: keep the two
-- in step.
-- =============================================================================

insert into public.feed_ranking_weights
  (key, value, default_value, min_value, max_value, label, description, group_name, sort_order) values
  ('progress',       4, 4, 0, 20, 'Real progress',
   'Points per person whose work on the idea (a task, milestone, volunteer shift or role) someone else confirmed in the last 30 days, counting up to 10 people. Accounts under a week old do not count yet.',
   'Progress', 95),
  ('work_freshness', 1, 1, 0, 1,  'Work keeps ideas fresh',
   'How far confirmed work turns back an idea''s clock. At 1, an idea with 3 or more people doing confirmed work counts its age from the latest work; with 1 or 2 people, a third or two thirds of the way. 0 = off.',
   'Progress', 96)
on conflict (key) do nothing;

-- Confirmed work per idea in the last 30 days: how many different people, and
-- when the latest piece was confirmed. Internal: the feed and tests use it.
create function public.woi_idea_progress()
returns table (idea_id uuid, people integer, last_work_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.idea_id,
         count(distinct e.user_id)::integer,
         max(e.created_at)
  from public.impact_events e
  join public.profiles p on p.id = e.user_id
  where e.idea_id is not null
    and e.reversed_at is null
    and e.kind in ('task_done', 'milestone_done', 'volunteer_hours', 'role_completed')
    and e.confirmed_by is not null
    and e.confirmed_by <> e.user_id
    and e.created_at > now() - interval '30 days'
    and p.created_at <= now() - interval '7 days'
    and not p.is_banned
  group by e.idea_id;
$$;
revoke execute on function public.woi_idea_progress() from public, anon, authenticated;

-- The functions below change their result columns, so they are dropped and
-- made again. fetch_ranked_ideas and fetch_feed_rank call the scorer by name
-- and pick it up unchanged.
drop function public.admin_feed_ranking_preview(integer, boolean);
drop function public.woi_idea_rank_scores(text);

-- Every idea's score with its parts, for the feed and the admin preview.
-- Internal: reads staff-only tables, so only the feed functions call it.
create function public.woi_idea_rank_scores(p_category text default null)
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
        i.votes * w.votes + i.comment_count * w.comments + i.shares * w.shares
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
    left join progress g on g.idea_id = i.id
    left join public.profiles p on p.id = i.author_id
    left join public.idea_rank_overrides o on o.idea_id = i.id
    left join public.idea_ai_signals a on a.idea_id = i.id
    where p_category is null or i.category = p_category
  ),
  -- Confirmed work turns back the clock: the age used for decay moves toward
  -- the time since the latest work, by work_freshness x (people, up to 3) / 3.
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
  -- Diversity: the 2nd idea by an author keeps (1 - author_repeat) of its
  -- score, the 3rd (1 - author_repeat)^2, and so on; likewise per category.
  -- Hidden ideas are left out first so they do not push others down.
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

-- Feed preview with every part of the score, plus overrides and AI signals.
create function public.admin_feed_ranking_preview(p_limit integer default 50, p_include_hidden boolean default true)
returns table (
  idea_id uuid, title text, author_name text, category text, created_at timestamptz,
  rank integer, score numeric, pinned boolean, pin_until timestamptz, hidden boolean, boost numeric,
  engagement numeric, quality_pts numeric, completeness_pts numeric, reputation_pts numeric,
  new_author_pts numeric, progress_pts numeric, progress_people integer, last_work_hours numeric,
  age_hours numeric, time_decay numeric, spam_mult numeric, diversity_mult numeric,
  ai_quality numeric, ai_spam_risk numeric, ai_flags text[], ai_tags text[], ai_reason text, ai_scanned_at timestamptz,
  override_note text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  return query
  select r.idea_id, i.title, i.author_name, i.category, i.created_at,
         (row_number() over (order by r.hidden, r.pinned desc, r.score desc, i.created_at desc))::integer,
         round(r.score, 4), r.pinned, o.pin_until, r.hidden, r.boost,
         round(r.engagement, 2), round(r.quality_pts, 2), round(r.completeness_pts, 2), round(r.reputation_pts, 2),
         round(r.new_author_pts, 2), round(r.progress_pts, 2), r.progress_people, round(r.last_work_hours, 1),
         round(r.age_hours, 1), round(r.time_decay, 5), round(r.spam_mult, 3), round(r.diversity_mult, 3),
         a.quality, a.spam_risk, a.abuse_flags, a.suggested_tags, a.reason, a.scanned_at,
         o.note
  from public.woi_idea_rank_scores(null) r
  join public.ideas i on i.id = r.idea_id
  left join public.idea_rank_overrides o on o.idea_id = r.idea_id
  left join public.idea_ai_signals a on a.idea_id = r.idea_id
  where p_include_hidden or not r.hidden
  order by 6
  limit least(greatest(coalesce(p_limit, 50), 1), 500);
end $$;

-- -----------------------------------------------------------------------------
-- Credits: everyone whose work on this idea someone else confirmed, most
-- points first. Runs as the caller, so it shows only what they can already
-- read (impact events are public unless reversed).
-- -----------------------------------------------------------------------------
create function public.get_idea_credits(p_idea_id uuid, p_limit integer default 50)
returns table (
  user_id uuid, display_name text, avatar_url text,
  points integer, pieces integer, kinds text[], first_at timestamptz, last_at timestamptz
)
language sql stable set search_path = public as $$
  select e.user_id,
         coalesce(p.display_name, p.username, 'Member'),
         p.avatar_url,
         sum(e.points)::integer,
         count(*)::integer,
         array_agg(distinct e.kind order by e.kind),
         min(e.created_at),
         max(e.created_at)
  from public.impact_events e
  join public.profiles p on p.id = e.user_id and not p.is_banned
  where e.idea_id = p_idea_id
    and e.reversed_at is null
    and e.points > 0
    and e.kind in ('task_done', 'milestone_done', 'volunteer_hours', 'role_completed')
    and e.confirmed_by is not null
    and e.confirmed_by <> e.user_id
  group by e.user_id, p.display_name, p.username, p.avatar_url
  order by sum(e.points) desc, min(e.created_at)
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

-- The ideas a fork builds on, nearest first (depth 1 = the idea it was forked
-- from). Runs as the caller, so an idea they can't read ends the trail.
create function public.get_idea_lineage(p_idea_id uuid)
returns table (
  depth integer, idea_id uuid, title text, author_id uuid, author_name text,
  license text, created_at timestamptz
)
language sql stable set search_path = public as $$
  with recursive trail as (
    select 1 as depth, i.forked_from as next_id, array[i.id] as seen
    from public.ideas i where i.id = p_idea_id and i.forked_from is not null
    union all
    select t.depth + 1, i.forked_from, t.seen || i.id
    from trail t
    join public.ideas i on i.id = t.next_id
    where i.forked_from is not null and not (i.forked_from = any (t.seen || i.id)) and t.depth < 20
  )
  select t.depth, i.id, i.title, i.author_id,
         coalesce(p.display_name, p.username, i.author_name, 'Member'),
         i.license, i.created_at
  from trail t
  join public.ideas i on i.id = t.next_id
  left join public.profiles p on p.id = i.author_id
  order by t.depth;
$$;
