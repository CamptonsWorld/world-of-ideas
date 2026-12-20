# Earth Corps: the volunteer program (wave 1)

The site's default volunteer program: one good deed a week on a track you pick, a crew near you or online, a ladder worked out from the Work Record, and service-hour letters anyone can check.

Plan: the "Earth Corps, apprenticeships and mentorship plan" doc. Migration: `supabase/migrations/20270103400000_volunteer_program.sql` (needs Open Work's `20270102000000_open_work.sql` first). Tests: `npm run test:program`. Demo data: `supabase/seed_program.sql` (removed by `supabase/remove_seed.sql`).

The public name lives in one place, `src/program/name.js`. Database and code names stay neutral (`program_*`, `volunteer_program`, `src/program/`) so the name can change after the trademark check without a migration. A Seattle nonprofit already uses "EarthCorps".

## Turning it on

1. Run the Open Work migration, then this one, in the Supabase SQL editor.
2. Optional, for a demo: run `supabase/seed_program.sql` after the other seed files.
3. The `volunteer_program` switch starts **off**. Founder home > Launch: set it to **staff** to try it, or let milestones do it (m1 = staff, m2 = everyone). m2 is the program's public launch. There is no fixed date.
4. With the switch off, joining is refused by the database ("the volunteer program is not open yet") and the page and nav link are hidden.

## What members see (`?page=program`)

- **Join**: one screen. One or two tracks (Green, Neighbors, Learn and Teach, Build, Civic, Ready), town or online only, time each week, goals, free times, how they get around, skills they have and want, and whether they'd like a mentor or to mentor (mentoring opens in a later wave). A pledge: stay safe, log only what you did, ask before you help. No legal name, address, school, ID or bank details are asked.
- **My progress**: the ladder, what the next step needs, a pause button ("Take a rest"), the crew card and the reflection box.
- **Good deeds**: 16 starter deeds by track, each with time, place, proof and age. "Find one" opens Open Work or the missions map. "Post it" opens the mission form with a template filled in.
- **Starter kit**: welcome, safety card, first three deeds, proof guide, asking card, crew guide, reflection prompts. The pages are plain Markdown in `public/kit/` and print on their own.
- **Hour letters**: a letter of confirmed hours and deeds with a 12-character code. Anyone can check a code at `?page=hours-check&code=...` without an account. The check shows only the display name, hours, deeds and dates.

## The ladder

Worked out every time from confirmed Open Work (`work_completions`) and skill vouches. It is never stored, so there is nothing to buy or fake.

| Step | What it takes |
| --- | --- |
| Seedling | 3 confirmed deeds |
| Sprout | 20 hours (or 10 deeds), 1 person who vouched for a skill, and having been in a crew |
| Corps Member | 40 hours, 3 vouches, one deed they led for others, and a reflection (40+ characters) |
| Earth Fellow | A Corps Member who captains a crew |

A deed with no hours logged counts as 1 hour. Leaving a crew keeps the step you reached.

## Crews

- `program_join_crew()` opens after the first confirmed deed. It puts the member in the fullest crew on their first track in the same town (or online) that is under 8 people and less than 90 days old, or starts a new one.
- Crewmates see each other's names and steps. Nobody else does, except staff.
- A Corps Member can captain a crew with no captain (`program_captain_crew()`). Staff can set a captain (`program_set_captain`).
- Crew talk stays in public threads and team spaces on the site. The safety card tells teens to report any adult who messages them privately about the program.

## Ages and safety

- 13 and up can join. Members aged 13 to 17 keep the site's existing rule: online deeds only (hosted days come later). In-person deeds and money are for adults. The deeds list marks each deed's minimum age.
- Never a deed: power tools, ladders or roofs, work in or near traffic, needles or hazardous waste, going into a private home alone, handling cash for others, work that replaces a paid job.
- Pins, places and proof follow the Open Work and missions rules (rounded pins, public places, proof checked by the poster).

## Money

Nothing in this wave moves money. Sponsored bounties and stipends are switched off (`sponsored_bounties`, `program_stipends`) and wait for the money wave and its legal review. Stipends, when they come, are flat per season, paid from sponsor and grant money through the fiscal sponsor, adults only at first.

## Staff

- `program_stats()`: members, paused, joined in 30 days, by step, track and goal, first deed within 7 days of joining, mentoring interest, crews, crews without a captain, average crew size, letters in 30 days. Demo rows are left out.
- `program_progress(user)`: any member's progress.
- `program_revoke_letter(id)`: withdraw a letter. A check then says it was withdrawn.
- The staff screen lives with the admin code (`src/admin/program/`), not in the public app.

## Later waves (switches, all off)

| Switch | Opens | What |
| --- | --- | --- |
| `mentorship` | m2 | Office hours, mentor circles and adult 1:1 mentoring, matched from the join form answers |
| `apprenticeships` | m2 (community), m3 (paid) | Community apprenticeships first, then partner apprenticeships with one Phoenix-area college or trade program |
| `sponsored_bounties` | m3, after legal review | Sponsor-funded deeds, 18+, funded first, paid off-site |
| `hire_from_record` | m3 | Employers search by confirmed skills and sign a skills-first pledge |
| `program_stipends` | m4, after legal review | Flat per-season stipends for Fellows from sponsors and grants via the fiscal sponsor |
