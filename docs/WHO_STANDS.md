# Who stands for this (staff-only pilot)

A person picks bills and ideas they support or oppose, and sees what the
officials now in office did and said about each one, with a source for every
claim. The pilot covers Arizona: the legislature, the governor and Arizona's
members of Congress.

Page: `/?page=who-stands`. Switch: `who_stands`, which starts at **staff**.

## Do not open it to members yet

Comparing officials with a person's picks sits close to rules on nonprofits and
elections. A lawyer should look at the comparing step before the switch moves
past staff. IRS Revenue Rulings 78-248 and 80-282 are the usual starting point.

## The fairness rules, and where they live

| Rule | Where |
| --- | --- |
| Policies, never candidates or parties | The tables have no party, score, rank or candidacy column. A test checks the column names |
| No totals | `src/civic/whoStands.js` compares one item at a time. Nothing counts or sorts officials |
| No source, no claim | `stand_records.source_url` must be an https link |
| Two sets of eyes | A record waits until staff check it. Whoever typed it in cannot check it |
| Mistakes are shown | Pulling a record needs a note, which prints under Fixes |
| Gaps are not a no | "No public record found" and "Absent" are their own states |
| Offices can reply | Staff print the reply word for word |
| Quiet near elections | `stand_pauses`: comparing stops from 60 days before until the day after |
| Picks are private | Picks and districts stay in the browser. `stand_board()` takes no input, so there is nothing to log |

The 60 days are our own choice, not a legal standard.

## Set it up

1. Run `supabase/migrations/20270106700000_who_stands.sql`.
2. In the SQL editor, load the pilot file from the private staff repository
   (`civic/who-stands/`): `select stand_import($json$ ...pilot.json... $json$::jsonb);`
   Only the SQL editor or the service key can run this.
3. Staff console, Content, **Who stands for this**: open each source, compare
   every name, approve.
4. Press **Show on the page** for each bill that is ready.

Real officials' data stays out of this public repository.

## Keep it current

- **Officials** come from [openstates/people](https://github.com/openstates/people)
  (public domain):
  `node scripts/who-stands/officials.mjs <copy of that repo> <date> > officials.json`.
  It warns about empty seats and seats with two people. Loading a new full list
  closes the seat of anyone who is no longer on it and keeps their records.
- **Votes** come from the Arizona Legislature, the U.S. House Clerk and the U.S.
  Senate, none of which need a key:
  `node scripts/who-stands/votes.mjs bills.json officials.json > pilot.json`.
  It counts each chamber's last recorded vote. It stops if the names do not add
  up to the official count, or if someone who held a seat that day has no vote.
  Behind a proxy, set `NODE_USE_ENV_PROXY=1`.
- **January 2027**: Congress changes on January 3, the governor's term ends
  January 4 and the legislature changes on January 11. People whose term has
  ended drop off the page by themselves, so load a fresh list that week, once
  the source has caught up. The script prints which seats are still missing.
- **Elections**: add each one to `stand_pauses` (date and name) well before.

## Tests

`npm run test:who-stands` (database rules and page rules) and
`npx playwright test who-stands` (the page in a browser).
