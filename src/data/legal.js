// Draft legal pages: Terms of Use, Privacy Policy, and the IP and copyright
// policy. Plain language on purpose. These are DRAFTS: a lawyer must review them
// before launch, and the placeholders in LEGAL_CONTACT must be filled in.
//
// Same section shape as the Field Guide: { heading, text?, list?, links? }.
// A link may be { label, url } (opens in a new tab), { label, page } (a page in
// the app) or { label, guide } (a Field Guide article, opened over the page).

export const LEGAL_UPDATED = '2026-12-19';

// Filled in before launch. Until then the pages say the address is coming.
export const LEGAL_CONTACT = {
    email: null, // e.g. 'hello@…'
    copyrightAgent: null, // US DMCA designated agent, registered with the Copyright Office
};

export const LEGAL_DOCS = [
    {
        id: 'terms',
        title: 'Terms of Use',
        summary: 'The deal between you and World of Ideas, in plain words.',
        sections: [
            {
                heading: 'About these terms',
                text: 'World of Ideas is a place to share ideas for making the world better, plan them, and find people to do them with. By making an account or using the site you agree to these terms, the Community Rules and the Privacy Policy. If we change these terms in a way that matters, we will say so on the site before the change takes effect.',
                links: [{ label: 'Community Rules', page: 'rules' }],
            },
            {
                heading: 'Who can join',
                list: [
                    'You must be 13 or older. If we learn an account belongs to someone under 13, we close it and delete its data.',
                    'If you are 13 to 17, you need a parent\u2019s or guardian\u2019s OK to use the site.',
                    'Some things are for adults only: in-person events and roles, and paid roles. The site asks for your age band (13 to 17, or 18 and over), never your birthday.',
                ],
                links: [{ label: 'For young people', guide: 'for-young-people' }, { label: 'For parents', guide: 'for-parents' }],
            },
            {
                heading: 'Your account',
                list: [
                    'One person per account. Keep your password to yourself.',
                    'Tell the truth about your age band and, if you ask for a verified badge, who you are.',
                    'Don\u2019t pretend to be another person or organization. Some well-known names are protected.',
                ],
            },
            {
                heading: 'What you post stays yours',
                text: 'You keep ownership of the ideas, plans, comments, photos and other things you post. You give World of Ideas a worldwide, non-exclusive, royalty-free license to store, show, copy and share them on the site and in the links and previews people share from it, and to adapt them only as needed for that (for example, resizing a photo or making a share card). This license ends when you delete the content, except for copies kept for a short time in backups and where the law requires us to keep them.',
            },
            {
                heading: 'Forks, credit and your idea\u2019s license',
                list: [
                    'Anyone on the site can fork a public idea: start a new idea from it. A fork always links back to the original and credits its author, and that link can\u2019t be removed.',
                    'A fork made before you delete your idea stays up, still crediting you by name, unless you ask us to remove your name.',
                    'The license you pick for each idea (CC BY, CC BY-SA, CC0, or all rights reserved) says what people may do with it outside the site. New ideas start as CC BY 4.0, and you can change that.',
                ],
                links: [{ label: 'Choosing a license', guide: 'licenses-explained' }],
            },
            {
                heading: 'Before you share an idea',
                list: [
                    'Public ideas can be seen by anyone, including search engines.',
                    'Posting an invention in public before you apply for a patent can affect your rights to one. If you plan to patent something, talk to a patent professional first.',
                    'Don\u2019t post anything that is secret, or anyone else\u2019s private information.',
                    'Only post what you have the right to post, and credit your sources.',
                ],
                links: [{ label: 'Who owns an idea?', guide: 'who-owns-an-idea' }],
            },
            {
                heading: 'How to behave',
                text: 'Follow the Community Rules. Moderators can hide or remove content and limit or close accounts that break them. When they do, we tell you what happened and how to appeal. We don\u2019t shadow-ban.',
                links: [{ label: 'Community Rules', page: 'rules' }],
            },
            {
                heading: 'Coins, points and Trust',
                list: [
                    'Coins are site currency for boosting and tipping ideas. You can earn them or buy them. They have no cash value, can\u2019t be cashed out, and can\u2019t be sold or sent outside the site.',
                    'Coin purchases are final, except where the law gives you a right to a refund.',
                    'Paid plans renew until you cancel. When you cancel, you keep the plan until the end of the period you paid for.',
                    'Impact points and Trust can\u2019t be bought. They come only from work that someone else confirmed. We remove points earned by faking work or trading confirmations.',
                ],
            },
            {
                heading: 'Real money between members',
                list: [
                    'World of Ideas doesn\u2019t handle money between members, and doesn\u2019t collect money for causes.',
                    'A paid role is an agreement between you and the person or team who posted it. We don\u2019t employ anyone, check pay, or guarantee that work gets paid.',
                    'Never pay to join, apply, or get "training". Report anyone who asks.',
                ],
                links: [{ label: 'Coins, budgets and real money', guide: 'money-and-red-flags' }],
            },
            {
                heading: 'Volunteering and meeting in person',
                text: 'Events and in-person roles are run by members, not by World of Ideas. Organizers must use public places, and only adults can take part in person. Look after your own safety, follow the Field Guide, and leave if something feels wrong.',
                links: [{ label: 'Meeting in person', guide: 'before-you-meet' }],
            },
            {
                heading: 'What we can\u2019t promise',
                text: 'We work hard to keep World of Ideas running and safe, but we provide it as it is, without a promise that it will always be available or free of mistakes. As far as the law allows, we aren\u2019t responsible for what members say or do, for agreements between members, or for indirect losses. Nothing in these terms takes away rights that the law says can\u2019t be taken away.',
            },
            {
                heading: 'Leaving',
                text: 'You can stop using World of Ideas at any time and ask us to delete your account. We may suspend or close accounts that break these terms or the Community Rules, as the rules describe, and you can appeal.',
            },
        ],
    },
    {
        id: 'privacy',
        title: 'Privacy Policy',
        summary: 'What we collect, why, and who else sees it. We don\u2019t sell your data, show ads, or use tracking cookies.',
        sections: [
            {
                heading: 'What we collect',
                list: [
                    'Your account: email address and password (stored only as a secure hash by our sign-in service).',
                    'Your profile: display name, username, picture, bio, skills and city if you add one. Your profile is public; your email is not.',
                    'Your age band (13 to 17, or 18 and over). Only you can see it; the site uses it to decide which features you can use.',
                    'What you post: ideas, plans, comments, guides, club posts and messages.',
                    'What you do on the site: votes, joins, event sign-ups and check-ins, role applications, points, and which features you use or share (kept in our own database to improve the site).',
                    'Purchases: what you bought and when. Card details go straight to Stripe and never reach us.',
                    'Safety records: reports, moderation decisions, strikes and appeals.',
                    'Ban checks: when you sign in we keep scrambled (salted and hashed) versions of a random mark your browser stores, the network address you connect from, and your sign-in email, so moderators can spot a banned person coming back. Network addresses are deleted after 30 days, the rest a year after your last sign-in (for a banned account: 90 days and a year after the ban).',
                    'Technical details: error reports when something breaks (browser, page and the error), and the IP addresses our hosting and services see when your browser connects.',
                ],
            },
            {
                heading: 'Why we use it',
                list: [
                    'To run the site: show ideas, match people to roles and events, send notifications.',
                    'To keep people safe: spam and scam checks, rate limits, bot checks, age limits on events and roles, and moderation.',
                    'To work out Trust and the scoreboard from confirmed work.',
                    'To take payments and fix problems.',
                ],
            },
            {
                heading: 'Who sees what',
                list: [
                    'Everyone: your public profile, public ideas and comments, your points and Trust.',
                    'Organizers: the names of people signed up to their events. The exact address of an in-person event is shown only to people with a spot.',
                    'The team that posted a role: your application and its message.',
                    'Moderators: reported content, and anything they need to review a report, claim or appeal.',
                    'We don\u2019t sell your data or share it for advertising. We may share it if the law requires it, or to protect someone from serious harm.',
                ],
            },
            {
                heading: 'Services we use',
                text: 'These companies process data for us, each only for its part of the job: Supabase (database, sign-in and file storage), Vercel (hosting), Stripe (payments), Cloudflare Turnstile (bot checks) and Sentry (error reports, when turned on). Your browser also loads fonts from Google Fonts, globe images from unpkg.com, photos from Unsplash, and placeholder pictures from ui-avatars.com, which receives your display name to draw its initials. Each of these sees your IP address when your browser contacts it.',
            },
            {
                heading: 'Stored on your device',
                text: 'Your sign-in session, preferences (like dark mode, or which Field Guide articles you have read) and a random safety mark are kept in your browser\u2019s local storage. We don\u2019t use advertising or third-party tracking cookies.',
            },
            {
                heading: 'Young people',
                text: 'Members aged 13 to 17 can use the site with a parent\u2019s or guardian\u2019s OK. We use the age band to keep them out of in-person events and roles and paid roles. A parent or guardian can ask us to see or delete a young person\u2019s account.',
                links: [{ label: 'For parents', guide: 'for-parents' }],
            },
            {
                heading: 'How long we keep it',
                list: [
                    'Your account and posts: until you delete them or ask us to delete your account.',
                    'Deleted things leave the site straight away and our backups when those cycle out.',
                    'Safety records (reports, strikes, appeals): as long as needed to keep people safe and meet legal duties.',
                    'Purchase records: as long as tax and accounting laws require.',
                ],
            },
            {
                heading: 'Your rights',
                text: 'You can see and change your profile at any time. You can ask us for a copy of your data, to correct it, or to delete your account. Depending on where you live (for example the EU, the UK or California) you may have more rights, such as objecting to how we use your data or complaining to a data protection authority.',
            },
        ],
    },
    {
        id: 'ip',
        title: 'IP and copyright',
        summary: 'Your ideas are yours. Here is how licenses, credit and copyright complaints work.',
        sections: [
            {
                heading: 'Ideas and the way they are written',
                text: 'Copyright protects the way something is expressed (the words, drawings, photos and plans), not the bare idea. Anyone can work on a similar idea. Copying someone\u2019s words, images or plans needs their permission or a license that allows it.',
                links: [{ label: 'Who owns an idea?', guide: 'who-owns-an-idea' }],
            },
            {
                heading: 'Licenses on ideas',
                list: [
                    'Every idea shows its license. New ideas start as CC BY 4.0, and the author can change it.',
                    'Changing a license works for the future only: people who already copied an idea under an open license keep those rights.',
                    'Forks of a CC BY-SA idea stay CC BY-SA.',
                    'An idea with no license is all rights reserved, apart from the right to show and fork it on the site that the Terms give us.',
                ],
                links: [{ label: 'Choosing a license', guide: 'licenses-explained' }],
            },
            {
                heading: 'Credit',
                text: 'Every fork links back to the idea it came from, so the trail of who started what is always visible. If you build on someone else\u2019s work, say so in your idea.',
                links: [{ label: 'Credit and copying', guide: 'credit-and-copying' }],
            },
            {
                heading: 'Names and logos',
                text: 'Don\u2019t use another organization\u2019s name or logo in a way that makes people think it is behind your idea. Some well-known names are protected on the site.',
            },
            {
                heading: 'If someone copied your work',
                list: [
                    'First, ask them: often a credit line or a link fixes it.',
                    'If that doesn\u2019t work, send a claim with the form below. Say who you are and how to reach you, what your work is, where the copy is, and sign it.',
                    'You must believe in good faith that the use isn\u2019t allowed, and everything you say must be accurate. False claims can have legal consequences and break the Community Rules.',
                ],
            },
            {
                heading: 'What happens next',
                list: [
                    'The author is told and can see the claim (not your contact details).',
                    'A moderator reviews it and may hide or remove the copy. Both of you are told the decision and the reason.',
                    'The author can answer with a counter-notice if they own the work, have permission, or believe the use is allowed.',
                    'Accounts that copy other people\u2019s work again and again are closed.',
                ],
            },
        ],
    },
];

export const getLegalDoc = (id) => LEGAL_DOCS.find((d) => d.id === id) || null;
