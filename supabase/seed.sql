-- World of Ideas: demo data.
--
-- The people, ideas, clubs, threads and guides from the old browser-only mock
-- build, so a fresh project looks alive. Everything here is flagged
-- is_seed = true and can be removed again with supabase/remove_seed.sql.
--
-- Safe to run more than once. Run it in the Supabase SQL editor (or it runs
-- automatically on `supabase db reset`). The demo accounts have no password
-- and cannot be signed in to.

-- ---------------------------------------------------------------------------
-- Demo people
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', u.name), now(), now(), '', '', '', ''
from (values
  ('5eed0000-0000-4000-8000-000000000001'::uuid, 'nova@example.com',  'NovaScout'),
  ('5eed0000-0000-4000-8000-000000000002'::uuid, 'atlas@example.com', 'AtlasCoder'),
  ('5eed0000-0000-4000-8000-000000000003'::uuid, 'luna@example.com',  'LunaLegal'),
  ('5eed0000-0000-4000-8000-000000000004'::uuid, 'sol@example.com',   'SolInvictus')
) as u(id, email, name)
on conflict (id) do nothing;

-- The signup trigger has created a profile (and a wallet) for each; fill them in.
update public.profiles p set
  is_seed      = true,
  bio          = s.bio,
  job          = s.job,
  location     = s.location,
  border_color = s.border_color,
  skills       = s.skills,
  badges       = s.badges,
  avatar_url   = s.avatar_url,
  mentorship   = s.mentorship,
  links        = s.links
from (values
  ('5eed0000-0000-4000-8000-000000000001'::uuid,
   'Exploring the boundaries of sustainable tech and urban vertical farming. Let''s build green cities.',
   'Urban Ecologist', 'Portland, OR', '#26de81',
   array['🌿 Hydroponics', '🏙️ Urban Planning', '⚡ Solar Tech'], '["Eco-Warrior"]'::jsonb,
   'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80',
   '{"isMentor": false, "verifiedCoach": false, "mentorVotes": 2, "tags": []}'::jsonb, '[]'::jsonb),
  ('5eed0000-0000-4000-8000-000000000002'::uuid,
   'Full stack rust developer obsessed with decentralized governance systems.',
   'Software Engineer', 'Berlin, DE', '#4b7bec',
   array['🦀 Rust', '🔗 Blockchain', '🏛️ DAO Governance'], '["Architect"]'::jsonb,
   'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80',
   '{"isMentor": true, "verifiedCoach": false, "mentorVotes": 8, "tags": ["Coding"]}'::jsonb,
   '[{"label": "GitHub", "url": "#"}]'::jsonb),
  ('5eed0000-0000-4000-8000-000000000003'::uuid,
   'Helping projects navigate the complex web of IP and international law.',
   'Legal Consultant', 'New York, NY', '#fa8231',
   array['⚖️ IP Law', '📝 Contracts', '🤝 Negotiation'], '[]'::jsonb,
   'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=150&q=80',
   '{"isMentor": false, "verifiedCoach": false, "mentorVotes": 0, "tags": []}'::jsonb, '[]'::jsonb),
  ('5eed0000-0000-4000-8000-000000000004'::uuid,
   'Solar energy maximalist. If it touches the sun, it should power our lives.',
   'Energy Engineer', 'Phoenix, AZ', '#fed330',
   array['☀️ Photovoltaics', '🔋 Battery Storage', '🔌 Grid Systems'], '["Energy Guru"]'::jsonb,
   'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80',
   '{"isMentor": true, "verifiedCoach": true, "mentorVotes": 12, "tags": ["Energy"]}'::jsonb, '[]'::jsonb)
) as s(id, bio, job, location, border_color, skills, badges, avatar_url, mentorship, links)
where p.id = s.id;

insert into public.follows (follower_id, following_id) values
  ('5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-000000000003'),
  ('5eed0000-0000-4000-8000-000000000002', '5eed0000-0000-4000-8000-000000000004'),
  ('5eed0000-0000-4000-8000-000000000003', '5eed0000-0000-4000-8000-000000000001'),
  ('5eed0000-0000-4000-8000-000000000004', '5eed0000-0000-4000-8000-000000000001'),
  ('5eed0000-0000-4000-8000-000000000004', '5eed0000-0000-4000-8000-000000000002')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Demo ideas
-- ---------------------------------------------------------------------------
insert into public.ideas (
  id, title, category, tags, description, markdown_body, author_id, author_name, author_avatar,
  base_votes, votes, city, lat, lng, idea_data, is_seed, created_at
)
select
  md5('woi-seed-idea-' || s.n)::uuid,
  s.title, s.category, array[s.category],
  s.solution,
  concat_ws(E'\n\n',
    case when s.problem is not null then '**Problem:** ' || s.problem end,
    '**Solution:** ' || s.solution,
    case when s.utility is not null then '**Impact:** ' || s.utility end),
  p.id, p.display_name, p.avatar_url,
  s.votes, s.votes, s.city, s.lat, s.lng,
  jsonb_strip_nulls(jsonb_build_object(
    'categories', jsonb_build_array(s.category),
    'problem', s.problem, 'utility', s.utility,
    'isLocal', s.city is not null,
    'location', case when s.city is not null then jsonb_build_object('city', s.city, 'lat', s.lat, 'lng', s.lng) end)),
  true,
  now() - (s.n * interval '9 hours')
from (values
  (1,  1, 'invention',      'Micro-Modular Solar Grids', null, 'Interlocking solar tiles that anyone can plug into a neighborhood micro-grid without permits.', null, 42, 'Miami, FL', 25.7617, -80.1918),
  (2,  3, 'policy',         'Universal Creative Income', null, 'A 1% tech-tax distribution to anyone publishing creative commons art daily.', null, 89, null, null, null),
  (3,  2, 'infrastructure', 'Underground Maglev Logistics', null, 'Replacing semi-trucks with subterranean freight tubes.', null, 120, null, null, null),
  (4,  2, 'entertainment',  'Decentralized Interactive Film', null, 'Movies where every scene choice is voted on by token holders.', null, 65, null, null, null),
  (5,  3, 'philosophy',     'The Ethics of Digital Eternity', null, 'Legal rights for AI-generated personas of deceased relatives.', null, 33, null, null, null),
  (6,  3, 'policy',         'Federal Right to Disconnect', null, 'Illegal for bosses to email after 6pm. Fines go to employee.', null, 210, null, null, null),
  (7,  2, 'business',       'DAO-Managed Food Truck Franchise', 'High startup costs prevent culinary entrepreneurs from launching.', 'Community-owned mobile kitchens where profits are split via smart contracts.', 'Token holders vote on menu and location schedules.', 78, 'Austin, TX', 30.2672, -97.7431),
  (8,  1, 'business',       'Hyperlocal Skill-Sharing Marketplace', 'Gig economy takes 20-30% of worker income.', 'App connecting neighbors for micro-services (lawn care, tutoring, repairs) with time-banking.', 'Zero platform fees; reputation is portable across communities.', 156, null, null, null),
  (9,  2, 'apps',           'Open-Source City Planning Simulator', 'City planning feels opaque to residents.', 'A SimCity-style app where citizens can simulate zoning changes and see projected outcomes.', 'Export proposals directly to city council.', 94, null, null, null),
  (10, 2, 'apps',           'Decentralized Voting dApp', 'Traditional voting is slow and hard to audit.', 'Blockchain-based voting app for HOAs, clubs, and small orgs with verifiable results.', 'Works offline, syncs when connected.', 187, null, null, null),
  (11, 1, 'philanthropy',   'Micro-Grant Network for Rural Farms', 'Traditional grants have too much overhead for small amounts.', 'Platform matching small donors with family farms needing equipment under $500.', '100% of donations go to farmers; admin funded separately.', 134, null, null, null),
  (12, 3, 'philanthropy',   'Refugee Skill-Matching Program', 'Refugees'' professional skills are underutilized.', 'Database connecting displaced professionals with remote work opportunities in their field.', 'Partnering with UNHCR for verification.', 221, null, null, null),
  (13, 4, 'education',      'AI Tutor for Rural Schools', 'Rural students lack access to quality tutoring.', 'Offline-capable AI assistant pre-loaded with curriculum for areas with poor internet.', 'Solar-powered tablets with 2-year battery life.', 167, null, null, null),
  (14, 2, 'education',      'Trade Skills Apprenticeship DAO', 'Trade skills are dying out; formal programs are expensive.', 'Blockchain-verified apprenticeship program matching skilled tradespeople with learners.', 'Masters earn tokens for teaching; apprentices earn credentials.', 89, null, null, null),
  (15, 1, 'ecology',        'Urban Mycoremediation Network', 'Brownfield sites sit unused due to cleanup costs.', 'Deploy mushroom beds in polluted urban lots to break down toxins naturally.', 'Mycelium networks monitored via IoT sensors.', 145, 'Chicago, IL', 41.8781, -87.6298),
  (16, 1, 'ecology',        'Rewilding Corridors Initiative', 'Habitat fragmentation threatens biodiversity.', 'Connect fragmented nature reserves with wildlife corridors through private land easements.', 'Landowners receive tax credits for participation.', 198, null, null, null),
  (17, 3, 'health',         'Community Health Data Cooperative', 'Big pharma profits from our data without compensation.', 'Patient-owned health data pools for research with profit-sharing.', 'HIPAA-compliant, blockchain-verified consent.', 176, 'Seattle, WA', 47.6062, -122.3321),
  (18, 4, 'health',         'Mobile Mental Health Pods', 'Mental health services are inaccessible in many areas.', 'Solar-powered therapy pods in underserved neighborhoods with telehealth access.', 'Soundproof, climate-controlled, 24/7 availability.', 234, null, null, null),
  (19, 4, 'offgrid',        'Open-Source Earthship Blueprints', 'Sustainable housing knowledge is gatekept.', 'Free, tested designs for off-grid homes using recycled materials.', 'Includes plumbing, solar, and greywater systems.', 312, null, null, null),
  (20, 4, 'offgrid',        'Decentralized Water Harvesting Network', 'Water independence requires expensive infrastructure.', 'P2P rainwater collection with community cisterns and quality testing.', 'IoT monitoring, gravity-fed distribution.', 187, null, null, null),
  (21, 2, 'gaming',         'Civic Simulation MMO', 'Civic engagement is boring for young people.', 'Massively multiplayer game where players govern virtual cities with real policy debates.', 'Top policies exported to real advocacy groups.', 267, null, null, null),
  (22, 2, 'gaming',         'DAO-Governed Game Studio', 'AAA studios ignore player feedback.', 'Player-owned game development studio where token holders vote on features.', 'Revenue shared with contributors and voters.', 189, null, null, null),
  (23, 1, 'arts',           'Decentralized Art Residency Network', 'Art residencies are exclusive and expensive.', 'Global network of artist housing swaps with blockchain reputation.', 'Artists host each other; reputation travels.', 156, 'Berlin, DE', 52.5200, 13.4050),
  (24, 1, 'arts',           'Public Mural DAO', 'Public art decisions are made by committees.', 'Community-funded murals where neighborhoods vote on themes and artists.', 'Smart contracts release funds upon completion.', 134, null, null, null),
  (25, 3, 'spiritual',      'Interfaith Dialogue Platform', 'Religious discourse online is polarized.', 'Moderated online space for respectful cross-tradition conversations.', 'AI moderation trained on sacred texts.', 98, null, null, null),
  (26, 3, 'spiritual',      'Sacred Site Preservation DAO', 'Sacred sites face development pressure.', 'Crowdfunded protection for indigenous and ancient sacred sites worldwide.', 'Token holders vote on preservation priorities.', 178, null, null, null)
) as s(n, author_n, category, title, problem, solution, utility, votes, city, lat, lng)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
on conflict (id) do nothing;

-- A few comments so idea pages are not empty.
insert into public.idea_comments (id, idea_id, user_id, text, author, author_avatar, created_at)
select md5('woi-seed-comment-' || s.n)::uuid, md5('woi-seed-idea-' || s.idea_n)::uuid,
       p.id, s.body, p.display_name, p.avatar_url, now() - (s.n * interval '3 hours')
from (values
  (1, 1,  4, 'The permit-free part is the hard bit. Plug-in balcony solar is already legal in a few places; that could be the template.'),
  (2, 1,  2, 'Would love an open spec for the tile connectors so different makers can interoperate.'),
  (3, 19, 1, 'Greywater section is gold. Could we add a cold-climate variant?'),
  (4, 19, 3, 'Worth adding a note on building codes by region; that is where most earthship builds stall.'),
  (5, 6,  2, 'How would this work for on-call roles? An opt-in with extra pay seems fairer than a flat ban.'),
  (6, 15, 4, 'Pair the sensor network with a public dashboard and schools could adopt a lot each.'),
  (7, 21, 3, 'If the top policies really get exported, you need a clear line between game votes and real advocacy.')
) as s(n, idea_n, author_n, body)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Demo clubs
-- ---------------------------------------------------------------------------
insert into public.groups (id, name, description, banner_url, color, badge, leader_id, is_seed)
values
  (md5('woi-seed-group-1')::uuid, 'Technomancers', 'Builders of the digital frontier. Integrating AI and blockchain.',
   'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=600&q=80', '#00d2d3', '⚙️',
   '5eed0000-0000-4000-8000-000000000002', true),
  (md5('woi-seed-group-2')::uuid, 'Green Guardians', 'Stewards of the earth. Permaculture and solarpunk advocates.',
   'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=600&q=80', '#26de81', '🌿',
   '5eed0000-0000-4000-8000-000000000001', true),
  (md5('woi-seed-group-3')::uuid, 'Void Walkers', 'Explorers of the unknown. Space, deep sea, and consciousness.',
   'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=600&q=80', '#a55eea', '🌌',
   '5eed0000-0000-4000-8000-000000000004', true)
on conflict (id) do nothing;

insert into public.group_members (group_id, user_id, role) values
  (md5('woi-seed-group-1')::uuid, '5eed0000-0000-4000-8000-000000000004', 'member'),
  (md5('woi-seed-group-2')::uuid, '5eed0000-0000-4000-8000-000000000004', 'member'),
  (md5('woi-seed-group-2')::uuid, '5eed0000-0000-4000-8000-000000000003', 'member')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Demo threads and guides
-- ---------------------------------------------------------------------------
insert into public.discussions (id, category, title, body, author_id, author, "authorAvatar", base_votes, votes, is_seed, created_at)
select md5('woi-seed-discussion-' || s.n)::uuid, s.category, s.title, s.body,
       p.id, p.display_name, p.avatar_url, s.votes, s.votes, true, now() - (s.n * interval '5 hours')
from (values
  (1, 4, 'invention', 'Best material for solar casing?', 'Polycarbonate yellows, glass is heavy. What are people actually using outdoors?', 12),
  (2, 4, 'invention', 'Anyone working on modular batteries?', 'Looking for collaborators on a swappable pack standard.', 8),
  (3, 3, 'policy',    'Legal frameworks for UBI implementation', 'Collecting real pilot statutes we can learn from.', 45),
  (4, 2, 'gaming',    'LFG: City Sim alpha testers needed', 'Early build is rough but playable. Reply if you want in.', 5)
) as s(n, author_n, category, title, body, votes)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
on conflict (id) do nothing;

insert into public.guides (id, title, category, snippet, content, author_id, author_name, base_votes, votes, views, is_seed, created_at)
select md5('woi-seed-guide-' || s.n)::uuid, s.title, s.category, s.snippet, s.snippet,
       p.id, p.display_name, s.votes, s.votes, s.views, true, now() - (s.n * interval '1 day')
from (values
  (1, 4, 'How to Build a Solar Generator in 3 Steps', 'Invention', 'A complete walkthrough for absolute beginners. Parts list included under $500.', 156, 1200),
  (2, 3, 'Navigating IP Law for Open Source Hardware', 'Policy', 'Don''t get sued. Here is the legal framework for sharing your hardware designs safely.', 89, 850),
  (3, 1, 'Permaculture 101: Urban Balcony Edition', 'Ecology', 'Turn your 5ft balcony into a food forest. Layering techniques and plant selection.', 210, 3400)
) as s(n, author_n, title, category, snippet, votes, views)
join public.profiles p on p.id = ('5eed0000-0000-4000-8000-00000000000' || s.author_n)::uuid
on conflict (id) do nothing;

select public.recalc_all_profiles_influence_v2();
