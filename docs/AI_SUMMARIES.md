# AI discussion summaries ("What people are saying")

A short summary of the discussion on an idea or a long forum thread, written by
Claude from public comments. It shows the overall mood, the main themes, open
questions (and whether someone answered them), suggestions people made and the
concerns they raised. It is **opt-in per post**: nothing is summarised until
the idea's author (or staff) turns it on.

Switch: `idea_summaries` (Admin → Founder home → Launch → Feature switches).
Starts off. Staff see it at Founding members, everyone at Launch ready.

## Where it shows

- **Idea page, Details tab:** a short card (mood bar, summary, themes) with a
  link to the full version.
- **Idea page, Discussion tab:** the full card above the comments. The author
  sees a "Show an AI summary" button here until they turn it on.
- **Forum threads:** a catch-up summary at the top of threads with 12 or more
  replies, turned on by the thread's author or staff.

The full card has:

- Mood bar and counts (positive, neutral, critical), and a mood trend across
  the last few summaries.
- Themes with how many comments touched each one.
- Open questions marked "Answered" or "Not answered yet", suggestions with
  "Backed by N", and concerns. "See comment" scrolls to the comment it came from.
- **Add to plan** (idea author only): turns a suggestion into an open task on
  the idea's plan.
- Reach: new comments this week and visits from shared links.
- "Fair summary?" thumbs up or down, so we can see when a summary misses.

## Rules

- **Only public content.** Claude reads comments, replies and linked forum
  threads that are visible to everyone. Held comments and banned members'
  comments are left out.
- **No names.** Summaries never name or quote commenters.
- **AI suggests, people decide.** A summary never changes votes, rankings or
  the feed. The card always says it was written by AI and can miss things.
- **Safety check.** Every new summary runs through the same safety rules as
  posts. If one matches, the summary is held for a moderator instead of shown.
- **Staff can hide** a summary with a reason. It is logged in
  `moderation_actions` (`hold`/`release`, target `ai_summary`) and the author is
  told why.
- **Authors can turn it off** at any time. Banned or posting-suspended authors
  can't turn it on.

## Cost

- Its own monthly cap (**$10** by default) inside the main AI cap ($75), so
  summaries can never use up the founder jobs' budget. When either cap is
  reached, summaries pause until next month (Phoenix time).
- The model is set per job in Founder home → Claude (`idea_summary`, Claude
  Opus 5.5 by default, low effort). The job can be switched off there too.
- A cron job (`woi-ai-idea-summaries`, every 10 minutes) only wakes the
  `founder-ai` function when something is due, so quiet weeks cost nothing.
- A summary is written when a post first reaches 5 comments, then refreshed
  after 3 or more new comments, at most every 6 hours. At most 8 per run.
  Authors can press "Refresh now" twice a day. All of these are editable in
  Founder home → Claude → Discussion summaries.

## Staff overview

`summary_overview()` (staff only) returns spend against the cap, runs this
month, counts by status, a "needs a look" list (held by the safety check,
marked unfair by readers, or mostly critical discussions) and **mood totals across real idea summaries**. The
marketing dashboard can read those mood totals for the site-wide sentiment.

## Turning it on live

1. Apply the migration `supabase/migrations/20261231970000_ai_summaries.sql`.
2. Deploy the updated function: `supabase functions deploy founder-ai`.
   The cron uses the same vault secrets as the other founder AI jobs
   (`founder_ai_url`, `founder_ai_cron_secret`), so nothing new is needed.
3. Turn on the `idea_summaries` switch for the wave you want.

## Files

| What | Where |
|---|---|
| Database (tables, RPCs, cron) | `supabase/migrations/20261231970000_ai_summaries.sql` |
| Claude job | `supabase/functions/founder-ai/index.ts` (`idea_summary`) |
| Card and API | `src/summaries/` |
| Example data (`is_seed`) | `supabase/seed_summaries.sql`, removed by `supabase/remove_seed.sql` |
| Tests | `npm run test:summaries` (database), `npm run test:summaries-job` (Claude job) |

Not included: X/Twitter sentiment. That lives with the marketing dashboard.
