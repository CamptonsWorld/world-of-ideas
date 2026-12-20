# Profiles: links, work and badges

Profiles show more than a bio now. People can list their links and their work, prove that they're really theirs, and earn badges for work other people confirmed. Anyone can share a profile or a single badge as a card, the same way ideas are shared.

| Piece | Where |
|---|---|
| Tables, rules and readers | `supabase/migrations/20261231200000_profile_showcase.sql` |
| Demo data | `supabase/seed_showcase.sql` (after `seed_impact.sql`) |
| Tests | `npm run test:showcase` |
| Page checker | `supabase/functions/verify-link/index.ts` |
| App | `src/profile/` and `src/redesign/screens/ProfileScreen.jsx` |
| Share cards | `profileCard` and `badgeCard` in `src/share/cardTemplate.js`, `/u/<id>?badge=<key>` |

## Links

Up to 12 per person, `https://` only. The kind (GitHub, LinkedIn, website, YouTube...) is worked out from the address in the database, so it can't be faked from the browser.

A link is **listed** until it's **proven**. Ways to prove one:

| Method | How it works |
|---|---|
| GitHub sign-in | The person signed in with (or connected) the GitHub account the link points to. Proven straight away, in the database. |
| Link back | The page links to their World of Ideas profile, or shows their proof code (`woi-` plus 10 letters and numbers, the same for every link of theirs). For GitHub this is the bio, blog field or profile README; for Bluesky and Mastodon, the bio. |
| DNS | A TXT record with their proof code on the domain, or on `_worldofideas.<domain>`. |
| Staff | A moderator checked it by hand. |

LinkedIn, X, Instagram, TikTok, Facebook and Threads block automatic checks, so those links stay listed. LinkedIn has its own free verification ("Verified on LinkedIn", Lite tier) that needs LinkedIn to approve our app first; that's a later step.

People under 18 can only list work links (GitHub, a website, a portfolio...), not social accounts, and their links are hidden from signed-out visitors.

## Work

Up to 30 pieces, 3 of them featured at the top. Each has a kind, title, what they did, role, dates, skills, a link and a picture. A piece is proven when:

- it's linked to an idea they wrote, crewed or have confirmed impact on here (straight away),
- it's a GitHub repository they own or contributed to (owner: straight away; contributor: Check now),
- the linked page shows their profile link or proof code (Check now),
- two teammates confirm it. The owner asks members by name (8 asks per piece, 20 a day); people get a notification and answer Yes or Not me. Accounts newer than a week can't confirm. A moderator can also mark it.

Proof that no longer holds (the idea link removed, a different GitHub account) is taken away automatically.

## Badges

20 badges in six groups. Most have Bronze, Silver and Gold tiers (Trust uses Helper, Builder, Pillar, Mentor). They're worked out in the database from confirmed work: finished tasks, milestones, reviews, volunteer hours, events run, roles filled, vouches, clubs started, Trust, proven work and proven code. If a moderator reverses the work behind a badge, the badge goes down or away. The app's list (`src/profile/badges.js`) must match the database catalog; the test checks it.

"Founding member" goes to the first 1,000 real accounts (demo accounts don't count). Five team badges (Founder, Launch crew, Hub lead, Bug hunter, Field Guide author) are given by an admin from the person's Badges tab.

People pin up to 3 badges. Pinned badges show under their name and on their profile card. Each badge has a Share button that makes a "<name> earned <badge>" card; the card only appears if they really have that badge.

## Turning it on

1. Run the migration, then `seed_showcase.sql` if you use the demo data.
2. Deploy the checker: `supabase functions deploy verify-link`. Optional secrets: `GITHUB_TOKEN` (any read-only token, raises GitHub's rate limit from 60 to 5,000 checks an hour) and `SITE_URL` (defaults to https://worldofideas.earth).
3. To let people connect GitHub to an account they made another way, switch on **Authentication > Sign In / Providers > Allow manual linking** in Supabase. Without it, only people who signed in with GitHub get instant GitHub proof; everyone else can still use the proof code.

Until step 2 is done, the app says automatic checks aren't switched on yet, and GitHub sign-in, linked ideas and teammate confirmations still work.
