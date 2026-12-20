// Example content for the Commons, shown when the database can't be reached
// or hasn't been upgraded yet (the same examples live in
// supabase/seed_commons.sql for the real database). Everything here is marked
// is_seed, so screens label it "Example".
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const ahead = (h) => new Date(Date.now() + h * 3600e3).toISOString();

const P = {
    maya: { id: 'demo-maya', display_name: 'Maya Chen', username: 'mayabuilds', avatar_url: null },
    jordan: { id: 'demo-jordan', display_name: 'Jordan Rivers', username: 'jrivers', avatar_url: null },
    sam: { id: 'demo-sam', display_name: 'Sam Okafor', username: 'samokafor', avatar_url: null },
    alex: { id: 'demo-alex', display_name: 'Alex Kim', username: 'alexmakes', avatar_url: null },
};

export const DEMO_BOARD_STATS = [
    { board: 'announcements', threads: 1, last_activity_at: ago(3) },
    { board: 'general', threads: 2, last_activity_at: ago(5) },
    { board: 'idea-help', threads: 1, last_activity_at: ago(4) },
    { board: 'inventions', threads: 2, last_activity_at: ago(6) },
    { board: 'policy', threads: 1, last_activity_at: ago(15) },
    { board: 'wiki-talk', threads: 1, last_activity_at: ago(15) },
    { board: 'showcase', threads: 1, last_activity_at: ago(9) },
    { board: 'site-feedback', threads: 1, last_activity_at: ago(12) },
];

export const DEMO_BOARDS = [
    { id: 'announcements', name: 'Announcements', description: 'News from the World of Ideas team.', emoji: '📣', sort: 0, staff_only: true },
    { id: 'general', name: 'General', description: 'Anything about changing the world that doesn\u2019t fit elsewhere.', emoji: '💬', sort: 10 },
    { id: 'idea-help', name: 'Help with an idea', description: 'Stuck? Ask for feedback, skills or a second opinion on your idea.', emoji: '🧭', sort: 20 },
    { id: 'inventions', name: 'Inventions and blueprints', description: 'Designs, prototypes, parts, materials and build logs.', emoji: '🛠️', sort: 30 },
    { id: 'policy', name: 'Policy and civic change', description: 'Laws, local rules, petitions and how to move them. Nonpartisan: talk policy, not candidates.', emoji: '🏛️', sort: 40 },
    { id: 'wiki-talk', name: 'Wiki and docs talk', description: 'Plan, discuss and fix wiki pages and guides.', emoji: '📚', sort: 50 },
    { id: 'showcase', name: 'Show and tell', description: 'Share progress, wins and lessons from your projects.', emoji: '🎉', sort: 60 },
    { id: 'site-feedback', name: 'Site feedback', description: 'Bugs, ideas and requests for World of Ideas itself.', emoji: '🧪', sort: 70 },
];

const thread = (id, board, author, title, body, votes, comments, hours, extra = {}) => ({
    id, board, title, body, votes, comments, author_id: author.id, author_profile: author, created_at: ago(hours + 4),
    last_activity_at: ago(hours), pinned: false, locked: false, is_seed: true, answered_comment_id: null, ...extra,
});
export const DEMO_THREADS = [
    thread('demo-t1', 'announcements', P.maya, 'Welcome to the forum: start here', 'This is the place for everything that is bigger than one idea. Ask for help in **Help with an idea**, post build logs in **Inventions and blueprints**, and keep **Policy and civic change** about policies, not candidates.\n\nBe kind, be specific, and link your idea when it helps.', 31, 0, 3, { pinned: true }),
    thread('demo-t2', 'idea-help', P.jordan, 'How do I find a co-founder who can build hardware?', 'I have a working sketch of a rainwater sensor but I am a designer, not an engineer. Where have people here found hardware help?', 14, 2, 4),
    thread('demo-t3', 'showcase', P.alex, 'Build log: the solar casing survived its first storm', 'Week 3 of testing. Polycarbonate with a UV coat held up through 70 km/h winds. Photos and the parts list are in the wiki blueprint.', 22, 1, 9),
    thread('demo-t4', 'inventions', P.alex, 'Best material for solar casing?', 'Polycarbonate yellows, glass is heavy. What are people actually using outdoors?', 12, 3, 6),
    thread('demo-t5', 'policy', P.sam, 'Legal frameworks for UBI implementation', 'Collecting real pilot statutes we can learn from.', 45, 4, 15),
    thread('demo-t6', 'wiki-talk', P.maya, 'Which blueprints should the wiki have first?', 'Thinking: water filters, solar generators, community fridges, tool libraries. What would you add?', 11, 1, 15),
    thread('demo-t7', 'site-feedback', P.sam, 'Request: let clubs co-own a wiki page', 'Our club keeps a shared how-to. It would be great if a whole club could be listed as its editors.', 9, 0, 12),
    thread('demo-t8', 'general', P.jordan, 'What got you started on your first idea?', 'Mine was a broken bus stop bench. Curious what pushed everyone else to post.', 7, 0, 5),
];
export const DEMO_COMMENTS = {
    'demo-t2': [
        { id: 'demo-c1', user_id: P.alex.id, author_profile: P.alex, content: 'Post a role on your idea and tag it hardware. The People page also lets you filter by skills.', votes: 4, created_at: ago(3) },
        { id: 'demo-c2', user_id: P.maya.id, author_profile: P.maya, content: 'Local maker spaces are gold. Ours has an open night every Thursday.', votes: 2, created_at: ago(2) },
    ],
};

const SOLAR_BODY = `## What it does
Each tile is a small panel with its own charge controller and a standard connector, so tiles snap together into a strip that charges a shared battery.

## Parts
| Part | Qty | Approx. cost |
|---|---|---|
| 20 W monocrystalline panel | 1 | $25 |
| MPPT controller, 12 V | 1 | $18 |
| Polycarbonate sheet with UV coat | 1 | $9 |
| Weatherproof connector pair | 1 | $6 |

## Build steps
1. Mount the panel in the casing and seal the edges.
2. Wire the panel to the controller; fuse the output.
3. Fit the connectors so tiles can only join one way round.
4. Test each tile alone before joining.

## Safety
Work with panels covered. Fuse every tile. Keep batteries in a ventilated box.

## Open questions
- Best low-cost casing that will not yellow
- A shared standard for the connector`;

export const DEMO_WIKI = [
    { id: 'demo-w1', slug: 'modular-solar-tile-blueprint', title: 'Modular solar tile', kind: 'blueprint', category: 'climate', summary: 'A plug-together solar tile anyone can build and join to a neighbourhood micro-grid.', body: SOLAR_BODY, status: 'published', revisions: 3, updated_at: ago(20), created_by: P.alex.id, creator: P.alex, editor: P.maya, is_seed: true, locked: false },
    { id: 'demo-w2', slug: 'how-to-run-a-community-meeting', title: 'How to run a first community meeting', kind: 'how_to', category: 'community', summary: 'A one-hour format for getting neighbours to agree on a next step.', body: '## Before\n- Book a public, accessible room.\n- Share one clear question, not a long agenda.\n\n## The hour\n1. **10 min** welcome and the question\n2. **25 min** small groups of four\n3. **15 min** each group shares one idea\n4. **10 min** pick one next step and who owns it\n\n## After\nPost notes within 24 hours, with the owner and date of the next step.', status: 'published', revisions: 1, updated_at: ago(44), created_by: P.sam.id, creator: P.sam, editor: P.sam, is_seed: true, locked: false },
    { id: 'demo-w3', slug: 'what-makes-a-good-policy-brief', title: 'What makes a good policy brief', kind: 'policy_brief', category: 'rights', summary: 'Plain language, one problem, evidence, a specific ask.', body: '## The shape\n1. **The problem** in two sentences, with one number.\n2. **Who it affects** and how.\n3. **What works elsewhere**, with sources.\n4. **The ask**: one specific change, who can make it, and what it costs.\n\n## Keep it nonpartisan\nArgue for the policy, not for or against a person or party.', status: 'published', revisions: 2, updated_at: ago(70), created_by: P.jordan.id, creator: P.jordan, editor: P.jordan, is_seed: true, locked: false },
    { id: 'demo-w4', slug: 'rainwater-first-flush-diverter', title: 'Rainwater first-flush diverter', kind: 'blueprint', category: 'climate', summary: 'Keep the dirtiest first rain out of your barrel with a $15 pipe trick.', body: '## How it works\nThe first litres off a roof carry dust and droppings. A vertical pipe fills first and seals with a floating ball, so cleaner water flows on to the barrel.\n\n## Parts\n- 1 m of 75 mm PVC pipe\n- A floating ball that fits the pipe\n- A tee and an end cap with a slow drip hole', status: 'published', revisions: 1, updated_at: ago(90), created_by: P.alex.id, creator: P.alex, editor: P.alex, is_seed: true, locked: false },
];

const opt = (id, label, votes) => ({ id, label, votes });
export const DEMO_POLLS = [
    { id: 'demo-p1', title: 'What should we build next?', body: 'Pick up to two. The team reads every result and answers here when the poll closes.', kind: 'priority', method: 'multi', max_choices: 2, results_visibility: 'after_vote', status: 'open', opens_at: ago(48), closes_at: ahead(192), voter_count: 128, is_seed: true,
      options: [opt('demo-p1a', 'Offline mode for field work', 61), opt('demo-p1b', 'Translations', 44), opt('demo-p1c', 'Calendar sync for volunteer days', 38), opt('demo-p1d', 'A mobile app', 70)] },
    { id: 'demo-p3', title: 'Should idea pages show a "builders wanted" badge?', body: 'A small badge on ideas that have open tasks.', kind: 'feature', method: 'single', max_choices: 1, results_visibility: 'live', status: 'open', opens_at: ago(20), closes_at: ahead(100), voter_count: 57, is_seed: true,
      options: [opt('demo-p3a', 'Yes', 41), opt('demo-p3b', 'No', 9), opt('demo-p3c', 'Not sure', 7)] },
    { id: 'demo-p2', title: 'Should the forum have a Local projects board?', body: 'A board for projects tied to one town or neighbourhood.', kind: 'feature', method: 'single', max_choices: 1, results_visibility: 'live', status: 'closed', opens_at: ago(288), closes_at: ago(120), voter_count: 212, is_seed: true,
      response: 'Thanks for voting. Local projects will be a filter on the missions map instead of a separate board, so local work stays in one place.', responded_at: ago(96),
      options: [opt('demo-p2a', 'Yes', 118), opt('demo-p2b', 'No', 61), opt('demo-p2c', 'Not sure', 33)] },
];

export const DEMO_TOP = [
    { idea_id: 'demo-i6', title: 'Federal Right to Disconnect', category: 'policy', author_name: 'Sam Okafor', votes: 210, recent_votes: 38, recent_comments: 12, builders: 2, endorsements: 41, agenda_stage: 'drafting', score: 132, is_seed: true },
    { idea_id: 'demo-i3', title: 'Underground Maglev Logistics', category: 'infrastructure', author_name: 'Jordan Rivers', votes: 120, recent_votes: 24, recent_comments: 9, builders: 0, endorsements: 0, agenda_stage: null, score: 28.5, is_seed: true },
    { idea_id: 'demo-i15', title: 'Urban Mycoremediation Network', category: 'ecology', author_name: 'Maya Chen', votes: 74, recent_votes: 17, recent_comments: 6, builders: 3, endorsements: 27, agenda_stage: 'shortlisted', score: 83, is_seed: true },
    { idea_id: 'demo-i1', title: 'Micro-Modular Solar Grids', category: 'invention', author_name: 'Maya Chen', votes: 42, recent_votes: 15, recent_comments: 8, builders: 4, endorsements: 0, agenda_stage: null, score: 31, is_seed: true },
    { idea_id: 'demo-i20', title: 'Decentralized Water Harvesting Network', category: 'offgrid', author_name: 'Alex Kim', votes: 66, recent_votes: 11, recent_comments: 3, builders: 1, endorsements: 9, agenda_stage: 'nominated', score: 33.5, is_seed: true },
    { idea_id: 'demo-i13', title: 'AI Tutor for Rural Schools', category: 'education', author_name: 'Alex Kim', votes: 93, recent_votes: 9, recent_comments: 5, builders: 2, endorsements: 0, agenda_stage: null, score: 17.5, is_seed: true },
].sort((a, b) => b.score - a.score);

export const DEMO_AGENDA = [
    { id: 'demo-a1', idea_id: 'demo-i6', idea: { id: 'demo-i6', title: 'Federal Right to Disconnect', category: 'policy', author_name: 'Sam Okafor' }, why: 'People need real rest. Several countries already have right-to-disconnect laws we can learn from.', scope: 'national', place: 'United States', stage: 'drafting', endorsements: 41, is_seed: true, created_at: ago(96) },
    { id: 'demo-a2', idea_id: 'demo-i15', idea: { id: 'demo-i15', title: 'Urban Mycoremediation Network', category: 'ecology', author_name: 'Maya Chen' }, why: 'Cities have empty polluted lots and tight budgets. Mushroom beds are a cheap first step.', scope: 'local', place: 'Detroit, MI', stage: 'shortlisted', endorsements: 27, is_seed: true, created_at: ago(192) },
    { id: 'demo-a3', idea_id: 'demo-i20', idea: { id: 'demo-i20', title: 'Decentralized Water Harvesting Network', category: 'offgrid', author_name: 'Alex Kim' }, why: 'Rainwater rules are confusing; a model ordinance would help towns allow shared cisterns.', scope: 'local', place: 'Tucson, AZ', stage: 'nominated', endorsements: 9, is_seed: true, created_at: ago(288) },
];

export const DEMO_POLICIES = [
    { id: 'demo-d1', agenda_item_id: 'demo-a1', title: 'Right to Disconnect Act (model bill)', kind: 'bill', scope: 'national', place: 'United States', status: 'review', version: 3, signatures: 186, is_seed: true, updated_at: ago(24), author_id: P.sam.id, author: P.sam,
      summary: 'Workers would not have to answer work messages outside working hours, except in emergencies, and could not be punished for it.',
      body: '## Section 1. Short title\nThis Act may be cited as the Right to Disconnect Act.\n\n## Section 2. Findings\n1. Constant contact after hours is linked to burnout.\n2. Several countries have adopted similar rules with few problems.\n\n## Section 3. Definitions\n- **Working hours**: the hours set in the employee\u2019s contract or schedule.\n- **Emergency**: a situation that threatens safety, health or serious property damage.\n\n## Section 4. Right to disconnect\nAn employer may not require an employee to read or answer work messages outside working hours, except in an emergency.\n\n## Section 5. No retaliation\nAn employer may not discipline an employee for not answering outside working hours.\n\n## Section 6. Exceptions\nOn-call roles may agree to paid on-call time in writing.\n\n## Plain-language summary\nIf you are off the clock, you can stay off the clock.' },
    { id: 'demo-d2', title: 'Open letter: shared cisterns in the city code', kind: 'open_letter', scope: 'local', place: 'Tucson, AZ', status: 'draft', version: 1, signatures: 0, is_seed: true, updated_at: ago(60), author_id: P.alex.id, author: P.alex,
      summary: 'Asks the city to allow neighbours to share one rain cistern across property lines.',
      body: 'Dear members of the City Council,\n\nWe are neighbours who want to save water together. Today the code makes shared cisterns hard to permit...' },
];

export const DEMO_HELPER_CHAT = [
    { role: 'user', content: 'Help me turn my modular solar tile idea into a first prototype I can build this month.' },
    { role: 'assistant', content: '## A first prototype you can build in a weekend\n\n**Goal:** two tiles that charge one 12 V battery, so you can test the connector and the casing before building more.\n\n| Part | Qty | Rough cost |\n|---|---|---|\n| 20 W panel | 2 | $50 |\n| 10 A MPPT controller | 1 | $18 |\n| 12 V LiFePO4 battery, 6 Ah | 1 | $35 |\n| UV-coated polycarbonate | 1 sheet | $9 |\n\n### Build steps\n1. Seal each panel into its casing.\n2. Wire both panels in parallel to the controller, with a 5 A fuse on each.\n3. Log voltage and current every hour for three sunny days.\n\n**Safety:** cover panels while wiring and keep the battery in a ventilated box.\n\nWant me to write this up as a wiki blueprint?' },
];
