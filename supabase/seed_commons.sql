-- World of Ideas: demo content for the Commons (forum boards, wiki, vote
-- board, People's Agenda and policy desk).
--
-- Run after seed.sql. Every row is marked is_seed (or hangs off one that is),
-- so remove_seed.sql takes it all away. Safe to run more than once.

-- Forum: the demo threads land on boards, and a few more fill the new ones.
update public.discussions set board = case category when 'invention' then 'inventions' when 'policy' then 'policy' else 'general' end
where is_seed and board = 'general';

insert into public.discussions (id, board, category, title, body, author_id, author, "authorAvatar", base_votes, votes, is_seed, pinned, created_at, last_activity_at)
select md5('woi-seed-forum-' || s.n)::uuid, s.board, s.category, s.title, s.body,
       p.id, p.display_name, p.avatar_url, s.votes, s.votes, true, s.pinned,
       now() - (s.n * interval '7 hours'), now() - (s.n * interval '3 hours')
from (values
  (1, 1, 'announcements', 'general', 'Welcome to the forum: start here',
   'This is the place for everything that is bigger than one idea. Ask for help in Help with an idea, post build logs in Inventions and blueprints, and keep Policy and civic change about policies, not candidates. Be kind, be specific, and link your idea when it helps.', 31, true),
  (2, 2, 'idea-help', 'general', 'How do I find a co-founder who can build hardware?',
   'I have a working sketch of a rainwater sensor but I am a designer, not an engineer. Where have people here found hardware help?', 14, false),
  (3, 4, 'showcase', 'invention', 'Build log: the solar casing survived its first storm',
   'Week 3 of testing. Polycarbonate with a UV coat held up through 70 km/h winds. Photos and the parts list are in the wiki blueprint.', 22, false),
  (4, 3, 'site-feedback', 'general', 'Request: let clubs co-own a wiki page',
   'Our club keeps a shared how-to. It would be great if a whole club could be listed as its editors.', 9, false),
  (5, 1, 'wiki-talk', 'general', 'Which blueprints should the wiki have first?',
   'Thinking: water filters, solar generators, community fridges, tool libraries. What would you add?', 11, false)
) as s(n, author_n, board, category, title, body, votes, pinned)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
on conflict (id) do nothing;

insert into public.discussion_comments (id, discussion_id, user_id, content, created_at)
select md5('woi-seed-forum-reply-' || s.n)::uuid, md5('woi-seed-forum-' || s.thread)::uuid,
       ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid, s.content, now() - (s.n * interval '2 hours')
from (values
  (1, 2, 4, 'Post a role on your idea and tag it hardware. The People page also lets you filter by skills.'),
  (2, 2, 1, 'Local maker spaces are gold. Ours has an open night every Thursday.'),
  (3, 3, 2, 'Great result. Did you try the glass version side by side?'),
  (4, 5, 3, 'A low-cost incubator for neonatal care would be my pick.')
) as s(n, thread, author_n, content)
where exists (select 1 from public.discussions d where d.id = md5('woi-seed-forum-' || s.thread)::uuid)
on conflict (id) do nothing;

-- Wiki pages, each with one approved revision.
insert into public.wiki_pages (id, slug, title, kind, category, idea_id, summary, body, status, created_by, last_editor, revisions, is_seed, created_at, updated_at)
select md5('woi-seed-wiki-' || s.n)::uuid, s.slug, s.title, s.kind, s.category, s.idea_id, s.summary, s.body, 'published',
       ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid, ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid,
       1, true, now() - (s.n * interval '2 days'), now() - (s.n * interval '1 day')
from (values
  (1, 4, 'modular-solar-tile-blueprint', 'Modular solar tile', 'blueprint', 'climate', md5('woi-seed-idea-1')::uuid,
   'A plug-together solar tile anyone can build and join to a neighbourhood micro-grid.',
   E'## What it does\nEach tile is a small panel with its own charge controller and a standard connector, so tiles snap together into a strip that charges a shared battery.\n\n## Parts\n| Part | Qty | Approx. cost |\n|---|---|---|\n| 20 W monocrystalline panel | 1 | $25 |\n| MPPT controller, 12 V | 1 | $18 |\n| Polycarbonate sheet with UV coat | 1 | $9 |\n| Weatherproof connector pair | 1 | $6 |\n\n## Build steps\n1. Mount the panel in the casing and seal the edges.\n2. Wire the panel to the controller; fuse the output.\n3. Fit the connectors so tiles can only join one way round.\n4. Test each tile alone before joining.\n\n## Safety\nWork with panels covered. Fuse every tile. Keep batteries in a ventilated box.\n\n## Open questions\n- Best low-cost casing that will not yellow\n- A shared standard for the connector'),
  (2, 3, 'how-to-run-a-community-meeting', 'How to run a first community meeting', 'how_to', 'community', null,
   'A one-hour format for getting neighbours to agree on a next step.',
   E'## Before\n- Book a public, accessible room.\n- Share one clear question, not a long agenda.\n\n## The hour\n1. **10 min** welcome and the question\n2. **25 min** small groups of four\n3. **15 min** each group shares one idea\n4. **10 min** pick one next step and who owns it\n\n## After\nPost notes within 24 hours, with the owner and date of the next step.'),
  (3, 2, 'what-makes-a-good-policy-brief', 'What makes a good policy brief', 'policy_brief', 'rights', null,
   'Plain language, one problem, evidence, a specific ask.',
   E'## The shape\n1. **The problem** in two sentences, with one number.\n2. **Who it affects** and how.\n3. **What works elsewhere**, with sources.\n4. **The ask**: one specific change, who can make it, and what it costs.\n\n## Keep it nonpartisan\nArgue for the policy, not for or against a person or party.')
) as s(n, author_n, slug, title, kind, category, idea_id, summary, body)
where s.idea_id is null or exists (select 1 from public.ideas i where i.id = s.idea_id)
on conflict (id) do nothing;

insert into public.wiki_revisions (id, page_id, author_id, title, summary, body, note, status, reviewed_at, is_seed, created_at)
select md5('woi-seed-wiki-rev-' || w.slug)::uuid, w.id, w.created_by, w.title, w.summary, w.body, 'First version', 'approved', w.created_at, true, w.created_at
from public.wiki_pages w where w.is_seed
on conflict (id) do nothing;
update public.wiki_pages w set current_revision_id = md5('woi-seed-wiki-rev-' || w.slug)::uuid
where w.is_seed and w.current_revision_id is null;

-- Vote board: one open poll and one closed poll with the team's answer.
insert into public.board_polls (id, title, body, kind, method, max_choices, results_visibility, status, days, opens_at, closes_at, created_by, decided_by, response, responded_at, is_seed, created_at)
values
  (md5('woi-seed-poll-1')::uuid, 'What should we build next?',
   'Pick up to two. The team reads every result and answers here when the poll closes.',
   'priority', 'multi', 2, 'after_vote', 'open', 10, now() - interval '2 days', now() + interval '8 days',
   '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-000000000001', null, null, true, now() - interval '3 days'),
  (md5('woi-seed-poll-2')::uuid, 'Should the forum have a Local projects board?',
   'A board for projects tied to one town or neighbourhood.',
   'feature', 'single', 1, 'live', 'closed', 7, now() - interval '12 days', now() - interval '5 days',
   '5eed0000-0000-4000-8000-000000000002', '5eed0000-0000-4000-8000-000000000001',
   'Thanks for voting. Local projects will be a filter on the missions map instead of a separate board, so local work stays in one place.',
   now() - interval '4 days', true, now() - interval '13 days')
on conflict (id) do nothing;

insert into public.board_poll_options (id, poll_id, label, sort)
select md5('woi-seed-poll-opt-' || s.poll || '-' || s.n)::uuid, md5('woi-seed-poll-' || s.poll)::uuid, s.label, s.n
from (values
  (1, 0, 'Offline mode for field work'), (1, 1, 'Translations'), (1, 2, 'Calendar sync for volunteer days'), (1, 3, 'A mobile app'),
  (2, 0, 'Yes'), (2, 1, 'No'), (2, 2, 'Not sure')
) as s(poll, n, label)
on conflict (id) do nothing;

insert into public.board_poll_votes (poll_id, option_id, user_id)
select md5('woi-seed-poll-' || s.poll)::uuid, md5('woi-seed-poll-opt-' || s.poll || '-' || s.opt)::uuid,
       ('5eed0000-0000-4000-8000-00000000000' || s.who)::uuid
from (values (1, 0, 1), (1, 1, 1), (1, 3, 2), (1, 0, 3), (1, 2, 4), (2, 0, 1), (2, 0, 2), (2, 1, 3), (2, 0, 4)) as s(poll, opt, who)
on conflict do nothing;
update public.board_polls p set voter_count = (select count(distinct user_id) from public.board_poll_votes v where v.poll_id = p.id)
where p.is_seed;
update public.board_polls p set result = public.woi_board_tally(p.id) where p.is_seed and p.status = 'closed';

-- People's Agenda: three demo nominations at different stages.
insert into public.agenda_items (id, idea_id, nominated_by, why, scope, place, stage, endorsements, is_seed, created_at, stage_changed_at)
select md5('woi-seed-agenda-' || s.n)::uuid, md5('woi-seed-idea-' || s.idea_n)::uuid,
       ('5eed0000-0000-4000-8000-00000000000' || s.who)::uuid, s.why, s.scope, s.place, s.stage, s.endorsements, true,
       now() - (s.n * interval '4 days'), now() - (s.n * interval '2 days')
from (values
  (1, 6, 3, 'People need real rest. Several countries already have right-to-disconnect laws we can learn from.', 'national', 'United States', 'drafting', 41),
  (2, 15, 1, 'Cities have empty polluted lots and tight budgets. Mushroom beds are a cheap first step.', 'local', 'Detroit, MI', 'shortlisted', 27),
  (3, 20, 4, 'Rainwater rules are confusing; a model ordinance would help towns allow shared cisterns.', 'local', 'Tucson, AZ', 'nominated', 9)
) as s(n, idea_n, who, why, scope, place, stage, endorsements)
where exists (select 1 from public.ideas i where i.id = md5('woi-seed-idea-' || s.idea_n)::uuid)
on conflict (id) do nothing;

insert into public.policy_drafts (id, agenda_item_id, idea_id, title, kind, scope, place, summary, body, status, author_id, version, signatures, is_seed, created_at, updated_at)
select md5('woi-seed-policy-1')::uuid, a.id, a.idea_id, 'Right to Disconnect Act (model bill)', 'bill', 'national', 'United States',
  'Workers would not have to answer work messages outside working hours, except in emergencies, and could not be punished for it.',
  E'## Section 1. Short title\nThis Act may be cited as the Right to Disconnect Act.\n\n## Section 2. Findings\n1. Constant contact after hours is linked to burnout.\n2. Several countries have adopted similar rules with few problems.\n\n## Section 3. Definitions\n- **Working hours**: the hours set in the employee''s contract or schedule.\n- **Emergency**: a situation that threatens safety, health or serious property damage.\n\n## Section 4. Right to disconnect\nAn employer may not require an employee to read or answer work messages outside working hours, except in an emergency.\n\n## Section 5. No retaliation\nAn employer may not discipline an employee for not answering outside working hours.\n\n## Section 6. Exceptions\nOn-call roles may agree to paid on-call time in writing.\n\n## Plain-language summary\nIf you are off the clock, you can stay off the clock.',
  'review', '5eed0000-0000-4000-8000-000000000003', 3, 0, true, now() - interval '6 days', now() - interval '1 day'
from public.agenda_items a where a.id = md5('woi-seed-agenda-1')::uuid
on conflict (id) do nothing;
