# Founder inbox, report-brigade protection and the daily briefing

Migration: `supabase/migrations/20261224000000_founder_inbox.sql`. Tests: `npm run test:founder`.
App: Admin > **Founder Inbox** (the first tab, open by default). Code in `src/founder/`.

## Founder inbox

`founder_inbox()` returns one list of everything waiting for staff, most urgent first.
Nothing is copied: it reads the tables the other features already write to.

| Lane | Source | Urgency "Today" when |
| --- | --- | --- |
| Report brigades | `report_brigades` (open) | always |
| Safety | `safety_queue()` (reports + automatic flags) | severity 4+, hidden, or waiting over 48h |
| Appeals | `appeals` (pending) | waiting over 48h |
| Identity | `identity_verifications` (pending), impersonation reports | never; "this week" after 72h |
| Paid roles | `roles` with status `review`, when the roles marketplace is installed | waiting over 48h |
| Ideas to review | new ideas from accounts under 7 days old, `ranking_review_queue` | never |
| People | feedback, ban reviews, role requests, category requests | never; ban reviews are "this week" |
| Briefing | today's `daily_briefings` row (admins only) | the briefing is red |

Moderators and admins can open it; the briefing lane and the briefing card are admins only.

## Report brigades

Every report is weighed by the reporter's track record (`woi_report_weight`):

- Accuracy = upheld / decided reports over 180 days, smoothed so no history = 50%.
- Weight = accuracy / 50%, capped at 1.5. An established account with no history counts 1.
- Accounts under 3 days old or banned count 0; under 30 days count half.

A thing is hidden for review automatically when:

- any child-safety report arrives (unchanged), or
- 2 established reporters say threat or doxxing (unchanged), or
- the weights of everyone reporting it add up to 5 or more (was: 5 accounts).

`woi_brigade_signals` marks a **suspected brigade** when 4+ people report one thing within
60 minutes (or 8+ within 24 hours) and at least one of these holds: most reporters are under
30 days old; their average accuracy is under 35%; most of them reported the same author's other
posts in the last 7 days; most of them follow each other or share a club.

While a brigade is open, or the post is protected, nothing hides it automatically except a
child-safety report or 3 trusted reporters (accuracy 50%+) of a threat or doxxing. Staff get one
bell notification per brigade.

Staff decide with `decide_brigade(id, 'protect' | 'not_brigade')`:

- **protect** keeps the post up, dismisses its open reports (which lowers each reporter's
  accuracy), tells the reporters, and shields the post for 30 days (`report_protections`).
  Refused when a child-safety report is open: decide those in the Safety Queue.
- **not_brigade** closes the brigade row; decide the post in the Safety Queue as usual.

`protect_target(type, id, days)` shields any post for 1 to 90 days. Reports are still recorded
and still show in the queue.

## Daily briefing

`run_daily_briefing()` saves one row per day in `daily_briefings` (red, amber or green, a list of
items and the raw numbers) and, on the first run of the day, sends every admin a bell
notification. Admins can re-run it from the inbox ("Run checks now" calls `refresh_daily_briefing()`).

It checks: sign-ups and sign-up bursts; reports, holds, brigades, appeals and the oldest waiting
item; open child-safety items; new ideas, comments and clubs and the demo share of ideas; coin
purchases, ledger transactions that do not add up to zero and cached balances that differ from the
ledger; public tables without row-level security; privileged functions without a fixed
search path; and admins or moderators who were not there in the previous briefing.

### Schedule

The migration schedules it with pg_cron every day at 14:00 UTC (7:00 AM in Phoenix) when pg_cron is available
(on Supabase: Database > Extensions > pg_cron). If the extension was off when the migration
ran, turn it on and run:

```sql
select cron.schedule('woi-daily-briefing', '0 14 * * *', 'select public.run_daily_briefing()');
```

To change the time (for example 13:30 UTC; cron times are UTC):

```sql
select cron.alter_job((select jobid from cron.job where jobname = 'woi-daily-briefing'), schedule => '30 13 * * *');
```
