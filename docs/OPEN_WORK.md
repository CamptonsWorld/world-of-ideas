# Open Work (wave 1)

One place for every kind of good work, one Work Record per person, and members who help keep listings good.

Plan: the "Open Work: the job network on the globe" doc. Migrations: `supabase/migrations/20270102000000_open_work.sql`, then `20270103200000_open_work_review_fixes.sql` (blocks and the safety check on vouch and review notes). Tests: `npm run test:open-work`.

## Turning it on

1. Run the migration in the Supabase SQL editor. Work already confirmed (approved missions, completed roles, attended volunteer days, confirmed tasks) is copied onto the Work Record as confirmed.
2. The `open_work` switch starts **off**. Founder home > Launch: set it to **staff** to try it, or let milestones do it (m1 = staff, m2 = everyone).
3. With the switch off, nothing changes for members except that the scam scan now also holds four more kinds of listing (below). That scan runs on every mission and role.

## What members see

- **Open Work page** (`?page=work`): tasks, missions, gigs (paid missions), roles and volunteer shifts, filtered by kind, theme and place, on the globe and in a list. "Raise your hand" opens the listing on its own page, which handles claiming, applying and signing up.
- **My work**: say Done on work the poster confirmed. For paid work, say whether you were paid. "Not paid yet" or "Problem" goes to staff as a dispute. Work nobody answers confirms itself after 7 days.
- **Reviews**: no stars. Would you work together again, up to 3 strengths (on time, skilled, kind, clear, safe), a short note, and a private safety box (sent to moderators as a report, never shown). Reviews show when both people have written one, or after 14 days. Notes can't hold phone numbers, emails or ID details.
- **Work Record tab** on profiles: confirmed jobs, would-work-again counts, strengths, show-up rate, skills, character vouches, and a download (Open Badges 3.0 shape, unsigned for now). Under-18s show counts and strengths only: no places, no review notes, no character notes.
- **Vouches**: skill vouches now also count work done together on a job (poster and worker, or two workers on the same job), up to 3 skills per job. On the record, vouches from accounts under 7 days old count 0, newcomers count half, Helper Trust and up count 1, and vouches fade after 2 years. Character vouches are separate: 5 a month, from accounts at least a week old; teens only get them from people who worked with them.

- **Blocks**: if either person blocked the other, neither can vouch for (skills or character) or review the other. The message doesn't say who blocked whom.
- **Safety check on notes**: character vouch notes and review notes go through the same text check as other posts. A note that may break a rule is held: the vouch or review still counts, but the words stay off the Work Record until a moderator decides (`decide_held_work_note(type, id, keep, note)`; removing a character vouch's words removes the vouch, removing a review's words keeps the review). The author is told either way. When the moderation registry (`moderation_targets`) exists, both kinds are registered so the Safety Queue shows them.

## Good work only

- Missions and roles can say which theme they serve and who they help (`set_listing_good`). Those words are scanned too.
- The scan (`woi_role_scan`) now also flags `recruiting_scheme` (MLM, downlines, "passive income"), `harmful_work` (fake reviews, taking exams for others, carrying drugs), `bad_taste` (looks-based or adult posts) and `discriminatory` ("no immigrants"). A flag holds a post for a check; it never deletes it.
- With the switch on, a new account's (under 30 days) first in-person mission waits for a check (`first_in_person`).
- Three reports from accounts older than 3 days still pause a mission (unchanged).

## Listing Stewards

- Who: Helper Trust (50), account 30+ days, 5 confirmed jobs, no strikes in 90 days, 18+, and three practice listings answered right (`join_listing_stewards`). Staff can join without the checks.
- What they do (`steward_queue`, `steward_vote`): Approve, Ask the poster to fix (the poster gets the note), or Send to staff (admins are told). Two approvals with no "send to staff" open a listing.
- What they never do: remove a listing, strike anyone, or see listings flagged for money, ID or bank details, or harmful work. They never see their own listings, their clubs' listings, or listings from people they've worked with.
- Points: 2 Trust points a check, up to 20 a day.
- Accuracy: a check is right when the final status agrees (approved and stayed up, or fix/staff and it was removed). After 10 settled checks, under 6 in 10 right pauses the steward and tells admins. Staff unpause with `pause_listing_steward(user, reason, true)`.

## Monitoring (staff)

- `open_work_stats()`: held listings and the oldest wait, staff-only holds, steward approvals and removals this week, open reports, disputes (with details), stewards active and paused, jobs confirmed, posters held 3+ times in 30 days, and flag counts.
- `open_work_spot_check()`: 20 random listings that went live this week.
- `resolve_work_dispute(id, 'confirmed' | 'voided', note)`.
- Hourly upkeep (`woi_open_work_housekeeping`, pg_cron `woi-open-work-housekeeping`): confirms quiet work after 7 days and tells admins, at most once a day, when a held listing has waited over 24 hours. Staff can run it by hand with `run_open_work_housekeeping()`.
- The staff screen for these lives with the admin code (`src/admin/openwork/`), not in the public app. Held listings can also be decided from the existing Missions and Opportunities moderator queues.

## Not in wave 1

Hubs, the For You feed of work, JobPosting markup, signed exports and sign-in from open networks (wave 2 and 3). Payments stay off-site.
