# Features and where they live

A map of what World of Ideas does and which files hold each part. Database files are in `supabase/migrations/`; tests run with `npm run test:<name>`. Database file names are shortened to `..._name.sql`.

## Ideas

| Feature | What it does | Code |
|---|---|---|
| Posting | Title, category (40, in groups like Tech, Society, Lifestyle), cover photo, write-up, tags, license | `src/components/SubmissionForm.jsx`, `src/data/categories.js` |
| Idea page | Tabs for Details, Plan, Discussion, Contribute, Wiki, Forks. Sticky vote and action bar | `src/components/IdeaDetails.jsx` |
| Forks | Start a new idea from any public one. The link back to the original can't be removed | `src/components/ForkStudio.jsx` |
| Licenses | CC BY 4.0 by default; CC BY-SA, CC0 or all rights reserved. SA forks stay SA | `..._licenses_and_ip.sql`, `test:licenses` |
| Feed | For You ranking with tunable weights; staff adjust them in Admin. Ideas with recent confirmed work rank higher | `src/utils/feedRanking.js`, `..._feed_ranking.sql`, `..._best_ideas_rise.sql`, `test:ranking`, `test:rise` |
| Share links and cards | `/i/<id>`, `/u/<id>`, `/c/<id>` show a rich preview on X and elsewhere | `src/share/`, `api/share.js`, `api/og.js` |

## Plans and joining

| Feature | What it does | Code |
|---|---|---|
| Plans | Goal, how you'll know it worked, milestones, tasks sized to an hour, a day or a week | `src/components/plan/`, `src/context/PlansContext.jsx`, `..._plans_and_commitments.sql`, `test:plans` |
| Proof | A task is done when someone else confirms its proof (a link, photo or note) | same |
| Join ladder | Watch, Support, Contribute, Crew, Steward. One model for ideas and clubs | same |
| Needs you | Open tasks matched to your skills, town and follows | `src/redesign/screens/NeedsScreen.jsx` |

## Doing good together

| Feature | What it does | Code |
|---|---|---|
| Volunteer days | Events with sign-ups, check-in up to 14 days later, organizer kit. In person = public place, 18+, exact address only for people with a spot | `..._volunteer_events.sql`, `test:events` |
| Roles | Volunteer and paid roles. Scam checks hold suspicious posts for moderators. Paid roles are agreed off-site | `src/components/roles/`, `..._roles_marketplace.sql`, `test:roles` |
| Missions and globe | Small real-world jobs on a 3D globe with volunteer days and local ideas. Pins rounded to about 1 km | `src/components/missions/`, `..._missions_and_globe.sql`, `test:missions` |
| Sponsors and grants | Organizations pledge help in public; pledges go offered, accepted, delivered, fulfilled | `src/components/sponsors/`, `..._sponsors_and_grants.sql`, `test:sponsors` |
| Clubs | Team spaces with chat, forum, files, roles, rules and votes (one member, one vote) | `src/redesign/club/`, `..._team_spaces.sql`, `test:teams`, `docs/TEAM_SPACES.md` |

## Reputation

| Score | Comes from | Can it be bought? |
|---|---|---|
| Impact points and Trust | Work someone else confirmed: tasks 10/30/100, milestones 50, volunteering 10 an hour, reviews 2 | No |
| Influence | Votes on your ideas | No |
| Spread | People you brought who then took part, and upvoted comments | No |
| Coins | Welcome bonus, tips, purchases | Yes, but they have no cash value |

Code: `..._impact_and_trust.sql`, `..._spread_score.sql`, `src/redesign/screens/LeaderboardScreen.jsx`, `test:impact`, `test:spread`.

## Money

| Feature | What it does | Code |
|---|---|---|
| Coin ledger | Double-entry and append-only; balances can't go below zero | `..._initial_schema.sql`, [BACKEND.md](BACKEND.md) |
| Stripe | Coin packs and Pro / Visionary plans through Stripe Checkout | `supabase/functions/`, [PAYMENTS.md](PAYMENTS.md) |
| Idea Fund | A public dollar ledger, separate from coins. Grants need council approvals, recorded in the open | `src/fund/`, `..._idea_fund.sql`, `test:fund`, `docs/IDEA_FUND.md` |

## Safety

| Feature | What it does | Code |
|---|---|---|
| Spam limits | Per-minute and per-day caps on every kind of post, in the database | `..._launch_hardening.sql` |
| Bot check | Cloudflare Turnstile on sign-up and log-in | `src/components/TurnstileWidget.jsx` |
| Names | Unique handles, protected names, verified badges, impersonation reports | `supabase/identity/`, `..._identity_safety.sql`, `test:identity` |
| Reports and moderation | Report button, moderation queue, safety checks that flag or hold (never remove), strikes, appeals to a different moderator. Community Rules at `/rules`, your standing at `/safety` | `src/safety/`, `..._moderation_queue.sql`, `..._trust_and_safety.sql`, `test:safety`, `docs/SAFETY.md` |
| Founder inbox | One place for staff to see reports, appeals, claims and a daily briefing; report-brigade protection | `..._founder_inbox.sql`, `test:founder`, `docs/FOUNDER.md` |
| Age | 13+. Age band is private and gates in-person and paid features | `..._private_age_band.sql` |
| Legal | Terms, Privacy Policy, IP policy and copyright claims (`/?legal=terms\|privacy\|ip`) | `src/data/legal.js`, `src/components/legal/` |
| Field Guide | How the site works, staying safe, money red flags, licenses, working with strangers | `src/data/fieldGuide*.js` |

## Site information

About, How it works, FAQ and the pitch live in `src/data/siteInfo.js` and show on the About page (`/?page=about`). Edit the text there; the page lays it out.
