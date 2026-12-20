-- Delete every real (non-demo) account, and everything that belongs to it.
-- Demo accounts (profiles.is_seed = true) and all demo content stay.
-- This cannot be undone. Run the preview first and read it.
--
-- Every table that points at an account deletes its rows with it or clears
-- the link (on delete cascade / set null), so this one delete is enough.
-- Uploaded files in Storage are not removed by it.

-- 1. Preview: who would be deleted.
select u.email, p.display_name, p.role, u.created_at, u.last_sign_in_at
from auth.users u
left join public.profiles p on p.id = u.id
where coalesce(p.is_seed, false) = false
order by u.created_at;

-- 2. Delete (select these lines and run them on their own once the preview is right).
-- delete from auth.users u
-- where not exists (
--   select 1 from public.profiles p where p.id = u.id and p.is_seed
-- );
--
-- Afterwards nobody is an admin until you sign in again and run make_admin.sql.
