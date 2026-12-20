# Founder home

The overseer screen for admins: **Admin → Founder home** (it is the first thing
an admin sees on the admin page). Moderators keep **Waiting for staff**, the
founder inbox.

Claude suggests; people decide. Nothing Claude produces removes a post, changes
the feed, or touches money until a person presses a button.

| Tab | What it is |
|---|---|
| Today | Claude's three-line morning summary (expands to the full one), the daily checks, the numbers that matter, everything waiting for staff, a quick ask box and a quick note. |
| Waiting for your yes | Claude's suggestions: posts to remove, hold or put back, feed weight changes. Approve, change or say no. |
| Oversight | The whole company on one screen: every area with a traffic light and a way in, the sign-up funnel, safety this week, who holds staff tools and what they did, and the contingency checklist. |
| Team | Offers to help run World of Ideas, every role and committee with its people, seats and activity, staff tools, and the team log. |
| Ask Claude | Plain questions about members, ideas, reports, the feed, launch numbers and your notes. Read-only. |
| My ideas | Private notes (brand, legal, product, people, launch, money tags). Only the writer can read them. |
| Library | Every legal, safety, fund, brand, product and launch document: where it lives, its status, what is open. |
| The pitch | How we describe World of Ideas in one line, a paragraph and the full story. |
| Launch | Campaign phase, member milestones and gates, feature switches, the campaign board, emergency switches and the site banner. |
| AI spend | On/off, the monthly cap, model per job, run-now buttons, the call log, and the members' idea helpers (their own switch, cap, model and daily allowance; see docs/COMMONS.md). |

Database: `supabase/migrations/20261228000000_founder_home.sql`, tests with
`npm run test:founder-home`. Claude: `supabase/functions/founder-ai/index.ts`.
Screen: `src/founder/FounderHome.jsx` and its panels.

## Releasing in waves

World of Ideas opens in waves. Each wave turns on a few features; until then
they are hidden from members (menus, tiles, pages and idea-page sections). The
plan comes from the launch campaign:

| Milestone | Real members | Opens |
|---|---|---|
| Founding builders (gate) | 50 | core: ideas, plans, clubs, profiles, Field Guide; the forum and the wiki |
| Founding members | 250 | Volunteer days, Spread, the missions map for staff, Top ideas and the People's Agenda, the idea helpers for staff |
| Launch ready (gate) | 500 | Club chat/forum/files/votes, the missions map for everyone, volunteer roles, the idea helpers for everyone, the vote board |
| Growing (gate) | 2,000 | Paid roles, sponsors and grants, the coin store |
| Viral moment done (gate) | 5,000 | The Idea Fund |

"Real members" means a confirmed email, not an example account, not banned.

A feature opens by itself only when all three are true: real members reached
the target, the gate is ticked as met (gates only), and the feature is marked
**Ready** in Launch → Feature switches. An admin can also set any switch by
hand: **Off** (hidden), **Staff only** (moderators and admins can try it, with a
"staff preview" note) or **On**. A switch set by hand stays as it was set.

Money and legal work (coins, paid roles, sponsors, the Idea Fund, and Claude's
grant checks) waits for its wave. Claude's grant checks stay off and are never
scheduled until the Idea Fund switch is **On**.

In code, the switches are read by `src/features.jsx`:

```jsx
import { Gate, useFeature } from '../features';

<Gate page feature="idea_fund"><IdeaFundPage /></Gate>   // a page: "opens soon" card
<Gate feature="roles_marketplace"><IdeaRoles /></Gate>    // inline: just hidden
const paidOn = useFeature('roles_paid');
```

Until the switches load, or if they cannot be read (for example before the
database upgrade runs), every switch counts as off. In SQL,
`woi_feature_on(key, uid)` gives the same answer. Unknown keys are core and
always on.

## Team and helpers

Members offer to help on the public **Help run World of Ideas** page
(`/helpers`, also in the menu and on You). The founder answers in **Team**.

| Team | Kind | Who can offer | Seats | Opens |
|---|---|---|---|---|
| Moderators | Role, comes with moderator tools | 18+, 30 days a member, no strikes in 90 days | 6 | Now |
| Admins | Role, comes with admin tools | By invitation only, 90 days a member | 2 | Now |
| Social team | Role | 18+, 7 days a member | 5 | Now |
| Seed backers | Role | 18+. Notes interest only: nothing is paid or promised on the site | 20 | Closed until the funding wave |
| Safety committee | Committee | 18+, 30 days, no strikes | 5 | Now |
| Listings committee | Committee (jobs, volunteer days, missions: no scams, nothing in bad taste) | 18+, 14 days, no strikes | 5 | Founding members |
| Growth committee | Committee | 18+, 14 days | 5 | Now |
| Welcome committee | Committee | 18+, 14 days | 6 | Now |
| Build committee | Committee | 18+, 7 days | 8 | Now |
| Fund and legal committee | Committee | 18+, 30 days, no strikes | 5 | Viral moment done (m4), with money and legal work |

How an offer moves: **offer → talk first → 30-day trial → member or lead**, or
declined with a kind note. Members can take an offer back. Three offers a day at
most. Admins add committees of their own, change seats, open or close a team,
and add people by name.

Joining a team never gives staff tools. **Give moderator tools** or **Give
admin tools** is a separate, confirmed step, only for adults on the matching
team. Removing someone from that team takes the tools back unless another team
gives them. Nobody can take away their own admin tools or remove the last admin.

Everything is in `team_log` and shows in Team and in Oversight.

Database: `supabase/migrations/20261229500000_team_and_helpers.sql`, tests with
`npm run test:helpers`.

## Oversight

- **The whole company**: Safety, Team and helpers, Growth and launch, Content and
  feed, Security and access, AI, Build and tech, Money (paused) and Legal
  (paused). Red needs you today, amber this week, grey is paused. Each links to
  where you act.
- **Sign-up funnel**: people who joined 14 to 44 days ago, how many did
  something, posted, and came back in week 2 (the campaign aims for 30%).
- **Who holds staff tools**: every admin and moderator, the team that gave
  them tools, actions in 30 days and their last action. Flags anyone not on a
  team, quiet for 30 days, or not confirmed 18+.
- **Contingency checklist**: jobs that keep the company safe, each with an
  interval: review staff access, two-step sign-in, GitHub protection, rotate
  keys, test a backup restore, domain and DNS, practice the emergency switches,
  review the rules, check in with every team. Money and legal checks wait for
  their wave. Tick one when done (with a note), change its interval, pause it,
  or add your own. Overdue checks show on Today.
- **What staff did**: 30 days of reports decided, flags reviewed, strikes,
  appeals, Claude suggestions, switches, feature flags and team changes.

## Where the admin code lives

Admin-only screens and their data calls live in `src/founder/` (and
`src/admin/`). Public pages never import from those folders. The public Help
page and its calls are in `src/team/helpersApi.js` and `src/team/HelpersPage.jsx`.
Every admin function also checks for an admin in the database, so hiding the
code is a second lock, not the only one.

## Emergency switches

Launch → Emergency switches. Every change is logged in `site_control_log`.
Staff and the server are never blocked.

- **Pause sign-ups** stops new accounts at the database, and the sign-up form says so.
- **Pause new posts** stops ideas, comments, chats, messages, plans, events, roles and missions. Votes, joins and reports still work.
- **Read-only** also stops votes, saves, follows, joins and sign-ups to events. Reports, appeals, blocks and IP notices always work.
- **Site banner**: a short message for everyone, with an optional start and end time.

## Turning Claude on

1. Make a Claude Console account (console.anthropic.com) and create an API key.
   Never paste it in chat, the code, Vercel, or any `VITE_` variable.
2. Add the secrets to Supabase (Edge Functions → Secrets, or the CLI):

   ```sh
   npx supabase secrets set ANTHROPIC_API_KEY=... FOUNDER_AI_CRON_SECRET=<long random text>
   npx supabase functions deploy founder-ai
   ```

3. For the scheduled jobs, add two Vault secrets in the SQL editor:

   ```sql
   select vault.create_secret('https://<project>.supabase.co/functions/v1/founder-ai', 'founder_ai_url');
   select vault.create_secret('<the same long random text>', 'founder_ai_cron_secret');
   ```

   The jobs need the `pg_cron` and `pg_net` extensions (Database → Extensions).
4. Open Admin → Founder home → AI spend, check the cap, and press **Turn on**.

### Jobs and schedule (Phoenix time)

| Job | When | What it does |
|---|---|---|
| Post review | every 15 minutes | Reads new ideas, comments from accounts under 7 days old, and reported posts. Suggests remove, hold or put back. Child-safety reports are never sent to Claude; a child-safety read alerts staff at once. |
| Morning summary | 7:10 AM daily | Three lines for Today, and a longer summary behind "Read more". |
| Weekly feed review | Mondays 7:20 AM | Suggests at most 3 weight changes and 5 pin/boost/hide/tag actions, all waiting for a yes. |
| Grant checks | 7:15 AM daily, only once the Idea Fund wave is on | Checks new grant requests against the fund rules and lists questions. Never approves or moves money. |
| Ask box | when you ask | Answers with read-only lookups, as you. |

Every job uses Claude Opus 5.5 by default (change it per job in AI spend). The
monthly cap (default $75) stops every call once reached, and admins get one
notification that month. Every call, including failures, is in `ai_usage`.

## Private links

The repository is public, so private links (claude.ai docs, drafts) are not
seeded into the library. Add them from the Library tab, or run the SQL file
kept with the project files (not in this repository).
