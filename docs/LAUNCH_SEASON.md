# Launch season runbook

Things to join on day one, and hooks that make people share. Built on the
flagship missions (big days). Database: `supabase/migrations/20270105300000_launch_season.sql`,
demo rows: `supabase/seed_launch.sql`, checks: `npm run test:launch`.

| Part | Where | Switch (feature_flags) | Opens |
| --- | --- | --- | --- |
| Three more big days: Fix Your City Idea Jam (Apr 19-21, online), The Big Meetup (Fri Jul 30), Thank-You Weekend (Dec 3-5) | `src/data/flagshipMissions.js`, `/?page=flagship`, `/m/<slug>` | `flagship_missions` | m0 (50 members) |
| The every-state board on each big day (50 states + DC) | `src/launch/StateBoard.jsx` | `flagship_missions` | m0 |
| Earth Day rallies: one rally per state, Saturday April 24 | Earth Day page, "Rally day" | `flagship_missions` | m0 |
| Daily question (90 in the bank) | home page card, `/?page=question`, `/q/<id>` | `daily_question` | m0 |
| Ten starter challenges | `/?page=challenges`, `/ch/<slug>` | `challenges` | m0 |
| Start here page | `/?page=start` | `get_going` | m0 |

All three new switches start **off**. Turn them on in Admin > Founder home > Launch, or
they open with the first 50 members (m0) like the flagship missions.

## Order to go live

1. PR 79 (flagship missions) first, with its migration and `seed_flagship.sql`.
2. This PR's migration `20270105300000_launch_season.sql`, then `seed_launch.sql` (demo rows,
   safe to run twice).
3. Merge; Vercel deploys. Nothing shows until a switch is on.

## Privacy rules built in

- A state's head count shows only from 3 people; under that the board says "a few".
- How your state answered the daily question shows only from 3 answers in that state.
- Daily question results show after you answer (or once the question closes), so nobody is nudged.
  Share cards show the question and its answers, never the results.
- Challenge ticks are private. Only totals ("412 started, 97 finished") are public.
- Demo rows (`is_seed`) never count as real. Until anyone real joins, pages show the demo numbers
  with an "Example" label. `supabase/remove_seed.sql` clears demo answers and challenge progress too.
- No points or coins for challenges or answers. Big-day numbers are self-reported and earn nothing.

## Staff jobs

**Use the staff console:** Content > Daily question (admins and moderators; the left pane shows how
many member ideas wait). It has the member ideas to review (approve, edit then approve, or decline
with a reason the member sees), the next 7 days, adding a question (at the end of the line or next),
fixing a question before it goes out, picking a day for one or taking it off its day, how the last
questions went (real answers only), the whole bank with search, and the last 30 days of declines (with
"Approve after all"). It needs `20270105400000_daily_question_staff.sql` for adding, fixing and
unscheduling; without it the rest still works.

The same calls work in the Supabase SQL editor, run as yourself inside one transaction (replace
`campton` with your handle):

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from profiles where username = 'campton'))::text, true);
select daily_bank_status();                      -- ready, asked, scheduled, the next 7, waiting suggestions, recent results, declines
commit;
```

| Job | Call |
| --- | --- |
| See the bank | `select daily_bank_status();` |
| Approve a member's question (goes next in line) | `select daily_review('<id>', true);` |
| Approve with edits | `select daily_review('<id>', true, null, 'New wording?', array['A','B','C'], 'city');` |
| Decline (the member is told why) | `select daily_review('<id>', false, 'Too close to a party-political question');` |
| Add a question (`true` at the end = ask it next) | `select daily_add('Which park needs a cleanup most?', array['North','South'], 'city', false);` |
| Fix a question before it goes out (keeps its place) | `select daily_edit('<id>', 'New wording?', array['A','B'], 'city');` |
| Pin a question to a date (from the day after tomorrow) | `select daily_schedule('<id>', '2027-04-22');` |
| Take it off that date (it goes next in line) | `select daily_unschedule('<id>');` |
| Post the online room link for a meetup night | `select flagship_set_live_url('big-meetup', 'https://...');` (an empty link clears it) |

Each day's question is picked at the first visit of that day: the next "ready" question in order
(member questions approved most recently go first), unless one was pinned to that date. The bank of
90 lasts about three months; add more by approving members' suggestions or with an `insert` like the
ones at the end of the migration, or from the staff console. A question is "out" once its day is
tomorrow (it is already tomorrow somewhere), and from then on it can't be edited or moved.

Question rules for reviewers: light and open to everyone; no people's names; never candidates,
parties or how to vote; nothing that asks for private details; 2 to 4 short answers.

## Home banner

The strip above the home feed (`src/components/flagship/FlagshipBanner.jsx`) names the next big day
and shows a live "N of 51 states lit" bar from `flagship_states()`, read again every minute while the
page is in view. It adds one line about the viewer's own state if they picked one (kept on their
device only): "Arizona is lit", "Arizona has a host" or "Be the first in Arizona". Head counts never
show there. Until anyone real is in, the demo numbers show with an "Example" label.

## Share links

| Link | Card |
| --- | --- |
| `/m/<slug>` | The big day, with people in and states lit (real numbers only) |
| `/q/<id>` | The question and its answers, plus "N answers so far" from 3 |
| `/ch/<slug>` | The challenge, its first three steps, and how many started and finished |

`npm run cards:preview` draws samples of all three into `share-card-previews/`.

## Not built yet (next)

- Pitch Night, Founder Town Hall and Doors Open Night (planned in the launch plan doc).
