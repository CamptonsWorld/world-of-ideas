-- Make an account an admin (or moderator, or back to a plain user).
-- Run in the Supabase SQL editor, which runs as the database owner, so the
-- profile guard that stops the browser from changing roles doesn't apply.
-- The account must have signed in at least once so it has a profile.
--
-- Change the email and role on the two lines marked "edit", then Run.
-- Nothing here stores a password: sign in with Google, GitHub, Discord or an
-- email link first, then run this.

with target as (
  select u.id
  from auth.users u
  where lower(u.email) = lower('you@example.com')   -- edit: the account's email
)
update public.profiles p
set role = 'admin'                                   -- edit: 'admin', 'moderator' or 'user'
from target
where p.id = target.id
returning p.id, p.display_name, p.role;

-- No rows back? That email hasn't signed in yet, or is spelled differently.
-- See who exists (demo accounts are is_seed = true):
--   select u.email, p.display_name, p.role, p.is_seed
--   from auth.users u left join public.profiles p on p.id = u.id
--   order by p.is_seed, u.created_at;
