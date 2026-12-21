# Site search and the welcome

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

One welcome for visitors and members (`src/onboarding/WelcomeFlow.jsx`), about a
minute, in four steps:

1. **What do you care about?** The nine topics from `src/data/categories.js`,
   beside a real idea and one line on how things work here.
2. **Ideas in your topics.** Three at a time, taking turns between topics, each
   with Read more and Follow.
3. **Find your people.** Clubs to join and people to follow. Until there are
   three real clubs, it offers a ready-made page for a group they are already in.
4. **One small thing to start.** One real mission or volunteer day (the same
   pick as Home's first card). Members join it in one tap.

A visitor opens it with "Show me around" on Home or under More. What they pick
stays on their device (`welcomeState.js`) and is sent nowhere. When they join,
`applyGuestPicks` in `api.js` makes it real, once, and says so. A new member who
hasn't been through it sees it once by itself, the first time they are on Home
with nothing else open; something they tapped Join on comes first.

Skip, Esc or the last step end it for good. It can be opened again from
Your space > Your interests, or with `/?welcome=1`. Demo clubs, ideas and people
are never suggested (`picks.js`). Home shows the same club and people rows
(`Suggestions.jsx`) and puts the chosen topics first for someone new.

Saved in `member_onboarding` (owner-only). Staff can see totals (started,
finished, skipped, median seconds) with `select * from onboarding_stats(30);`.

## Going live

Run `supabase/migrations/20261231700000_onboarding_and_search.sql` on the live
database (safe to run twice). On Supabase it also adds trigram indexes for
faster "contains" matching.

Tests: `npm run test:search`, `npm run test:join-first` and `e2e/welcome.spec.mjs`.
