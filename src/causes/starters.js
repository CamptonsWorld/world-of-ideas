// The campaign builder's words. Five answers go in, a whole campaign comes out:
// a name, a goal, three jobs, a first day, a flyer, what to say, a week of posts
// and the 14-day guide. Plain templates, so it works with no AI and no server.
//
// The database keeps its own short list (cause_starters in
// supabase/migrations/20270107200000_campaign_builder.sql) and decides the unit,
// the "how to help" and the safety words that get saved.
// supabase/tests/campaign_builder.test.mjs checks the two lists agree.
//
// House rules for the words: one clear ask, about 90 minutes, bring one friend.
// Nonpartisan. No fundraising pages, no cash. "About" on every estimate.

const job = (name, does) => ({ name, does });

export const STARTERS = [
    {
        key: 'place', emoji: '🏚️', label: 'A dead place', hint: 'An empty lot, shop, mall or corner',
        thing: 'the empty lot by the library', fixed: 'shade, benches and a place to sit together',
        name: (t, city) => `Bring back ${t} in ${city}`, unit: 'hours', target: 60,
        jobs: [job('Owner finder', 'Look up who owns it and help get a written yes.'), job('Work crew', 'Come to the first day with gloves and one friend.'), job('Picture taker', 'Take the before and after photos from the same spot.')],
        day: 'Clean, plant and sit down together', bring: 'Gloves, closed shoes, water and one friend',
        ask: 'I need ten people for one morning.',
        permit: (k) => `Hi, my name is [your name] and I live in ${k.city}. I’m writing about ${k.t}. A few neighbors would like to clean it up and make it a nicer place, at no cost to you. We’d only come on days you agree to, and we’d leave it better than we found it. Could we have your written permission for one morning? I’m happy to talk by phone or meet you there.`,
        permitTitle: 'Get the owner’s written yes', permitText: 'Your county assessor’s website shows who owns a property. Nobody steps on the lot until the owner says yes in writing.',
    },
    {
        key: 'child', emoji: '🛡️', label: 'Children dying of malaria', hint: 'Your town funds about one life', adults: true,
        thing: 'children dying of malaria, which a $6 net helps prevent', fixed: 'enough nets funded to save about one child’s life',
        name: (t, city) => `${city} saves a child`, unit: 'nets', target: 920, fixedTarget: true,
        jobs: [job('Host', 'Bring ten friends together for an hour and tell them why.'), job('Asker', 'Ask one workplace, club or faith group to take part.'), job('Scorekeeper', 'Remind people to log their nets, and share the count each week.')],
        day: 'One hour, one table, ten friends', bring: 'One friend and a phone',
        ask: 'If 46 of us each cover 20 nets, about $120, our town gets there.',
        look: 'Read how it works before you ask anyone. GiveWell explains the numbers, and the Against Malaria Foundation shows where its nets go.',
        permitTitle: 'Decide how you’ll ask', permitText: 'Ask adults only. Everyone gives straight to the charity on its own site and keeps their own receipt. Never collect cash or pass money on for someone else.',
    },
    {
        key: 'cleanup', emoji: '🧹', label: 'Trash and litter', hint: 'A wash, park, beach or block',
        thing: 'the trash along the canal path', fixed: 'a clean path people want to walk again',
        name: (t, city) => `Clean up ${t} in ${city}`, unit: 'pounds', target: 500,
        jobs: [job('Bag crew', 'Come with gloves and one friend.'), job('Weigher', 'Weigh the bags and keep the count.'), job('Picture taker', 'Take the before and after photos from the same spot.')],
        day: 'Two bags each, then breakfast', bring: 'Gloves, closed shoes, water and one friend',
        ask: 'I need ten people for one morning.',
        permit: (k) => `Hi, my name is [your name]. A few neighbors in ${k.city} would like to pick up ${k.t}. Is there anything we need from you first, and can the city take the bags afterwards? We’re planning about 90 minutes on a weekend morning.`,
        permitTitle: 'Ask who looks after it', permitText: 'Most cities say yes fast, and many lend gloves, bags and a pickup truck.',
    },
    {
        key: 'food', emoji: '🍲', label: 'Hungry neighbors', hint: 'Food bank shifts, a community fridge',
        thing: 'families here running out of food before payday', fixed: 'a full shelf at the food bank every week',
        name: (t, city) => `${city} shares 500 meals`, unit: 'meals', target: 500,
        jobs: [job('Shift taker', 'Take one food bank shift this month.'), job('Collector', 'Collect food at work, school or your building.'), job('Driver', 'Take what we collect to the food bank.')],
        day: 'One food bank shift together', bring: 'Closed shoes and one friend',
        ask: 'I need ten people for one shift.',
        permit: (k) => `Hi, my name is [your name]. A few of us in ${k.city} want to help. When could a group of ten take a shift, and what food do you need most right now?`,
        permitTitle: 'Call the food bank', permitText: 'Ask what they really need. It’s often not what people guess.',
    },
    {
        key: 'trees', emoji: '🌳', label: 'No shade', hint: 'Plant trees, keep young ones alive',
        thing: 'the bus stop with no shade', fixed: 'trees that make it through their first summer',
        name: (t, city) => `Shade for ${t} in ${city}`, unit: 'trees', target: 25,
        jobs: [job('Planter', 'Come to the planting day with one friend.'), job('Waterer', 'Take one week of watering this summer.'), job('Tree finder', 'Ask a nursery, the city or a tree group for young trees.')],
        day: 'Plant, water and name the trees', bring: 'A shovel if you have one, gloves, water and one friend',
        ask: 'I need ten people for one morning, and ten who’ll water for a week each.',
        permit: (k) => `Hi, my name is [your name]. A few neighbors in ${k.city} would like to add shade here: ${k.t}. Can we plant, which trees do you allow, and does the city have any to give? We’ll water them through their first summer.`,
        permitTitle: 'Ask who owns the ground', permitText: 'Ask the city or the owner first, and call your local “call before you dig” line. It’s free.',
    },
    {
        key: 'learn', emoji: '📚', label: 'Kids or adults falling behind', hint: 'Reading, tutoring, a skill you know',
        thing: 'kids at our library who need a reading partner', fixed: 'every one of them has someone to read with each week',
        name: (t, city) => `Reading partners for ${city}`, unit: 'hours', target: 50,
        jobs: [job('Reader', 'Give one hour a week.'), job('Finder', 'Tell families and schools it’s there.'), job('Host', 'Keep the table, the sign-in sheet and the snacks.')],
        day: 'One table at the library', bring: 'A book you love and one friend',
        ask: 'I need five people for an hour a week.',
        permit: (k) => `Hi, my name is [your name]. A few of us in ${k.city} would like to give an hour a week of reading help. Do you have a program we can join, and how do you check volunteers?`,
        permitTitle: 'Join a program that checks volunteers', permitText: 'Work through a library or school. That keeps the kids safe, and you too.',
    },
    {
        key: 'repair', emoji: '🔧', label: 'Good things thrown away', hint: 'A repair day, a tool shelf, a swap',
        thing: 'good things going to the dump because nobody fixes them', fixed: 'a monthly repair table everyone knows about',
        name: (t, city) => `${city} fixes 50 things`, unit: 'things', target: 50,
        jobs: [job('Fixer', 'Bring your tools and patience for one morning.'), job('Greeter', 'Welcome people and write down what they brought.'), job('Finder', 'Find a room with tables and plugs.')],
        day: 'A two-hour repair table', bring: 'One broken thing, or your tools, and one friend',
        ask: 'I need three fixers and two greeters for one morning.',
        permit: (k) => `Hi, my name is [your name]. A few neighbors in ${k.city} want to run a free repair morning. Could we use a room with a few tables and plugs for about two hours? We’ll set up and clean up.`,
        permitTitle: 'Find a room', permitText: 'Libraries, faith groups and hardware stores often say yes.',
    },
    {
        key: 'company', emoji: '☕', label: 'People on their own', hint: 'Calls, visits, a weekly table',
        thing: 'older neighbors who go days without a visit', fixed: 'everyone who wants a visit gets one each week',
        name: (t, city) => `Nobody alone in ${city}`, unit: 'visits', target: 50,
        jobs: [job('Caller', 'Call one person a week.'), job('Visitor', 'Visit in pairs, twice a month.'), job('Host', 'Keep one table at a cafe or library, same time every week.')],
        day: 'One long table, coffee, no agenda', bring: 'Yourself and one friend',
        ask: 'I need five people with half an hour a week.',
        permit: (k) => `Hi, my name is [your name]. A few of us in ${k.city} have half an hour a week for someone who’d like company. Do you know people who’d want a call or a visit, and how do you like to introduce volunteers?`,
        permitTitle: 'Ask someone who knows them', permitText: 'A senior center, clinic or faith group can introduce you, so nobody opens the door to a stranger.',
    },
    {
        key: 'cityhall', emoji: '🏛️', label: 'Something the city should fix', hint: 'Show up, speak for two minutes',
        thing: 'the crossing by the school with no light', fixed: 'a safe crossing before the next school year',
        name: (t, city) => `Speak up for ${t} in ${city}`, unit: 'comments', target: 20,
        jobs: [job('Speaker', 'Speak for two minutes, in your own words.'), job('Writer', 'Send a short comment if you can’t be there.'), job('Fact finder', 'Find the date, the agenda and one good number.')],
        day: 'Meet an hour early, walk in together', bring: 'Two minutes of notes and one friend',
        ask: 'I need five people to speak for two minutes each.',
        permit: (k) => `Hi, my name is [your name] and I live in ${k.city}. I’d like to speak about ${k.t}. When is the next meeting where that fits, and how do I sign up for public comment?`,
        permitTitle: 'Find the meeting', permitText: 'The clerk’s office answers this all day long. Ask for the date, the agenda and how to sign up.',
    },
    {
        key: 'other', emoji: '✨', label: 'Something else', hint: 'You know what your town needs',
        thing: 'one thing you walk past and wish were better', fixed: 'something you could take a photo of',
        name: (t, city) => `Fix ${t} in ${city}`, unit: 'hours', target: 50,
        jobs: [job('Helper', 'Come to the first day with one friend.'), job('Finder', 'Find the room, the tools or the person we need.'), job('Picture taker', 'Take the before and after photos.')],
        day: 'The first 90 minutes', bring: 'Water and one friend',
        ask: 'I need ten people for 90 minutes.',
        permit: (k) => `Hi, my name is [your name] and I live in ${k.city}. A few of us would like to help with this: ${k.t}. Is there anything we need from you before we start?`,
        permitTitle: 'Ask who’s in charge of it', permitText: 'One polite question now saves a week later.',
    },
];
export const getStarter = (key) => STARTERS.find((s) => s.key === key) || null;

// Question 4: who they already know. It picks who to ask first.
export const CIRCLES = [
    { id: 'friends', label: 'Friends or family', first: 'the three friends who always say yes' },
    { id: 'neighbors', label: 'Neighbors', first: 'the neighbor you talk to most' },
    { id: 'group', label: 'A club, school or faith group', first: 'the person who runs your group' },
    { id: 'work', label: 'People at work', first: 'two people at work' },
    { id: 'shop', label: 'A local shop or business', first: 'the shop owner who knows everyone' },
    { id: 'none', label: 'Nobody yet', first: 'one person you see this week, even if you’ve never talked' },
];

// Question 5: how much time. It sizes the goal.
export const HOURS = [
    { id: 1, label: 'About 1 hour', size: 0.5 },
    { id: 2, label: '2 or 3 hours', size: 1 },
    { id: 5, label: '5 or more', size: 2 },
];

const LEAD_WORDS = /^(A|An|The|Our|My|This|That|These|Those|No|Empty|Old|Dead|Trash|Litter|Kids|Children|People|Families|Older|Good|Broken|One|Every|Everyone|Shade|Clean|Something)\b/;
// "The lot by the library." reads as "the lot by the library" inside a sentence.
export const inline = (s) => {
    const x = String(s || '').replace(/\s+/g, ' ').trim().replace(/[.!\s]+$/, '');
    return LEAD_WORDS.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x;
};
export const cityOf = (place) => String(place || '').split(',')[0].trim();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const sizedTarget = (starter, hours) => {
    if (starter.fixedTarget) return starter.target;
    const size = (HOURS.find((h) => h.id === Number(hours)) || HOURS[1]).size;
    return Math.max(5, Math.round((starter.target * size) / 5) * 5);
};
export const longDay = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : '');

/**
 * Everything the campaign needs, from the answers:
 * { starter, thing, place, fixed, circles, hours, title?, target?, day?, link? }
 */
export function buildKit(a) {
    const s = getStarter(a.starter);
    if (!s) return null;
    const t = inline(a.thing) || s.thing;
    const fixed = inline(a.fixed) || s.fixed;
    const city = cityOf(a.place) || 'our town';
    const target = Number(a.target) || sizedTarget(s, a.hours);
    const day = longDay(a.day);
    const k = { t, fixed, city, day };
    const link = a.link ? ` ${a.link}` : '';
    const when = day ? `on ${day}` : 'soon';
    const goodName = clip(s.name(t, city), 120);
    // A number in a ready name follows the goal ("Phoenix shares 250 meals").
    const title = String(a.title || '').trim() || (target === s.target ? goodName : goodName.replace(new RegExp(`\\b${s.target}\\b`), String(target)));
    const child = s.key === 'child';
    const why = child
        ? 'A malaria net costs about $6. About 920 nets save about one child’s life.'
        : `You know what I mean: ${t}.`;
    const goal = child
        ? `A malaria net costs about $6, and about 920 nets save about one child’s life. ${city} can do that together. Everyone gives straight to the charity, and we count the nets.`
        : `What needs fixing: ${t}. What done looks like: ${fixed}. ${s.ask} We start with one small day and go from there.`;
    const circle = CIRCLES.find((c) => (a.circles || []).includes(c.id)) || CIRCLES[0];
    return {
        starter: s, title, city, target, unit: s.unit, goal, jobs: s.jobs, firstAsk: circle.first,
        day: { title: s.day, bring: s.bring, length: 'About 90 minutes', on: a.day || null },
        flyer: {
            head: title,
            why: child ? why : `Done looks like this: ${fixed}.`,
            when: day || 'Day coming soon', bring: s.bring, ask: s.ask,
        },
        say: [
            { label: '10 seconds, at a door or a counter', text: child
                ? `Hi, I’m [your name], from here in ${city}. We’re funding enough malaria nets to save about one child’s life. Want to see how?`
                : `Hi, I’m [your name], I live nearby. We’re fixing something ${when}: ${t}. Would you come for 90 minutes?` },
            { label: '30 seconds, to a group', text: child
                ? `Hi, I’m [your name], from here in ${city}. ${why} A town our size can do that. ${s.ask} Every gift goes straight to the charity, never through me. If it’s not for you, that’s completely fine. If you know one person who’d care, tell them.`
                : `Hi, I’m [your name], from here in ${city}. ${why} Here’s what it could be: ${fixed}. We’re starting ${when} with about 90 minutes of work. ${s.ask} Come if you can. If you can’t, tell me one person who would.` },
        ],
        friend: (name) => (child
            ? `Hey${name ? ` ${name}` : ''}, I’m starting something: getting ${city} to fund enough malaria nets to save about one child’s life. It starts with a few of us talking for an hour. Would you come and tell me what you think?${link}`
            : `Hey${name ? ` ${name}` : ''}, I’m starting something small in ${city}: ${t}. I want it to be ${fixed}. Would you give me 90 minutes ${when}? I’d love to have you there.${link}`),
        permit: s.permit ? s.permit(k) : '',
        posts: [
            { label: 'The problem', text: child ? `Did you know this? ${why} I think ${city} can do it.${link}` : `This is in ${city}: ${t}. I’m done walking past it. Who’s with me?${link}` },
            { label: 'The picture', text: child ? `Imagine telling your kids that ${city} saved a child’s life this year. That’s the plan.${link}` : `Close your eyes and picture it: ${fixed}. That’s what we’re building in ${city}.${link}` },
            { label: 'The ask', text: `${s.ask} ${day ? `${day}. ` : ''}Bring one friend.${link}` },
            { label: 'The jobs', text: `Three jobs, pick one. ${s.jobs.map((j) => `${j.name}: ${j.does}`).join(' ')}${link}` },
            { label: 'The day before', text: `${day ? `${day} is the day` : 'Tomorrow’s the day'}. ${s.bring}. See you there.${link}` },
        ],
        remind: `Hi! See you ${day ? `on ${day}` : 'tomorrow'}. Bring: ${s.bring.charAt(0).toLowerCase()}${s.bring.slice(1)}. If something came up, just tell me, no hard feelings.${link}`,
        thanks: child ? `Thank you. Because of you, ${city} is closer to saving a child’s life. Here’s our count so far.${link}` : `Thank you for showing up for ${city}. Here’s what we did today, and here’s when we do it again: [next day].${link}`,
    };
}

/** The 14-day guide: one next step at a time. needsLive steps wait for the staff check. */
export function guideSteps(kit, { names = [] } = {}) {
    const s = kit.starter;
    const people = names.filter(Boolean).slice(0, 3);
    const child = s.key === 'child';
    return [
        { id: 'friends', day: 1, title: people.length ? `Ask ${people.join(', ')}` : 'Ask three people you know', text: `Start with ${kit.firstAsk}. One message each, not a group text. People say yes to a person.`,
            copies: people.length ? people.map((n) => ({ label: `For ${n}`, text: kit.friend(n) })) : [{ label: 'Message', text: kit.friend('') }] },
        { id: 'look', day: 1, title: child ? 'Know your facts' : 'Go and look', text: s.look || 'Stand there for ten minutes. Take one photo from the street. You’ll use it as your “before”.',
            links: child ? [{ label: 'GiveWell’s numbers', href: 'https://www.givewell.org/charities/top-charities' }] : [] },
        { id: 'permit', day: 2, title: s.permitTitle, text: s.permitText, copies: kit.permit ? [{ label: 'What to write', text: kit.permit }] : [] },
        { id: 'day', day: 3, title: 'Pick the day', text: 'About ten days from now works best. A weekend morning, 90 minutes. Then post the event so people can sign up. An adult has to host it.',
            pickDay: true, page: { id: 'volunteer', label: 'Post the event' } },
        { id: 'post', day: 4, title: 'Tell your town', text: 'Post the first one today, then one every few days. Use your own photo.', copies: kit.posts, needsLive: true },
        { id: 'flyer', day: 5, title: 'Put up five flyers', text: 'Library, laundromat, cafe, school, corner store. Ask before you tape.', flyer: true, needsLive: true },
        { id: 'group', day: 6, title: 'Ask one group', text: 'One club, class, team or faith group. One group can bring ten people at once.', copies: kit.say, needsLive: true },
        { id: 'jobs', day: 8, title: 'Give everyone a job', text: 'People come back when they’re needed. Write to each person who’s in and ask them to take one job.', jobs: true, needsLive: true },
        { id: 'safety', day: 10, title: 'Check it’s safe', text: null, safety: true },
        { id: 'remind', day: 12, title: 'Remind everyone', text: 'The day before, one message each.', copies: [{ label: 'Reminder', text: kit.remind }], needsLive: true },
        { id: 'meet', day: 13, title: 'Do it', text: child ? 'Tell them why it matters to you, show the numbers, and let people decide for themselves.' : 'Say hello to everyone by name, do the work, and take the “after” photo from the same spot.', needsLive: true },
        { id: 'log', day: 14, title: 'Count it, say thanks, set the next one', text: 'Log what you did, ask others to log theirs, and thank every person the same day.', copies: [{ label: 'Thank you', text: kit.thanks }], log: true, needsLive: true },
    ];
}
