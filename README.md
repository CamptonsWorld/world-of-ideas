<p align="center">
  <img src="public/logo.png" alt="World of Ideas logo" width="88" />
</p>

<h1 align="center">World of Ideas</h1>

<p align="center">
  <strong>Share an idea for a better world. Turn it into a plan. Find the people to do it.</strong><br />
  <a href="https://world-of-ideas.vercel.app">world-of-ideas.vercel.app</a>
</p>

---

Most good ideas die as a post, a like and a "someone should do this". World of Ideas is built for the step after that. Every idea can grow a plan with a goal, milestones and small tasks. Anyone can take a task, do it, and add proof. Someone else checks the proof, and that confirmed work is what moves the idea up and builds the doer's reputation. Votes still count, but doing counts more.

It is a React app on a Supabase (Postgres) backend, hosted on Vercel. The database rules live in this repo and are tested, because the browser talks straight to the database.

## Screenshots

| Needs you: small tasks matched to you | An idea's plan, with tasks anyone can take |
|---|---|
| ![Needs you page](docs/screenshots/needs-you.jpg) | ![Idea plan tab](docs/screenshots/idea-plan.jpg) |
| **Missions on the globe** | **The public Idea Fund ledger** |
| ![Missions globe](docs/screenshots/missions-globe.jpg) | ![Idea Fund](docs/screenshots/idea-fund.jpg) |
| **Share cards for X and other sites** | **Field Guide on a phone** |
| ![Share cards](docs/screenshots/share-cards.jpg) | <img src="docs/screenshots/field-guide-phone.jpg" alt="Field Guide on a phone" width="260" /> |

## What you can do

**Ideas and plans**
- Post an idea in one of 40 categories, with a cover photo, a write-up and a license (CC BY 4.0 by default).
- Give it a plan: a goal, how you'll know it worked, milestones, and tasks sized to an hour, a day or a week.
- Fork any public idea to take it in a new direction. Forks always credit and link back to the original.
- Discuss, keep a wiki, and see who built what in "Built by" and the "Builds on" trail.

**Getting things done**
- **Needs you**: open tasks picked for your skills, your town and the ideas you follow.
- **Join ladder**: watch, support, contribute, join the crew, or steward an idea, with one consistent way to join ideas and clubs.
- **Volunteer days**: events with sign-ups, check-in and an organizer kit. In-person events are adults only and in public places.
- **Roles**: volunteer and paid roles, with scam checks. Paid roles are agreed off-site; the site never handles that money.
- **Missions on a 3D globe**: small real-world jobs (a beach cleanup, a tree, a street map) shown on a globe with volunteer days and local ideas.
- **Sponsors and grants**: organizations can pledge help to missions and ideas in public.

**Reputation that means something**
- **Impact points and Trust** come only from work someone else confirmed. They can't be bought.
- **Influence** comes from votes. **Spread** comes from bringing people who then take part.
- Leaderboards for doing good, spreading ideas and more. The feed ranks ideas that show real progress higher.

**Clubs and people**
- Clubs are team spaces with chat, a forum, files, roles, rules and votes.
- Profiles, follows, direct messages and people recommendations.

**Money, out in the open**
- **Coins** are site currency for boosting and tipping ideas, tracked in a double-entry ledger. No cash value.
- **Idea Fund**: a public dollar ledger, with grants approved by a council in the open.
- Optional Pro and Visionary plans through Stripe Checkout.

**Safety**
- Community Rules, reports, a moderation queue, safety holds, strikes and appeals. No shadow bans.
- Spam limits and length caps enforced in the database, a Cloudflare Turnstile bot check, protected names and verified badges.
- Members are 13 and over. Age band (13 to 17, or 18+) is private and gates in-person and paid features.
- Terms, Privacy Policy, an IP and copyright policy with a claim process, and a Field Guide on safety, money red flags and working with strangers.

[docs/FEATURES.md](docs/FEATURES.md) lists what each feature does and where it lives in the code.

## Tech stack

| Layer | What we use |
|---|---|
| Front end | React 18, Vite 5, lucide icons, Lexend and Inter fonts |
| Design system | `src/redesign/` (the "Studio" layout, a colour for every section) |
| Backend | Supabase: Postgres with row-level security, Auth, Storage, Realtime, Edge Functions |
| Globe | `react-globe.gl` and three.js, loaded only on the pages that need it |
| Hosting | Vercel, plus `api/` functions for link previews and share-card images (`@vercel/og`) |
| Payments | Stripe Checkout and a signed webhook into the coin ledger |
| Bot checks and errors | Cloudflare Turnstile, Sentry (optional) |
| Tests | Node test scripts that run the real migrations in a throwaway Postgres (PGlite) |

## Run it on your computer

You need Node.js 20 or newer.

```bash
git clone https://github.com/CamptonsWorld/world-of-ideas.git
cd world-of-ideas
npm install
cp .env.example .env    # then fill in the two Supabase values
npm run dev             # opens on http://localhost:5173
```

You need a Supabase project for the app to load real data. The free tier is fine. [docs/BACKEND.md](docs/BACKEND.md) walks through creating one, running the migrations, loading the demo data and making yourself an admin.

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app with hot reload |
| `npm run build` | Build the production site into `dist/` |
| `npm run test:db` | Run every migration and seed in a throwaway Postgres and check the rules |
| `npm run test:<area>` | Tests for one area, such as `test:plans`, `test:ranking` or `test:identity` (see `package.json`) |
| `npm run cards:preview` | Render share-card previews to `share-card-previews/` |

### Environment variables

All of them are in `.env.example` with notes. Only the first two are required.

| Variable | Needed for |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Everything. Use the anon key, never the service-role key |
| `VITE_SITE_URL` | Link previews |
| `VITE_TURNSTILE_SITE_KEY` | The bot check on sign-up and log-in (leave empty locally) |
| `VITE_PAYMENTS_ENABLED` | Turning on the buy buttons once Stripe is set up |
| `VITE_SENTRY_DSN` | Error reports (optional) |

## Documentation

| Doc | Read it when |
|---|---|
| [docs/DEVELOPING.md](docs/DEVELOPING.md) | You want to change the code: project layout, how pages work, conventions |
| [docs/BACKEND.md](docs/BACKEND.md) | You're setting up Supabase or changing the database |
| [docs/FEATURES.md](docs/FEATURES.md) | You want to know what a feature does and where its code is |
| [docs/DEPLOYING.md](docs/DEPLOYING.md) | You're putting the site on Vercel |
| [docs/PAYMENTS.md](docs/PAYMENTS.md) | You're turning on Stripe |
| [docs/SAFETY.md](docs/SAFETY.md) | You moderate, or change safety checks, strikes or appeals |
| [docs/IDEA_FUND.md](docs/IDEA_FUND.md) | You run the Idea Fund ledger or grants |
| [docs/TEAM_SPACES.md](docs/TEAM_SPACES.md) | You work on clubs: chat, forum, files, roles and votes |
| [docs/FOUNDER.md](docs/FOUNDER.md) | You use the founder inbox and daily briefing |
| [CONTRIBUTING.md](CONTRIBUTING.md) | You want to send a change |
| [SECURITY.md](SECURITY.md) | You found a security problem |

## Contributing

Ideas, bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). In short: open an issue first for anything big, keep database changes in a new migration file, add or update a test for any rule you change and run the build and the tests before you open a pull request.

Please don't report security problems in public issues. See [SECURITY.md](SECURITY.md).

## License

The code is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). You can use, study, change and share it. If you run a changed copy as a website or service, you must offer your changes to its users under the same license.

This license covers the code only. Ideas, plans and other content that members post on the site are covered by the license each author picks (CC BY 4.0 unless they choose another), as the site's Terms explain. The World of Ideas name and logo are not covered by the code license.
