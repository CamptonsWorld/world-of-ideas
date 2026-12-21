# Staff tools

The founder dashboard, the inbox, the safety and appeals queues and the other
admin screens are staff-only code. They are kept out of public view in two ways.

## On the live site

- All staff screens live in `src/admin/`. The build puts them in `/admin-assets/`
  instead of `/assets/` (`vite.config.js`).
- `middleware.js` runs on Vercel before any file in `/admin-assets/` is served.
  It hands the file out only if the request carries a valid sign-in token for
  an admin or moderator. Everyone else gets a 404.
- `src/StaffGate.jsx` checks the role in the app and sets that token as a
  cookie that goes to `/admin-assets/` only (`src/utils/staffPass.js`). Then it
  loads the screens.
- The build fails if a public file would contain or load staff code. If it does,
  move the shared code out of `src/admin/`. Public code must never import
  `src/admin/`.

This hides code. It is not what protects data: the database checks every staff
read and write itself (admin-only functions and row-level security).

## In the repository

Staff code lives in a private repository, `CamptonsWorld/world-of-ideas-admin`,
whose top level is the contents of `src/admin/`. The public repository's history
was rewritten on 20 Dec 2026 so no past version holds it either.

- `src/admin/` is ignored by git here.
- On Vercel, `ADMIN_REPO_TOKEN` (a fine-grained GitHub token that can only read
  that repository) lets `scripts/fetch-admin.mjs` download it at build time. If
  the token is set and the download fails, or the token is missing on
  Production, the build fails, so the live site keeps its last good version.
- Without the token (CI, forks, local copies), the site builds without staff
  tools and `/admin` shows `src/AdminUnavailable.jsx`.
- To work on staff tools locally:
  `git clone https://github.com/CamptonsWorld/world-of-ideas-admin.git src/admin`.
  Commit staff changes there, not here.

## After the history rewrite

Every commit ID changed. Old clones must be re-cloned, or each branch reset with
`git fetch origin && git reset --hard origin/<branch>`. Never merge or pull from
an old clone: CI fails any change that brings the old history back.

## Member journeys

Staff console, Members > Journeys. One call, `member_journeys(days)`, shows how
far real members got in the last 7, 14 or 30 days, and who is stuck right now.
Example (seed) accounts and content are always left out.

- **Joining:** visits, sign-ups, age range set, 60-second welcome done, did one thing.
- **Ideas:** posted, got a reply from someone else, typical hours to that first reply.
- **Missions and tasks:** taken, proof sent, confirmed, and tasks that went quiet.
- **Events:** sign-ups and people who came.
- **Profiles:** new members with a photo, a bio and skills.
- **Stuck lists:** ideas over 12 hours old with no reply from anyone else (answer
  these first), proof waiting over 2 days, and members who joined 2 to 14 days
  ago and haven't done anything yet.

Only admins and moderators can call it (`supabase/migrations/20270105900000_member_journeys.sql`).

## Tests

`npm run test:staff-gate` checks the middleware and builds the site to confirm no
public file holds staff code. `npm run test:journeys` checks the journey counts,
the stuck lists, and that only staff can read them.
