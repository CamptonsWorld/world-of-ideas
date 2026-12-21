# Feedback, bug reports and suggestions

One place members tell the team what is broken, what they wish for and what
they like, and one inbox where staff sort it, answer it and hand the good ones
to Claude to fix.

## Where members find it

- Desktop: the account menu under your picture, **Send feedback**.
- Phones: **More**, then **Send feedback** under Help and settings.
- A page that crashes shows **Report this problem**, which opens the form with
  the error already written in.
- Links: `/?feedback` (the form), `/?feedback=bug|idea|question|praise` (a kind
  picked), `/?feedback=mine` (your reports), `/?feedback=known` (known issues).
- Code: `openFeedback(kind?, { title, body }?)` in `src/feedback/feedbackApi.js`.

The sheet (`src/feedback/FeedbackSheet.jsx`) has three tabs:

| Tab | What it does |
| --- | --- |
| Send | Pick a kind (bug, idea, question, praise), fill two short boxes, send. Bugs can add steps and what was expected, and a screenshot (pick or paste). Page and device details go along unless the sender unticks them (browser, screen size, page, site version, last few errors; nothing personal). |
| Yours | Every report you sent, where it stands, and the team's answer. |
| Known issues | What staff marked public, with a **Me too** button. While someone types, matching known issues show up so a vote can replace a repeat. |

Visitors can send too (no screenshot, an optional email for an answer, and a
shared limit of 30 an hour). Members can send 8 an hour and 25 a day.

## How fluff is kept out (without hiding anything)

1. **The form coaches** as people type ("Tell us in a sentence what happened").
2. **Plain rules** (`woi_feedback_signal`, mirrored in `src/feedback/signal.js`)
   rate every report 0 to 1: very short, a few words, repeats itself, random
   typing, mostly symbols, mostly links. Under 0.2 it goes to **Filtered** and
   the sender sees "Closed: not enough to act on" with a way to add more.
3. **Claude** (founder-ai job `feedback_triage`) reads new reports every 15
   minutes when switched on: a one-line summary, the real kind, severity,
   area, whether someone could act on it, the steps to see it, and a likely
   repeat. It may file obvious fluff (spam, test messages, random typing, an
   insult with no point). A short sincere complaint is never fluff.
4. **Repeats**: a new report that shares most of its words with an open one is
   linked to it (`maybe_dup_of`); staff merge with one tap, the sender becomes
   a "me too", and the pile stays short.

Nothing is ever deleted. Filtered is one tap away in the staff inbox, and
**Put back** returns a report to the inbox.

## Alerts

Bugs that sound serious (cannot sign in or post, lost work, charged, privacy,
crash, blank page) are marked **high**; "site is down" is a **blocker**. Both
tell admins at once (bell and push), once per report. Claude can raise a
severity but never lower one.

Members hear back when their report is planned, being worked on, fixed, not
planned, merged into an earlier one, or answered. Everyone who said "me too"
hears when it is fixed.

## Staff: Members > Feedback in the staff console

Admin repo `console/FeedbackInbox.jsx`. Views: Inbox, Urgent, Planned, Closed,
Filtered, Praise, plus search and kind chips. Each report shows Claude's
summary, the member's words, steps, page and device details, recent errors,
the screenshot, the possible repeat, and "me too" counts. One tap each:
**Read**, **Plan**, **Working on it**, **Fixed**, **Not planned**, **Fluff**,
**Merge into the repeat**, **Make public** (with a public title), and an
**Answer** the member sees.

### Hand to Claude

Tick reports (or use the whole view) and press **Hand to Claude**. It builds one
brief with each report, its steps, page, device, errors and Claude's triage,
plus instructions to check each one against the code, skip what is not worth
doing and open a pull request for the rest. Then:

- **Copy** and paste it into the World of Ideas project chat in Claude, or
- **Open in Claude** (starts a new chat with the brief), or
- **New GitHub issue** (prefilled, for a single report),

and optionally mark them **Working on it** so members hear.

## Going live

1. Run `supabase/migrations/20270105700000_feedback.sql` in the Supabase SQL
   editor (makes the tables, functions, the private `feedback-shots` bucket and
   the 15-minute triage schedule).
2. Redeploy `founder-ai` (`supabase functions deploy founder-ai`) so it knows
   the `feedback_triage` job.
3. Optional: Staff console > Claude > Jobs and spend, turn on **Feedback
   triage** (its own limit is $3 a month).

Everything works without step 3; reports are then sorted by the plain rules only.

Tests: `npm run test:feedback`.
