// Ready-made pages for groups that already exist: what the club page says, its
// rules, and a small first event. Leaders change any of it before or after.
// Links: /?start=<id>, one per kind (worldofideas.earth/?start=church).
//
// Every first event follows the same recipe (Field Guide: "How to ask people to
// help"): two hours or less, a clear end, one job, and "bring one friend".
// Keep it nonpartisan: nothing here asks anyone to back a candidate or a party.
// supabase/tests/ready_made_clubs.test.mjs saves each one against the real rules.

const EVERYONE = ['Everyone is welcome', 'New faces first. Say hello, share the tools, and show people what to do.'];
const PRIVATE = ['Keep private details private', 'This page is public. No phone numbers, home addresses or other people\u2019s details.'];
const NEIGHBORS = ['We work on places, not politics', 'Talk about the street, the park or the shelf. Leave candidates and parties for somewhere else.'];

export const STARTERS = [
    {
        id: 'cleanup-crew', label: 'Cleanup crew', emoji: '🧹', color: '#15803d', category: 'Climate & nature',
        about: 'We clean up the places we walk past every day. Come once or come every time: gloves and bags are here for you.',
        rules: [EVERYONE, ['Gloves on, hazards alone', 'Leave needles, glass and chemicals where they are and tell the leader.'], PRIVATE],
        event: {
            kind: 'cleanup', title: 'Two-hour neighborhood cleanup', hours: 2, spots: 15,
            description: 'We pick one block or one stretch of path and leave it clean. We start with a two-minute safety talk, work in pairs, and take one photo together at the end.\n\nPlease bring one friend.',
            bring: 'Water, closed shoes and a hat. Gloves and bags are provided.',
            safety: 'Gloves on the whole time. Stay out of the road. Leave needles, broken glass and anything that looks hazardous where it is and tell the leader.',
        },
    },
    {
        id: 'run-club', label: 'Run, walk or bike club', emoji: '🏃', color: '#c2410c', category: 'Health & food',
        about: 'We move together and leave our route better than we found it. Every pace is welcome and nobody gets left behind.',
        rules: [EVERYONE, ['Nobody gets left behind', 'The group waits at every turn. The slowest pace sets the plan.'], PRIVATE],
        event: {
            kind: 'cleanup', title: 'Easy loop and a bag of litter', hours: 1.5, spots: 20,
            description: 'An easy loop at talking pace. Everyone carries one small bag and picks up what they pass. We finish where we started and count the bags.\n\nPlease bring one friend, any pace.',
            bring: 'Water, comfortable shoes, and lights if you ride. Gloves and small bags are provided.',
            safety: 'Stay on paths and sidewalks and follow traffic rules. Helmets if you ride. Pick up only what is safe to touch. Stop whenever you like.',
        },
    },
    {
        id: 'church', label: 'Church or faith group', emoji: '🕊️', color: '#4f46e5', category: 'Community',
        about: 'We look after our neighbors, one small job at a time. You don\u2019t have to share our faith to lend a hand or to get one.',
        rules: [['Everyone is welcome', 'You don\u2019t have to share our faith to help here, and nobody is asked to.'], NEIGHBORS, PRIVATE],
        event: {
            kind: 'care', title: 'Pack care kits for our neighbors', hours: 1.5, spots: 20,
            description: 'We pack simple kits (socks, water, snacks, a kind note) for a local shelter to hand out. One table, one hour of packing, then we clean up together.\n\nPlease bring one friend and, if you can, one pair of new socks.',
            bring: 'One pair of new socks if you can. Come anyway if you can\u2019t.',
            safety: 'Wash hands before packing. Sealed food only. Nobody works alone with a child or a vulnerable adult.',
        },
    },
    {
        id: 'co-op', label: 'Co-op', emoji: '🧺', color: '#a16207', category: 'Work & money',
        about: 'We own it together and run it together. Members and curious neighbors are both welcome at our work days.',
        rules: [EVERYONE, ['Many hands, small jobs', 'Take one job you can finish today. Ask if you need a hand.'], PRIVATE],
        event: {
            kind: 'repair', title: 'Open work hour: fix, sort and stock', hours: 2, spots: 12,
            description: 'Come see how the co-op works by helping it run. We split into three small jobs: fix something, sort something, stock something. No membership needed.\n\nPlease bring one friend who has never been.',
            bring: 'Closed shoes and water. Your own tools if you have a favorite.',
            safety: 'Lift with your legs and ask for help with anything heavy. Unplug tools before you adjust them.',
        },
    },
    {
        id: 'garden', label: 'Garden or tree group', emoji: '🌳', color: '#15803d', category: 'Climate & nature',
        about: 'We plant, water and share what grows. No experience needed: someone will show you how.',
        rules: [EVERYONE, ['Look after what we plant', 'Shut the gate, put tools back, and water before you leave.'], PRIVATE],
        event: {
            kind: 'planting', title: 'Morning in the garden: weed, water, plant', hours: 2, spots: 12,
            description: 'Three easy jobs: weed one bed, water the young trees, plant what is ready. We show you how and stop for a break halfway.\n\nPlease bring one friend.',
            bring: 'Water, a hat, and clothes that can get muddy. Gloves and tools are provided.',
            safety: 'Take breaks in the shade and drink water. We only dig where it is already cleared to dig.',
        },
    },
    {
        id: 'neighbors', label: 'Another neighborhood group', emoji: '🏘️', color: '#be185d', category: 'Community',
        about: 'Neighbors who fix small things together. If you live, work or go to school nearby, you belong here.',
        rules: [EVERYONE, NEIGHBORS, PRIVATE],
        event: {
            kind: 'other', title: 'Meet your neighbors and pick one thing to fix', hours: 1, spots: 20,
            description: 'One hour. Everyone names one small thing nearby that needs fixing. We pick one together and set a day to do it.\n\nPlease bring one friend from your street.',
            bring: 'One small thing you would like to see fixed.',
            safety: 'We meet in a public place. You can leave at any time, for any reason.',
        },
    },
];
export const starterById = (id) => STARTERS.find((s) => s.id === id) || null;

/** The club and first event a starter makes for this group. */
export const starterPage = (id, { name = '', place = '' } = {}) => {
    const s = starterById(id) || STARTERS[STARTERS.length - 1];
    return { name: name.trim(), place: place.trim(), description: s.about, badge: s.emoji, color: s.color, category: s.category, rules: s.rules, event: s.event };
};

/** The first Saturday at least nine days off: time for a check, and for people to hear about it. */
export const firstSaturday = (now = new Date()) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 9);
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
    return d;
};
