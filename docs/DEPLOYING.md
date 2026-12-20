# Deploying

The live site runs on Vercel at [world-of-ideas.vercel.app](https://world-of-ideas.vercel.app), with Supabase as the backend.

## Vercel

1. Import the GitHub repository into Vercel. It detects Vite: build command `npm run build`, output folder `dist`.
2. Add the environment variables from `.env.example` under **Settings > Environment Variables** (at least `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_SITE_URL`). The link-preview functions in `api/` read the same Supabase values.
3. Every push to `main` deploys to production. Every pull request gets a preview deployment.

`vercel.json` holds the rest:

- Rewrites that send `/i/<id>`, `/u/<id>` and `/c/<id>` (and the older `/idea/`, `/profile/`, `/club/` links) to `api/share.js`, which returns the page with the right title, description and preview image for X, iMessage and the like.
- `/og/i|u|c/<id>.png` goes to `api/og.js`, which draws the share card. It must stay on the Node runtime; the edge bundle is too big for the Hobby plan.
- Long cache headers for `/assets/` and `/fonts/`, and security headers for every page.

**Before taking real payments**, move to Vercel Pro. The Hobby plan is for non-commercial use only.

## Supabase

1. Run new files in `supabase/migrations/` in the SQL editor, oldest first, once each. Each file is written to run once; don't re-run old ones.
2. Deploy Edge Functions with the Supabase CLI when they change (`npx supabase functions deploy create-checkout` and `stripe-webhook`). See [PAYMENTS.md](PAYMENTS.md).
3. Turn on **Confirm email** and the Turnstile captcha under Authentication before real people sign up.
4. Use the Pro plan for launch: it adds daily backups and removes the pause on inactive free projects.

## Checklist for launch

- [ ] All migrations run on the live database
- [ ] `VITE_TURNSTILE_SITE_KEY` set and captcha on in Supabase
- [ ] Contact email and copyright agent filled in `src/data/legal.js`, and the legal pages reviewed by a lawyer
- [ ] Sentry DSN set (`VITE_SENTRY_DSN`)
- [ ] Supabase Pro and Vercel Pro if taking payments
- [ ] Stripe in live mode, webhook pointed at the live function
- [ ] Demo data removed with `supabase/remove_seed.sql`, if you don't want it on the live site
