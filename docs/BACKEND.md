# World of Ideas backend

The app is a React single-page site that talks straight to [Supabase](https://supabase.com) from the browser: sign-in, a Postgres database, and file storage for avatars and idea images. There is no server of our own. That means the database rules are the only thing protecting the data, so they live in this repo and are tested.

| File | What it is |
|---|---|
| `supabase/migrations/20261219000000_initial_schema.sql` | The whole database: tables, counters, coin ledger, functions, security rules, storage buckets |
| `supabase/seed.sql` | Demo people, ideas, clubs, threads and guides (the old mock data) |
| `supabase/remove_seed.sql` | Takes the demo data out again |
| `supabase/tests/schema.test.mjs` | Runs all of the above in a throwaway Postgres and checks it (`npm run test:db`) |
| `sql/legacy/` | The old hand-run patches. History only |

## Set up a new Supabase project

1. Create a project at supabase.com (the free tier is enough).
2. Open **SQL Editor**, paste the whole of `supabase/migrations/20261219000000_initial_schema.sql`, and run it.
3. Paste and run `supabase/seed.sql` if you want the demo content.
4. In **Project Settings > API**, copy the project URL and the anon (publishable) key.
5. Copy `.env.example` to `.env` and paste those two values in.
6. `npm install`, then `npm run dev`.
7. Sign up in the app, then make yourself an admin by running this in the SQL editor with your own email:

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```

While testing you may want **Authentication > Sign In / Providers > Email > Confirm email** switched off, so new accounts can sign in without clicking an email link. Switch it back on before real people use the site.

## How the security works

- Every table has row-level security on. Anyone can read public content; you can only write rows that are yours.
- Owner columns (`author_id`, `user_id`, ...) fill themselves in from the signed-in user, so the browser is never trusted to say who it is.
- Coins, influence, vote counts, comment counts, roles and bans cannot be changed from the browser at all. If a request tries, a trigger quietly puts the old value back. They only change inside database functions.
- Banned accounts cannot post, comment, message or spend.
- Staff actions (`set_user_role`, `set_user_banned_status`, `admin_grant_coins`) check the caller's role inside the database.
- Blocking someone (`user_blocks`) stops their direct messages and notifications reaching you.

## Coins: the ledger

Coins are tracked like a bank does it, with a double-entry ledger.

- `ledger_entries` is a list of movements that is only ever added to. Nothing in it can be edited or deleted. To undo something you post the opposite movement.
- Every movement is a pair: coins leave one account and arrive in another, so each transaction adds up to zero. The database refuses a transaction that does not balance.
- A wallet's balance is the sum of its entries. `profiles.coins` is a cached copy of that, kept in step automatically, so the app can read it quickly.
- A person's wallet can never go below zero. Two spends at the same moment cannot both sneak through.

| Account | Meaning |
|---|---|
| `user:<profile id>` | A person's wallet |
| `idea:<idea id>` | Coins staked on an idea |
| `system:mint` | Where new coins come from (the 100-coin welcome bonus, admin grants) |
| `system:purchases` | Coins bought with real money |
| `system:boosts` | Where the 5-coin boost fee goes |

The app moves coins by calling `tip_user`, `stake_on_idea` and `boost_idea`. To see every coin in the system: `select * from ledger_balances;`. The sum of all entries is always zero, which is a quick health check.

**Real money later:** have the payment provider's webhook (a Supabase Edge Function using the service-role key) call `credit_purchase(user_id, coins, event_id)`. Passing the provider's event id makes a repeated webhook harmless: the same payment can only be credited once.

## Demo data

Everything from `seed.sql` is flagged `is_seed = true`. Demo ideas, threads and guides keep their starting vote counts in `base_votes`, and real votes are added on top. The four demo accounts have no password and cannot be signed in to. Run `supabase/remove_seed.sql` to remove all of it.

## Changing the database

Add a new dated file next to the first migration (for example `supabase/migrations/20270105120000_add_bookmarks.sql`) instead of editing the first one, run it in the SQL editor, and add a check to the test. Run `npm run test:db` before committing.
