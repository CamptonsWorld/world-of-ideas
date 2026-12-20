# Site search and the 60-second welcome

## Search

One search box for the whole site, in the top bar (a field on wider screens, an
icon on phones). It also opens with **Ctrl/Cmd + K**, **/**, or a link like
`/?search=solar`.

It searches:

| Kind | What | Where it comes from |
| --- | --- | --- |
| Ideas | title, description, tags, category, city, author | `search_site()` plus ideas already loaded |
| People | name, handle, job, skills, location | `search_site()` plus people already loaded |
| Clubs | name, description | `search_site()` plus the clubs list |
| Library | flagship plans and the curated Library | in the browser (it ships with the app); approved member suggestions from `search_site()` |
| Work | open plan tasks, roles, missions, volunteer days | `search_site()` |

Rules: every word has to appear somewhere; an exact title beats a title that
starts with the search, which beats a title with every word, which beats a
match further down the text; popular items get a small lift.

`search_site()` runs as the person searching (security invoker), so row-level
security still applies: private clubs, roles under review and other hidden rows
stay hidden. Roles, missions and volunteer days are also hidden in the app while
their wave switch is off. Plan tasks are part of the core site and always show.

Before the migration runs, search still works on what the browser has (ideas,
people, clubs and the Library).

## The welcome

A signed-in member who hasn't finished or skipped it sees it once, the first
time they are on Home with nothing else open (so a share link they arrived on
comes first). Three steps:

1. **What do you care about?** The nine topics from `src/data/categories.js`.
2. **How do you like to help?** Up to two; these are the Library lenses, so the
   Library's For you follows them too.
3. **Your first three:** one club to join, one idea to save and one task to try,
   each one tap, each with "Another".

Skip, Esc or Finish all end it for good. It can be opened again from
Your space > Your interests, or with `/?welcome=1`.

Saved in `member_onboarding` (owner-only). Staff can see totals (started,
finished, skipped, median seconds) with `select * from onboarding_stats(30);`.

## Going live

Run `supabase/migrations/20261231700000_onboarding_and_search.sql` on the live
database (safe to run twice). On Supabase it also adds trigram indexes for
faster "contains" matching.

Tests: `npm run test:search`.
