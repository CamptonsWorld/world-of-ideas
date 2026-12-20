// The starter kit: plain pages in public/kit/, served from the site root, so
// agents and Local Hubs can read and translate them too.
export const KIT_PAGES = [
    { slug: 'welcome', title: 'Welcome', blurb: 'What it is, the three rules, how hours count' },
    { slug: 'safety', title: 'Safety card', blurb: 'Public places, buddies, heat, what never to do' },
    { slug: 'first-deeds', title: 'Your first three deeds', blurb: 'Pick, do, log: one a week' },
    { slug: 'proof', title: 'Proof guide', blurb: 'How to show a deed is done, without anyone\'s face' },
    { slug: 'asking', title: 'Asking card', blurb: 'What to say before you help' },
    { slug: 'crew', title: 'Crew guide', blurb: 'Invite a friend, run a 30-minute crew call' },
    { slug: 'reflection', title: 'Reflection prompts', blurb: 'Five questions for your Work Record' },
];
export const kitUrl = (slug) => `/kit/${slug}.md`;
