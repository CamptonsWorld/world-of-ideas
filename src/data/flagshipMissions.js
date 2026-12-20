// Flagship missions: a few big days a year when everyone on World of Ideas does
// the same kind of good thing in their own town, on the same weekend. Each one
// rides a real global day or campaign so crews can also count toward it.
//
// This file stays free of imports and browser APIs: the share endpoints
// (api/share.js, api/og.js) read it on the server to draw /m/<slug> cards.
// The database keeps a matching row per slug in public.flagship_missions
// (supabase/migrations/20261231962000_flagship_missions.sql); the test checks
// the two agree.
//
// Dates and partner details were checked on 2026-12-20 against the sources
// listed under each mission. We are not affiliated with any partner: crews
// register with them directly, for free, so their work counts there too.

export const FLAGSHIP_UNITS = {
    bags: { one: 'bag', many: 'bags', ask: 'How many bags did you fill?' },
    trees: { one: 'tree', many: 'trees', ask: 'How many trees did you plant or care for?' },
    items: { one: 'thing fixed', many: 'things fixed', ask: 'How many things got fixed?' },
    hours: { one: 'hour given', many: 'hours given', ask: 'How many hours did you give?' },
    people: { one: 'person came', many: 'people came', ask: 'How many people came?' },
    ideas: { one: 'idea posted', many: 'ideas posted', ask: 'How many ideas did your team post or improve?' },
};

// How people take part, by kind of day. Service days have crews; meetups add
// "join online"; online days have teams. The database checks the same list
// (woi_flagship_way_ok in supabase/migrations/20270105300000_launch_season.sql).
export const FLAGSHIP_WAYS = {
    service: ['crew', 'host', 'own'],
    meetup: ['crew', 'host', 'online'],
    online: ['crew', 'host', 'own'],
};
export const flagshipKind = (m) => m?.kind || 'service';

// What every crew needs, whichever day it is. Each mission adds its own on top.
export const FLAGSHIP_ROLES = [
    { role: 'Crew lead', does: 'Picks the spot, gets the OK from whoever looks after it, posts the crew, and runs a 2-minute safety talk at the start.' },
    { role: 'Safety buddy', does: 'Carries the first-aid kit and water, keeps pairs together and counts heads at the start and the end.' },
    { role: 'Counter', does: 'Logs what the crew does (bags, trees, things fixed) so the totals are real.' },
    { role: 'Photographer', does: 'Takes before and after photos of the place and the results. Faces only with people\u2019s OK; no children\u2019s faces.' },
    { role: 'Hauler', does: 'Gets bags, tools or donations where they need to go, as agreed with the city or partner beforehand.' },
];

export const FLAGSHIP_SAFETY = [
    'Meet in a public place, in daylight, and work in pairs.',
    'Crews on the site are for adults (18+). Under 18? Take part with your family or school, as "my own people".',
    'Never share your home address or move the chat off the site to join a crew.',
    'Nobody ever has to pay to join. Report any crew that asks for money.',
];

export const FLAGSHIP_MISSIONS = [
    {
        slug: 'day-of-service',
        kind: 'service',
        emoji: '🤝',
        color: '#c0392b',
        name: 'Neighbor Day of Service',
        hook: 'One day, one neighborhood, one crew.',
        day: 'Martin Luther King Jr. Day of Service',
        dateLabel: 'Monday, January 18, 2027',
        startsOn: '2027-01-16',
        endsOn: '2027-01-18',
        mainDay: '2027-01-18',
        where: 'United States first. Anywhere else, pick a day that weekend.',
        unit: 'hours',
        goal: 'The first 100 crews, in our first month',
        templateIds: ['food-bank-shift', 'food-drive', 'park-cleanup'],
        summary: 'Spend the holiday doing something real with your neighbors: a food bank shift, a warm-clothes drive or a park cleanup. Small crews, close to home, done by lunchtime.',
        why: [
            'MLK Day is the only US federal holiday set aside as a national day of service.',
            'Food banks and shelters need the most help in winter, right after the holiday giving rush ends.',
            'A first crew with people from your street is how most lasting local groups start.',
        ],
        learn: [
            { title: 'Ask before you show up', body: 'Food banks and shelters plan shifts days ahead. Call or sign up with them first, tell them how many are coming, and ask what they need most.' },
            { title: 'Give what is asked for', body: 'A drive works best with a short list from the charity: canned protein, warm socks, diapers. Unwanted donations cost them time to sort and throw away.' },
            { title: 'Keep it going', body: 'Before everyone leaves, agree on one next date. Turn your crew into a club on the site so the next one takes one tap.' },
        ],
        bring: ['Closed shoes', 'Warm layers', 'Water', 'Your phone for the check-in'],
        steps: {
            before: ['Pick a food bank, shelter or park near you and check what they need that day.', 'Post your crew here with a meeting spot and a time.', 'List it with AmeriCorps too (put #MLK in the title) so more neighbors find it.', 'Invite five people you know.'],
            day: ['Meet 10 minutes early, count heads and do the safety talk.', 'Work your shift or route in pairs.', 'Take a group photo of the result, not of the people you help.'],
            after: ['Log your hours here.', 'Share your crew\u2019s photo with the link.', 'Pick the next date before you go home.'],
        },
        partner: {
            name: 'AmeriCorps MLK Day of Service',
            url: 'https://americorps.gov/mlkday',
            how: 'List your project on AmeriCorps Volunteer Search with #MLK in the title, or find one to join.',
        },
        share: {
            line: 'I\u2019m spending MLK Day doing something real for my neighborhood. Join my crew or start one where you live:',
            tags: ['#MLKDay', '#DayOfService'],
        },
        sources: [
            { label: 'AmeriCorps: MLK Day of Service', url: 'https://americorps.gov/mlkday' },
        ],
    },
    {
        slug: 'forest-day',
        kind: 'service',
        emoji: '🌳',
        color: '#2e7d32',
        name: 'Plant and Care for Trees',
        hook: 'Plant a tree, or keep one alive.',
        day: 'International Day of Forests (UN)',
        dateLabel: 'Sunday, March 21, 2027',
        startsOn: '2027-03-20',
        endsOn: '2027-03-21',
        mainDay: '2027-03-21',
        where: 'Everywhere. Too cold to plant? Do tree care instead.',
        unit: 'trees',
        goal: '1,000 trees planted or cared for',
        templateIds: ['tree-planting', 'garden-day'],
        summary: 'Plant young trees where the landowner said yes, or care for ones already in the ground: mulch, water, clear weeds and litter around them. Young street trees die more from neglect than anything else.',
        why: [
            'The United Nations set March 21 as the International Day of Forests in 2012.',
            'Trees shade streets, cool neighborhoods and soak up rain that would otherwise flood drains.',
            'A newly planted tree needs regular water for its first years. Care days keep them alive.',
        ],
        learn: [
            { title: 'Right tree, right place', body: 'Ask your city\u2019s parks or forestry team which native trees suit your area, and keep clear of power lines, pipes and sightlines at corners.' },
            { title: 'Plant it shallow', body: 'Dig wide, not deep: the top of the root ball sits level with the ground. Water deeply, then spread mulch in a ring that doesn\u2019t touch the trunk.' },
            { title: 'Care counts too', body: 'Mulching, watering and pulling weeds around young trees is real tree work, and it can happen in any season.' },
        ],
        bring: ['Gloves', 'Closed shoes', 'Water', 'A shovel only if your lead says so'],
        steps: {
            before: ['Ask the parks department, a school or a landowner where trees are wanted. Never plant without a yes.', 'Call before you dig: utility lines get marked for free in most places.', 'Post your crew here and say if it\u2019s planting or care.'],
            day: ['Show everyone one planting or mulching first, then work in pairs.', 'Water everything you touch.', 'Photograph each tree with a marker so you can find it again.'],
            after: ['Log how many trees you planted or cared for.', 'Set a watering rota for the first summer.', 'Share your before-and-after photos.'],
        },
        partner: {
            name: 'International Day of Forests (FAO and the UN)',
            url: 'https://www.fao.org/international-day-of-forests/en/',
            how: 'Your city\u2019s parks or forestry team is your real partner here: they say where trees can go.',
        },
        share: {
            line: 'I\u2019m planting and caring for trees on March 21. Join my crew or start one where you live:',
            tags: ['#InternationalDayOfForests', '#PlantATree'],
        },
        sources: [
            { label: 'FAO: International Day of Forests', url: 'https://www.fao.org/international-day-of-forests/en/' },
        ],
    },
    {
        slug: 'earth-day',
        kind: 'service',
        emoji: '🌍',
        color: '#1e8449',
        featured: true,
        name: 'Clean Your Block',
        hook: 'Every block on Earth, the same week.',
        day: 'Earth Day',
        dateLabel: 'Earth Week, April 17 to 25, 2027 (Earth Day is Thursday, April 22)',
        startsOn: '2027-04-17',
        endsOn: '2027-04-25',
        mainDay: '2027-04-22',
        where: 'Everywhere. Most crews meet Saturday, April 24.',
        unit: 'bags',
        goal: '1,000 crews in 100 cities',
        templateIds: ['park-cleanup', 'creek-cleanup', 'beach-cleanup'],
        summary: 'Our biggest week. Pick your block, park or creek, fill bags with your neighbors, and count what you find. Add one food act too: the 2027 Earth Day theme is food.',
        why: [
            'Earth Day 2027 is Thursday, April 22. Its theme, set by EARTHDAY.ORG, is Food for Our Planet.',
            'The Great Global Cleanup is EARTHDAY.ORG\u2019s flagship volunteer program, with cleanups registered on a world map.',
            'Litter left on streets washes into drains and waterways with the next rain.',
        ],
        learn: [
            { title: 'Count, don\u2019t just collect', body: 'Tally what you pick up (bottles, cans, wrappers, cigarette butts). Counts show which products cause the mess, and that is what changes rules.' },
            { title: 'Sort as you go', body: 'Carry one bag for trash and one for clean recycling. Ask your city what it takes, and where to leave full bags.' },
            { title: 'One food act', body: 'Pick one: start a compost bin, plant a herb pot, or bring a dish made from food that would have gone to waste. It fits the 2027 theme.' },
        ],
        bring: ['Gloves', 'Two bags each (trash and recycling)', 'A grabber if you have one', 'Water and sun cover'],
        steps: {
            before: ['Pick a spot and ask the city or owner about bag pickup.', 'Post your crew here for Earth Week.', 'Register your cleanup with EARTHDAY.ORG so it shows on their world map.', 'Invite five people and one local business.'],
            day: ['Safety talk: no sharps, no needles, no roads, no water. Leave hazards and report them.', 'Work in pairs, one picking and one counting.', 'Before and after photos of the same spot.'],
            after: ['Log your bags here.', 'Share the before and after with your link.', 'Tell the city about any dumping hot spots you found.'],
        },
        partner: {
            name: 'EARTHDAY.ORG Great Global Cleanup',
            url: 'https://earthday.org/campaign/cleanup/',
            how: 'Register your cleanup on their site so it appears on the Great Global Cleanup map.',
        },
        share: {
            line: 'Earth Week: I\u2019m cleaning my block with my neighbors. Join my crew or start one where you live:',
            tags: ['#EarthDay', '#CleanYourBlock'],
        },
        // Rally day: the every-state moment of Earth Week.
        rally: {
            when: 'Saturday, April 24, 2027, in the afternoon',
            what: 'After the morning cleanups, crews in each state meet at one park for a picnic, a group photo and the state\u2019s count. Goal: a rally in all 50 states and DC.',
            steps: [
                'One host per state posts the rally as a crew, at a big public park in the state\u2019s largest city or capital.',
                'Ask the parks department early: many parks need a permit for large groups.',
                'Crews bring their counts; the host adds them up and posts the state total.',
                'Keep it about what neighbors did: no candidates, parties or march routes.',
            ],
        },
        sources: [
            { label: 'EARTHDAY.ORG: Earth Day 2027', url: 'https://www.earthday.org/earth-day-2027/' },
            { label: 'EARTHDAY.ORG: The Great Global Cleanup', url: 'https://earthday.org/campaign/cleanup/' },
        ],
    },
    {
        slug: 'idea-jam',
        kind: 'online',
        emoji: '💡',
        color: '#6c5ce7',
        name: 'Fix Your City Idea Jam',
        hook: 'Three days to fix one thing in your city.',
        day: 'World Creativity and Innovation Day (UN)',
        dateLabel: 'April 19 to 21, 2027 (World Creativity and Innovation Day is Wednesday, April 21)',
        startsOn: '2027-04-19',
        endsOn: '2027-04-21',
        mainDay: '2027-04-21',
        where: 'Online, from anywhere. Teams of 2 to 6, near each other or not.',
        unit: 'ideas',
        goal: 'A plan to fix one thing in 100 cities',
        templateIds: ['idea-jam-team'],
        summary: 'Spot one problem on your block, team up, and turn it into a plan people can join: who does what, by when, and the first small win. It runs in Earth Week, so the best plans can have a crew by Saturday.',
        why: [
            'The UN marks April 21 as World Creativity and Innovation Day, to encourage creative thinking about shared problems.',
            'Most city fixes start with one person noticing something and a few neighbors agreeing to try.',
            'A plan with a first small win is easier to join than a big idea with no next step.',
        ],
        learn: [
            { title: 'Start with what you saw', body: 'Write the problem as something you saw, where and when: \u201cthe bus stop on 5th has no shade at 3 pm\u201d. Specific problems get specific fixes.' },
            { title: 'Find the first small win', body: 'Pick a step your team can finish in a week without anyone\u2019s permission: a count, a photo map, a talk with the shop owner. Bigger asks come after.' },
            { title: 'Ask who already works on it', body: 'A neighborhood group, a library or a city office may already be on it. Join forces before you start fresh.' },
        ],
        bring: ['A phone for photos', 'A notes app', 'Two hours across the three days', 'One friend'],
        steps: {
            before: ['Say you\u2019re in, or host a jam team.', 'Invite one to five people: neighbors, classmates or friends anywhere.', 'Walk your block once and note three things that could be better.'],
            day: ['Day 1: pick one problem and write down what you saw.', 'Day 2: write the plan with the plan builder: the goal, three tasks and the first small win.', 'Day 3: post the idea and pick a date for the first crew.'],
            after: ['Log how many ideas your team posted or improved.', 'Share your idea with your link.', 'Bring it to Earth Day Saturday as a crew if it fits.'],
        },
        partner: {
            name: 'World Creativity and Innovation Day (UN)',
            url: 'https://www.un.org/en/observances/creativity-and-innovation-day',
            how: 'There is nothing to sign up for: post your idea here and share it on the day.',
        },
        share: {
            line: 'Three days to fix one thing in my city. Join my Idea Jam team or start one:',
            tags: ['#FixYourCity', '#IdeaJam'],
        },
        sources: [
            { label: 'United Nations: World Creativity and Innovation Day', url: 'https://www.un.org/en/observances/creativity-and-innovation-day' },
        ],
    },
    {
        slug: 'oceans-day',
        kind: 'service',
        emoji: '🌊',
        color: '#0277bd',
        name: 'Every Drain Leads to the Sea',
        hook: 'Clean the coast, or the street drain that feeds it.',
        day: 'World Oceans Day (UN)',
        dateLabel: 'June 5 to 8, 2027 (World Oceans Day is Tuesday, June 8)',
        startsOn: '2027-06-05',
        endsOn: '2027-06-08',
        mainDay: '2027-06-08',
        where: 'Coasts clean the shore. Inland cities clean creeks, washes and storm drains.',
        unit: 'bags',
        goal: 'Crews in 50 coastal and 50 inland cities',
        templateIds: ['beach-cleanup', 'creek-cleanup', 'park-cleanup'],
        summary: 'Ocean trash mostly starts on land. Coastal crews clean the tide line; inland crews clean creeks, dry washes and the streets around storm drains, so the next rain carries less to the sea.',
        why: [
            'The UN marks June 8 as World Oceans Day. Canada first proposed it at the 1992 Earth Summit, and the UN recognized it in 2008.',
            'In many cities storm drains are not connected to sewage treatment: what goes in flows to the nearest creek, river or sea.',
            'Ocean Conservancy\u2019s Clean Swell app adds every item you log to a global ocean trash database.',
        ],
        learn: [
            { title: 'Follow the water', body: 'Find the storm drain nearest your home and where it empties. The litter around it is tomorrow\u2019s beach litter.' },
            { title: 'Log with Clean Swell', body: 'Count items as you pick them up in Ocean Conservancy\u2019s Clean Swell app. Scientists use the totals to see what ends up in the sea.' },
            { title: 'Leave wildlife alone', body: 'Shells, plants, nests and animals stay where they are. Stay above the waterline and out of dunes.' },
        ],
        bring: ['Gloves', 'A bag or bucket', 'Water and sun cover', 'Boots for creeks and washes', 'Clean Swell on your phone'],
        steps: {
            before: ['Pick a beach access, creek path or a few blocks of storm drains.', 'Check tides (coast) or weather (inland). No cleanups in or near fast water.', 'Post your crew here and install Clean Swell.'],
            day: ['Safety talk, pairs, and one counter per pair.', 'Stay on dry land and out of storm drains themselves: clean around them, never inside.', 'Photograph your bags with the place in the background.'],
            after: ['Log your bags here and your items in Clean Swell.', 'Share your photo with your link.', 'Report illegal dumping to the city.'],
        },
        partner: {
            name: 'Ocean Conservancy (Clean Swell app)',
            url: 'https://oceanconservancy.org/icc-outreach',
            how: 'Log what you pick up in the Clean Swell app; their Cleanup Leader Toolkit has data cards and safety guides.',
        },
        share: {
            line: 'Every drain leads to the sea. I\u2019m cleaning mine for World Oceans Day. Join my crew or start one where you live:',
            tags: ['#WorldOceansDay', '#EveryDrain'],
        },
        sources: [
            { label: 'United Nations: World Oceans Day', url: 'https://www.un.org/en/observances/oceans-day' },
            { label: 'Ocean Conservancy: Cleanup Leader Toolkit', url: 'https://oceanconservancy.org/icc-outreach' },
        ],
    },
    {
        slug: 'big-meetup',
        kind: 'meetup',
        emoji: '🎉',
        color: '#d63384',
        name: 'The Big Meetup',
        hook: 'One night, every city.',
        day: 'International Day of Friendship (UN)',
        dateLabel: 'Friday, July 30, 2027, 6 to 8 pm local time (weekend meetups through August 1 count too)',
        startsOn: '2027-07-30',
        endsOn: '2027-08-01',
        mainDay: '2027-07-30',
        where: 'Everywhere: a caf\u00e9, a library room or a park near you. No meetup nearby? Join online.',
        unit: 'people',
        goal: 'Meetups in all 50 states, and 100 cities worldwide',
        templateIds: ['meetup-host'],
        summary: 'The same evening, small meetups everywhere: people from World of Ideas meet the people near them, pick one local idea, and set one next date before they leave. Hosts get a simple agenda; everyone else just shows up.',
        why: [
            'The UN made July 30 the International Day of Friendship in 2011, to bring people and communities together.',
            'Most lasting local groups start with a few people in one room deciding to try something.',
            'A short agenda and one next date turn a nice evening into a crew.',
        ],
        learn: [
            { title: 'Keep it small and public', body: 'A caf\u00e9 table, a library room or a picnic spot in a park. Five to thirty people. Public places only, never a home.' },
            { title: 'Use the three-part agenda', body: 'Ten minutes of hellos (name, street, one thing you care about). Pick one local idea from the site. Set one next date before anyone leaves.' },
            { title: 'Make coming back easy', body: 'Turn the meetup into a club on the site so the next date takes one tap, and ask one person to co-host next time.' },
        ],
        bring: ['Name stickers and a pen', 'Your phone with the site open', 'Three local ideas to pick from', 'Snacks, if the place allows'],
        steps: {
            before: ['Pick a public place and check it is OK for a group.', 'Post your meetup here (adults host in-person meetups).', 'Invite five people and one local group.'],
            day: ['Greet people at the door and hand out name stickers.', 'Run the three-part agenda and keep it under two hours.', 'Take a group photo, with everyone\u2019s OK.'],
            after: ['Log how many people came.', 'Share the photo with your link.', 'Post the next date as a crew or a club meeting.'],
        },
        partner: {
            name: 'International Day of Friendship (UN)',
            url: 'https://www.un.org/en/observances/international-day-friendship',
            how: 'Nothing to sign up for. Meeting the people near you is the point of the day.',
        },
        share: {
            line: 'One night, every city: I\u2019m going to The Big Meetup on July 30. Come to mine or find one near you:',
            tags: ['#TheBigMeetup', '#FriendshipDay'],
        },
        sources: [
            { label: 'United Nations: International Day of Friendship', url: 'https://www.un.org/en/observances/international-day-friendship' },
            { label: 'UN General Assembly resolution 65/275', url: 'https://digitallibrary.un.org/record/708162' },
        ],
    },
    {
        slug: 'cleanup-weekend',
        kind: 'service',
        emoji: '🧹',
        color: '#00897b',
        name: 'World Cleanup Weekend',
        hook: 'The biggest cleanup on Earth. Bring your street.',
        day: 'International Coastal Cleanup and World Cleanup Day',
        dateLabel: 'September 18 to 20, 2027',
        startsOn: '2027-09-18',
        endsOn: '2027-09-20',
        mainDay: '2027-09-18',
        where: 'Everywhere: beaches, rivers, parks and streets.',
        unit: 'bags',
        goal: '1,000 crews, one weekend',
        templateIds: ['beach-cleanup', 'park-cleanup', 'creek-cleanup'],
        summary: 'Two of the world\u2019s biggest cleanups land on one weekend: Ocean Conservancy\u2019s International Coastal Cleanup on Saturday and the UN\u2019s World Cleanup Day on Monday. Every crew counts toward both.',
        why: [
            'Ocean Conservancy has run the International Coastal Cleanup with partners around the world since 1986, usually on the third Saturday of September.',
            'The UN General Assembly made September 20 World Cleanup Day in December 2023 (resolution 78/122).',
            'Logged items become data that cities and companies use to cut the worst litter at the source.',
        ],
        learn: [
            { title: 'Pick a spot you can finish', body: 'One beach access, one park or one creek path. A finished small spot beats a half-done big one, and makes a better photo.' },
            { title: 'Plan the bags first', body: 'Ask the city or park where full bags go and when they get picked up, before the day.' },
            { title: 'Turn the count into change', body: 'Share your top three items with the city and the brands behind them. Counts are what make litter rules change.' },
        ],
        bring: ['Gloves', 'Bags', 'A grabber if you have one', 'Water and sun cover', 'Clean Swell on your phone'],
        steps: {
            before: ['Pick your spot and agree on bag pickup with the city or park.', 'Post your crew here.', 'Coastal or waterway crews: sign up with Ocean Conservancy as a cleanup leader for free data cards and support.', 'Invite five people, a school club or a local business.'],
            day: ['Safety talk, pairs, a counter in each pair.', 'Leave sharps, needles and anything heavy; note where they are for the city.', 'Before and after photos.'],
            after: ['Log your bags here and items in Clean Swell.', 'Share your photo with your link.', 'Tell the city about hot spots.'],
        },
        partner: {
            name: 'Ocean Conservancy International Coastal Cleanup, and World Cleanup Day',
            url: 'https://oceanconservancy.org/icc-outreach',
            how: 'Lead a coastal or waterway cleanup with Ocean Conservancy\u2019s free toolkit and log it in Clean Swell. World Cleanup Day is run by Let\u2019s Do It World at worldcleanupday.org.',
        },
        share: {
            line: 'World Cleanup Weekend: I\u2019m bringing my street. Join my crew or start one where you live:',
            tags: ['#WorldCleanupDay', '#CoastalCleanup'],
        },
        sources: [
            { label: 'Ocean Conservancy: Cleanup Leader Toolkit', url: 'https://oceanconservancy.org/icc-outreach' },
            { label: 'United Nations: World Cleanup Day', url: 'https://www.un.org/en/observances/cleanup-day' },
            { label: 'World Cleanup Day (Let\u2019s Do It World)', url: 'https://worldcleanupday.org/' },
        ],
    },
    {
        slug: 'repair-day',
        kind: 'service',
        emoji: '🔧',
        color: '#e67e22',
        name: 'Fix It, Don\u2019t Toss It',
        hook: 'Bring something broken. Leave with it fixed.',
        day: 'International Repair Day',
        dateLabel: 'Saturday, October 16, 2027',
        startsOn: '2027-10-16',
        endsOn: '2027-10-16',
        mainDay: '2027-10-16',
        where: 'Libraries, community centers and schools everywhere.',
        unit: 'items',
        goal: '1,000 things fixed instead of thrown away',
        templateIds: ['repair-cafe', 'teach-skill'],
        summary: 'Run a pop-up repair café: neighbors bring broken lamps, clothes, bikes and toys, and fixers repair them together while everyone learns how. Not a fixer? Greet people, log repairs, or bring snacks.',
        why: [
            'International Repair Day falls on the third Saturday of October. The Open Repair Alliance held the first one in 2017.',
            'Most things people throw out have one simple fault: a loose wire, a broken zip, a flat tire.',
            'Repair cafés are free community events run by volunteers in many countries.',
        ],
        learn: [
            { title: 'Fix together, not for', body: 'The owner stays at the table and learns. Next time they can fix it themselves.' },
            { title: 'Know your limits', body: 'Fixers only take on what they know. Nothing that plugs into the wall gets opened unless a qualified fixer does it, and it gets tested before it goes home.' },
            { title: 'Log it', body: 'Write down each item, the fault and whether it got fixed. Those records help the right-to-repair movement.' },
        ],
        bring: ['Hand tools', 'Sewing kits', 'Bike pump and tire levers', 'A table cloth and a sign-in sheet'],
        steps: {
            before: ['Book a free room at a library, school or community center.', 'Find 3 to 6 fixers: sewing, bikes, small electronics, furniture.', 'Post your repair café here and ask people to say what they will bring.'],
            day: ['Sign people in and send them to the right table.', 'Owner and fixer work on it together.', 'Log every item, fixed or not.'],
            after: ['Log how many things got fixed.', 'Share a photo of the tables.', 'Pick a monthly date so it keeps going.'],
        },
        partner: {
            name: 'Repair Caf\u00e9 network',
            url: 'https://www.repaircafe.org/en/about/',
            how: 'Find a Repair Caf\u00e9 near you to join, or use their free starter guidance to run your own.',
        },
        share: {
            line: 'Bring something broken on October 16 and we\u2019ll fix it together. Join my repair café or start one where you live:',
            tags: ['#RepairDay', '#FixItDontTossIt'],
        },
        sources: [
            { label: 'National Day Calendar: International Repair Day', url: 'https://www.nationaldaycalendar.com/national-day/international-repair-day-third-saturday-in-october' },
            { label: 'Repair Caf\u00e9: about', url: 'https://www.repaircafe.org/en/about/' },
        ],
    },
    {
        slug: 'thank-you-weekend',
        kind: 'meetup',
        emoji: '🙏',
        color: '#b8860b',
        name: 'Thank-You Weekend',
        hook: 'Thank the people who showed up.',
        day: 'International Volunteer Day (UN)',
        dateLabel: 'December 3 to 5, 2027 (International Volunteer Day is Sunday, December 5)',
        startsOn: '2027-12-03',
        endsOn: '2027-12-05',
        mainDay: '2027-12-05',
        where: 'Thank-you potlucks in public places everywhere, or online.',
        unit: 'people',
        goal: 'A thank-you in every city that had a crew this year',
        templateIds: ['meetup-host', 'food-drive'],
        summary: 'End the year by thanking the people who did the work: crew leads, fixers, the librarian who lent the room. Hold a potluck, write thank-you notes, share your Year in Good, and pick the first date of next year.',
        why: [
            'The UN General Assembly made December 5 International Volunteer Day in 1985.',
            'People come back when they know their help mattered. Saying so in public is the simplest way to keep a crew going.',
            'A first date for next year, picked before the holidays, beats starting from zero in January.',
        ],
        learn: [
            { title: 'Name what people did', body: 'A good thank-you is specific: \u201cMaya ran three cleanups and brought the gloves every time.\u201d Ask first before naming anyone in public.' },
            { title: 'Thank the hosts too', body: 'The library that lent a room, the shop that gave water, the parks team that picked up bags. A card from the crew goes a long way.' },
            { title: 'Look ahead', body: 'Pick the first big day of next year together and post it before everyone leaves.' },
        ],
        bring: ['A dish to share', 'Thank-you cards and pens', 'Your crew\u2019s photos from the year', 'Your phone for the next date'],
        steps: {
            before: ['Book a free room or a park shelter, or host online.', 'Post your thank-you potluck here and invite everyone you crewed with.', 'Ask each person to bring one photo or one story from the year.'],
            day: ['Share the photos and stories.', 'Write thank-you cards to the people and places that helped.', 'Pick the first date of next year.'],
            after: ['Log how many people came.', 'Share your Year in Good card.', 'Post next year\u2019s first date as a crew.'],
        },
        partner: {
            name: 'International Volunteer Day (UN)',
            url: 'https://www.un.org/en/observances/volunteer-day',
            how: 'Nothing to sign up for. Thank your volunteers, and say so with the day\u2019s hashtag if you like.',
        },
        share: {
            line: 'Thank-You Weekend: we\u2019re thanking everyone who showed up this year. Come to our potluck or start one where you live:',
            tags: ['#IVD', '#ThankYouWeekend'],
        },
        sources: [
            { label: 'United Nations: International Volunteer Day', url: 'https://www.un.org/en/observances/volunteer-day' },
        ],
    },
];

export const getFlagshipMission = (slug) => FLAGSHIP_MISSIONS.find((m) => m.slug === slug) || null;

const DAY_MS = 864e5;
const dayStart = (iso) => Date.parse(`${iso}T00:00:00Z`);

// 'soon' (more than a week out), 'week' (within 7 days), 'live' (inside the
// window), 'done' (window over). `now` is a timestamp so tests can pin it.
export const flagshipPhase = (m, now = Date.now()) => {
    const start = dayStart(m.startsOn);
    const end = dayStart(m.endsOn) + DAY_MS;
    if (now >= end) return 'done';
    if (now >= start) return 'live';
    return start - now <= 7 * DAY_MS ? 'week' : 'soon';
};

export const daysUntil = (m, now = Date.now()) => Math.max(0, Math.ceil((dayStart(m.startsOn) - now) / DAY_MS));

// The next one coming up (or happening now), then the rest in date order.
export const flagshipsInOrder = (now = Date.now()) => {
    const upcoming = FLAGSHIP_MISSIONS.filter((m) => flagshipPhase(m, now) !== 'done');
    const done = FLAGSHIP_MISSIONS.filter((m) => flagshipPhase(m, now) === 'done');
    return [...upcoming, ...done];
};

export const flagshipPath = (slug) => `/m/${slug}`;
