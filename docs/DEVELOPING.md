# Developing World of Ideas

This is the guide for changing the code. For setting up the database see [BACKEND.md](BACKEND.md); for what each feature does see [FEATURES.md](FEATURES.md).

## How the app is put together

```
Browser (React + Vite)
   │  supabase-js: sign-in, queries, RPC calls, file uploads, realtime
   ▼
Supabase
   ├─ Postgres     tables, row-level security, triggers, functions (the rules)
   ├─ Auth         email + password, Turnstile captcha
   ├─ Storage      avatars and idea images (images up to 5 MB)
   ├─ Realtime     live vote/comment hints on topic idea:<id>
   └─ Edge Functions   create-checkout, stripe-webhook (Stripe)

Vercel
   ├─ static site (dist/)
   └─ api/share.js, api/og.js   link previews for /i/<id>, /u/<id>, /c/<id> and their card images
```

There is no app server of our own. The browser talks straight to Postgres through Supabase, so **every rule that matters is enforced in the database**: who can write a row, limits, counters, coins, points, age checks. The React code makes those rules pleasant to use; it never is the rule. If you add a feature, add its rules to a migration and a test for them.

## Folders

| Path | What's there |
|---|---|
| `src/App.jsx` | Picks the screen for `currentPage` and handles deep links (`/?idea=`, `/?profile=`, `/i/<id>` ...) |
| `src/context/AppContext.jsx` | App state and most data loading: user, ideas, clubs, people, notifications, and the functions screens call |
| `src/context/PlansContext.jsx` | Plans, tasks, proofs and joining |
| `src/redesign/` | The Studio layout: `AppShell.jsx` (top bar, sidebar, phone tab bar), `ui.jsx` (shared components), `ds.css` (design tokens), `screens/` |
| `src/components/` | Older components still in use (idea page, feed, forms, modals) and feature folders such as `plan/`, `coins/`, `identity/` |
| `src/data/` | Static content: categories, Field Guide chapters, legal pages, site info pages |
| `src/share/` | Share sheet and share-card template (also used by `api/og.js`) |
| `src/payments/` | Stripe checkout helpers |
| `api/` | Vercel functions for link previews and share-card images |
| `supabase/migrations/` | The database, one file per change, run oldest first |
| `supabase/seed*.sql` | Demo data. `remove_seed.sql` takes it out again |
| `supabase/tests/` | Database tests (`npm run test:*`) |
| `supabase/functions/` | Edge Functions for Stripe |
| `supabase/identity/` | Protected-name lists and how handles work |
| `scripts/` | Build helpers (share-card previews, protected names) |
| `sql/legacy/` | Old hand-run patches. History only, don't run them |

## Pages and navigation

The app is one page. `currentPage` in `AppContext` says which screen shows, and `App.jsx` maps it to a component. To add a page:

1. Make the screen in `src/redesign/screens/`, using `Page`, `PageHeader`, `Card`, `Section` and friends from `../ui`.
2. Lazy-load it in `App.jsx` (`const MyScreen = lazy(() => import(...))`) and add a `currentPage === 'my-page'` line.
3. Give it a way in: `MAIN_NAV` or the sidebar in `AppShell.jsx`, a tile on `YouScreen.jsx`, or a link.
4. Give it a colour: add it to `TONE_BY_PAGE` in `AppShell.jsx` (ideas, needs, clubs, people, guide, ranks, you, inbox, coins, staff, volunteer).
5. If it should have its own link, read a query parameter in `App.jsx` (see how `?page=` and `?club=` work) so `/?page=my-page` opens it.

Move between pages with `go(setCurrentPage, 'page-id')` from `ui.jsx`, which also scrolls to the top.

## Design rules

- Use the components and tokens in `src/redesign/` rather than inline colours and sizes. Spacing is `var(--s1)` to `var(--s8)`, ink is `var(--ink)`, `--ink-2`, `--ink-3`.
- Every section has its own colour, set with `data-tone="..."` or the `tone` prop.
- Brand colour `#c44a35` passes contrast on white. Headings are Lexend, body text Inter.
- Check every screen at phone width (390 px) and desktop width (1440 px), in light and dark mode.
- Buttons say what they do ("Take this task", not "Submit"). Writing is plain and friendly.
- Never put text from members into the page with `innerHTML`. Use React text or `textContent`, and run links through `src/utils/safeUrl.js`.

## Database changes

- Never edit a migration that has already run on the live database. Add a new file in `supabase/migrations/` named `YYYYMMDDHHMMSS_what_it_does.sql`. Check the folder first: pick a timestamp nobody else has used.
- Turn on row-level security for every new table and write its policies in the same file.
- Columns that people must not set themselves (counts, coins, points, roles, owner ids) are filled or guarded by triggers. Copy the pattern from an existing table.
- Money and points move only inside `security definer` functions that check the caller.
- If the change needs demo data, add a `seed_<area>.sql` and list what it adds in `remove_seed.sql`.
- Add a test in `supabase/tests/` and an `npm run test:<area>` script. Tests load every migration into PGlite (an in-memory Postgres), so they need no Supabase account.

## Demo data and mock data

The demo people, ideas and clubs in `supabase/seed*.sql` are clearly fake and can be removed with `supabase/remove_seed.sql`. `src/context/MockBackend.js` is the older localStorage mock, kept for offline prototyping; the live site does not use it.

## Before you open a pull request

```bash
npm run build
npm run test:db        # and the test:<area> scripts for anything you touched
```

Then look at your change in the browser at phone and desktop width. Put screenshots in the pull request for anything visible.

## Other builds

`npm run build:standalone` makes a single `index.html` with everything inlined (the old offline build in `WorldOfIdeas_GitHub_Build/`). The normal `npm run build` splits code by page so the first visit loads less.
