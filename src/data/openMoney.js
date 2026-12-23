// Money and supplies a group can ask for now, who in the group emails whom, and the
// emails to copy. Shown in every project guide (src/causes/ProjectGuide.jsx).
// Nothing here is paid through World of Ideas: every link goes to the funder.
//
// Checked on the CHECKED date, on the funder’s page (Awesome Foundation chapters and AARP’s
// 2026 closing day come from a grants guide).
// opens / closes are the funder's dates (YYYY-MM-DD). Closed ones hide themselves.
// Before adding one: open the funder's page, not a list of grants.

export const CHECKED = '2026-12-22';

export const OPEN_MONEY = [
    {
        id: 'walmart', name: 'Walmart Spark Good Local Grants', amount: '$250 to $5,000', closes: '2026-12-31', projects: ['homes', 'earth', 'garden', 'store'],
        who: 'A charity, a school, a city, or a church whose project helps everyone.',
        note: 'Your host needs a verified Spark Good account first, so this round suits one that already has it. One copy of the rules said November 30, so check the date when you sign in.',
        url: 'https://walmart.org/how-we-give/local-community-grants',
    },
    {
        id: 'awesome', name: 'Awesome Foundation', amount: '$1,000', projects: ['homes', 'earth', 'garden', 'store'],
        who: 'Anyone. Most chapters don’t ask for a charity.',
        note: 'Chapters are local, and some are asleep. Look for one near you that gave a grant in the last six months. Phoenix’s is inactive.',
        url: 'https://www.awesomefoundation.org/en/chapters',
    },
    {
        id: 'pollination', name: 'The Pollination Project', amount: 'A small seed grant', opens: '2027-01-01', projects: ['homes', 'earth', 'garden', 'store'],
        who: 'One person or a group, registered or not. Volunteers only, with a project budget under $10,000.',
        note: 'You need someone who’ll vouch for you. Answers take 6 to 12 weeks.',
        url: 'https://thepollinationproject.org/apply/',
    },
    {
        id: 'gromoregood', name: 'GroMoreGood Grassroots Grant', amount: '$750', opens: '2027-01-06', closes: '2027-02-05', projects: ['garden'],
        who: 'A tax-exempt group, school or church whose garden serves at least 15 young people.',
        note: '120 gardens get one. You’ll need photos of the spot.',
        url: 'https://kidsgardening.org/grants/grant-opportunities/gromoregood-grassroots-grant/',
    },
    {
        id: 'fedco', name: 'Fedco Seeds donations', amount: 'Free seeds', opens: '2027-01-01', closes: '2027-05-15', projects: ['garden'],
        who: 'Anyone can ask. Small community groups come first.',
        note: 'Maine and the Northeast get priority. If you’re far away, ask a local seed library too.',
        url: 'https://fedcoseeds.com/donations.htm',
    },
    {
        id: 'oneaz', name: 'OneAZ Community Impact Grant', amount: '$5,000', opens: '2027-02-01', closes: '2027-02-12', where: 'Arizona', projects: ['homes', 'earth', 'garden', 'store'],
        who: 'An Arizona charity at least two years old with a yearly budget of $250,000 to $5 million.',
        note: 'Closes at 4 PM. Your host needs its Form 990 and audited or reviewed financials. Religious programs don’t qualify.',
        url: 'https://www.oneazcu.com/community/apply/',
    },
    {
        id: 'aps', name: 'APS Community Impact Grants', amount: 'Amount not listed', opens: '2027-02-01', closes: '2027-10-01', where: 'Arizona', projects: ['homes', 'earth', 'garden', 'store'],
        who: 'A charity at least three years old in the area APS serves.',
        note: 'One request a year, so agree with your host what to ask for.',
        url: 'https://www.aps.com/en/About/Community/In-the-Community/Community-Impact-Grants',
    },
];

// Real programs with no date yet. Words, not dates, so nobody plans around a guess.
export const WATCH_FOR = [
    { name: 'AARP Community Challenge', text: '2027 dates aren’t out. The 2026 round closed on March 4.', url: 'https://www.aarp.org/communitychallenge', projects: ['homes', 'earth', 'garden', 'store'] },
    { name: 'Sprouts Foundation', text: 'Up to $5,000 for charities and schools near a Sprouts store. Opens in spring 2027.', url: 'https://www.sprouts.com/about/sprouts-foundation/grants/', projects: ['garden', 'store'] },
    { name: 'Phoenix Food Systems Grant', text: 'Up to $20,000, inside Phoenix. The 2027 round closed on August 31, 2026.', url: 'https://www.phoenix.gov/administration/departments/oep/oep-programs/food/food-systems.html', projects: ['garden', 'store'] },
];

/** 'open', 'soon' or 'closed' on a day written YYYY-MM-DD. The closing day itself is open. */
export const moneyStatus = (m, today) => (m.closes && today > m.closes ? 'closed' : m.opens && today < m.opens ? 'soon' : 'open');
const ORDER = { open: 0, soon: 1 };
/** What a project can ask for: open first (soonest to close on top), then what opens next. */
export const moneyFor = (project, today) => OPEN_MONEY
    .filter((m) => m.projects.includes(project))
    .map((m) => ({ ...m, status: moneyStatus(m, today) }))
    .filter((m) => m.status !== 'closed')
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]
        || (a.status === 'open' ? (a.closes || '9999').localeCompare(b.closes || '9999') : a.opens.localeCompare(b.opens)));

// --- Five people, five jobs -----------------------------------------------------------------
const PLACE = {
    homes: 'Churches, the city’s land office and owners of empty lots',
    earth: 'Community land trusts, churches and the city’s land office',
    garden: 'The owner of the lot, plus one school, one church and one clinic',
    store: 'Churches, libraries and owners of empty shops',
};
const SUPPLIES = {
    homes: 'Lumber yards, roofers, electricians and mattress shops',
    earth: 'Farms for straw, brick yards for clay, window shops and lumber yards',
    garden: 'Garden centers, tree crews and hardware stores',
    store: 'Bakeries, grocers, farms and your food bank',
};
export const jobsFor = (project) => [
    { title: 'Host finder', text: 'Writes to five churches or charities. One of them holds the money and the insurance.', email: 'host' },
    { title: 'Place finder', text: `Writes to: ${PLACE[project]}.`, email: 'place' },
    { title: 'Supplies asker', text: `Writes to: ${SUPPLIES[project]}. Asks for things, not cash.`, email: 'supplies' },
    { title: 'Money writer', text: 'Picks one grant, writes the one-page budget and sends it with the host.', email: 'funder' },
    { title: 'People rallier', text: 'Asks ten people by name, then sets the first day.', email: 'neighbor' },
];

const THING = {
    homes: { what: 'a small village of micro homes', first: 'one model home', ask: 'framing lumber, one door and one window', day: 'build beds and planters' },
    earth: { what: 'a small home with walls of clay and straw, free for the person who lives there', first: 'one practice wall', ask: 'straw bales, clay or one good window', day: 'build a practice wall' },
    garden: { what: 'a free food garden', first: 'six raised beds', ask: 'boards and soil for two raised beds', day: 'build the first two beds' },
    store: { what: 'a free grocery store', first: 'one free table a week', ask: 'whatever you can’t sell on one set day a week', day: 'run our first free table' },
};
const mail = (id, label, subject, body) => ({ id, label, subject, body });
export const emailsFor = (project) => {
    const t = THING[project];
    return [
        mail('host', 'To a church or charity', 'Could we meet about [street or lot]?',
            `Hi [name],\n\nI live near [place]. Five of us want to start ${t.what}, beginning with ${t.first}.\n\nWe have the people. We need a charity or church that can hold the money and the insurance. We'd do the work and send you every receipt.\n\nCould we talk for 20 minutes this week? I'm free [day] or [day].\n\n[your name]\n[phone]`),
        mail('place', 'To whoever owns the place', 'Your space at [address]',
            `Hi [name],\n\nIs anyone using [address]? We're neighbors, and we'd like to use it for ${t.what}.\n\nWe'd start with ${t.first}, keep it clean, and put the dates and who's responsible in writing. If you need it back, we'll agree now how that works.\n\nCan I meet you there for ten minutes on [day]?\n\n[your name]\n[phone]`),
        mail('supplies', 'To a shop or supplier', 'A small ask for [neighborhood]',
            `Hi [name],\n\nWe're starting ${t.what} at [place] with [host]. Could you give us ${t.ask}?\n\nWe'll pick it up, and we'll send you a photo of what it turned into. If you'd like, your name goes on it.\n\nIs [day] a good time to come by?\n\n[your name]\n[phone]`),
        mail('funder', 'To a grant program', 'Quick question before we apply',
            `Hello,\n\nWe're [group], working with [host] in [town]. We'd like to apply for [grant] to pay for ${t.first}.\n\nThe whole cost is $[amount]. We'd ask you for $[amount], and we already have [what you have].\n\nDoes that fit what you fund this round? Is there anything you'd want to see in it?\n\n[your name]\n[phone]`),
        mail('neighbor', 'To a neighbor', 'Saturday the [date]?',
            `Hey [name],\n\nWe're going to ${t.day} on Saturday the [date] at 9, at [place]. I thought of you because [why them].\n\nIt's 90 minutes, and there's coffee. Are you in?\n\n[your name]`),
        mail('again', 'Five days later, once', 'Re: your first email',
            `Hi [name],\n\nI know it's a busy week. Would a five-minute call be easier? If it's not for you, no problem. Is there someone else I should ask?\n\n[your name]\n[phone]`),
    ];
};
export const EMAIL_RULES = [
    'Send them one at a time, from your own address, to one person by name.',
    'Change at least two lines so it sounds like you. Say something true about them.',
    'Write once and follow up once. If they say no, thank them and stop.',
    'Never say a host, a grant or a place is yours before it is in writing.',
];

// The two weeks, in the club. Each step says which club tab it happens in.
export const SPRINT = [
    { when: 'Day 1', tab: 'Chat', text: 'Five people each take one job. Paste the job list so everyone sees who has what.' },
    { when: 'Days 2 and 3', tab: 'Forum', text: 'Everyone sends five emails. Start one topic called “Who we asked” and add a line for each one.' },
    { when: 'Day 7', tab: 'Votes', text: 'Follow up once. Pick your host and your place from the ones who said yes.' },
    { when: 'Days 8 to 10', tab: 'Files & links', text: 'Put the budget, the host’s letter and three photos in one place.' },
    { when: 'Day 12', tab: 'Forum', text: 'Two people who didn’t write the application read it and fix it.' },
    { when: 'Day 14', tab: 'Calendar', text: 'The host sends it. Set your first work day and invite ten people.' },
];
export const jobList = (project) => `Who takes what?\n\n${jobsFor(project).map((j, i) => `${i + 1}. ${j.title}: [name]`).join('\n')}\n\nEveryone sends five emails by [day]. Put each one in the “Who we asked” topic: who, when, and what they said.`;
