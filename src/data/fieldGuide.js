// The Field Guide: official, reviewed articles on how World of Ideas works,
// staying safe, and working together. Kept in the code (not the database) so
// every change is reviewed like code. Community guides live in the guides table.
//
// Each article: id, chapter, title, summary, sections [{ heading, text?, list? }],
// and a short check [{ q, options, answer }] (answer = index into options).
// Chapters 4 to 9 live in fieldGuideMore.js.

import { MORE_ARTICLES } from './fieldGuideMore.js';

export const FIELD_GUIDE_CHAPTERS = [
    { id: 1, title: 'How World of Ideas works', ready: true },
    { id: 2, title: 'Staying safe online', ready: true },
    { id: 3, title: 'Meeting in person', ready: true },
    { id: 4, title: 'Working together', ready: true },
    { id: 5, title: 'Civic action', ready: true },
    { id: 6, title: 'Money and resources', ready: true },
    { id: 7, title: 'Community rules and moderation', ready: true },
    { id: 8, title: 'For young people and parents', ready: true },
    { id: 9, title: 'Ideas, credit and licenses', ready: true },
];

const CORE_ARTICLES = [
    // ── Chapter 1 ────────────────────────────────────────────────────────────
    {
        id: 'how-it-works',
        chapter: 1,
        title: 'From spark to proof',
        summary: 'Ideas here are meant to get done. This is the path every idea can take.',
        sections: [
            {
                heading: 'The loop',
                list: [
                    'Spark: someone posts an idea.',
                    'Shape: people comment, fork it into variations, and critique it in the Red Team.',
                    'Plan: the idea gets one goal, a few milestones, and tasks small enough for a stranger to pick up.',
                    'Join: people commit at the level they can, from watching to leading.',
                    'Act: people take tasks and do them, online or in their town.',
                    'Prove: finished work is shown with a photo, link or note, and someone else confirms it.',
                    'Learn: what worked is written up so the next group can reuse it.',
                ],
            },
            {
                heading: 'Idea stages',
                text: 'Every idea shows a stage, worked out from its plan. Nobody can set it by hand, so it means the same thing everywhere.',
                list: [
                    'Spark: posted, not planned yet.',
                    'Shaped: it has a written goal.',
                    'Planned: it has at least one milestone and three tasks.',
                    'Active: someone other than the founder has finished a task.',
                    'Proven: a milestone has been confirmed with evidence.',
                    'Paused: the stewards have paused the plan.',
                ],
            },
            {
                heading: 'Why proof matters',
                text: 'Votes show that people like an idea. Proof shows that something happened. Work only counts as done when a crewmate or steward who did not do it confirms it, so the record stays honest.',
            },
        ],
        check: [
            { q: 'What moves an idea from Planned to Active?', options: ['It gets 200 votes', 'Someone other than the founder finishes a task', 'The founder says so'], answer: 1 },
            { q: 'Who can confirm that your task is done?', options: ['You', 'A crewmate or steward who is not you', 'Anyone who visits'], answer: 1 },
            { q: 'Can anyone change an idea\u2019s stage directly?', options: ['Yes, the founder can', 'No, it is worked out from the plan', 'Only admins'], answer: 1 },
        ],
    },
    {
        id: 'join-ladder',
        chapter: 1,
        title: 'One way to join anything',
        summary: 'The Join button works the same on every idea and club. Start small and step up when you are ready.',
        sections: [
            {
                heading: 'The five levels',
                list: [
                    'Watch: keep me posted. Saving an idea does this too.',
                    'Support: I back this. Your name counts toward its support.',
                    'Contribute: I\u2019ll do a task. Taking any task puts you here.',
                    'Crew: I\u2019m on the team. You ask, and a steward accepts you. Crew can confirm each other\u2019s work.',
                    'Steward: I\u2019ll help lead. Stewards edit the plan and accept crew. Only another steward can make you one.',
                ],
            },
            {
                heading: 'Stepping down is fine',
                text: 'You can move down a level or leave at any time, with no penalty. If you leave an idea, any task you were doing goes back on the board for someone else. Giving a task back early is always better than leaving it stuck.',
            },
            {
                heading: 'Clubs',
                text: 'Joining a club makes you crew of that club. Club leaders are its stewards.',
            },
        ],
        check: [
            { q: 'How do you become crew on an idea?', options: ['Click once and you are in', 'Ask, and a steward accepts you', 'Pay coins'], answer: 1 },
            { q: 'What happens to your tasks if you leave an idea?', options: ['They go back on the board', 'They are deleted', 'You keep them'], answer: 0 },
            { q: 'Is it OK to give back a task you can\u2019t finish?', options: ['Yes, and sooner is better', 'No, it hurts your score forever', 'Only if a moderator agrees'], answer: 0 },
        ],
    },
    {
        id: 'coins-and-reputation',
        chapter: 1,
        title: 'Coins, votes, points and Trust',
        summary: 'What the numbers on your profile mean, and what they don\u2019t.',
        sections: [
            {
                heading: 'Coins',
                text: 'Coins are for tipping people, backing ideas and boosting posts. Right now they are not real money and cannot be cashed out. Anyone who offers to buy or sell coins for real money, or promises a return on them, is running a scam. Report it.',
            },
            {
                heading: 'Influence',
                text: 'Influence comes from votes on what you post. It shows that people like your ideas. It does not show that you follow through.',
            },
            {
                heading: 'Impact points',
                text: 'Impact points come only from good work that someone else confirmed. They are what the "Doing good" scoreboard counts.',
                list: [
                    'A task confirmed done: 10 for about an hour, 30 for about a day, 100 for about a week.',
                    'A milestone confirmed: 50 for everyone who finished a task on it.',
                    'Checking someone else\u2019s work: 2, up to 20 a day.',
                    'From one person, confirmations after the third in a month count half, so friends can\u2019t farm points for each other.',
                    'Points can\u2019t be bought, sent or turned into coins. Moderators can take back points earned with fake proof.',
                ],
            },
            {
                heading: 'Trust',
                text: 'Trust is your impact points from the last 12 months, plus older points at half weight. It answers the question a stranger actually has: does this person follow through? Levels go Newcomer, Helper (50), Builder (300), Pillar (1,000) and Mentor (3,000). Your profile shows the evidence behind every point, and people who worked with you can vouch for your skills.',
            },
        ],
        check: [
            { q: 'Can coins be exchanged for real money?', options: ['Yes, anytime', 'No, they can\u2019t be cashed out', 'Only with a moderator'], answer: 1 },
            { q: 'What earns impact points?', options: ['Votes on your ideas', 'Work someone else confirmed', 'Buying coins'], answer: 1 },
            { q: 'What does Influence measure?', options: ['How reliable you are', 'How much people like your posts', 'How many coins you have'], answer: 1 },
        ],
    },

    // ── Chapter 2 ────────────────────────────────────────────────────────────
    {
        id: 'protect-your-identity',
        chapter: 2,
        title: 'Protecting your identity',
        summary: 'Share your ideas freely. Share your personal details carefully.',
        sections: [
            {
                heading: 'Keep these off your profile and posts',
                list: [
                    'Your home address, or photos that show it (house number, street sign, the view from your window).',
                    'Your phone number and personal email. Use direct messages here until you trust someone.',
                    'Your school, workplace and daily schedule together, which make you easy to find.',
                    'Passwords and one-time codes. No one from World of Ideas will ever ask for them.',
                ],
            },
            {
                heading: 'Locations on the map',
                text: 'When you put an idea on the map, we round its location to about 1 km, so it shows the neighborhood, not a front door. Use a public place such as a park or library as the meeting point for any task.',
            },
            {
                heading: 'Photos as proof',
                text: 'Before you post a photo as proof of work, check it for faces of people who did not agree to be shown, children, licence plates and house numbers. Crop or blur them.',
            },
        ],
        check: [
            { q: 'Which is safe to put on your public profile?', options: ['Your home address', 'Your skills and the causes you care about', 'Your daily schedule'], answer: 1 },
            { q: 'Someone messages asking for a login code "to verify you". What do you do?', options: ['Send it', 'Never share it, and report them', 'Send half of it'], answer: 1 },
            { q: 'What should you check before posting a proof photo?', options: ['That it is in focus', 'Faces, kids, plates and house numbers', 'Nothing'], answer: 1 },
        ],
    },
    {
        id: 'spot-scams',
        chapter: 2,
        title: 'Spotting scams and fake causes',
        summary: 'Most people here mean well. These warning signs help you spot the few who don\u2019t.',
        sections: [
            {
                heading: 'Warning signs',
                list: [
                    'Pressure to act right now, or a deadline that keeps moving.',
                    'Requests for money, gift cards, crypto or bank details, especially in direct messages.',
                    'Moving the conversation off the site quickly, to an app you don\u2019t use.',
                    'A cause with no plan, no named people and no proof of past work.',
                    'Promises of guaranteed returns, jobs or prizes in exchange for joining.',
                    'Links to sign-in pages that look slightly wrong.',
                ],
            },
            {
                heading: 'What real projects look like here',
                text: 'A real project has a written plan, named stewards, tasks anyone can see, and proof that others confirmed. If something only exists in your inbox, be careful.',
            },
            {
                heading: 'What to do',
                text: 'Stop replying, don\u2019t send anything, block the account, and use Report so a moderator can look. If you already sent money, contact your bank or payment app straight away.',
            },
        ],
        check: [
            { q: 'A stranger asks you to pay a "joining fee" in gift cards. This is…', options: ['Normal', 'A scam', 'Required for crew'], answer: 1 },
            { q: 'What does a real project here usually have?', options: ['A plan, named stewards and confirmed proof', 'Only a DM', 'A countdown timer'], answer: 0 },
            { q: 'First step when something feels wrong?', options: ['Stop replying and report it', 'Argue with them', 'Send a small amount to test'], answer: 0 },
        ],
    },
    {
        id: 'harassment',
        chapter: 2,
        title: 'Blocking, reporting and harassment',
        summary: 'You never owe anyone a reply. These tools are there for you.',
        sections: [
            {
                heading: 'Block',
                text: 'Blocking someone stops their direct messages and notifications reaching you. They are not told.',
            },
            {
                heading: 'Report',
                text: 'Report a post, comment or person who breaks the rules. Moderators review every report. Reports are private: the person is not told who reported them.',
            },
            {
                heading: 'If you are being targeted',
                list: [
                    'Don\u2019t engage. Replies often make it worse.',
                    'Take screenshots before you block, in case you need them later.',
                    'Tell a steward of the idea or club, or a moderator.',
                    'If you feel unsafe offline, or someone threatens you, contact local emergency services.',
                ],
            },
        ],
        check: [
            { q: 'Is the person told when you block them?', options: ['Yes', 'No'], answer: 1 },
            { q: 'What should you do before blocking a harasser?', options: ['Reply one last time', 'Take screenshots', 'Nothing'], answer: 1 },
            { q: 'Someone threatens to hurt you. Who do you contact first?', options: ['Local emergency services', 'The person', 'Nobody'], answer: 0 },
        ],
    },

    // ── Chapter 3 ────────────────────────────────────────────────────────────
    {
        id: 'before-you-meet',
        chapter: 3,
        title: 'Before you meet',
        summary: 'In-person tasks are where ideas become real. A little planning keeps everyone safe.',
        sections: [
            {
                heading: 'Pick the place well',
                list: [
                    'Meet in a public place with other people around, such as a park, library or community center.',
                    'Never meet at someone\u2019s home, or invite strangers to yours, for a first meeting.',
                    'Check the place in daylight first if you can, and know how you will get home.',
                ],
            },
            {
                heading: 'Bring a buddy, tell a friend',
                list: [
                    'Go with someone you know when you can.',
                    'Tell a friend or family member where you are going, who you are meeting, and when you expect to be back.',
                    'Keep your phone charged, and share your location with someone you trust.',
                ],
            },
            {
                heading: 'Check the task and the people',
                list: [
                    'Look at the idea\u2019s plan and stewards. Real projects have public plans and named people.',
                    'If plans change at the last minute to somewhere private, or someone asks you to come alone, don\u2019t go.',
                    'In-person tasks on World of Ideas are for adults (18+).',
                ],
            },
        ],
        check: [
            { q: 'Best place for a first meetup?', options: ['Someone\u2019s home', 'A busy public place', 'An empty lot at night'], answer: 1 },
            { q: 'Who should know where you are going?', options: ['Nobody', 'A friend or family member', 'Only the organizer'], answer: 1 },
            { q: 'The meeting suddenly moves somewhere private and you are asked to come alone. You…', options: ['Go anyway', 'Don\u2019t go', 'Go but stay quiet'], answer: 1 },
        ],
    },
    {
        id: 'on-the-day',
        chapter: 3,
        title: 'On the day',
        summary: 'Look after yourself and each other while you work.',
        sections: [
            {
                heading: 'Safety on site',
                list: [
                    'Wear the right gear: gloves for cleanups, closed shoes, sun protection and water.',
                    'Don\u2019t lift, climb or use tools beyond what you are comfortable with. Say no without explaining.',
                    'Leave sharp objects, hazardous waste and anything that looks dangerous for the professionals. Note where it is.',
                    'Know where the nearest first-aid kit and exit are.',
                ],
            },
            {
                heading: 'Respect people and places',
                list: [
                    'Ask before taking photos of people, and never post photos of children without a parent\u2019s permission.',
                    'Follow the rules of the place, and the permits the stewards arranged.',
                    'Leave it better than you found it.',
                ],
            },
            {
                heading: 'Leave any time',
                text: 'You can leave any situation that feels wrong, for any reason, without saying why. Your safety matters more than any task.',
            },
        ],
        check: [
            { q: 'You find needles during a cleanup. You…', options: ['Pick them up carefully', 'Leave them and tell the organizer where they are', 'Ignore them'], answer: 1 },
            { q: 'Can you photograph children at the event and post them?', options: ['Yes', 'Only with a parent\u2019s permission', 'Yes if blurry'], answer: 1 },
            { q: 'Do you need a reason to leave?', options: ['Yes', 'No, never'], answer: 1 },
        ],
    },
    {
        id: 'after-and-proof',
        chapter: 3,
        title: 'After: proof and follow-up',
        summary: 'Close the loop so the work counts and the next event is easier.',
        sections: [
            {
                heading: 'Send your proof',
                text: 'On the task, choose Send proof. A photo link, a short note with numbers ("34 people, 60 bags") or meeting minutes all work. A crewmate or steward who is not you will confirm it.',
            },
            {
                heading: 'Check in',
                text: 'Let the person you told know you are home. If anything went wrong, tell the stewards, and report anyone who made people feel unsafe.',
            },
            {
                heading: 'Write down what you learned',
                text: 'Add a note to the idea\u2019s wiki: what worked, what didn\u2019t, what you\u2019d change. That is how one good day becomes a template others can reuse.',
            },
        ],
        check: [
            { q: 'Good proof for a cleanup task is…', options: ['"Done"', 'A photo link and a note with numbers', 'Nothing'], answer: 1 },
            { q: 'Who confirms your proof?', options: ['You', 'Someone on the crew who is not you'], answer: 1 },
            { q: 'Where do lessons learned go?', options: ['The idea\u2019s wiki', 'Nowhere'], answer: 0 },
        ],
    },
    {
        id: 'run-a-mission',
        chapter: 3,
        title: 'Running a local mission',
        summary: 'A beach cleanup, a tree planting, a food drive: how to post one, run it safely, and get it backed.',
        sections: [
            {
                heading: 'Post it in two steps',
                list: [
                    'Open Missions, pick a ready-made mission (beach cleanup, tree planting, food drive and more), and say where and until when. Everything else is filled in, and you can change it.',
                    'Or zoom the globe in on your town and tap the spot. Pins are rounded to about 1 km, and missions never show an address.',
                    'Saw a good mission somewhere else? Open it and choose Run this in your area to copy it with your own place and dates.',
                ],
            },
            {
                heading: 'Pick a safe, public spot',
                list: [
                    'Meet at a beach access, park entrance, library or community center. Never a home.',
                    'Check whether the place needs permission: parks, schools and private land usually do. Food banks, shelters and blood services want you to sign up with them too.',
                    'In-person missions are for adults, and posting one needs Helper Trust. Remote missions are open to everyone 13 and up.',
                ],
            },
            {
                heading: 'On the day',
                list: [
                    'Say what to bring, and bring a first-aid kit and water.',
                    'Nobody wades into water, climbs, or handles needles, glass or chemicals. Note where they are and tell the city or the site\u2019s staff.',
                    'Ask before photographing people, and never post photos of children without a parent\u2019s permission.',
                ],
            },
            {
                heading: 'Confirm the work',
                text: 'People send proof on the mission: a photo link, a count, a short note. You confirm it, and only then do the points or coins go out. Ask for more if something\u2019s missing; turn it down if it isn\u2019t real. Confirmed missions stay on the globe as a check mark, so the next person can see what\u2019s been done there.',
            },
            {
                heading: 'Get it sponsored',
                text: 'Tick "Ask local businesses to sponsor the gear" when you post, or choose Ask for sponsors on the mission later. Local shops and funds offer gloves, bags, snacks or a small grant. They hand it to you directly, never through the site, and it only counts on the public sponsor wall once you confirm it arrived. Nobody genuine asks you for a fee to receive a sponsorship.',
            },
        ],
        check: [
            { q: 'Where should a cleanup meet?', options: ['Someone\u2019s driveway', 'A public beach access or park entrance', 'Wherever, it\u2019s private'], answer: 1 },
            { q: 'Someone finds broken glass in the creek. They…', options: ['Wade in and get it', 'Leave it and note where it is', 'Ignore it'], answer: 1 },
            { q: 'A "sponsor" asks you to pay a processing fee first. You…', options: ['Pay it', 'Don\u2019t pay, and report it'], answer: 1 },
        ],
    },
];

export const FIELD_GUIDE_ARTICLES = [...CORE_ARTICLES, ...MORE_ARTICLES];

export const getFieldGuideArticle = (id) => FIELD_GUIDE_ARTICLES.find((a) => a.id === id) || null;
