-- World of Ideas: example AI discussion summaries on demo ideas and one forum
-- thread, so the "What people are saying" card has something to show.
--
-- Run after seed.sql and seed_commons.sql. Rows are marked is_seed (shown with
-- an "Example" label, never sent to Claude), so remove_seed.sql takes them
-- away. Safe to run more than once.

with s(n, target_type, target_id, mood, counts, summary, themes, questions, suggestions, concerns, source_count, hours_ago) as (values
  (1, 'idea', md5('woi-seed-idea-1')::uuid, 'mostly_positive', '{"positive": 21, "neutral": 9, "critical": 6}'::jsonb,
   'Most people like the plug-together idea and want an open connector spec so tiles from different makers work together. The main doubt is the "no permits" promise: several point to plug-in balcony solar rules as a model, and a few warn that joining the grid still needs a utility''s sign-off in most places.',
   jsonb_build_array(
     jsonb_build_object('label', 'Open connector spec', 'count', 9, 'mood', 'positive'),
     jsonb_build_object('label', 'Permits and utility rules', 'count', 8, 'mood', 'critical'),
     jsonb_build_object('label', 'Battery safety', 'count', 5, 'mood', 'neutral'),
     jsonb_build_object('label', 'Cost per tile', 'count', 4, 'mood', 'neutral')),
   jsonb_build_array(
     jsonb_build_object('text', 'Which places already allow plug-in balcony solar without a permit?', 'comment_id', md5('woi-seed-comment-1')::uuid, 'answered', true),
     jsonb_build_object('text', 'What happens to the strip when one tile fails?', 'answered', false),
     jsonb_build_object('text', 'Is there a target price per tile?', 'answered', false)),
   jsonb_build_array(
     jsonb_build_object('text', 'Publish the tile connector as an open spec so makers can build compatible tiles', 'comment_id', md5('woi-seed-comment-2')::uuid, 'count', 6),
     jsonb_build_object('text', 'Start with a balcony-sized kit that fits existing plug-in rules', 'count', 4),
     jsonb_build_object('text', 'Put a fuse or breaker on every tile', 'count', 3)),
   jsonb_build_array(
     jsonb_build_object('text', 'Joining the grid still needs utility approval in most places'),
     jsonb_build_object('text', 'Cheap tiles without certified parts could be a fire risk')),
   36, 3),
  (2, 'idea', md5('woi-seed-idea-6')::uuid, 'mixed', '{"positive": 38, "neutral": 14, "critical": 27}'::jsonb,
   'People broadly agree that after-hours email is a real problem but split on a flat ban. Supporters point to right-to-disconnect laws already in place in France, Portugal and Australia; critics worry about on-call jobs, time zones and small businesses. The most liked middle ground is an opt-in with extra pay for on-call roles.',
   jsonb_build_array(
     jsonb_build_object('label', 'Laws in other countries', 'count', 12, 'mood', 'positive'),
     jsonb_build_object('label', 'On-call and shift work', 'count', 11, 'mood', 'critical'),
     jsonb_build_object('label', 'Time zones and remote teams', 'count', 8, 'mood', 'critical'),
     jsonb_build_object('label', 'Fines paid to employees', 'count', 6, 'mood', 'neutral')),
   jsonb_build_array(
     jsonb_build_object('text', 'How would this work for on-call roles?', 'comment_id', md5('woi-seed-comment-5')::uuid, 'answered', false),
     jsonb_build_object('text', 'Would it cover contractors and gig workers?', 'answered', false),
     jsonb_build_object('text', 'Who enforces it: a labour board or the courts?', 'answered', true)),
   jsonb_build_array(
     jsonb_build_object('text', 'Allow opt-in on-call time with extra pay', 'comment_id', md5('woi-seed-comment-5')::uuid, 'count', 9),
     jsonb_build_object('text', 'Pilot it in public-sector jobs first', 'count', 5),
     jsonb_build_object('text', 'Count quiet hours in the employee''s own time zone', 'count', 4)),
   jsonb_build_array(
     jsonb_build_object('text', 'Small businesses may struggle with a fixed cut-off time'),
     jsonb_build_object('text', 'A flat 6 pm rule does not fit shift workers')),
   79, 5),
  (3, 'idea', md5('woi-seed-idea-19')::uuid, 'positive', '{"positive": 17, "neutral": 6, "critical": 2}'::jsonb,
   'Readers love that the designs are free and already tested, and the greywater section gets the most praise. The main requests are a cold-climate version and notes on building codes by region, since that is where most builds stall.',
   jsonb_build_array(
     jsonb_build_object('label', 'Greywater system', 'count', 7, 'mood', 'positive'),
     jsonb_build_object('label', 'Cold climates', 'count', 5, 'mood', 'neutral'),
     jsonb_build_object('label', 'Building codes', 'count', 5, 'mood', 'neutral'),
     jsonb_build_object('label', 'Recycled materials', 'count', 4, 'mood', 'positive')),
   jsonb_build_array(
     jsonb_build_object('text', 'Could there be a cold-climate version?', 'comment_id', md5('woi-seed-comment-3')::uuid, 'answered', false),
     jsonb_build_object('text', 'Which regions have approved an earthship build?', 'answered', false)),
   jsonb_build_array(
     jsonb_build_object('text', 'Add a cold-climate version with more insulation', 'comment_id', md5('woi-seed-comment-3')::uuid, 'count', 5),
     jsonb_build_object('text', 'Add building code notes for each region', 'comment_id', md5('woi-seed-comment-4')::uuid, 'count', 4)),
   jsonb_build_array(
     jsonb_build_object('text', 'Tyre walls may not pass code in some places')),
   25, 8),
  (4, 'thread', md5('woi-seed-forum-5')::uuid, 'positive', '{"positive": 11, "neutral": 3, "critical": 0}'::jsonb,
   'People want practical, low-cost builds first. Water filters and community fridges come up most, then a neonatal incubator and tool libraries. Several offer to write or test a page.',
   jsonb_build_array(
     jsonb_build_object('label', 'Water filters', 'count', 5, 'mood', 'positive'),
     jsonb_build_object('label', 'Community fridges', 'count', 4, 'mood', 'positive'),
     jsonb_build_object('label', 'Medical devices', 'count', 2, 'mood', 'neutral')),
   jsonb_build_array(
     jsonb_build_object('text', 'Who checks that a blueprint is safe before it is published?', 'answered', true)),
   jsonb_build_array(
     jsonb_build_object('text', 'A low-cost incubator for neonatal care', 'comment_id', md5('woi-seed-forum-reply-4')::uuid, 'count', 2),
     jsonb_build_object('text', 'Start a tool-library page with a lending checklist', 'count', 2)),
   '[]'::jsonb,
   14, 6)
),
ins as (
  insert into public.ai_summaries (id, target_type, target_id, enabled, status, summary, mood, counts, themes, questions, suggestions, concerns,
                                   source_count, model, generated_at, requested_at, accurate, inaccurate, is_seed, created_at, updated_at)
  select md5('woi-seed-summary-' || s.n)::uuid, s.target_type, s.target_id, true, 'ready', s.summary, s.mood, s.counts, s.themes,
         s.questions, s.suggestions, s.concerns, s.source_count, 'claude-opus-5-5',
         now() - (s.hours_ago * interval '1 hour'), null, 4 + s.n, case when s.n = 2 then 2 else 0 end, true,
         now() - interval '10 days', now() - (s.hours_ago * interval '1 hour')
  from s
  where (s.target_type = 'idea' and exists (select 1 from public.ideas i where i.id = s.target_id))
     or (s.target_type = 'thread' and exists (select 1 from public.discussions d where d.id = s.target_id))
  on conflict (target_type, target_id) do nothing
  returning id, target_id
)
-- How the mood moved: a few earlier snapshots, then today's.
insert into public.ai_summary_history (summary_id, mood, counts, source_count, created_at)
select ins.id, h.mood, h.counts, h.source_count, now() - (h.days_ago * interval '1 day')
from ins join (values
  (md5('woi-seed-idea-1')::uuid, 'mixed', '{"positive": 6, "neutral": 4, "critical": 4}'::jsonb, 14, 9),
  (md5('woi-seed-idea-1')::uuid, 'mostly_positive', '{"positive": 13, "neutral": 6, "critical": 5}'::jsonb, 24, 5),
  (md5('woi-seed-idea-1')::uuid, 'mostly_positive', '{"positive": 21, "neutral": 9, "critical": 6}'::jsonb, 36, 0),
  (md5('woi-seed-idea-6')::uuid, 'mostly_critical', '{"positive": 9, "neutral": 4, "critical": 15}'::jsonb, 28, 8),
  (md5('woi-seed-idea-6')::uuid, 'mixed', '{"positive": 22, "neutral": 9, "critical": 21}'::jsonb, 52, 4),
  (md5('woi-seed-idea-6')::uuid, 'mixed', '{"positive": 38, "neutral": 14, "critical": 27}'::jsonb, 79, 0),
  (md5('woi-seed-idea-19')::uuid, 'positive', '{"positive": 9, "neutral": 3, "critical": 1}'::jsonb, 13, 6),
  (md5('woi-seed-idea-19')::uuid, 'positive', '{"positive": 17, "neutral": 6, "critical": 2}'::jsonb, 25, 0),
  (md5('woi-seed-forum-5')::uuid, 'positive', '{"positive": 11, "neutral": 3, "critical": 0}'::jsonb, 14, 0)
) as h(target_id, mood, counts, source_count, days_ago) on h.target_id = ins.target_id;
