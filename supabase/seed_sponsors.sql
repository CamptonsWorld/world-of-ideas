-- World of Ideas: demo sponsors, asks and pledges.
--
-- Run after seed_missions.sql. Adds two clearly fictional demo sponsors (a
-- small outdoor shop and a community foundation, both marked "(demo)"), asks
-- for support on a few demo missions and ideas, and pledges at every stage
-- (offered, accepted, delivered, fulfilled) so the sponsor wall has something
-- to show. Money never moves: these are records only.
--
-- Safe to run more than once. remove_seed.sql removes the demo sponsors with
-- the other demo accounts, and the asks and pledges with them.

-- 1. Two demo sponsors, verified as organizations.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', u.name), now(), now(), '', '', '', ''
from (values
  ('5eed0000-0000-4000-8000-0000000000f1'::uuid, 'tidewater.demo@example.com', 'Tidewater Outfitters (demo)'),
  ('5eed0000-0000-4000-8000-0000000000f2'::uuid, 'greenline.demo@example.com', 'Greenline Community Fund (demo)')
) as u(id, email, name)
on conflict (id) do nothing;

update public.profiles p set
  is_seed = true,
  is_verified = true, verified_type = 'organization', verified_name = s.name, verified_at = coalesce(verified_at, now()),
  bio = s.bio
from (values
  ('5eed0000-0000-4000-8000-0000000000f1'::uuid, 'Tidewater Outfitters (demo)', 'A demo sponsor: a small outdoor shop that donates gear to cleanups.'),
  ('5eed0000-0000-4000-8000-0000000000f2'::uuid, 'Greenline Community Fund (demo)', 'A demo sponsor: a community foundation that gives small grants to local projects.')
) as s(id, name, bio)
where p.id = s.id;

-- The demo orgs are adults (the age band is private, in profile_private).
insert into public.profile_private (user_id, age_band, age_confirmed_at)
select id, '18+', now() from public.profiles
where id in ('5eed0000-0000-4000-8000-0000000000f1', '5eed0000-0000-4000-8000-0000000000f2')
on conflict (user_id) do update set age_band = '18+',
  age_confirmed_at = coalesce(public.profile_private.age_confirmed_at, now())
where public.profile_private.age_band is null;

-- 2. Asks: the demo cleanups and two ideas ask for support.
insert into public.sponsor_asks (id, creator_id, mission_id, idea_id, title, what_for, amount_goal, currency, accepts, status, is_seed)
select md5('seed-ask-' || m.id::text)::uuid, m.creator_id, m.id, null,
       'Gear for ' || lower(left(m.title, 1)) || substr(m.title, 2),
       'Gloves, grabbers and heavy-duty bags for everyone who shows up, plus water.',
       250, 'USD', '{cash,in_kind}', 'open', true
from public.missions m
where m.is_seed and m.category = 'cleanup' and not m.is_remote
on conflict (id) do nothing;

insert into public.sponsor_asks (id, creator_id, mission_id, idea_id, title, what_for, amount_goal, currency, accepts, status, is_seed)
select md5('seed-ask-idea-' || i.id::text)::uuid, i.author_id, null, i.id,
       'Seed grant for the first pilot',
       'Covers materials, permits and printing for the first neighborhood pilot. Every dollar is reported on the plan.',
       2000, 'USD', '{cash,grant}', 'open', true
from public.ideas i
where i.is_seed and i.author_id is not null and i.city in ('Phoenix, AZ', 'Portland, OR')
on conflict (id) do nothing;

-- 3. Pledges at every stage.
insert into public.sponsor_pledges (id, sponsor_id, mission_id, idea_id, ask_id, kind, amount, currency, in_kind, message,
  status, decided_by, decided_at, delivered_at, fulfilled_at, is_seed, created_at)
select md5('seed-pledge-' || a.id::text)::uuid, '5eed0000-0000-4000-8000-0000000000f1'::uuid, a.mission_id, null, a.id,
       s.kind, s.amount, case when s.amount is not null then 'USD' end, s.gift, s.message,
       s.status,
       case when s.status <> 'offered' then a.creator_id end,
       case when s.status <> 'offered' then now() - interval '4 days' end,
       case when s.status in ('delivered', 'fulfilled') then now() - interval '3 days' end,
       case when s.status = 'fulfilled' then now() - interval '2 days' end,
       true, now() - interval '5 days'
from (select a.*, row_number() over (order by a.id) n from public.sponsor_asks a where a.is_seed and a.mission_id is not null) a
cross join lateral (
  select * from (values
    (1, 'fulfilled', 'in_kind', 180::numeric, '40 pairs of gloves, 20 grabbers and 100 heavy-duty bags', 'Happy to help. Pick it all up at the shop any weekday.'),
    (2, 'accepted', 'cash', 150::numeric, null, 'For water, sunscreen and snacks on the day.'),
    (3, 'delivered', 'in_kind', null::numeric, 'Two cases of water and a pop-up shade tent', 'Dropped off with the organizer on Friday.'),
    (0, 'offered', 'in_kind', 90::numeric, '30 buckets and a first-aid kit', 'We can bring these on the morning if that helps.')
  ) v(k, status, kind, amount, gift, message)
  where v.k = a.n % 4
) s
on conflict (id) do nothing;

insert into public.sponsor_pledges (id, sponsor_id, mission_id, idea_id, ask_id, kind, amount, currency, message, conditions,
  status, decided_by, decided_at, fulfilled_at, is_seed, created_at)
select md5('seed-grant-' || a.id::text)::uuid, '5eed0000-0000-4000-8000-0000000000f2'::uuid, null, a.idea_id, a.id,
       'grant', 1500, 'USD', 'A small community grant for the first pilot.',
       'A one-page report with photos within 90 days. Unspent money goes back to the fund.',
       case when a.n = 1 then 'fulfilled' else 'accepted' end, a.creator_id, now() - interval '6 days',
       case when a.n = 1 then now() - interval '1 day' end, true, now() - interval '7 days'
from (select a.*, row_number() over (order by a.id) n from public.sponsor_asks a where a.is_seed and a.idea_id is not null) a
on conflict (id) do nothing;
