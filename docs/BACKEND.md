# World of Ideas backend

The app is a React single-page site that talks straight to [Supabase](https://supabase.com) from the browser: sign-in, a Postgres database, and file storage for avatars and idea images. There is no server of our own. That means the database rules are the only thing protecting the data, so they live in this repo and are tested.

| File | What it is |
|---|---|
| `supabase/migrations/20261219000000_initial_schema.sql` | The whole database: tables, counters, coin ledger, functions, security rules, storage buckets |
| `supabase/migrations/20261220000000_plans_and_commitments.sql` | Plans, milestones, tasks, proof of done, idea stages, the Join ladder and age bands |
| `supabase/migrations/20261226000000_idea_fund.sql` | The public Idea Fund: dollar ledger, grant requests, council approvals (see `docs/IDEA_FUND.md`) |
| `supabase/seed.sql` | Demo people, ideas, clubs, threads and guides (the old mock data) |
| `supabase/seed_plans.sql` | Starter plans for the solarpunk demo ideas, built from their write-ups |
| `supabase/seed_impact.sql` | Demo progress: finished tasks, a reached milestone, impact points and skill vouches between the demo people |
| `supabase/seed_events.sql` | Demo volunteer events: upcoming days in the demo ideas' cities, online sessions, sign-ups and two finished events |
| `supabase/seed_roles.sql` | Demo roles from each demo idea's "people needed", three paid roles, and applications at every stage |
| `supabase/seed_licenses.sql` | Licenses on most demo ideas (a few are left with none) |
| `supabase/seed_spread.sql` | Demo Spread points between the demo people, so the "Spreading ideas" board isn't empty |
| `supabase/seed_missions.sql` | Demo missions in the demo ideas' cities (beach and lakefront cleanups, planting, mapping), remote missions, bounties in escrow, and claims at every stage. Also places demo events on the globe |
| `supabase/seed_sponsors.sql` | Two made-up verified sponsors (an outdoor shop and a community fund), asks on demo cleanups and ideas, and pledges at every stage, including a received grant |
| `supabase/remove_seed.sql` | Takes the demo data out again |
| `supabase/tests/schema.test.mjs` | Runs all of the above in a throwaway Postgres and checks it (`npm run test:db`) |
| `supabase/tests/plans.test.mjs` | Checks plans, tasks, proofs, stages and joining (`npm run test:plans`) |
| `supabase/tests/impact.test.mjs` | Checks impact points, Trust, vouches and the scoreboard (`npm run test:impact`) |
| `supabase/tests/events.test.mjs` | Checks volunteer events, sign-ups, the waitlist, check-in and points (`npm run test:events`) |
| `supabase/tests/roles.test.mjs` | Checks the roles marketplace: posting rules, scam checks, moderation, applying and completing (`npm run test:roles`) |
| `supabase/tests/licenses.test.mjs` | Checks idea licenses and the copyright claim process (`npm run test:licenses`) |
| `supabase/tests/spread.test.mjs` | Checks Spread: share links, new members, comment upvotes, caps and privacy (`npm run test:spread`) |
| `supabase/tests/missions.test.mjs` | Checks missions and globe pins: posting rules, bounty escrow, claiming, proof and review, reports, upkeep (`npm run test:missions`) |
| `supabase/tests/calendar.test.mjs` | Checks the shared events calendar: who can add, in-person rules, private details, RSVPs, repeats, scam holds, reports and the combined feed (`npm run test:calendar`) |
| `supabase/tests/impact_dashboard.test.mjs` | Checks the public impact dashboard: totals, demo numbers kept apart, city privacy, private clubs and the 10-minute cache (`npm run test:impact-dashboard`) |
| `supabase/tests/sponsors.test.mjs` | Checks sponsors and grants: who can pledge, asks, the team's answers, moderation, privacy and the wall totals (`npm run test:sponsors`) |
| `supabase/seed_fund.sql` | Demo Idea Fund entries and grants, labelled Demo on the page (run after `seed_solarpunk.sql`) |
| `supabase/tests/fund.test.mjs` | Checks the fund ledger, grants, approvals and conflict-of-interest rules (`npm run test:fund`) |
| `supabase/migrations/20261226100000_team_spaces.sql` | Clubs as team spaces: rules, roles, join requests, channels, forum, files, votes, connections, message requests ([docs/TEAM_SPACES.md](TEAM_SPACES.md)) |
| `supabase/seed_team_spaces.sql` | Rules, chat, forum threads, links and votes for the demo clubs (run after `seed.sql`) |
| `supabase/seed_calendar.sql` | Demo club calls (weekly, every 2 weeks, monthly), a workshop, a picnic in a public park, a launch, and kickoff calls for three demo missions, for the shared calendar (run after `seed_team_spaces.sql` and `seed_missions.sql`) |
| `supabase/tests/team_spaces.test.mjs` | Checks club team spaces, voting, connections and message requests (`npm run test:teams`) |
| `supabase/migrations/20261231200000_profile_showcase.sql` | Profile links with proof, portfolio work, teammate confirmations and earned badges ([docs/PROFILES.md](PROFILES.md)) |
| `supabase/seed_showcase.sql` | Links, work, confirmations and badges for the demo people (run after `seed_impact.sql`) |
| `supabase/tests/showcase.test.mjs` | Checks links, proof, minors, work, confirmations, badges, pins and the profile readers (`npm run test:showcase`) |
| `supabase/functions/verify-link/` | Edge Function that checks a link or piece of work points back to its owner ([docs/PROFILES.md](PROFILES.md)) |
| `supabase/seed_comments.sql` | Demo discussions: 32 more made-up demo people and about 1,600 comments and replies, so each demo idea shows as many comments as its count says. Generated by `supabase/seeds/demo_comments.mjs` (`npm run seed:comments`) |
| `supabase/seed_engagement.sql` | Realistic views and shares for the demo ideas, guide views and thread replies, from the model in `src/utils/mockEngagement.js`. Run last |
| `supabase/tests/engagement.test.mjs` | Checks the demo numbers and comments look like real activity and never wipe real activity (`npm run test:engagement`) |
| `sql/legacy/` | The old hand-run patches. History only |

## Set up a new Supabase project

1. Create a project at supabase.com (the free tier is enough).
2. Open **SQL Editor**, paste the whole of `supabase/migrations/20261219000000_initial_schema.sql`, and run it.
3. Do the same with every later file in `supabase/migrations/`, oldest first.
4. Paste and run `supabase/seed.sql` if you want the demo content (and `seed_plans.sql`, `seed_impact.sql`, `seed_events.sql`, `seed_roles.sql`, `seed_licenses.sql`, `seed_spread.sql`, `seed_missions.sql`, `seed_sponsors.sql`, `seed_fund.sql`, `seed_team_spaces.sql` and `seed_calendar.sql` after `seed_solarpunk.sql` for starter plans, demo progress, events, roles, licenses, Spread, missions, sponsors, the Idea Fund, the demo clubs' team spaces and calendar). Finish with `seed_comments.sql` and then `seed_engagement.sql` for demo discussions and realistic views and shares.
5. In **Project Settings > API**, copy the project URL and the anon (publishable) key.
6. Copy `.env.example` to `.env` and paste those two values in.
7. `npm install`, then `npm run dev`.
8. Sign up in the app, then make yourself an admin by running this in the SQL editor with your own email (or use `supabase/maintenance/make_admin.sql`; see `docs/ADMIN_LOGIN.md` for test accounts):

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```

While testing you may want **Authentication > Sign In / Providers > Email > Confirm email** switched off, so new accounts can sign in without clicking an email link. Switch it back on before real people use the site.

## How the security works

- Every table has row-level security on. Anyone can read public content; you can only write rows that are yours.
- Owner columns (`author_id`, `user_id`, ...) fill themselves in from the signed-in user, so the browser is never trusted to say who it is.
- Coins, influence, vote counts, comment counts, roles and bans cannot be changed from the browser at all. If a request tries, a trigger quietly puts the old value back. They only change inside database functions.
- Banned accounts cannot post, comment, message or spend.
- Staff actions (`set_user_role`, `set_user_banned_status`, `admin_grant_coins`) check the caller's role inside the database.
- Blocking someone (`user_blocks`) stops their direct messages and notifications reaching you.

## Spam limits

`supabase/migrations/20261219120000_launch_hardening.sql` puts the posting limits on the tables themselves, so a bot that skips the app and talks to the database directly still hits them. Every insert into a posting, chat, vote or follow table checks the `rate_limits` table first:

| Bucket | Per minute | Per day |
|---|---|---|
| ideas, guides | 2 | 5 |
| discussions | 2 | 10 |
| comments (idea, discussion and guide comments together) | 6 | 30 |
| direct messages | 10 | 200 |
| chat messages | 20 | 1000 |
| votes (all kinds together) | 60 | 2000 |
| follows | 20 | 300 |
| reports | 5 | 30 |

(Plus smaller ones for wiki entries, club posts, AMA questions and so on: `select * from rate_limits`.) Admins, moderators and server-side writes are exempt. To change a limit, edit the row in the SQL editor, e.g. `update rate_limits set max_count = 50 where bucket = 'comment' and window_secs = 86400;`. A refused insert fails with error code `P0429` and a message starting `rate limit:`.

The same file caps text lengths (idea titles 200 characters, comments 5,000, and so on) and limits uploads to images of 5 MB or less.

## Coins: the ledger

Coins are tracked like a bank does it, with a double-entry ledger.

- `ledger_entries` is a list of movements that is only ever added to. Nothing in it can be edited or deleted. To undo something you post the opposite movement.
- Every movement is a pair: coins leave one account and arrive in another, so each transaction adds up to zero. The database refuses a transaction that does not balance.
- A wallet's balance is the sum of its entries. `profiles.coins` is a cached copy of that, kept in step automatically, so the app can read it quickly.
- A person's wallet can never go below zero. Two spends at the same moment cannot both sneak through.

| Account | Meaning |
|---|---|
| `user:<profile id>` | A person's wallet |
| `idea:<idea id>` | Coins staked on an idea |
| `system:mint` | Where new coins come from (the 100-coin welcome bonus, admin grants) |
| `system:purchases` | Coins bought with real money |
| `system:boosts` | Where the 5-coin boost fee goes |

The app moves coins by calling `tip_user`, `stake_on_idea` and `boost_idea`. To see every coin in the system: `select * from ledger_balances;`. The sum of all entries is always zero, which is a quick health check.

**Real money later:** have the payment provider's webhook (a Supabase Edge Function using the service-role key) call `credit_purchase(user_id, coins, event_id)`. Passing the provider's event id makes a repeated webhook harmless: the same payment can only be credited once.

## Plans and joining

Every idea can have a plan: a goal, milestones, and tasks small enough for a stranger to pick up. People take tasks with `claim_task`, hand in proof with `submit_proof`, and someone else on the crew confirms it with `review_proof`. Nobody can mark their own work done.

An idea's `stage` (spark, shaped, planned, active, proven, paused) is worked out by the database from its plan, so the browser cannot set it. Planned means a goal, at least one milestone and three tasks. Active means someone other than the founder finished a task. Proven means a milestone was confirmed with evidence.

Joining anything (an idea or a club) is one row in `commitments` with a level: watch, support, contribute, crew or steward. It changes only through `set_commitment`, `leave_space`, `review_commitment` and `set_member_level`. Joining a club, saving an idea and applying to a role keep writing to their old tables, and a trigger mirrors them into `commitments`.

People give an age band at sign-up (13 to 17, or 18+). In-person tasks need 18+. Map points on ideas are rounded to about 1 km.

## Impact points and Trust

People earn impact points only for good work someone else confirmed. When a proof is confirmed, a trigger on `proofs` writes rows to `impact_events`: 10, 30 or 100 for an hour, day or week task, 50 to everyone on a confirmed milestone, and 2 to the reviewer (up to 20 a day). From one confirmer, points to the same person halve after the third confirmation in 30 days. `profiles.impact_points` caches the all-time total and only the definer functions can change it.

Trust (`woi_trust_score`) is the last 12 months of points plus older points at half weight. Levels: Newcomer, Helper (50), Builder (300), Pillar (1,000), Mentor (3,000). `get_trust` returns everything a profile's Trust tab shows, `get_scoreboard` ranks people, clubs or cities for a week, a month or all time, and moderators take points back with `reverse_impact`, which needs a reason and tells the person. Teammates vouch for skills with `vouch_skill`, which only works for people who worked on the same idea.

## Volunteer events

An event (`volunteer_events`) belongs to an idea or a club. Its stewards, or the club's leaders, host it with `create_event`; `list_hostable_spaces` gives the form the ideas and clubs someone can pick. People sign up with `sign_up_event` and get a spot or join the waitlist; `cancel_signup` hands a freed spot to the first person waiting and tells them. The organizer is told about each new sign-up, and everyone with a spot is told when the time or place changes (`update_event`) or the event is cancelled (`cancel_event`).

Safety rules live in the functions, not the app. In-person events meet at a named public place, are for adults (18+), and need Helper Trust (50) to host. Online events are open to 13+. The exact address, meeting link and "how to find us" note sit in `volunteer_event_private`, which only the organizer, people with a spot and moderators can read (`get_event_private`). Blocked people can't sign up for each other's events.

From the start of the event until 14 days after it, the organizer checks people in with `check_in_volunteer` (10 impact points an hour, up to 8 hours, under the usual pair rule) or marks them as no-shows. `complete_event` closes it and pays the organizer 20 points when at least 3 people were checked in. `list_events` reads upcoming, mine or past events, or one event by id, with counts and the caller's own status.

## Roles marketplace

A role (`roles`) belongs to an idea or a club and is volunteer or paid. Its stewards, or the club's leaders, post it with `create_role`. People apply with `apply_to_role`; the team shortlists, accepts or declines with `decide_application`. Accepted people join the idea's crew (or the club), and the role is marked filled once every opening is taken. `complete_role_work` confirms the work: finishing a volunteer role pays 50 impact points, a paid role pays money, not points.

The checks are in the functions. Paid roles must show their pay and need Builder Trust (300) or a verified identity to post, and a poster's first paid role waits for a moderator. Every post and edit goes through `woi_role_scan`, which flags asking applicants for money, gift cards or crypto, moving to WhatsApp, Telegram or a phone number, asking for ID or bank details, and pay that is too good to be true. A flagged post waits for a moderator instead of going live. `report_role` files a report, and three reporters pause an open role. Moderators approve or remove with `review_role` (removing needs a note to the poster, and closes the reports). Paid and in-person roles are for adults; remote volunteer roles are open to 13+. Money never moves through the site.

`list_roles` reads the open marketplace (filters: volunteer or paid, skill, cause, remote or city, search), roles your teams post, roles you applied to, the moderators' queue, or one role by id. `list_role_applications` shows the team its applicants with their Trust and vouched skills.

## Licenses and copyright claims

Each idea has a `license`: `cc-by-4.0`, `cc-by-sa-4.0`, `cc0-1.0`, `all-rights-reserved`, or none (which works like all rights reserved). The submit form offers CC BY 4.0 first; ideas from before this change keep no license until their author picks one. The trigger `woi_guard_idea_license` lets only the author change it (moderators' edits leave it alone), keeps forks of a CC BY-SA idea CC BY-SA, and starts a new fork of a closed or unlicensed idea with the same license as the original. The license covers reuse outside the site; showing and forking on the site is covered by the Terms.

`ip_claims` is the notice and counter-notice process from the IP policy (in `src/data/legal.js`). Someone signed in files a claim with `submit_ip_claim` (their name, contact, the original work, what was copied, two good-faith statements and a signature; up to 5 a day; not about their own idea), and the idea's author is notified. The author can answer with `counter_ip_claim`; the claimant can `withdraw_ip_claim`. A moderator closes it with `decide_ip_claim` (upheld or rejected, with a reason both sides see). Upholding records the decision only: moderators hide or remove the copy with the usual moderation tools. `list_ip_claims('mine')` returns claims you sent or that are about your ideas; `list_ip_claims('review')` is the moderators' queue. Contact details are visible only to the claimant and moderators.

## Spread

Spread is a second score next to impact points, for bringing people to ideas. It can't be bought or turned into coins, and it never counts toward Trust. Everything is in `20261225000000_spread_score.sql`.

- Each member has a short code (`get_my_share_code`), and the share sheet adds it to their links as `?r=<code>`. The app keeps the code in the browser until the visitor is signed in, then calls `record_share_arrival` once. Clicks and views never pay.
- `share_engaged` (3): within 7 days of opening the link, the visitor votes for, comments on or joins that idea or club (triggers on `idea_votes`, `idea_comments` and `commitments`). The visitor's account must be at least 7 days old. Only the latest link they opened is credited, once per idea or club, and one visitor can earn a sharer this at most 3 times in 30 days.
- `member_brought` (25): the visitor made their account after opening the link, and later gets their first impact points confirmed by someone other than the sharer (trigger on `impact_events`). The sharer is told when the new member joins and again when they pay out.
- `comment_upvoted` (1): an account at least 3 days old upvotes an idea or discussion comment. Up to 10 a comment, 5 from the same voter in 30 days. Taking the vote back, switching to a downvote, or deleting the comment takes the point back.
- Daily caps of 30 for shares and 30 for upvotes. Blocked pairs and banned accounts never earn.

`spread_events` and `share_arrivals` say who opened whose link, so nobody reads them directly. `get_spread_board(period)` is the public board, `get_my_spread(period)` is the signed-in person's total, rank, counts, new members on their way and recent events (without names), and `profiles.spread_points` is the cached total. Moderators use `list_spread_events(user)` to see who triggered each point and `reverse_spread(event, reason)` to take gamed points back.

## Best ideas rise

The "For You" score (`woi_idea_rank_scores`, mirrored in `src/utils/feedRanking.js`) counts confirmed work as well as votes. Everything is in `20261225100000_best_ideas_rise.sql`.

- `progress` (default 4): points per person whose work on the idea someone else confirmed in the last 30 days, up to 10 people. Work means `task_done`, `milestone_done`, `volunteer_hours` or `role_completed` impact events that were not reversed and were confirmed by someone other than the worker. The worker's account must be at least 7 days old and not banned. People are counted, not pieces of work.
- `work_freshness` (default 1): confirmed work turns back an idea's clock. The age used for time decay moves toward the hours since the latest work by `work_freshness x min(people, 3) / 3`, so it takes 3 or more people to make an idea as fresh as its latest work.
- Both are rows in `feed_ranking_weights` (group "Progress"), so admins can change or switch them off on the Feed Ranking tab, where each idea's breakdown now shows its progress points, people and last work.
- `get_idea_credits(idea)` lists everyone with confirmed work on an idea (points, pieces, kinds), and `get_idea_lineage(idea)` walks `forked_from` back to the original, with each author and license. Both run as the caller, so they show only what the caller can already read.

## Demo data

Everything from `seed.sql` is flagged `is_seed = true`. Demo ideas, threads and guides keep their starting vote counts in `base_votes`, and real votes are added on top. The four demo accounts have no password and cannot be signed in to. Run `supabase/remove_seed.sql` to remove all of it.

## Claude's feed scan

The For You score has two AI parts in `idea_ai_signals`: quality (0 to 1, times the "AI quality" weight) and spam risk (cuts up to the "Spam penalty" share). The post review fills them for ideas in their first 3 days; the feed scan (`founder-ai` job `feed_scan`, `20270104750000_feed_ai_scan.sql`) fills them for every other live idea and re-reads any idea whose words change.

- Off until an admin ticks "Feed scan" in Founder home > Claude. Runs hourly at :45 (`woi_feed_scan_kick`), 30 ideas a run in batches of 10.
- Its own monthly limit in `ai_job_caps` ($5 to start, `set_ai_job_cap`), inside the main AI cap.
- `founder_ai_feed_scan_queue` lists ideas with no rating or changed words (never demo, staff-hidden, or child-safety-reported ideas); `founder_ai_record_feed_scan` saves a rating only while the idea still has the words Claude read, and keeps the post review's abuse flags.
- If the scan model is cheaper than the post review model, a spam rating of 0.5 or more is checked again by the post review model before it counts. Spam risk of 0.9 or more queues a "hide" suggestion in `ranking_review_queue`; nothing is hidden by the scan.
- The prompt and answer checks are in `supabase/functions/_shared/feedScan.mjs`. Test: `npm run test:feed-scan`.

## Changing the database

Add a new dated file next to the first migration (for example `supabase/migrations/20270105120000_add_bookmarks.sql`) instead of editing the first one, run it in the SQL editor, and add a check to the test. Run `npm run test:db` before committing.

## Missions and the globe

A mission (`missions`) is one concrete thing to go and do, like a beach cleanup or mapping the bus stops on one route. Anyone signed in can post one with `create_mission`; posting it for an idea or a club needs its stewards or leaders. People take a mission with `claim_mission` (or `drop_mission`), send proof with `submit_mission_proof` (an https link, a note, or both), and the poster decides with `review_mission_claim`: approve, ask for changes (back to the doer with a note) or reject. Nobody confirms their own work.

There are three kinds. **Volunteer** missions pay impact points by effort (hour 10, day 30, week 100). **Reward** missions pay a coin bounty: the coins for every slot leave the poster's wallet when it's posted and wait in the mission's ledger account (`mission:<id>`, kind `escrow`); each approved doer is paid from it, and whatever isn't needed goes back to the poster when the mission ends. **Paid** missions show real pay, which moves off the site; they follow the paid-roles rules (Builder Trust or a verified identity, first one reviewed) and pay no points.

In-person missions are posted and taken by adults, and posting one needs Helper Trust (50), the same bar as hosting an in-person event. Remote volunteer and reward missions are open to 13+. Every post and edit goes through `woi_role_scan` and waits for a moderator when flagged. `report_mission` files a report; three reporters whose accounts are older than three days pause it. Moderators approve or remove with `review_mission`. Five posts a day, five missions in progress and ten new claims a day per person.

Mission types (`category`): cleanup, planting, water, wildlife, food, repair, build, energy, teach, care, health, animals, civic, outreach, research, design, translate and other. Each maps to one of the site's idea categories in `src/components/missions/api.js`. Posting starts from ready-made missions in `src/components/missions/templates.js` (beach cleanup, tree planting, food drive and more); a template only fills in the form, so the database rules are the same either way.

`globe_pins` returns everything for the 3D globe in one call: ideas with a place, upcoming in-person events and open in-person missions. Ask for `'done'` by name (`globe_pins(array['mission', 'done'])`) to add work already done in the last year: in-person missions with confirmed work and finished volunteer days with people checked in. Done pins carry a headcount ("12 people") and a date, never names. A call with no types still returns only live pins. Event and mission pins are rounded to two decimal places (about 1 km) and never carry an address. Organizers place an event with `set_event_location`; events without one take their idea's spot when they're in the same city.

`woi_mission_housekeeping` expires missions past their deadline, lets go of claims with no proof and returns unused bounty coins. The migration schedules it hourly with pg_cron when the extension is enabled (Supabase: Database > Extensions > pg_cron, then re-run the `do` block at the end of the missions migration); staff can also run it with `run_mission_housekeeping`. Proofs left waiting more than 7 days show up in the moderators' list (`list_missions('review')`).

## Sponsors and grants

Brands, local businesses and funds back missions and ideas. At launch no money moves through the site: cash, goods and grants go straight from the sponsor to the team, and the site keeps the public record. Stripe Connect can come later without changing the record.

A team (a mission's managers, or an idea's author and stewards) posts an ask with `create_sponsor_ask`: what it's for, an optional goal and currency, and which kinds it takes (cash, goods or services, grant). `close_sponsor_ask` marks it met, closes or reopens it. A sponsor offers support with `pledge_support`, against an ask or straight to a mission or idea. Pledging needs a verified identity, or Builder Trust (300) for an individual; grants need a verified identity. Nobody sponsors their own mission or idea, and a sponsor can make ten pledges a day.

A pledge moves like this: `offered` → the team accepts or declines (`decide_pledge`) → the sponsor marks it `delivered` once it's handed over (`update_my_pledge`) → the team confirms `received` (`fulfilled`) or says it hasn't arrived (`not_received`, with a note). Only fulfilled pledges count as received on the sponsor wall (`sponsor_wall_totals`); accepted ones count as pledged. A sponsor can withdraw until it's delivered. Sponsors who turn off "show my name" appear as "A supporter" to everyone but themselves, the team and moderators.

Every ask and pledge goes through `woi_role_scan`; flagged ones wait for a moderator (`moderate_sponsorship`, which needs a reason to remove). `list_pledges` reads the wall, your pledges, pledges to things you run or the moderators' queue; `list_sponsor_asks` reads open asks, your team's asks or held ones.

When a sponsor's money goes into the pooled Idea Fund instead of straight to a team, the treasurer records it on the fund's own ledger, and an admin links the pledge to that line with `link_pledge_to_fund`. Coins never count as sponsorship.
