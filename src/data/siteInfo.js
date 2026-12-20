// Site information pages: About, How it works, FAQ and the pitch.
// Plain words on purpose. The About page (src/redesign/screens/AboutScreen.jsx)
// lays these out; edit the text here.
//
// Sections use the same shape as the Field Guide and legal pages:
// { heading, text?, list?, links? }. A link is { label, page } (a page in the
// app), { label, guide } (a Field Guide article) or { label, legal } (a legal page).

export const SITE_TAGLINE = 'Share an idea for a better world. Turn it into a plan. Find the people to do it.';

export const PITCH_SHORT = 'World of Ideas is where ideas for a better world become plans, and plans become done work. Post an idea, break it into small tasks, and anyone can pick one up. Reputation comes only from work someone else confirmed, so the people and ideas that actually get things done rise to the top.';

export const PITCH_LONG = [
    {
        heading: 'The problem',
        text: 'The internet is full of good ideas and short on follow-through. A post gets likes, someone says "this should exist", and it fades. The people who could help never hear about it, and the few who try have no plan to join and no credit for what they do. Social feeds reward the loudest take, not the work.',
    },
    {
        heading: 'What we do about it',
        list: [
            'Every idea can grow a plan: a goal, a way to know it worked, milestones, and tasks small enough to do in an hour, a day or a week.',
            'Anyone can take a task, do it, and add proof. Someone else checks it. That is how work gets counted.',
            'Reputation (impact points and Trust) comes only from confirmed work. It can\u2019t be bought, and it\u2019s kept separate from votes and coins.',
            'The feed lifts ideas where people are really doing things, not only the most-voted ones.',
            'Volunteer days, roles, missions on a world map and club team spaces turn interest into people showing up.',
        ],
    },
    {
        heading: 'Who it\u2019s for',
        list: [
            'People with an idea who need help to start.',
            'People with a skill or a free afternoon who want it to count for something.',
            'Clubs, neighborhood groups and small teams who need one place to plan, talk and decide.',
            'Organizations that want to back real projects in public.',
        ],
    },
    {
        heading: 'What makes it different',
        list: [
            'Doing beats posting: confirmed work moves ideas up and builds reputation.',
            'Open by default: ideas carry a Creative Commons license and forks always credit the original.',
            'Money in the open: the Idea Fund is a public ledger, and grants are approved by a council in public.',
            'Safety built in: database-level spam limits, private age bands, adult-only in-person events in public places, and human moderators with appeals. No shadow bans.',
        ],
    },
    {
        heading: 'Where we are',
        text: 'World of Ideas is new and being built in the open. The code is on GitHub under the AGPL-3.0 license. Ideas, plans, volunteer days, roles, missions, clubs and the reputation system are working now; payments, the Idea Fund and some safety tools are switched on step by step as we get ready for launch.',
    },
];

export const ABOUT = [
    {
        heading: 'What World of Ideas is',
        text: 'A place to share ideas for making the world better, turn them into real plans, and find people to do them with. It works for any size of idea: a cleanup on your street, a tool for your school, a new way for a city to budget.',
    },
    {
        heading: 'What we believe',
        list: [
            'Small, finished things beat big, unfinished ones. A plan made of hour-long tasks gets done.',
            'Credit should follow work. You earn reputation when someone else confirms what you did.',
            'Ideas get better when they are shared. Anyone can fork an idea, and the original is always credited.',
            'Disagree with ideas, not people. We protect people, not opinions.',
            'Money should be visible. Coins have no cash value, and real money for projects is shown in a public ledger.',
        ],
    },
    {
        heading: 'Who runs it',
        text: 'World of Ideas is an independent project, built in the open on GitHub. Moderators are members who help keep the site safe; every decision they make can be appealed.',
        links: [{ label: 'Community Rules', page: 'rules' }],
    },
    {
        heading: 'Get involved',
        list: [
            'Post an idea, even a rough one. Others can help shape it.',
            'Open Needs you and take a task that fits your skills.',
            'Join a club, or start one for your neighborhood or cause.',
            'Read the Field Guide to learn how it all works and how to stay safe.',
        ],
        links: [{ label: 'Needs you', page: 'needs' }, { label: 'Field Guide', page: 'fieldguide' }],
    },
];

export const HOW_IT_WORKS = [
    {
        step: 1,
        title: 'Share an idea',
        text: 'Give it a title, a category and a few lines on what it would change. Add a cover photo if you like. Your idea starts under a CC BY 4.0 license, so others can build on it with credit, and you can change that.',
    },
    {
        step: 2,
        title: 'Make a plan',
        text: 'Write the goal and how you\u2019ll know it worked. Break it into milestones, then into tasks that take about an hour, a day or a week. Mark which tasks can be done from anywhere and which need someone in person.',
    },
    {
        step: 3,
        title: 'People join in',
        text: 'Others can watch, support, contribute, join the crew or help steward the idea. Open tasks show up in Needs you for people with the right skills or nearby. Clubs, volunteer days, roles and missions on the globe bring in more hands.',
    },
    {
        step: 4,
        title: 'Do the work and show it',
        text: 'Take a task, do it, and add proof: a link, a photo or a short note. Someone else checks it and marks it done. In-person work happens in public places and only for adults.',
    },
    {
        step: 5,
        title: 'Good work rises',
        text: 'Confirmed work earns impact points and Trust for the people who did it, and lifts the idea in the feed. Votes count too, as Influence, but they can\u2019t buy reputation. Coins are for boosting and tipping ideas and have no cash value.',
    },
];

export const SCORES = [
    { name: 'Impact points and Trust', from: 'Work that someone else confirmed: tasks, milestones, volunteer hours and reviews.', bought: false },
    { name: 'Influence', from: 'Votes on your ideas.', bought: false },
    { name: 'Spread', from: 'People you brought who then took part, and comments others found useful.', bought: false },
    { name: 'Coins', from: 'A welcome bonus, tips from others, or buying them. For boosting and tipping ideas only.', bought: true },
];

export const FAQ = [
    {
        group: 'The basics',
        items: [
            { q: 'Is World of Ideas free?', a: 'Yes. Posting ideas, making plans, joining, volunteering and clubs are all free. Optional paid plans add extras and monthly coins.' },
            { q: 'Who can join?', a: 'Anyone 13 or older. If you are 13 to 17 you need a parent\u2019s or guardian\u2019s OK, and in-person events, in-person roles and paid roles are for adults only.', links: [{ label: 'For young people', guide: 'for-young-people' }] },
            { q: 'Do I need a big idea?', a: 'No. Small, local ideas are often the ones that get done. A clean park, a repair caf\u00e9 or a guide for new neighbors are all welcome.' },
            { q: 'What kinds of ideas fit?', a: 'Anything that makes life better for people or the planet: technology, community, environment, health, education, arts, policy and more. Ideas that target or harm people, or break the law, don\u2019t.', links: [{ label: 'Community Rules', page: 'rules' }] },
        ],
    },
    {
        group: 'Ideas and plans',
        items: [
            { q: 'Who owns my idea?', a: 'You keep ownership of what you write. Each idea shows a license that says what others may do with it; new ideas start as CC BY 4.0, which lets people reuse it if they credit you. You can pick another license, including all rights reserved.', links: [{ label: 'Who owns an idea?', guide: 'who-owns-an-idea' }] },
            { q: 'What is a fork?', a: 'A new idea started from an existing one, to take it in a different direction or to another place. A fork always links back to the original and credits its author.' },
            { q: 'Should I post an invention I want to patent?', a: 'Talk to a patent professional first. Sharing an invention in public before you apply can affect your rights to a patent.' },
            { q: 'How do tasks get confirmed?', a: 'When you finish a task you add proof: a link, a photo or a short note. Someone else on the idea checks it and marks it done. You can\u2019t confirm your own work.' },
        ],
    },
    {
        group: 'Points, coins and money',
        items: [
            { q: 'What is the difference between points, Trust, Influence and coins?', a: 'Impact points and Trust come only from confirmed work. Influence comes from votes. Spread comes from bringing people who take part. Coins are site currency for boosting and tipping. Only coins can be bought, and they never turn into points or Trust.' },
            { q: 'Can I cash out coins?', a: 'No. Coins have no cash value and can\u2019t be sold or sent off the site.' },
            { q: 'Does the site handle money for projects?', a: 'Not between members. Paid roles and paid missions are agreed and paid off-site, and you should never pay to join or apply for anything. The Idea Fund is a separate, public ledger of money given for ideas, with grants approved in the open.', links: [{ label: 'Money red flags', guide: 'money-and-red-flags' }] },
        ],
    },
    {
        group: 'Safety and privacy',
        items: [
            { q: 'How do you keep people safe?', a: 'Limits on how fast anyone can post, bot checks, protected names, scam and threat checks that flag posts for a human moderator, adult-only in-person events in public places, and a report button everywhere. Moderators tell you what they did and why, and you can appeal to a different moderator.' },
            { q: 'Is my email or age public?', a: 'No. Your email and your age band are private. Your profile, public ideas, comments and scores are public.', links: [{ label: 'Privacy Policy', legal: 'privacy' }] },
            { q: 'Do you sell my data or show ads?', a: 'No. We don\u2019t sell data, show ads, or use tracking cookies.' },
            { q: 'How do I report something?', a: 'Use the report button on the idea, comment, club or profile. For copyright problems use the claim form on the IP and copyright page.', links: [{ label: 'IP and copyright', legal: 'ip' }] },
            { q: 'How do I delete my account?', a: 'Ask us, using the contact details in the Privacy Policy. Your posts leave the site right away and our backups as they cycle out.' },
        ],
    },
    {
        group: 'The project',
        items: [
            { q: 'Is the code open source?', a: 'Yes. It is on GitHub under the AGPL-3.0 license. Bug reports, ideas and pull requests are welcome.' },
            { q: 'How can I help build the site?', a: 'Post your suggestion as an idea, or open an issue or pull request on GitHub. The contributing guide explains how.' },
        ],
    },
];

export const GITHUB_URL = 'https://github.com/CamptonsWorld/world-of-ideas';

export const INFO_TABS = [
    { id: 'about', label: 'About' },
    { id: 'how', label: 'How it works' },
    { id: 'faq', label: 'FAQ' },
    { id: 'pitch', label: 'The pitch' },
];
