-- World of Ideas: realistic views, comments and shares on the demo content.
--
-- The demo ideas come with vote counts, but on their own they showed next to
-- 0 views, 0 shares and a comment or two, which no real post ever has. This
-- fills in the other counters from the votes, the way they tend to relate on
-- real social and idea sites:
--
--   views     Only a few viewers ever vote. Small posts are seen mostly by
--             engaged regulars (about 1 vote per 10 views); big posts reach
--             casual readers, so it falls to about 1 per 20.
--   comments  The real comment rows. seed_comments.sql writes as many demo
--             comments as the model gives (about 5 to 6 per 100 votes, more on
--             debate topics), so the count always matches what an idea shows.
--   shares    About 1 per 100 views, more for hopeful, practical, visual topics.
--   guides    Read far more than voted on: about 1 vote per 30 views.
--   threads   Forum threads are for talking: about 1 reply per 2 votes.
--
-- Each number gets a fixed wobble from the row's id, so no two ideas share the
-- exact same ratios. src/utils/mockEngagement.js holds the same formula for the
-- in-browser mock data; keep the two in step.
--
-- Run after seed.sql, seed_solarpunk.sql and seed_comments.sql. Safe to run
-- more than once: views and shares only ever go up, and comments are counted
-- from the rows, so real activity on a demo idea is never wiped. Only is_seed
-- rows are touched, and remove_seed.sql removes them as usual.

-- Shares per view by category (1 = average), as SHARE_LEAN in mockEngagement.js.
with lean(category, share_lean) as (values
  ('food', 1.3), ('ecology', 1.3), ('offgrid', 1.3), ('sustainability', 1.2), ('health', 1.2),
  ('arts', 1.2), ('energy', 1.15), ('urban', 1.1), ('education', 1.1), ('philanthropy', 1.1),
  ('philosophy', 0.85), ('policy', 0.9), ('spiritual', 0.85), ('gaming', 0.9), ('economics', 0.9)
),
base as (
  select i.id,
         greatest(i.votes, 0)::numeric as v,
         coalesce(l.share_lean, 1) as share_lean,
         (abs(hashtext(i.id::text || ':views')) % 100000) / 100000.0 as u_views,
         (abs(hashtext(i.id::text || ':shares')) % 100000) / 100000.0 as u_shares
  from public.ideas i
  left join lean l on l.category = lower(i.category)
  where i.is_seed
),
modeled as (
  select b.*,
         greatest(b.v, round(b.v
           / least(0.14, greatest(0.025, 0.085 * power((b.v + 20) / 100.0, -0.18)))
           * (0.8 + 0.45 * b.u_views))) as views
  from base b
)
update public.ideas i set
  view_count    = greatest(i.view_count, m.views::int),
  comment_count = (select count(*) from public.idea_comments c where c.idea_id = i.id),
  shares        = greatest(i.shares, least(m.v, round(m.views * 0.009 * m.share_lean * (0.7 + 0.7 * m.u_shares)))::int)
from modeled m
where i.id = m.id;

update public.guides g set
  views = greatest(g.views, round(greatest(g.votes, 0) / 0.035
            * (0.8 + 0.45 * (abs(hashtext(g.id::text || ':views')) % 100000) / 100000.0))::int)
where g.is_seed;

update public.discussions d set
  comments = greatest(d.comments, case when d.votes <= 0 then 0 else greatest(1, round(d.votes * 0.45
               * (0.7 + 0.65 * (abs(hashtext(d.id::text || ':replies')) % 100000) / 100000.0)))::int end)
where d.is_seed;
