// Field Guide chapters 4 to 9: working together (and building with TribeCode), civic action, money,
// community rules, young people and parents, and ideas, credit and licenses.
// Same shape as fieldGuide.js. Sections may also carry `links` [{ label, url }].
// Articles with `review: true` touch on law: they show a "general information,
// not legal advice" note and must be checked by a qualified person before launch.

export const MORE_ARTICLES = [
    // ── Chapter 4: Working together ──────────────────────────────────────────
    {
        id: 'team-agreements',
        chapter: 4,
        title: 'Team agreements',
        summary: 'Ten minutes of agreeing how you work saves weeks of arguing later.',
        sections: [
            {
                heading: 'Write it down in the first week',
                list: [
                    'How you make decisions, and who makes which ones.',
                    'Who confirms finished work (anyone on the crew except the person who did it).',
                    'How you handle money, coins and borrowed things.',
                    'How someone raises a problem, and who they go to.',
                    'How someone leaves: hand back tasks, write down what is half done.',
                ],
            },
            {
                heading: 'Making decisions',
                list: [
                    'For most choices, ask "can everyone live with this?" rather than "does everyone love it?".',
                    'Give each decision an owner and a deadline, so nothing waits forever.',
                    'Write decisions in the idea\u2019s plan or wiki, so new people can see why things are the way they are.',
                ],
            },
            {
                heading: 'Keep it where people can find it',
                text: 'Paste the agreement into the idea\u2019s wiki and link it from the plan. Revisit it when the crew changes or something goes wrong.',
            },
        ],
        check: [
            { q: 'When should a crew agree how it makes decisions?', options: ['After the first argument', 'In the first week', 'Never, just vibe'], answer: 1 },
            { q: 'A good test for most decisions is…', options: ['Does everyone love it?', 'Can everyone live with it?', 'Did the loudest person agree?'], answer: 1 },
            { q: 'Where should decisions be written down?', options: ['In a private chat', 'In the idea\u2019s plan or wiki'], answer: 1 },
        ],
    },
    {
        id: 'ask-people-to-help',
        chapter: 4,
        title: 'How to ask people to help',
        summary: 'Most people say yes to a small, clear ask from someone they know. Here is how to make one.',
        sections: [
            {
                heading: 'Make it small and give it a date',
                list: [
                    'Ask for one job, not "help". "Bring ten trash bags" beats "get involved".',
                    'Keep a first ask to two hours or less, and say when it ends as well as when it starts.',
                    'Pick the day before you ask. "Saturday at 9, Encanto Park" is easy to answer. "Sometime soon" is not.',
                    'Say what is already taken care of: gloves, tools, water, a place to park.',
                ],
            },
            {
                heading: 'Ask a person, not a crowd',
                list: [
                    'Write down five names before you post anything. Message or call each one yourself.',
                    'Start with why you thought of them: "You\u2019re good with kids" or "You walk that path every day".',
                    'Ask a question they can say yes or no to, then wait for the answer.',
                    'End every ask the same way: "Bring one friend." Two people who know each other are far more likely to show up.',
                ],
            },
            {
                heading: 'A message you can copy',
                text: '"Hi Maria, we\u2019re cleaning up the canal path on Saturday from 9 to 11. Could you bring a rake and one friend? Gloves and coffee are covered. Can I count you in?"',
            },
            {
                heading: 'After they say yes',
                list: [
                    'Send a short reminder the day before, with the place and what to bring.',
                    'Greet people by name and hand them something to do in the first five minutes.',
                    'Finish on time, show what you did together, and say thank you to each person.',
                    'Ask for the next small thing before they leave, with a date.',
                ],
            },
            {
                heading: 'Keep it open to everyone',
                text: 'People of every party use the same sidewalk. Talk about the place and the job, and leave candidates and parties out of it. If someone wants to argue, thank them and hand them a rake.',
                list: ['Take a no kindly, and ask again another time.', 'Never pressure anyone, and never promise something you can\u2019t give.'],
            },
        ],
        check: [
            { q: 'Which ask is easiest to say yes to?', options: ['"Get involved in our community!"', '"Can you bring a rake on Saturday from 9 to 11?"', '"Let me know if you\u2019re ever free"'], answer: 1 },
            { q: 'How should every ask end?', options: ['"Bring one friend."', '"No pressure, whatever."', '"Share this with everyone you know."'], answer: 0 },
            { q: 'Someone at your cleanup starts arguing about a candidate. You\u2026', options: ['Join in', 'Bring it back to the job', 'Ask them to leave at once'], answer: 1 },
        ],
    },
    {
        id: 'feedback-and-conflict',
        chapter: 4,
        title: 'Feedback and conflict',
        summary: 'Disagreement is how ideas get better. Here is how to keep it useful.',
        sections: [
            {
                heading: 'Giving feedback',
                list: [
                    'Talk about the work, not the person: "the budget misses transport", not "you\u2019re careless".',
                    'Be specific and suggest a next step.',
                    'Give hard feedback privately first. Praise in public.',
                ],
            },
            {
                heading: 'When it gets tense',
                list: [
                    'Talk to the person directly before talking about them.',
                    'Assume good faith once. If it keeps happening, ask a steward to help.',
                    'Take a break before replying to a message that made you angry.',
                    'Abuse, threats or harassment are not a disagreement: report them and stop replying.',
                ],
            },
            {
                heading: 'Leaving well',
                text: 'If you need to step back, release the tasks you claimed and leave a short note on what is done and what is left. Nobody should have to guess.',
            },
        ],
        check: [
            { q: 'Which is better feedback?', options: ['"This is bad."', '"The timeline misses permits; can we add two weeks?"'], answer: 1 },
            { q: 'Someone keeps insulting you in comments. You…', options: ['Insult back', 'Report it and stop replying', 'Leave the site'], answer: 1 },
            { q: 'Before leaving a crew you should…', options: ['Disappear', 'Release your tasks and say what is left'], answer: 1 },
        ],
    },
    {
        id: 'avoiding-burnout',
        chapter: 4,
        title: 'Avoiding burnout',
        summary: 'Changing the world is a long game. Pace yourself and each other.',
        sections: [
            {
                heading: 'Take on less than you think',
                list: [
                    'Claim tasks you can finish this week. Small finished tasks beat big stalled ones.',
                    'Releasing a task you can\u2019t finish is normal and helpful, not a failure.',
                    'Plans can be paused. Pausing is better than quietly abandoning.',
                ],
            },
            {
                heading: 'Watch for the signs',
                list: [
                    'Dreading messages from the crew.',
                    'Doing everything yourself because "it\u2019s faster".',
                    'Feeling guilty about rest.',
                ],
            },
            {
                heading: 'Look after each other',
                text: 'Rotate the jobs nobody wants, celebrate finished work, and check in on the people who always say yes. If someone seems to be struggling with more than the project, point them to people who can help.',
            },
        ],
        check: [
            { q: 'Which task should you claim?', options: ['The biggest one', 'One you can finish this week'], answer: 1 },
            { q: 'Releasing a task you can\u2019t finish is…', options: ['A failure', 'Normal and helpful'], answer: 1 },
            { q: 'A plan is going nowhere for months. Better to…', options: ['Pause it openly', 'Quietly abandon it'], answer: 0 },
        ],
    },

    {
        id: 'build-with-tribecode',
        chapter: 4,
        title: 'Build it with TribeCode',
        summary: 'Turn an idea into a real app, game or website with your crew and your AI helpers.',
        sections: [
            {
                heading: 'What it is',
                text: 'TribeCode is World of Ideas\u2019 sister project: a free, open-source place where a few people and their AI helpers build software together. A tribe has one chat, a task board, files, a live preview of what you are building, and a rule that nothing risky happens until a person taps yes.',
            },
            {
                heading: 'Start one in one tap',
                list: [
                    'Open the idea and tap "Build it with TribeCode" (or "Make its website with TribeCode"). In a club, it is the Build space card on Home.',
                    'Check the name, tap Start building, and your tribe opens in a new tab with you as its host. Nothing to install, no new account.',
                    'The idea now shows a Build space link, so anyone who wants to help can find it.',
                    'Already have a tribe? Use "Add your tribe\u2019s link" instead.',
                ],
            },
            {
                heading: 'Who decides',
                list: [
                    'The idea\u2019s owner, stewards and crew (or a club\u2019s leads) choose its build space.',
                    'Anyone else can still start a tribe for an idea. It is suggested to the people who run the idea, who can make it official.',
                    'Building with TribeCode is for members 18 and over for now.',
                ],
            },
            {
                heading: 'Inside the tribe',
                list: [
                    'Send the tribe\u2019s link to your crew. Friends join with a name; no sign-up.',
                    'Bring your own AI (Claude, ChatGPT, Codex, Gemini and others) with one line, or use Flint, the built-in helper.',
                    'Ask for changes in plain words. Each change becomes a card the tribe approves before it lands.',
                    'Post progress back on the idea\u2019s plan as proof, so the people following it see it moving.',
                ],
                links: [
                    { label: 'TribeCode', url: 'https://tribecode.org' },
                    { label: 'TribeCode on GitHub (MIT license)', url: 'https://github.com/CamptonsWorld/TribeCode' },
                ],
            },
            {
                heading: 'Keep credit with the idea',
                text: 'An idea\u2019s license still applies to what you build from it. Mention the idea and its author in the tribe\u2019s README, and link back to the idea page.',
            },
        ],
        check: [
            { q: 'Where do a tribe\u2019s chat, files and code live?', options: ['On World of Ideas', 'In TribeCode'], answer: 1 },
            { q: 'Who chooses an idea\u2019s official build space?', options: ['Whoever is fastest', 'The idea\u2019s owner, stewards and crew'], answer: 1 },
            { q: 'Do friends need an account to join a tribe?', options: ['No, they join with its link and a name', 'Yes, a GitHub account'], answer: 0 },
        ],
    },

    // ── Chapter 5: Civic action ──────────────────────────────────────────────
    {
        id: 'how-decisions-get-made',
        chapter: 5,
        title: 'How decisions really get made',
        summary: 'Most change happens early, in small rooms, before the big vote.',
        sections: [
            {
                heading: 'Local first',
                list: [
                    'City councils, school boards and county boards decide a lot: streets, parks, zoning, budgets, schools.',
                    'They publish agendas a few days before each meeting. Read them; that is where you find out what is coming.',
                    'Committees and staff do most of the work. A short meeting with the staff member writing a report can matter more than a big crowd at the final vote.',
                ],
            },
            {
                heading: 'How a bill moves',
                list: [
                    'A bill is introduced, goes to a committee, may be amended, and is voted on. In most places it then needs a second chamber and a signature.',
                    'The committee stage is where most bills stall or change. Show up there.',
                    'Track the bill\u2019s number and status, and write down what changed at each step. Win or lose, that record is the campaign\u2019s proof.',
                ],
                links: [
                    { label: 'Open States: find US state bills and legislators', url: 'https://openstates.org/' },
                    { label: 'USA.gov: find your elected officials', url: 'https://www.usa.gov/elected-officials' },
                ],
            },
        ],
        check: [
            { q: 'Where do you find what a council will discuss?', options: ['The published agenda', 'Social media rumors'], answer: 0 },
            { q: 'Where do most bills stall or change?', options: ['In committee', 'On the day of the final vote'], answer: 0 },
            { q: 'When is the best time to get involved?', options: ['Early, before the final vote', 'After it passes'], answer: 0 },
        ],
    },
    {
        id: 'contacting-officials',
        chapter: 5,
        title: 'Writing to and calling officials',
        summary: 'Short, local and personal messages are the ones that get read.',
        sections: [
            {
                heading: 'What works',
                list: [
                    'Contact the people who represent where you live, and say so: offices count constituents.',
                    'Make one clear ask: "Vote yes on bill 1234" or "Fund the crosswalk on Elm Street".',
                    'Add one sentence about why it matters to you. Personal beats copied.',
                    'Be polite and brief, and follow up if you get no answer.',
                ],
            },
            {
                heading: 'Public comment',
                list: [
                    'Most public meetings let anyone speak for a few minutes. Check how to sign up, and bring written notes.',
                    'Written comments sent before the meeting usually go into the public record too.',
                ],
            },
            {
                heading: 'Stay nonpartisan here',
                text: 'Campaigns on World of Ideas are about issues and policies, not candidates or parties. Don\u2019t use the site to endorse or raise money for candidates. Never threaten or harass officials or their staff; it gets accounts banned and hurts the cause.',
            },
        ],
        check: [
            { q: 'Which message is likely to be read?', options: ['A long copy-paste essay', 'A short message with one ask and why it matters to you'], answer: 1 },
            { q: 'Who should you contact?', options: ['Officials who represent where you live', 'Every official in the country'], answer: 0 },
            { q: 'Can you raise money for a candidate on World of Ideas?', options: ['Yes', 'No, campaigns here are about issues'], answer: 1 },
        ],
    },
    {
        id: 'protest-rights',
        chapter: 5,
        title: 'Your rights at a protest',
        summary: 'Peaceful protest is protected in many countries, but the rules differ. Know them before you go.',
        review: true,
        sections: [
            {
                heading: 'Before you go',
                list: [
                    'Look up the rules where you are: some places need permits for marches or set routes and times.',
                    'Go with a buddy, agree a meeting point, and charge your phone.',
                    'Write an emergency contact (or a legal aid number) on paper or your arm, in case you lose your phone.',
                    'Under 18? Go with an adult you trust.',
                ],
            },
            {
                heading: 'On the day',
                list: [
                    'Stay peaceful, and follow lawful directions from police and marshals.',
                    'If police stop you, stay calm, keep your hands visible and don\u2019t resist. Ask whether you are free to go.',
                    'In many countries you can stay silent and ask for a lawyer if you are arrested. Rules on ID and searches differ by country.',
                    'Ask before photographing people, and avoid showing faces of protesters online.',
                ],
            },
            {
                heading: 'Know your rights where you live',
                text: 'These groups publish plain-language guides. Look for a similar one in your own country.',
                links: [
                    { label: 'ACLU: protesters\u2019 rights (United States)', url: 'https://www.aclu.org/know-your-rights/protesters-rights' },
                    { label: 'Liberty: your right to protest (England and Wales)', url: 'https://www.libertyhumanrights.org.uk/advice_information/right-to-protest/' },
                ],
            },
        ],
        check: [
            { q: 'Before a march you should…', options: ['Check local rules on permits and routes', 'Assume anything goes'], answer: 0 },
            { q: 'If police stop you…', options: ['Stay calm and don\u2019t resist', 'Run'], answer: 0 },
            { q: 'Posting clear photos of other protesters\u2019 faces is…', options: ['Always fine', 'Best avoided without their OK'], answer: 1 },
        ],
    },

    // ── Chapter 6: Money and resources ───────────────────────────────────────
    {
        id: 'pledging-safely',
        chapter: 6,
        title: 'Pledging goods and help',
        summary: 'Tools, space and materials move ideas forward. Hand them over safely.',
        sections: [
            {
                heading: 'Pledge on the idea',
                text: 'Use the idea\u2019s Contribute tab to pledge resources, so the crew can see what is promised and what has arrived.',
            },
            {
                heading: 'Handing things over',
                list: [
                    'Meet in a public place, or deliver to an organization\u2019s address, not someone\u2019s home.',
                    'Agree in writing (a message is fine) whether it is a gift or a loan, and when a loan comes back.',
                    'Only lend what you could afford to lose.',
                    'Take a photo when you hand it over. It is your record and the crew\u2019s proof.',
                ],
            },
        ],
        check: [
            { q: 'Where should you hand over a pledged tool?', options: ['A public place or an organization\u2019s address', 'A stranger\u2019s home'], answer: 0 },
            { q: 'Lending something? Agree…', options: ['Nothing, it will work out', 'Whether it\u2019s a loan and when it comes back'], answer: 1 },
            { q: 'Lend only what you…', options: ['Could afford to lose', 'Need back tomorrow'], answer: 0 },
        ],
    },
    {
        id: 'money-and-red-flags',
        chapter: 6,
        title: 'Coins, budgets and real money',
        summary: 'Why there is no real-money fundraising here yet, and how to spot people who want yours.',
        sections: [
            {
                heading: 'Coins are site currency',
                list: [
                    'Coins boost and tip ideas. You can buy them, but they have no cash value and can\u2019t be cashed out or sent outside the site.',
                    'Impact points and Trust can\u2019t be bought at all. They only come from work someone else confirmed.',
                    'A team\u2019s coin budget is visible to the whole crew.',
                ],
            },
            {
                heading: 'Why no real-money fundraising yet',
                text: 'Collecting money for causes needs a legal entity, payment checks and fraud protection that aren\u2019t in place yet. Until they are, World of Ideas never asks you to send money to a person or a cause. If a project needs money, look for a registered charity or a grant.',
            },
            {
                heading: 'Red flags',
                list: [
                    'Urgency: "send it today or the project dies".',
                    'Gift cards, crypto, wire transfers, or money to a personal account.',
                    'Being asked to pay to join, apply or get "training".',
                    'Moving the conversation to WhatsApp, Telegram or text before you have met.',
                ],
            },
        ],
        check: [
            { q: 'Can coins be cashed out?', options: ['Yes', 'No'], answer: 1 },
            { q: 'Someone asks you to pay a fee to join their crew. That is…', options: ['Normal', 'A red flag: report it'], answer: 1 },
            { q: 'Can you buy Trust?', options: ['Yes, with coins', 'No, only confirmed work counts'], answer: 1 },
        ],
    },

    // ── Chapter 7: Community rules and moderation ─────────────────────────────
    {
        id: 'what-gets-removed',
        chapter: 7,
        title: 'What gets removed, and what doesn\u2019t',
        summary: 'Blunt disagreement is welcome. Hurting people is not.',
        sections: [
            {
                heading: 'Not allowed',
                list: [
                    'Threats, harassment, hate, and posting someone\u2019s private details (doxxing).',
                    'Scams, spam, fake fundraisers, and pretending to be someone else.',
                    'Any sexual content involving minors.',
                    'Lies about how, when or where to vote, and raising money for candidates or parties.',
                    'Copying other people\u2019s work without permission.',
                ],
            },
            {
                heading: 'Allowed',
                text: 'Criticizing an idea, a plan or a public official, even bluntly. Arguing about politics and policy. Saying an idea won\u2019t work and why. Opinions are not removed for being unpopular.',
            },
            {
                heading: 'How posts are checked',
                text: 'Automatic checks look for a small set of clear-cut patterns, like threats or requests for gift cards. They can flag a post for a moderator, or hide a comment, chat or message until a moderator decides. Machines never remove posts for good or give strikes; people do.',
            },
        ],
        check: [
            { q: 'Can you say an idea is unrealistic?', options: ['Yes, criticism is welcome', 'No'], answer: 0 },
            { q: 'Posting someone\u2019s home address is…', options: ['Fine if they are rude', 'Doxxing, and not allowed'], answer: 1 },
            { q: 'Who gives strikes?', options: ['Automatic checks', 'Human moderators'], answer: 1 },
        ],
    },
    {
        id: 'reports-strikes-appeals',
        chapter: 7,
        title: 'Reports, strikes and appeals',
        summary: 'How a report is reviewed, what happens next, and how to appeal.',
        sections: [
            {
                heading: 'Reporting',
                list: [
                    'Use Report on the post, profile, role or message, and pick the closest reason.',
                    'A post is hidden while it is reviewed after one child-safety report, two threat or doxxing reports, or five reports of anything. Only accounts older than three days count.',
                    'Reporters are told the outcome. The person reported isn\u2019t told who reported them.',
                ],
            },
            {
                heading: 'Strikes',
                list: [
                    'First a warning, then 24 hours without posting, then 7 days, then a ban.',
                    'Strikes expire after 90 days.',
                    'Sexual content involving minors, credible threats and doxxing to cause harm lead to an immediate ban.',
                    'There are no shadow bans: if something happens to your account, you are told what and why.',
                ],
            },
            {
                heading: 'Appeals',
                text: 'You can appeal a strike within 30 days from your account standing page. A different moderator from the one who gave the strike decides. Each month, a public report on the Community Rules page shows how many reports, removals and appeals there were.',
            },
        ],
        check: [
            { q: 'How long until a strike expires?', options: ['Never', '90 days'], answer: 1 },
            { q: 'Who decides an appeal?', options: ['The same moderator', 'A different moderator'], answer: 1 },
            { q: 'Does World of Ideas shadow-ban?', options: ['Yes', 'No, you are always told'], answer: 1 },
        ],
    },

    // ── Chapter 8: For young people and parents ──────────────────────────────
    {
        id: 'for-young-people',
        chapter: 8,
        title: 'If you\u2019re 13 to 17',
        summary: 'You can share ideas and help online. Some things wait until you\u2019re 18.',
        sections: [
            {
                heading: 'What you can do',
                list: [
                    'Post ideas, comment, vote, join clubs and crews.',
                    'Take remote tasks, join online events and apply for remote volunteer roles.',
                    'Earn impact points and Trust like everyone else.',
                ],
            },
            {
                heading: 'What waits until 18',
                list: [
                    'In-person tasks and events.',
                    'Paid roles.',
                ],
            },
            {
                heading: 'Stay safe',
                list: [
                    'Never share your address, school, phone number or photos of where you live.',
                    'Nobody on World of Ideas should ask a teenager to meet in person. If someone does, tell an adult you trust and report them.',
                    'If anything makes you uncomfortable, block, report, and talk to someone you trust.',
                ],
            },
        ],
        check: [
            { q: 'At 15, can you join an online work session?', options: ['Yes', 'No'], answer: 0 },
            { q: 'Someone asks to meet you in person. You…', options: ['Go alone', 'Tell an adult you trust and report it'], answer: 1 },
            { q: 'Is it OK to post your school\u2019s name?', options: ['Yes', 'No, keep it private'], answer: 1 },
        ],
    },
    {
        id: 'for-parents',
        chapter: 8,
        title: 'A guide for parents and carers',
        summary: 'What your teen can do here, what we do to keep them safe, and what you can do.',
        sections: [
            {
                heading: 'What we do',
                list: [
                    'Accounts are for people 13 and over. We keep only an age band (13 to 17 or 18+), never a date of birth.',
                    'Under-18s can\u2019t take in-person tasks, join in-person events or apply for paid roles. This is enforced by the database, not just hidden in the app.',
                    'Exact meeting places are only shown to adults with a spot.',
                    'Reports about child safety hide the post at once and alert every moderator.',
                ],
            },
            {
                heading: 'What you can do',
                list: [
                    'Look at their profile and ideas together, and talk about what they share.',
                    'Agree that they tell you if anyone asks to meet, asks for photos, or offers money.',
                    'Use Report on anything that worries you; you don\u2019t need an account to read the Field Guide.',
                ],
            },
        ],
        check: [
            { q: 'Can a 16-year-old sign up for an in-person event?', options: ['Yes', 'No'], answer: 1 },
            { q: 'Does World of Ideas store your teen\u2019s date of birth?', options: ['Yes', 'No, only an age band'], answer: 1 },
            { q: 'What should your teen tell you about?', options: ['Anyone asking to meet, for photos or offering money', 'Nothing'], answer: 0 },
        ],
    },

    // ── Chapter 9: Ideas, credit and licenses ─────────────────────────────────
    {
        id: 'who-owns-an-idea',
        chapter: 9,
        title: 'Who owns an idea?',
        summary: 'Your words and pictures are yours. The idea itself spreads the moment you share it.',
        review: true,
        sections: [
            {
                heading: 'What copyright covers',
                list: [
                    'Copyright protects how you express something: your write-up, drawings, photos and code. It doesn\u2019t protect the idea itself.',
                    'Anyone can be inspired by an idea they read here and build their own version. That is the point of an open idea site.',
                    'You keep the copyright in what you post. The Terms let World of Ideas show it and let people fork it on the site, with credit.',
                ],
            },
            {
                heading: 'Inventions and patents',
                list: [
                    'If you might want a patent, talk to a patent professional before posting the details anywhere public.',
                    'In many countries (including most of Europe), publishing an invention before filing can stop you getting a patent at all.',
                    'The United States gives inventors a one-year grace period after their own public disclosure, but other countries may not.',
                ],
                links: [
                    { label: 'USPTO: grace period exceptions (MPEP 2153)', url: 'https://www.uspto.gov/web/offices/pac/mpep/s2153.html' },
                ],
            },
            {
                heading: 'Names and logos',
                text: 'Project names and logos can be protected as trademarks. Check that a name isn\u2019t already used for something similar before you print shirts. Don\u2019t post other people\u2019s confidential information or trade secrets.',
            },
        ],
        check: [
            { q: 'Does copyright protect the idea itself?', options: ['Yes', 'No, only how you express it'], answer: 1 },
            { q: 'You might want a patent. When do you talk to a professional?', options: ['Before posting the details', 'After it goes viral'], answer: 0 },
            { q: 'Who owns the copyright in your write-up?', options: ['You', 'World of Ideas'], answer: 0 },
        ],
    },
    {
        id: 'licenses-explained',
        chapter: 9,
        title: 'Choosing a license',
        summary: 'A license tells the world what it may do with your write-up, beyond forking it here.',
        sections: [
            {
                heading: 'The four choices',
                list: [
                    'CC BY 4.0: anyone may share and adapt it, even commercially, as long as they credit you. The default for new ideas.',
                    'CC BY-SA 4.0: the same, and adaptations must use the same license. Forks of these ideas stay CC BY-SA.',
                    'CC0: no rights reserved. Anyone may use it for anything, without credit.',
                    'All rights reserved: people need your permission to reuse it outside World of Ideas. Ideas without a license work this way.',
                ],
                links: [
                    { label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
                    { label: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                    { label: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
                ],
            },
            {
                heading: 'Good to know',
                list: [
                    'Open licenses can\u2019t be taken back. You can change the license for the future, but people who already copied it under CC keep those rights.',
                    'For software, use a software license such as MIT, Apache 2.0 or GPL. Creative Commons recommends against its licenses for code.',
                    'Only license what you own. Photos or text from someone else keep their own terms.',
                ],
            },
        ],
        check: [
            { q: 'Which license lets anyone reuse your write-up with credit?', options: ['CC BY 4.0', 'All rights reserved'], answer: 0 },
            { q: 'Can you take back a CC license from people who already used it?', options: ['Yes', 'No'], answer: 1 },
            { q: 'Best license for code?', options: ['A software license like MIT or GPL', 'CC BY-SA'], answer: 0 },
        ],
    },
    {
        id: 'credit-and-copying',
        chapter: 9,
        title: 'Credit, forks and copying',
        summary: 'Give credit generously, how the best ideas rise, and what to do if someone copied you.',
        review: true,
        sections: [
            {
                heading: 'Giving credit',
                list: [
                    'Forks keep a link to the idea they came from, so the credit trail is automatic on the site. A fork’s page lists every idea it builds on, with each author and license.',
                    'Every idea page has a “Built by” list: everyone whose work on it someone else confirmed.',
                    'Reusing something outside the site? Give the title, the author, a link to the source, and the license, and say what you changed.',
                    'Use images only if you made them, have permission, or the license allows it.',
                ],
            },
            {
                heading: 'How the best ideas rise',
                list: [
                    'Votes, comments, shares and saves all help an idea climb the For You feed, and newer ideas get a head start.',
                    'Confirmed work counts for more: each person whose task, milestone, volunteer shift or role on an idea was confirmed by someone else in the last 30 days lifts it.',
                    'Work also keeps an idea fresh. Once 3 or more people are doing confirmed work, the feed treats the idea as being as new as its latest work.',
                    'People count, not pieces of work, and accounts under a week old don’t count yet, so a couple of friends can’t push an idea up on their own.',
                ],
            },
            {
                heading: 'If someone copied your work',
                list: [
                    'Start with a friendly message. Many copies are mistakes, fixed by adding credit.',
                    'If that doesn\u2019t work, send a copyright claim from Legal > IP and copyright. Say what your work is, where the copy is, and sign that you believe it in good faith.',
                    'The author is told and can answer with a counter-notice. A moderator reviews both sides and both are told the decision.',
                    'Sending a claim you know is false can have legal consequences and gets accounts suspended.',
                ],
            },
        ],
        check: [
            { q: 'Someone forked your idea here. Credit is…', options: ['Lost', 'Kept by the fork\u2019s link to your idea'], answer: 1 },
            { q: 'First step when someone copies you?', options: ['A friendly message', 'A public pile-on'], answer: 0 },
            { q: 'What happens after a claim?', options: ['The post is deleted at once', 'The author can respond and a moderator reviews both sides'], answer: 1 },
            { q: 'What lifts an idea most in the feed?', options: ['Posting it many times', 'Different people doing confirmed work on it'], answer: 1 },
        ],
    },
];
