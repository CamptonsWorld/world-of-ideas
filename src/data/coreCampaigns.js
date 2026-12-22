// The core campaigns: words for each campaign's own page (/go/<slug>), its share
// card and its link preview. Counts, towns and dates come from the database
// (core_campaigns in supabase/migrations/20270107200000_campaign_builder.sql).
// Plain data with no imports: api/_lib/share.js reads it on the server too.
//
// Every number here has a source on the page. Say "about" for estimates.
// Pictures of a future are made up and say "Concept".

export const CORE_CAMPAIGNS = [
    {
        slug: 'bring-it-back', starter: 'place', color: '#2e8b57', emoji: '🏚️',
        title: 'Bring It Back to Life',
        hook: 'Every town has a dead place. Pick one. Bring it back.',
        why: 'An empty lot, a boarded shop, a quiet mall. It starts with a photo, the owner’s yes, and one Saturday morning.',
        number: {
            value: '41.5%', text: 'drop in feelings of depression for people living near empty lots that were turned green, compared with lots left alone, in a Philadelphia trial.',
            source: 'University of Pennsylvania, 2018', url: 'https://penntoday.upenn.edu/news/greening-vacant-lots-reduces-depression-city-dwellers',
        },
        how: [
            ['Pick the place', 'Take a photo of the spot everyone walks past.'],
            ['Get the owner’s yes', 'In writing, before anyone steps on it. We give you the letter.'],
            ['One morning, ten people', 'Clean it, plant it, sit down in it. Then do the next one.'],
        ],
        first: { label: 'Post a dead place', page: 'spots' },
        share: { line: 'Every town has a dead place. We’re bringing ours back. What’s yours?', tags: ['#BringItBack'] },
    },
    {
        slug: 'save-a-child', starter: 'child', color: '#c2512a', emoji: '🛡️', adults: true,
        title: 'Every Town Saves a Child',
        hook: 'One town. About 920 nets. About one child who grows up.',
        why: 'Malaria kills mostly small children, and a net over the bed helps stop it. One town can cover enough nets to save about one life.',
        number: {
            value: 'about $6', text: 'gives one malaria net. GiveWell estimates about $5,500 given to nets saves one life.',
            source: 'GiveWell, updated October 2026', url: 'https://www.givewell.org/charities/top-charities',
        },
        how: [
            ['Start with ten friends', 'One table, one hour. We give you the words.'],
            ['Give straight to the charity', 'On its own site. No money ever comes through World of Ideas, or through the person who asked you.'],
            ['Count the nets', 'Everyone logs theirs. At about 920, your town has saved about one life. Then ask the next town.'],
        ],
        note: 'Giving is for adults, and only if you want to. Under 18? You can still tell people about it.',
        share: { line: 'About 920 nets save about one child’s life. Our town can do that. Can yours?', tags: ['#EveryTownSavesAChild'] },
    },
];
export const getCoreCampaign = (slug) => CORE_CAMPAIGNS.find((c) => c.slug === slug) || null;
export const coreForStarter = (key) => CORE_CAMPAIGNS.find((c) => c.starter === key) || null;
