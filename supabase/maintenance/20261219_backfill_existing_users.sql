-- One-off, run right after the initial_schema migration on the original
-- project: gives every account that signed up before the rebuild a profile
-- (with the welcome coins), carrying over its name, avatar and bio from the
-- February 2026 profiles table. The accounts that existed before the rebuild
-- were the owner's, so they are made admins.

insert into public.profiles (id, username, display_name, avatar_url, bio, role)
select u.id,
       s.l->>'username',
       coalesce(s.l->>'display_name', u.raw_user_meta_data->>'display_name', u.raw_user_meta_data->>'username'),
       coalesce(s.l->>'avatar_url', u.raw_user_meta_data->>'avatar_url'),
       coalesce(s.l->>'bio', ''),
       'admin'
from auth.users u
left join (select to_jsonb(x) as l from legacy_feb2026.profiles x) s on (s.l->>'id')::uuid = u.id
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;
