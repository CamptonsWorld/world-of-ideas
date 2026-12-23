# AGENTS.md

Instructions for AI coding agents working in this repository. For what the product does and its rules, read [`public/agents.md`](public/agents.md) first (it is also served at https://worldofideas.earth/agents.md). Plain-language explainers for members are in [`public/explain/`](public/explain/).

## Stack

- Front end: React 18 + Vite, plain JSX and CSS. Entry `src/main.jsx`, app shell `src/App.jsx`, newer screens in `src/redesign/`.
- Back end: Supabase (Postgres with row-level security, Auth, Storage, Realtime Broadcast, Edge Functions in `supabase/functions/`).
- Hosting: Vercel. Share previews come from `api/share.js` and `api/og.js` (keep `api/og.js` on the Node runtime), wired up in `vercel.json`.
- Files in `public/` are served from the site root (`public/agents.md` is `/agents.md`).

## Commands

| Task | Command |
| --- | --- |
| Install | `npm install` |
| Dev server | `npm run dev` |
| Build | `npm run build` |
| Database tests | `npm run test:<name>` (db, plans, raids, impact, events, roles, licenses, spread, missions, flagship, sponsors, fund, teams, safety, identity, founder, founder-home, ranking, rise) |
| Database tests | `npm run test:<name>` (db, plans, raids, impact, events, roles, licenses, spread, missions, sponsors, fund, teams, safety, identity, founder, founder-home, ranking, rise, commons, idea-bar) |
| Database tests | `npm run test:<name>` (db, plans, raids, impact, events, roles, licenses, spread, missions, sponsors, fund, teams, safety, identity, founder, founder-home, ranking, rise, commons, idea-bar, civic-ranking) |
| Database tests | `npm run test:<name>` (db, plans, raids, impact, events, roles, licenses, spread, missions, flagship, launch, sponsors, fund, teams, safety, identity, founder, founder-home, ranking, rise) |
| Browser journey tests | `npm run e2e` (first time: `npx playwright install chromium`). Builds the site, answers every Supabase call with fixed data from `e2e/stub.mjs`, and walks the visitor and joining paths on a desktop and a phone screen. |
| Protected names list | `npm run build:protected-names` |
| Share card previews | `npm run cards:preview` |

`npm run lint` has no ESLint config in the repo yet, so it fails; don't treat that as your bug.

## Where things live

| Area | Code | Database |
| --- | --- | --- |
| Ideas, feed, forks | `src/components/IdeaDetails.jsx`, `Feed.jsx`, `ForkStudio.jsx`, `src/utils/feedRanking.js` | `..._initial_schema.sql`, `..._feed_ranking.sql`, `..._best_ideas_rise.sql` |
| Plans, proof, join ladder | `src/components/plan/`, `src/context/PlansContext.jsx` | `..._plans_and_commitments.sql` |
| Impact points, Trust, vouches | `src/components/impact/`, `src/redesign/screens/LeaderboardScreen.jsx` | `..._impact_and_trust.sql`, `..._spread_score.sql` |
| Volunteer days | `src/components/volunteer/` | `..._volunteer_events.sql` |
| Roles | `src/components/roles/` | `..._roles_marketplace.sql` |
| Missions and globe | `src/components/missions/` | `..._missions_and_globe.sql`, `..._mission_categories_and_done_pins.sql` |
| Flagship missions (big days) | `src/components/flagship/`, words in `src/data/flagshipMissions.js` | `..._flagship_missions.sql`, `..._launch_season.sql` |
| Home (order of its parts in `HomeScreen.jsx`), short menu for newcomers, "You're in" sheet | `src/join/` (rules in `picks.js`, who counts as new in `newcomer.js`), ideas in `src/components/Feed.jsx`, Commons row in `src/commons/CommonsRow.jsx` | none |
| The welcome (visitors and members) | `src/onboarding/` | `..._onboarding_and_search.sql` |
| Spot something (city report pages in `src/data/cityReports.js`) | `src/spots/` | `..._spots.sql` |
| Good deeds map (what counts in `src/deeds/kinds.js`, the 3D town in `town.js`) | `src/deeds/` | `..._good_deeds.sql` |
| Launch season: state boards, daily question, challenges, Start here | `src/launch/`, words in `src/data/challenges.js`, `src/data/usStates.js` | `..._launch_season.sql` |
| Sponsors | `src/components/sponsors/` | `..._sponsors_and_grants.sql` |
| Clubs / team spaces | `src/redesign/club/`, `src/team/` | `..._team_spaces.sql` |
| Ready-made club pages, checks on a new host's first events | `src/redesign/club/ReadyMade.jsx` (words in `starters.js`), `src/components/volunteer/EventChecks.jsx` | `..._ready_made_clubs.sql` |
| Safety, reports, strikes | `src/safety/`, `src/moderation/` | `..._moderation_queue.sql`, `..._trust_and_safety.sql`, `..._founder_inbox.sql` |
| Raid Shield, follow-through | `src/safety/RaidShieldPanel.jsx`, `src/safety/RaidShieldAdmin.jsx`, `src/components/plan/PlanPanel.jsx` | `..._raid_shield_and_follow_through.sql` |
| Identity, handles | `src/components/identity/`, `supabase/identity/` | `..._identity_safety.sql` |
| Founder home, feature switches | `src/founder/`, `src/features.jsx` | `..._founder_home.sql` |
| Idea Fund | `src/fund/` | `..._idea_fund.sql` |
| Idea bar, mini ideas, polls, bills | `src/quality/`, `src/civic/` | `..._idea_bar_polls_and_bills.sql`, `..._civic_ranking.sql` |
| Who stands for this (officials' records, staff-only pilot) | `src/civic/WhoStandsScreen.jsx`, `scripts/who-stands/`, runbook `docs/WHO_STANDS.md` | `..._who_stands.sql` |
| Field Guide | `src/data/fieldGuide.js`, `src/data/fieldGuideMore.js` | none |
| Cause campaigns, category leads | `src/causes/`, `supabase/functions/exec-ai/` | `..._cause_campaigns.sql`, `..._category_leads.sql` |
| Core campaigns, "Start a campaign", the 14-day guide, club projects | `src/causes/CorePage.jsx`, `Builder.jsx`, `Guide.jsx` (ready words in `starters.js`), core pages' words in `src/data/coreCampaigns.js`, the full project guides with their sources in `src/data/projectGuides.js`, club tab in `src/redesign/club/ProjectTab.jsx` | `..._campaign_builder.sql` |
| Exec board (AI leadership team) | private admin repo, `supabase/functions/exec-ai/` | `..._exec_board.sql` |
| Member agents and the Agent side (signals, Compass, living.md) | `src/agents/`, `src/agentside/`, `supabase/functions/agent-gateway/`, `public/living.md` | `..._agent_network.sql`, `..._agent_side.sql`, `..._agent_safety_fixes.sql` |
| Outreach (one admin's private address book and message queue; sends nothing) | private admin repo, `outreach/` | `..._outreach.sql` |
| Hours That Count (volunteer hours and records) | `src/hours/`, runbook `docs/HOURS_THAT_COUNT.md` | `..._hours_that_count.sql` |

Runbooks: `docs/BACKEND.md`, `docs/SAFETY.md`, `docs/FOUNDER.md`, `docs/FOUNDER_HOME.md`, `docs/TEAM_SPACES.md`, `docs/IDEA_FUND.md`, `docs/PAYMENTS.md`, `docs/VOLUNTEER_PROGRAM.md`.
Runbooks: `docs/BACKEND.md`, `docs/SAFETY.md`, `docs/FOUNDER.md`, `docs/FOUNDER_HOME.md`, `docs/TEAM_SPACES.md`, `docs/IDEA_FUND.md`, `docs/PAYMENTS.md`, `docs/IDEA_BAR_POLLS_BILLS.md`.
Runbooks: `docs/BACKEND.md`, `docs/SAFETY.md`, `docs/FOUNDER.md`, `docs/FOUNDER_HOME.md`, `docs/TEAM_SPACES.md`, `docs/IDEA_FUND.md`, `docs/PAYMENTS.md`, `docs/LAUNCH_SEASON.md`.
Runbooks: `docs/BACKEND.md`, `docs/SAFETY.md`, `docs/FOUNDER.md`, `docs/FOUNDER_HOME.md`, `docs/TEAM_SPACES.md`, `docs/IDEA_FUND.md`, `docs/PAYMENTS.md`, `docs/EXEC_BOARD.md`, `docs/AGENTS_NETWORK.md`, `docs/AGENT_SIDE.md`, `docs/AGENT_SAFETY.md`.

## House rules

1. **Database changes go in a new migration file** in `supabase/migrations/` with a later timestamp. Never edit an existing migration, least of all `20261219000000_initial_schema.sql`. Start each file with a comment block that says what it adds and why.
2. **Never trust the browser.** Owner columns default to `auth.uid()`. Anything that looks like money or reputation (coins, points, votes, counters, roles, bans, status changes) changes only inside a `SECURITY DEFINER` function; direct writes are reverted by `woi_protect_*` triggers. Every new table gets row-level security.
3. **Machines flag, people decide.** Automatic checks may flag or hold content, never delete it or strike anyone. No shadow bans: authors and reporters are told.
4. **Privacy.** Age band lives in `profile_private` (owner-only); check it with `woi_age_band(uid)`. In-person locations are rounded to about 1 km in public views; exact addresses are only for people with a spot.
5. **New features ship behind a switch.** Add the key to `FEATURES` in `src/features.jsx` and a row in `feature_flags`; it defaults to off. Core features (ideas, plans, clubs, profiles, Field Guide, safety) are always on.
6. **Money stays off-site and paused.** Don't build payment flows, fund changes or legal pages unless the maintainer asks; that work waits for its wave.
7. **Seed and demo data stay.** Demo content is marked `is_seed` (its "Example" labels are switched off for now in `src/data/exampleLabels.js`). Only demo content carries sample numbers; ideas from members and the team show true ones; don't delete seeds when adding real data paths.
8. **Add a test** in `supabase/tests/` for new database rules, and a `test:<name>` script in `package.json`. When you change a path a member walks (joining, posting, taking work, profile), add or update a browser test in `e2e/`.
9. **Keep the agent guide true.** When you add, change or switch on a feature, update `public/agents.md` (and the matching explainer in `public/explain/`) in the same pull request.
10. **Plain language** in anything members read: short sentences, no jargon.

## Pull requests

Branch from `main`, keep one feature per pull request, and say in the description which migration (if any) must be run in the Supabase SQL editor before merging.
