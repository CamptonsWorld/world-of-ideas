// The big goal and its core campaigns: words for each page (/go/<slug>), its
// share card and its link preview. Counts, towns and dates come from the database
// (core_campaigns in supabase/migrations/20270107200000_campaign_builder.sql, and
// 20270107500000_earth_homes.sql for earth homes).
// Plain data with no imports: api/_lib/share.js reads it on the server too.
// The full guides (steps, costs, funding, legal) are in projectGuides.js.
//
// Every number here has a source on the page. Say "about" for estimates.
// Pictures of a future are made up and say "Concept".

export const GOAL = {
    slug: 'end-hunger-and-houselessness', goal: true, color: '#c2512a', emoji: '🏡',
    title: 'End Hunger and Houselessness',
    hook: 'A door that locks. Food on the table. One town at a time.',
    why: 'Pick one empty lot. Put up small homes, plant food, and open a store where the price is zero. Neighbors build it, and people who need it help run it.',
    numbers: [
        { value: '698,425', text: 'people were without a home on one night in January 2026, by the US government’s count.', source: 'HUD count, reported by WRE News', url: 'https://wrenews.com/hud-2026-homelessness-count-698425-down-6-percent/' },
        { value: '1 in 7', text: 'US homes had trouble affording enough food in 2024. That’s 18.3 million homes.', source: 'USDA, December 2025', url: 'https://ers.usda.gov/sites/default/files/_laserfiche/publications/113623/ERR-358_Summary.pdf' },
    ],
    share: { line: 'Small homes, free food, one empty lot. That’s how a town ends hunger and houselessness. Ours is next. Is yours?', tags: ['#FedAndHoused'] },
};

export const CORE_CAMPAIGNS = [
    {
        slug: 'micro-homes', starter: 'homes', color: '#c2512a', emoji: '🏠', adults: true, picture: 'homes',
        title: 'Build a Micro-Home Village',
        short: 'Small, warm rooms with a door that locks.',
        hook: 'Ten small homes. Ten doors that lock. Built by neighbors.',
        why: 'A warm room of your own is where getting back on your feet starts. Start with one home, then build the rest in teams.',
        number: {
            value: '$2,000', text: 'in materials built one simple room at Opportunity Village in Eugene, Oregon. It opened in 2013 with 30 small homes. Expect to pay more today.',
            source: 'SquareOne Villages', url: 'https://www.squareonevillages.org/opportunity-faq',
        },
        note: 'Adults start and run this one, because it means building and leases. Anyone can help with the beds, gardens and food.',
        share: { line: 'Ten small homes. Ten doors that lock. Built by neighbors. Who’s in?', tags: ['#ADoorThatLocks'] },
    },
    {
        slug: 'earth-homes', starter: 'earth', color: '#a65f34', emoji: '🧱', adults: true, picture: 'earth',
        title: 'Build Earth Homes',
        short: 'Thick walls of clay and straw, from one shared plan.',
        hook: 'Get one good plan approved. Build it with neighbors. Give the plan away.',
        why: 'Clay and straw cost little, and many hands can build with them. The plan, the land and the pipes are the hard part, so we solve those once and share how.',
        number: {
            value: '$15 to $40', text: 'a square foot is a rough estimate from Arizona locals for straw bale materials, before pipes and power. For wood frame it’s $50 to $100.',
            source: 'Arizona Agenda, December 2025', url: 'https://www.arizonaagenda.com/p/dirt-cheap-housing-literally',
        },
        note: 'Adults start and run this one, because it means building and leases. Anyone can help on a wall day. “Free” means free for the person who lives there: other people cover the land, plans and materials.',
        share: { line: 'One good house plan. Walls of clay and straw. Built by neighbors, then given away. Who’s in?', tags: ['#EarthHomes'] },
    },
    {
        slug: 'food-gardens', starter: 'garden', color: '#2e7d4f', emoji: '🥕', picture: 'garden',
        title: 'Grow a Free Food Garden',
        short: 'Turn an empty lot into food anyone can pick up.',
        hook: 'An empty lot in spring. Free dinner by summer.',
        why: 'Six raised beds and a tap are enough to start. Neighbors grow it, and anyone can take what they need.',
        number: {
            value: '$1,000 to $5,000', text: 'starts a basic community food garden on a quarter acre, without paid staff.',
            source: 'NC State Extension', url: 'https://content.ces.ncsu.edu/funding-and-resources',
        },
        share: { line: 'That empty lot could be dinner. We’re planting ours. Where’s yours?', tags: ['#FreeFoodGarden'] },
    },
    {
        slug: 'free-groceries', starter: 'store', color: '#1f6f78', emoji: '🛒', picture: 'store',
        title: 'Open a Free Grocery Store',
        short: 'Take a basket, choose your food. The price is zero.',
        hook: 'It looks like a grocery store. The price is zero.',
        why: 'People choose what they want and nobody asks why they came. Start with one table, once a week.',
        number: {
            value: 'about 60', text: 'households a day shop at one free market in Newark, New Jersey. Yours can start with one table.',
            source: 'The New York Times, by way of The Star', url: 'https://www.thestar.com.my/lifestyle/living/2026/11/21/to-avoid-waste-this-us-food-pantry-recast-itself-to-look-like-a-grocery-store',
        },
        share: { line: 'It looks like a grocery store. The price is zero. Let’s open one here.', tags: ['#FreeGroceries'] },
    },
];
export const getCoreCampaign = (slug) => (slug === GOAL.slug ? GOAL : CORE_CAMPAIGNS.find((c) => c.slug === slug) || null);
export const coreForStarter = (key) => CORE_CAMPAIGNS.find((c) => c.starter === key) || null;
