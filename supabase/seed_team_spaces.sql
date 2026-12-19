-- World of Ideas: demo team spaces for the demo clubs.
--
-- Run after seed.sql. Gives the three demo clubs rules, a charter, chat,
-- forum threads with replies, shared links, and votes (one passed, one open),
-- so the new club pages have something to show next to real clubs at launch.
-- Everything hangs off the demo clubs (is_seed), so remove_seed.sql removes it
-- with them. Safe to run more than once.

-- Demo people: open-to tags, and accounts old enough to have voted.
update public.profiles set open_to = v.open_to, created_at = least(created_at, now() - interval '60 days')
from (values
  ('5eed0000-0000-4000-8000-000000000001'::uuid, array['volunteers', 'team']),
  ('5eed0000-0000-4000-8000-000000000002'::uuid, array['cofounder', 'mentoring']),
  ('5eed0000-0000-4000-8000-000000000003'::uuid, array['mentoring', 'paid_work']),
  ('5eed0000-0000-4000-8000-000000000004'::uuid, array['team'])
) as v(id, open_to)
where profiles.id = v.id and profiles.is_seed;

-- A few more members, and everyone has been in for a month.
insert into public.group_members (group_id, user_id, role, joined_at) values
  (md5('woi-seed-group-1')::uuid, '5eed0000-0000-4000-8000-000000000001', 'member', now() - interval '30 days'),
  (md5('woi-seed-group-1')::uuid, '5eed0000-0000-4000-8000-000000000003', 'member', now() - interval '30 days'),
  (md5('woi-seed-group-2')::uuid, '5eed0000-0000-4000-8000-000000000002', 'member', now() - interval '30 days'),
  (md5('woi-seed-group-3')::uuid, '5eed0000-0000-4000-8000-000000000002', 'member', now() - interval '30 days')
on conflict do nothing;
update public.group_members set joined_at = least(joined_at, now() - interval '30 days')
where group_id in (select id from public.groups where is_seed);

-- Roles and titles.
update public.group_members set role = 'co_lead', title = 'Treasurer'
where group_id = md5('woi-seed-group-2')::uuid and user_id = '5eed0000-0000-4000-8000-000000000003';
update public.group_members set role = 'moderator', title = 'Events lead'
where group_id = md5('woi-seed-group-1')::uuid and user_id = '5eed0000-0000-4000-8000-000000000001';

-- Club settings and charters.
update public.groups set
  category = v.category, governance = v.governance, join_policy = v.join_policy, charter = v.charter
from (values
  (md5('woi-seed-group-1')::uuid, 'Technology', 'member_run', 'open',
   'Technomancers builds open tools for civic tech. We decide together: every member of 7+ days gets one vote, and the leader is elected.'),
  (md5('woi-seed-group-2')::uuid, 'Environment', 'council', 'request',
   'Green Guardians runs local cleanups and community gardens. Leads run the day to day; rule and role changes go to a members'' vote.'),
  (md5('woi-seed-group-3')::uuid, 'Education', 'led', 'open',
   'Void Walkers shares space, ocean and science explainers. The leader keeps it on topic; polls help us choose what to cover next.')
) as v(id, category, governance, join_policy, charter)
where groups.id = v.id and groups.is_seed;

-- Rules.
insert into public.group_rules (id, group_id, position, title, body, is_seed)
select md5('woi-seed-rule-' || g.n || '-' || r.pos)::uuid, md5('woi-seed-group-' || g.n)::uuid, r.pos, r.title, r.body, true
from (values (1), (2), (3)) as g(n)
cross join (values
  (1, 'Be kind and assume good faith', 'Disagree with ideas, not people. No insults, slurs or pile-ons.'),
  (2, 'Stay on topic', 'Keep posts about the club''s cause. Off-topic posts may be moved or removed.'),
  (3, 'No spam or self-promotion', 'Share your own work when it helps the club, not to sell. No referral links.'),
  (4, 'Credit others and share sources', 'Link where facts and images come from. Never post someone else''s work as yours.')
) as r(pos, title, body)
on conflict (id) do nothing;

-- Chat.
insert into public.group_chat_messages (id, group_id, channel_id, user_id, text, created_at)
select md5('woi-seed-chat-' || m.k)::uuid, md5('woi-seed-group-' || m.g)::uuid,
       (select id from public.group_channels c where c.group_id = md5('woi-seed-group-' || m.g)::uuid and c.name = m.ch),
       m.u::uuid, m.txt, now() - make_interval(mins => m.ago)
from (values
  ('1a', 1, 'general', '5eed0000-0000-4000-8000-000000000002', 'Welcome all! Pinned the roadmap in the forum. Who wants the map-data task?', 600),
  ('1b', 1, 'general', '5eed0000-0000-4000-8000-000000000004', 'I can take it this weekend.', 560),
  ('1c', 1, 'general', '5eed0000-0000-4000-8000-000000000001', 'Nice. I''ll review the PR when it''s up.', 540),
  ('1d', 1, 'announcements', '5eed0000-0000-4000-8000-000000000002', 'Vote is open on adopting the open-source licence rule. Have your say in Votes.', 120),
  ('2a', 2, 'general', '5eed0000-0000-4000-8000-000000000001', 'Beach cleanup Saturday 9am at Ocean Park. Gloves and bags provided.', 900),
  ('2b', 2, 'general', '5eed0000-0000-4000-8000-000000000003', 'I''ll bring the sign-in sheets and the first-aid kit.', 880),
  ('2c', 2, 'general', '5eed0000-0000-4000-8000-000000000004', 'Count me in, bringing two friends.', 700),
  ('3a', 3, 'general', '5eed0000-0000-4000-8000-000000000004', 'Next explainer: how deep-sea vents might host life. Thoughts?', 300),
  ('3b', 3, 'general', '5eed0000-0000-4000-8000-000000000002', 'Yes! Happy to fact-check the chemistry.', 240)
) as m(k, g, ch, u, txt, ago)
on conflict (id) do nothing;

-- Forum threads and replies.
insert into public.group_posts (id, group_id, author_id, title, body, category, pinned, is_seed, created_at, last_activity_at)
select md5('woi-seed-post-' || p.k)::uuid, md5('woi-seed-group-' || p.g)::uuid, p.u::uuid, p.title, p.body, p.cat, p.pin, true,
       now() - make_interval(hours => p.ago), now() - make_interval(hours => p.ago)
from (values
  ('1a', 1, '5eed0000-0000-4000-8000-000000000002', 'Roadmap: open tools for city budgets',
   'Three steps: (1) collect open budget data for 5 cities, (2) a simple explorer anyone can use, (3) a guide for local groups. Reply with what you can help with.', 'decision', true, 72),
  ('1b', 1, '5eed0000-0000-4000-8000-000000000003', 'Which licence should our tools use?',
   'MIT is simplest; AGPL keeps forks open. I wrote up the trade-offs in Files. What do people prefer?', 'question', false, 30),
  ('2a', 2, '5eed0000-0000-4000-8000-000000000001', 'Saturday beach cleanup: plan and roles',
   'Meet 9am by the pier. We need a sign-in lead, two bag runners and someone to log what we collect for the city report.', 'event', true, 48),
  ('2b', 2, '5eed0000-0000-4000-8000-000000000004', 'Compost bins for the community garden?',
   'The garden on 5th has space for three bins. Does anyone know a supplier who donates?', 'idea', false, 20),
  ('3a', 3, '5eed0000-0000-4000-8000-000000000004', 'Explainer queue for next month',
   'Ideas so far: deep-sea vents, how rockets land themselves, why the Moon is drifting away. Add yours.', 'general', true, 40)
) as p(k, g, u, title, body, cat, pin, ago)
on conflict (id) do nothing;

insert into public.group_post_replies (id, post_id, group_id, author_id, body, is_seed, created_at)
select md5('woi-seed-reply-' || r.k)::uuid, md5('woi-seed-post-' || r.p)::uuid, md5('woi-seed-group-' || left(r.p, 1))::uuid,
       r.u::uuid, r.body, true, now() - make_interval(hours => r.ago)
from (values
  ('1', '1a', '5eed0000-0000-4000-8000-000000000004', 'I''ll take the data collection for Austin and Denver.', 70),
  ('2', '1a', '5eed0000-0000-4000-8000-000000000001', 'I can design the explorer. Sketches by Friday.', 60),
  ('3', '1b', '5eed0000-0000-4000-8000-000000000002', 'AGPL for the server, MIT for the small libraries. Best of both.', 25),
  ('4', '2a', '5eed0000-0000-4000-8000-000000000003', 'I''ll be the sign-in lead.', 40),
  ('5', '2a', '5eed0000-0000-4000-8000-000000000004', 'Bag runner here.', 35),
  ('6', '3a', '5eed0000-0000-4000-8000-000000000002', 'Add: what a black hole photo actually shows.', 30)
) as r(k, p, u, body, ago)
on conflict (id) do nothing;
update public.group_posts p set reply_count = (select count(*) from public.group_post_replies r where r.post_id = p.id)
where p.is_seed;
update public.group_posts set answered_reply_id = md5('woi-seed-reply-3')::uuid where id = md5('woi-seed-post-1b')::uuid;

-- Shared links.
insert into public.group_files (id, group_id, folder, name, description, kind, url, is_public, uploaded_by, is_seed)
select md5('woi-seed-file-' || f.k)::uuid, md5('woi-seed-group-' || f.g)::uuid, f.folder, f.name, f.descr, 'link', f.url, true, f.u::uuid, true
from (values
  ('1a', 1, 'Guides', 'Choose an open source licence', 'Plain-language comparison of common licences.', 'https://choosealicense.com/', '5eed0000-0000-4000-8000-000000000003'),
  ('1b', 1, 'Data', 'Open budget data portals', 'Where cities publish their budgets.', 'https://www.data.gov/', '5eed0000-0000-4000-8000-000000000004'),
  ('2a', 2, 'Safety', 'Cleanup safety checklist', 'What to bring and what not to touch.', 'https://www.epa.gov/trash-free-waters', '5eed0000-0000-4000-8000-000000000003'),
  ('3a', 3, 'Sources', 'NASA science explainers', 'Good starting point for fact-checking.', 'https://science.nasa.gov/', '5eed0000-0000-4000-8000-000000000004')
) as f(k, g, folder, name, descr, url, u)
on conflict (id) do nothing;

-- Votes: Green Guardians passed a rule; Technomancers has one open.
insert into public.group_proposals (id, group_id, author_id, kind, title, body, payload, status, binding, pass_ratio,
  quorum_pct, sponsors_needed, eligible_count, yes_count, no_count, abstain_count, opens_at, closes_at, closed_at,
  applied_at, outcome_note, is_seed, created_at)
values
  (md5('woi-seed-proposal-1')::uuid, md5('woi-seed-group-2')::uuid, '5eed0000-0000-4000-8000-000000000003', 'rule_add',
   'Add a rule: leave no trace', 'Every event ends with a sweep of the site, and we take home what we brought.',
   '{"title": "Leave no trace", "body": "Every event ends with a sweep of the site. Take home what you bring."}',
   'passed', true, 0.6667, 20, 1, 4, 3, 0, 1, now() - interval '10 days', now() - interval '7 days', now() - interval '7 days',
   now() - interval '7 days', 'Passed with 100% yes.', true, now() - interval '11 days'),
  (md5('woi-seed-proposal-2')::uuid, md5('woi-seed-group-1')::uuid, '5eed0000-0000-4000-8000-000000000002', 'rule_add',
   'Add a rule: everything we build is open source',
   'Code and data the club makes are published under an open licence (AGPL for apps, MIT for libraries).',
   '{"title": "Everything we build is open source", "body": "Code and data the club makes are published under an open licence: AGPL for apps, MIT for libraries."}',
   'open', true, 0.6667, 20, 1, 4, 2, 0, 0, now() - interval '1 day', now() + interval '2 days', null,
   null, null, true, now() - interval '2 days'),
  (md5('woi-seed-proposal-3')::uuid, md5('woi-seed-group-3')::uuid, '5eed0000-0000-4000-8000-000000000004', 'general',
   'Poll: deep-sea vents for next month''s explainer?', 'Advisory poll to pick our next topic.',
   '{}', 'open', false, 0.5, 20, 1, 2, 1, 0, 0, now() - interval '12 hours', now() + interval '60 hours', null,
   null, null, true, now() - interval '1 day')
on conflict (id) do nothing;

insert into public.group_rules (id, group_id, position, title, body, is_seed)
values (md5('woi-seed-rule-2-5')::uuid, md5('woi-seed-group-2')::uuid, 5, 'Leave no trace',
        'Every event ends with a sweep of the site. Take home what you bring.', true)
on conflict (id) do nothing;

insert into public.group_proposal_sponsors (proposal_id, user_id) values
  (md5('woi-seed-proposal-1')::uuid, '5eed0000-0000-4000-8000-000000000001'),
  (md5('woi-seed-proposal-2')::uuid, '5eed0000-0000-4000-8000-000000000004'),
  (md5('woi-seed-proposal-3')::uuid, '5eed0000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into public.group_proposal_voters (proposal_id, user_id)
select v.p, gm.user_id
from (values (md5('woi-seed-proposal-1')::uuid, md5('woi-seed-group-2')::uuid),
             (md5('woi-seed-proposal-2')::uuid, md5('woi-seed-group-1')::uuid),
             (md5('woi-seed-proposal-3')::uuid, md5('woi-seed-group-3')::uuid)) as v(p, g)
join public.group_members gm on gm.group_id = v.g
on conflict do nothing;

insert into public.group_proposal_votes (proposal_id, user_id, choice, reason) values
  (md5('woi-seed-proposal-1')::uuid, '5eed0000-0000-4000-8000-000000000001', 'yes', 'Obvious yes.'),
  (md5('woi-seed-proposal-1')::uuid, '5eed0000-0000-4000-8000-000000000003', 'yes', ''),
  (md5('woi-seed-proposal-1')::uuid, '5eed0000-0000-4000-8000-000000000004', 'yes', 'We already do this, let''s write it down.'),
  (md5('woi-seed-proposal-1')::uuid, '5eed0000-0000-4000-8000-000000000002', 'abstain', ''),
  (md5('woi-seed-proposal-2')::uuid, '5eed0000-0000-4000-8000-000000000002', 'yes', ''),
  (md5('woi-seed-proposal-2')::uuid, '5eed0000-0000-4000-8000-000000000004', 'yes', 'Keeps forks open.'),
  (md5('woi-seed-proposal-3')::uuid, '5eed0000-0000-4000-8000-000000000002', 'yes', '')
on conflict do nothing;

-- Demo connections.
insert into public.connections (requester_id, addressee_id, note, status, responded_at)
select a::uuid, b::uuid, n, 'accepted', now() - interval '5 days'
from (values
  ('5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-000000000003', 'Loved your cleanup checklist!'),
  ('5eed0000-0000-4000-8000-000000000002', '5eed0000-0000-4000-8000-000000000004', '')
) as c(a, b, n)
where not exists (select 1 from public.connections x
                  where least(x.requester_id, x.addressee_id) = least(c.a::uuid, c.b::uuid)
                    and greatest(x.requester_id, x.addressee_id) = greatest(c.a::uuid, c.b::uuid));
