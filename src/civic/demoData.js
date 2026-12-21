// Example mini ideas, polls and bills, shown when the database can't be
// reached or hasn't been upgraded yet (the same kind of examples live in
// supabase/seed_civic.sql). Everything is marked is_seed, so screens label it
// "Example". The bills are made up, in "Example State".
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const ahead = (h) => new Date(Date.now() + h * 3600e3).toISOString();

export const DEMO_MINIS = [
    { id: 'demo-m1', author_name: 'Maya Chen', body: 'Tool library lockers at bus stops: borrow a drill with your transit card, return it at any stop.', topic: 'infrastructure', sparks: 41, grows: 7, replies: 3, ready_at: ago(4), created_at: ago(9) },
    { id: 'demo-m2', author_name: 'Sam Okafor', body: 'Shade maps for hot cities: walk the coolest route, not the shortest.', topic: 'apps', sparks: 35, grows: 6, replies: 2, ready_at: ago(10), created_at: ago(27) },
    { id: 'demo-m3', author_name: 'Alex Kim', body: 'Swap the parking minimum for a "bike rack minimum" in new buildings.', topic: 'policy', sparks: 31, grows: 5, replies: 2, ready_at: ago(20), created_at: ago(54) },
    { id: 'demo-m4', author_name: 'Jordan Rivers', body: 'A "fix it" hour at every public library once a week, with volunteers who repair lamps, bikes and phones.', topic: 'education', sparks: 28, grows: 4, replies: 1, created_at: ago(18) },
    { id: 'demo-m5', author_name: 'Priya Nair', body: 'Rainwater barrels painted by local artists, given free to the first 100 homes on a block that sign up together.', topic: 'ecology', sparks: 23, grows: 3, replies: 1, created_at: ago(45) },
    { id: 'demo-m6', author_name: 'Leo Martins', body: 'School gardens that sell their extra vegetables to the cafeteria, and students run the books.', topic: 'education', sparks: 19, grows: 2, replies: 0, created_at: ago(36) },
    { id: 'demo-m7', author_name: 'Maya Chen', body: 'A neighborhood "skills board": one card per person, what you can teach in an hour.', topic: 'philanthropy', sparks: 12, grows: 1, replies: 0, created_at: ago(63) },
    { id: 'demo-m8', author_name: 'Sam Okafor', body: 'Solar charging benches in parks that also log air quality.', topic: 'infrastructure', sparks: 17, grows: 2, replies: 0, created_at: ago(72) },
].map((m) => ({ ...m, is_seed: true, grow_goal: 5, my_spark: false, my_grow: false, promoted_idea_id: null }));

export const DEMO_MINI_REPLIES = {
    'demo-m1': [
        { id: 'demo-mr1', author_name: 'Sam Okafor', body: 'Yes, and a small deposit on the card so tools come back.', created_at: ago(3) },
        { id: 'demo-mr2', author_name: 'Alex Kim', body: 'Our city has smart lockers for parcels already. Could share them.', created_at: ago(2) },
        { id: 'demo-mr3', author_name: 'Priya Nair', body: 'Start with one line as a pilot and count returns.', created_at: ago(1) },
    ],
};

const opts = (id, rows) => rows.map(([label, votes, est], i) => ({ id: `${id}-o${i}`, label, votes, votes_established: est ?? Math.round(votes * 0.85) }));
const poll = (id, q, kind, scope, topic, voters, options, extra = {}) => ({
    id, question: q, details: '', kind, max_choices: kind === 'multi' ? 2 : 1, scope, topic, results_mode: 'after_vote', status: 'open',
    closes_at: ahead(24 * 5), voters, voters_established: Math.round(voters * 0.85), shares: Math.round(voters / 14), is_featured: false,
    curated: false, bill_id: null, author_name: 'Maya Chen', is_seed: true, created_at: ago(20), recent: Math.round(voters / 6),
    voted: false, demo_options: opts(id, options), options: opts(id, options).map(({ id: oid, label }) => ({ id: oid, label })), ...extra,
});

export const DEMO_POLLS = [
    poll('demo-p1', 'Climate change is the most important problem my country faces.', 'scale', 'world', 'ecology', 380,
        [['Strongly disagree', 34], ['Disagree', 42], ['Not sure', 45], ['Agree', 118], ['Strongly agree', 141]],
        { is_featured: true, details: 'Agree or disagree, from where you live.', author_name: 'World of Ideas', curated: true,
          demo_countries: [
              { country: 'US', voters: 121, split: [0.13, 0.15, 0.12, 0.28, 0.32] }, { country: 'IN', voters: 52, split: [0.05, 0.08, 0.12, 0.33, 0.42] },
              { country: 'GB', voters: 36, split: [0.07, 0.1, 0.13, 0.33, 0.37] }, { country: 'BR', voters: 28, split: [0.06, 0.09, 0.15, 0.31, 0.39] },
              { country: 'NG', voters: 19, split: [0.08, 0.1, 0.17, 0.32, 0.33] }, { country: 'DE', voters: 18, split: [0.08, 0.12, 0.1, 0.34, 0.36] },
              { country: 'PH', voters: 12, split: [0.04, 0.06, 0.1, 0.3, 0.5] }, { country: 'CA', voters: 11, split: [0.09, 0.12, 0.12, 0.31, 0.36] },
          ] }),
    poll('demo-p2', 'Should every city publish its budget as a simple, searchable website?', 'yes_no', 'world', 'policy', 269,
        [['Yes', 221], ['No', 24], ['Not sure', 24]], { is_featured: true, author_name: 'Sam Okafor',
          demo_countries: [{ country: 'US', voters: 95, split: [0.81, 0.1, 0.09] }, { country: 'MX', voters: 27, split: [0.86, 0.06, 0.08] }, { country: 'KE', voters: 17, split: [0.88, 0.05, 0.07] }] }),
    poll('demo-p3', 'What would most improve your neighborhood this year?', 'multi', 'community', 'infrastructure', 115,
        [['Safer streets for walking and biking', 56], ['More trees and shade', 46], ['A community garden or fridge', 32], ['Better bus service', 49], ['A place for teens to hang out', 26]],
        { details: 'Pick up to two.' }),
    poll('demo-p4', 'Which skill do you wish your school had taught you?', 'choice', 'community', 'education', 82,
        [['Personal money and taxes', 34], ['Cooking', 12], ['Fixing things', 16], ['Speaking up at a public meeting', 20]],
        { results_mode: 'live', author_name: 'Jordan Rivers' }),
    poll('demo-p5', 'Which part of the right to repair bill matters most to you?', 'choice', 'community', 'business', 36,
        [['Fair prices for parts', 11], ['Repair manuals', 9], ['Software tools to diagnose problems', 16]],
        { curated: true, bill_id: 'demo-b1', author_name: 'World of Ideas', details: 'A curated poll on the example bill EX-101.' }),
    poll('demo-p6', 'Would you use a shared tool library if one opened near you?', 'yes_no', 'community', 'philanthropy', 91,
        [['Yes', 67], ['No', 9], ['Not sure', 15]], { status: 'closed', closes_at: ago(48), author_name: 'Alex Kim' }),
];

const bill = (id, extra) => ({
    jurisdiction: 'Example State', level: 'state', country: 'US', status: 'published', voting_open: true, is_seed: true,
    official_url: 'https://example.org/bills', contact_url: 'https://example.org/find-your-representative', polls: 0,
    my_stance: null, following: false, created_at: ago(200), updated_at: ago(20), ...extra, id,
});

export const DEMO_BILLS = [
    bill('demo-b2', {
        title: 'Free school meals for every student', official_title: 'An act to provide universal school meals', bill_number: 'EX-204', topic: 'education',
        stage: 'floor', stage_label: 'Up for a vote', status_note: 'Full vote expected this month', next_step_at: ahead(24 * 6).slice(0, 10),
        summary: 'Every public school student would get breakfast and lunch at no cost, paid for by the state instead of by families.',
        key_points: ['Breakfast and lunch for all public school students', 'No forms or income checks', 'State pays the cost difference'],
        case_for: [{ text: 'Removes the stigma of free-lunch lines.', source: 'https://example.org/evidence/meal-stigma' }, { text: 'Hungry students learn less.' }],
        case_against: [{ text: 'Costs the state budget money each year.', source: 'https://example.org/evidence/meal-costs' }, { text: 'Some families could already pay.' }],
        supports: 254, opposes: 93, unsures: 33, voters: 380, voters_local: 127, followers: 188,
        updates: [{ stage: 'introduced', note: 'Filed with sponsors from both parties.', created_at: ago(720) }, { stage: 'committee', note: 'Passed the Education Committee.', created_at: ago(336) }, { stage: 'floor', note: 'Scheduled for a full vote.', created_at: ago(72) }],
    }),
    bill('demo-b1', {
        title: 'Right to repair for farm equipment', official_title: 'An act relating to fair repair of agricultural equipment', bill_number: 'EX-101', topic: 'business',
        stage: 'committee', stage_label: 'In committee', status_note: 'Hearing in the Agriculture Committee', next_step_at: ahead(24 * 12).slice(0, 10), polls: 1,
        summary: 'Makers of tractors and other farm machines would have to sell parts, tools and repair manuals to owners and independent repair shops at fair prices.',
        key_points: ['Parts, tools and manuals at fair prices', 'Applies to new machines sold after next July', 'Does not require sharing trade secrets'],
        case_for: [{ text: 'Farmers lose days waiting for a dealer during harvest.', source: 'https://example.org/evidence/repair-delays' }, { text: 'Independent shops keep money in rural towns.' }],
        case_against: [{ text: 'Makers say unofficial repairs can break safety and emissions systems.', source: 'https://example.org/evidence/safety-concerns' }, { text: 'Could raise prices for new machines.' }],
        supports: 154, opposes: 44, unsures: 26, voters: 224, voters_local: 75, followers: 368,
        updates: [{ stage: 'introduced', note: 'Filed by a group of members from rural districts.', created_at: ago(480) }, { stage: 'committee', note: 'Sent to the Agriculture Committee.', created_at: ago(216) }],
    }),
    bill('demo-b3', {
        title: 'Let cities set lower speed limits on side streets', official_title: 'An act relating to local speed limits', bill_number: 'EX-317', topic: 'infrastructure', level: 'local',
        stage: 'introduced', stage_label: 'Introduced', status_note: 'Waiting for its first hearing', next_step_at: ahead(24 * 18).slice(0, 10),
        summary: 'Cities and towns could set 20 mph limits on residential streets without a costly traffic study for each street.',
        key_points: ['Applies to residential streets only', 'Cities choose; nothing changes unless they act', 'Signs required at entry points'],
        case_for: [{ text: 'Pedestrians are far more likely to survive a crash at 20 mph than at 30 mph.', source: 'https://example.org/evidence/speed-survival' }],
        case_against: [{ text: 'Drivers may ignore limits without enforcement.', source: 'https://example.org/evidence/enforcement' }, { text: 'Patchwork limits could confuse visitors.' }],
        supports: 74, opposes: 57, unsures: 22, voters: 153, voters_local: 51, followers: 102,
        updates: [{ stage: 'introduced', note: 'Filed after a petition from several towns.', created_at: ago(144) }],
    }),
];

export const DEMO_REASONS = {
    'demo-b2': [
        { stance: 'support', reason: 'Kids can\u2019t learn on an empty stomach. This is the cheapest fix we have.', is_local: true, country: 'US', created_at: ago(5) },
        { stance: 'oppose', reason: 'I like the goal but want it paid for without cutting teacher pay.', is_local: true, country: 'US', created_at: ago(8) },
        { stance: 'support', reason: 'No more forms means more families actually get the meals.', is_local: false, country: 'CA', created_at: ago(12) },
        { stance: 'unsure', reason: 'What happens to local farms that sell to schools now?', is_local: true, country: 'US', created_at: ago(20) },
    ],
};
