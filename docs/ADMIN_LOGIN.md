# Admin login for testing

Admin and moderator powers come from one place: `profiles.role` in the
database. The app, the database rules and the staff-only file gate all read
it. So "getting an admin login" is two steps: have an account, then set its
role in the Supabase SQL editor.

## Make an admin

1. Sign in on the site with the account you want to use (Google, GitHub,
   Discord or an email link). This creates its profile.
2. In Supabase, open **SQL Editor**, paste `supabase/maintenance/make_admin.sql`,
   put the account's email on the marked line, and Run. One row back means
   it worked.
3. Sign out and back in on the site so it picks up the new role.

## Extra test accounts without passwords

Use email links (magic links) and plus addresses. With Gmail, mail to
`yourname+admin@gmail.com` or `yourname+tester1@gmail.com` lands in your own
inbox, but each is a separate World of Ideas account. Sign in with one, then
run `make_admin.sql` with `'moderator'` or `'admin'` for that address. Leave
the others as plain users to see the site the way members do.

If you'd rather use a password, add the user in **Authentication > Users >
Add user > Create new user** with "Auto confirm" ticked and type the password
there yourself. Never put a password in this repo, a chat or a file.

## Take powers away or start over

- Back to a normal member: run `make_admin.sql` with `'user'`.
- Remove every real account but keep the demo people and content:
  `supabase/maintenance/wipe_real_accounts.sql` (preview first; it can't be undone).
