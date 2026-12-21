# Hours That Count

Free volunteer sign-in for nonprofits, churches, schools and public agencies, and a monthly record each volunteer can show to a caseworker, school, court or employer. Migration: `supabase/migrations/20270106000000_hours_that_count.sql`. Tests: `npm run test:hours` and `e2e/hours.spec.mjs`. Code: `src/hours/`.

## Why it is built this way

From 2027 many Medicaid members must show 80 hours a month of work, school, job training or community service (Arizona plans July 2027). The federal interim final rule (CMS-2454-IFC, preamble II.C.2) says community service has to be:

- unpaid work with a structured program, for the direct benefit of the community;
- through a public or nonprofit organization (it does not have to be a 501(c)(3));
- tracked by that organization: the kind of activity, the dates and the hours, with a person who can confirm them.

It leaves out help that only benefits specific people, activities that are only recreation, and partisan campaigning. So a World of Ideas mission does not count by itself, and a volunteer cannot confirm their own hours.

Still open, and worth checking before relying on it: the rule's section on accepted proof (42 CFR 435.552 and preamble II.I) has not been read in full; part of the rule was set aside by a court on Oct 29, 2026; Arizona has not said which proof of volunteer hours it accepts. The page says "each state decides". Nothing here is legal advice.

## Turning it on

1. Run the migration in the Supabase SQL editor.
2. The `hours_that_count` switch starts **off**. Set it to **staff** to try it, then **on**: Founder home > Launch.
3. Off hides the page and stops new groups. Doors, cards and record checks that are already in use keep working, so a record someone handed to an office never stops checking out because of a switch.

## How it works

1. A member (18+) sets up a group at `?page=hours` and names a contact who can confirm hours. Staff get an alert.
2. Staff check the group in the console (Team > Volunteer hours): call the contact on a number found on the organization's own website, and look the organization up (IRS Tax Exempt Organization Search, the state corporation register, or the agency's site). A church does not need to be in the IRS list. Until then the group can sign people in and confirm (up to 25 people), but nobody can make a record.
3. Volunteers scan the door poster, type a name once and get a card code. They tap once to sign in and once to sign out. No account.
4. A coordinator confirms the visits. Paper hours can be added for up to 3 months back.
5. The volunteer opens `?page=hours` with the card code and makes the month's record: each date, activity, time and who confirmed it, plus the contact and a 12-character code.
6. Anyone can check the code at `?page=hours&check=CODE`. The check says when the group has removed hours since, or is paused.

## Rules the database keeps

- No table can be read directly. Everything goes through functions.
- One visit and one day are capped at 16 hours. A visit left open past that waits for the coordinator to fix.
- Confirmed time cannot be edited, only removed with a reason the volunteer sees.
- A coordinator cannot confirm hours under their own name. This compares names, so it stops mistakes, not fraud.
- Changing a group's name or kind sends it back to staff.
- 40 wrong codes in an hour from one network blocks more tries for that hour.
- Records are frozen when made. The same hours give the same code.

## Privacy

- We never ask why someone wants a record, and coordinators are never told that one was made.
- Card codes sit after the `#` in links, so they stay out of server logs. The page takes them out of the address bar.
- Volunteers can erase their name, hours and records with their card. There is no undo.
- Anyone with a card code can see that person's hours at that group. A coordinator can replace a lost card.

## Not built yet

Text reminders to sign out, coordinator screens in Spanish, importing a spreadsheet, and sending hours straight to a state system (no state has published a way to do that for volunteer hours that we know of).
