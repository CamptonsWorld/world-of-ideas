# Your data: sign-in details, download and delete

Members find this under **You > Your data**.

## Sign-in details

Shows the email the member signs in with. **Set a new password** works any time,
also for people who joined with Google, GitHub or Discord (they can then log in
with email and password too). **Change email** sends a link to the old and the
new address, and the email changes once both are opened, so it only shows when
the `email_links` switch is on (see `docs/SIGN_IN.md`). Code:
`src/account/SignInDetails.jsx`; checks in `src/account/signInChecks.js`
(tested by `npm run test:join`).

## Download my data
- `export_my_data()` returns one JSON file with every row that belongs to the member: any table whose
  owner column (user_id, author_id, created_by, ...) points at them, up to 5,000 rows per table.
- Left out on purpose: messages other people sent them, moderators' notes and staff records
  (content_flags, moderation_actions, report protections, protected names, site and fund audit logs),
  and columns that record someone else acting on a row (reviewed_by, decided_by, ...).
- 3 downloads per 10 minutes. The file is built in the browser's memory and saved locally; nothing is emailed.

## Delete my account
1. The sheet shows what will happen (`account_deletion_preview()`): post counts, warnings (clubs they lead
   are deleted with them; coins are lost), and blockers (admins must hand over their role first).
2. The member picks **delete my posts too** or **leave them up as "Former member"**, types DELETE.
3. The `delete-account` Edge Function checks the session signed in within the last 24 hours, then:
   - `woi_prepare_account_deletion(user, keep_posts)` deletes or anonymizes ideas, discussions, guides,
     comments and chat messages, and adds an anonymous row to `account_deletions` (date, kept posts yes/no,
     account age in days);
   - removes their uploaded files (avatars folder, idea images they own);
   - deletes the sign-in. Every other table removes or unlinks their rows through on delete cascade / set null.
   - Club logs (`group_audit_log`) keep their entries unchanged, because their fingerprints cover who acted. The id
     left in them leads to nobody, and the app shows "Former member" (`20270107300000_account_delete_club_log.sql`).

`npm run test:account` deletes the busiest demo account with every seed loaded and checks nothing still points at it.

## Setup
1. Run `supabase/migrations/20261231925000_account_delete_export.sql` in the SQL editor.
2. `supabase functions deploy delete-account` (it uses the built-in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).
3. Until the function is deployed, downloads work and the delete button shows an error without changing anything.
