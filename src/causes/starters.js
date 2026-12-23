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
// Nonpartisan. No cash and no fundraising here: the full guides
// (src/data/projectGuides.js) say how to raise money through a charity. "About" on every estimate.

import { getProject } from '../data/projectGuides.js';

const getProjectGroup = (key) => getProject(key)?.group || 'neighbors';
const job = (name, does) => ({ name, does });

export const STARTERS = [
    {
        key: 'homes', project: 'homes', emoji: '🏠', label: 'Micro-home village', hint: 'Small rooms with a door that locks', adults: true,
        thing: 'the church’s empty lot on 7th Avenue', fixed: 'ten small homes with a shared kitchen and garden',
        name: (t, city) => `Micro homes for ${city}`, unit: 'hours', target: 300, want: 'build small, warm homes with doors that lock', short: 'building small homes',
        jobs: [job('Land finder', 'List five lots, find out who owns them, and ask for a meeting.'), job('Build lead', 'Know tools? Lead one small team for a morning.'), job('Door opener', 'Talk to the church, the city and the neighbors before we build.')],
        day: 'Build beds and planters, and plan the first home', bring: 'Closed shoes, gloves, water and one friend',
        ask: 'I need ten people for one morning.',
        permit: (k) => `Hi, my name is [your name] and I live in ${k.city}. A few of us want to build a small number of safe, warm micro homes, and we’re asking about ${k.t}. A local charity would be responsible, the city would approve every step, and nothing would start without your written yes. Could we meet for 20 minutes?`,
        permitTitle: 'Ask about the land', permitText: 'Your county assessor’s website shows who owns a lot. Churches and cities are the best ones to ask first. Nobody builds or moves in until the owner and the city say yes in writing.',
    },
    {
        key: 'earth', project: 'earth', emoji: '🧱', label: 'Earth homes', hint: 'Clay and straw walls, one shared plan', adults: true,
        thing: 'the empty lot behind the church', fixed: 'one approved plan and one home someone can live in',
        name: (t, city) => `Earth homes for ${city}`, unit: 'hours', target: 300, want: 'build a small home with thick walls of clay and straw, then share the plan', short: 'building homes from clay and straw',
        jobs: [job('Engineer finder', 'Ask ten people who build for a living for one name each.'), job('Wall lead', 'Learn the mix, then lead one small team for a morning.'), job('Door opener', 'Talk to charities, the city and whoever owns the land.')],
        day: 'Build a practice wall together', bring: 'Old clothes, closed shoes, gloves, water and one friend',
        ask: 'I need ten people for one morning.',
        permit: (k) => `Hi, my name is [your name] and I live in ${k.city}. A few of us want to build one small home with walls of clay and straw, and we’re asking about ${k.t}. A local charity would be responsible, an engineer would design it, the city would approve every step, and nothing would start without your written yes. Could we meet for 20 minutes?`,
        permitTitle: 'Ask about the land', permitText: 'Your county assessor’s website shows who owns a lot. For a practice wall you need the owner’s written yes, and call 811 before you dig. For a home you also need an engineer and the city’s permit.',
    },
    {
        key: 'garden', project: 'garden', emoji: '🥕', label: 'Free food garden', hint: 'Raised beds on an empty lot',
        thing: 'the empty lot by the library', fixed: 'six raised beds and a free food table every Saturday',
        name: (t, city) => `A free food garden for ${city}`, unit: 'pounds', target: 300, want: 'grow food that anyone can pick up for free', short: 'planting a free food garden',
        jobs: [job('Bed builder', 'Bring a drill or strong arms for one morning.'), job('Waterer', 'Take one week of watering.'), job('Plant finder', 'Ask garden centers and neighbors for seeds, soil and wood.')],
        day: 'Build and plant the first two beds', bring: 'Gloves, a hat, water and one friend',
        ask: 'I need ten people for one morning, and ten who’ll water for a week each.',
        permit: (k) => `Hi, my name is [your name] and I live in ${k.city}. A few neighbors would like to grow free food here: ${k.t}. We’d build raised beds, test the soil, keep it tidy and put the agreement in writing. Could we use it for three years, and is there a water tap?`,
        permitTitle: 'Get the owner’s written yes', permitText: 'Ask for three years and find the water tap. Test the soil before you plant, because old lots can have lead in them. Call 811 before you dig. It’s free.',
    },
    {
        key: 'store', project: 'store', emoji: '🛒', label: 'Free grocery store', hint: 'Start with one table a week',
        thing: 'the empty shop on Main Street', fixed: 'a free store open two days a week, no questions asked',
        name: (t, city) => `A free grocery store for ${city}`, unit: 'meals', target: 1000, want: 'open a store where the price is zero', short: 'opening a free grocery store',
        jobs: [job('Table host', 'Say hello, keep the table full, and learn people’s names.'), job('Food finder', 'Ask five shops, bakeries or farms for a weekly pickup.'), job('Driver', 'Pick up food once a week in your own car.')],
        day: 'One free grocery table', bring: 'One bag of rice or beans if you can, and one friend',
        ask: 'I need five people for one morning.',
        permit: (k) => `Hi, my name is [your name]. A few of us in ${k.city} want to start a free grocery table, and one day a free store. The place we have in mind is ${k.t}. What food can we give out, do we need a permit, and could we work under a group that’s already your partner?`,
        permitTitle: 'Call the food bank and the health department', permitText: 'The food bank tells you what’s missing and how to become a partner. The county health department tells you what you can give out. Start with sealed food and whole vegetables.',
    },
    {
        key: 'fridge', project: 'store', emoji: '🥫', label: 'Free food shelf or fridge', hint: 'Open day and night, on one wall',
        thing: 'the wall outside the community center', fixed: 'a full shelf every day, open to anyone',
        name: (t, city) => `A free food shelf for ${city}`, unit: 'meals', target: 300, want: 'keep one free food shelf full, day and night', short: 'setting up a free food shelf',
        jobs: [job('Shelf builder', 'Build a dry, sturdy shelf, or find a fridge that works.'), job('Stocker', 'Take one day a week to fill it.'), job('Checker', 'Clean it, check dates and throw out anything unsafe.')],
        day: 'Put up the shelf and fill it', bring: 'Five things you’d eat yourself, and one friend',
        ask: 'I need seven people, one for each day of the week.',
        permit: (k) => `Hi, my name is [your name]. A few neighbors in ${k.city} would like to put a free food shelf here: ${k.t}. We’d check and clean it every day and take it away if you ask. Could we have your written yes? If we add a fridge, could we use a plug?`,
        permitTitle: 'Ask the owner and the health department', permitText: 'You need the owner’s yes in writing. A dry shelf is easiest. A fridge needs power, a daily check, and often a word with the health department.',
    },
    {
        key: 'rescue', project: 'store', emoji: '🥖', label: 'Food rescue run', hint: 'Pick up good food before it’s thrown out',
        thing: 'the bakery that throws out bread at closing', fixed: 'every loaf picked up and eaten by morning',
        name: (t, city) => `${city} rescues 1,000 meals`, unit: 'meals', target: 1000, want: 'pick up good food before it’s thrown out, and get it to people the same day', short: 'picking up good food before it’s thrown out',
        jobs: [job('Driver', 'Do one pickup a week in your own car.'), job('Asker', 'Ask five shops what they throw away and when.'), job('Counter', 'Weigh it and log the meals.')],
        day: 'The first pickup and drop-off', bring: 'A car, clean boxes, a cooler and one friend',
        ask: 'I need five drivers for one evening a week each.',
        permit: (k) => `Hi, my name is [your name], from ${k.city}. What happens to your good food at closing time? We’d like to pick it up at a set time each week and take it to a local charity. Federal law protects businesses that give good food in good faith, and we’d always turn up. Could we try it for two weeks?`,
        permitTitle: 'Line up both ends', permitText: 'First find a food bank, church or shelter that’ll take the food, and ask what they need. Then ask the shop. Food stays sealed or covered, and cold food stays cold.',
    },
    {
        key: 'cityhall', project: 'homes', emoji: '🏛️', label: 'Get the city to say yes', hint: 'Land, permits and a vote for homes',
        thing: 'the city lot nobody uses', fixed: 'the council votes to let us build small homes there',
        name: (t, city) => `Ask ${city} to say yes to homes`, unit: 'comments', target: 20, want: 'get the city to give us land and permits for small homes', short: 'asking the city to say yes to homes',
        jobs: [job('Speaker', 'Speak for two minutes, in your own words.'), job('Writer', 'Send a short comment if you can’t be there.'), job('Fact finder', 'Find the date, the agenda and one good number.')],
        day: 'Meet an hour early, walk in together', bring: 'Two minutes of notes and one friend',
        ask: 'I need five people to speak for two minutes each.',
        permit: (k) => `Hi, my name is [your name] and I live in ${k.city}. I’d like to speak about using this for small homes: ${k.t}. When is the next meeting where that fits, and how do I sign up for public comment?`,
        permitTitle: 'Find the meeting', permitText: 'The clerk’s office answers this all day long. Ask for the date, the agenda and how to sign up.',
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
    const title = String(a.title || '').trim() || (target === s.target ? goodName : goodName.replace(s.target.toLocaleString('en-US'), target.toLocaleString('en-US')));
    const goal = `We want to ${s.want}. Where: ${t}. What done looks like: ${fixed}. ${s.ask} We start with one small day and go from there.`;
    const circle = CIRCLES.find((c) => (a.circles || []).includes(c.id)) || CIRCLES[0];
    return {
        starter: s, title, city, target, unit: s.unit, goal, jobs: s.jobs, firstAsk: circle.first,
        day: { title: s.day, bring: s.bring, length: 'About 90 minutes', on: a.day || null },
        flyer: {
            head: title,
            why: `We want to ${s.want}. Done looks like this: ${fixed}.`,
            when: day || 'Day coming soon', bring: s.bring, ask: s.ask,
        },
        say: [
            { label: '10 seconds, at a door or a counter', text: `Hi, I’m [your name], I live nearby. In ${city}, we’re ${s.short}. Would you give us 90 minutes?` },
            { label: '30 seconds, to a group', text: `Hi, I’m [your name], from here in ${city}. We want to ${s.want}. We’re starting with ${t}. Done looks like this: ${fixed}. The first day is ${day || 'soon'}, about 90 minutes. ${s.ask} Come if you can. If you can’t, tell me one person who would.` },
        ],
        friend: (name) => `Hey${name ? ` ${name}` : ''}, I’m starting something in ${city}: we want to ${s.want}. Would you give me 90 minutes ${when}? I’d love to have you there.${link}`,
        permit: s.permit ? s.permit(k) : '',
        posts: [
            { label: 'The idea', text: `We want to ${s.want}, right here in ${city}. Who’s with me?${link}` },
            { label: 'The picture', text: `Close your eyes and picture it: ${fixed}. That’s what we want for ${city}.${link}` },
            { label: 'The ask', text: `${s.ask} ${day ? `${day}. ` : ''}Bring one friend.${link}` },
            { label: 'The jobs', text: `Three jobs, pick one. ${s.jobs.map((j) => `${j.name}: ${j.does}`).join(' ')}${link}` },
            { label: 'The day before', text: `${day ? `${day} is the day` : 'Tomorrow’s the day'}. Bring: ${s.bring.charAt(0).toLowerCase()}${s.bring.slice(1)}. See you there.${link}` },
        ],
        remind: `Hi! See you ${day ? `on ${day}` : 'tomorrow'}. Bring: ${s.bring.charAt(0).toLowerCase()}${s.bring.slice(1)}. If something came up, just tell me, no hard feelings.${link}`,
        thanks: `Thank you for showing up for ${city}. Here’s what we did today, and here’s when we do it again: [next day].${link}`,
    };
}

/** The 14-day guide: one next step at a time. needsLive steps wait for the staff check. */
export function guideSteps(kit, { names = [] } = {}) {
    const s = kit.starter;
    const people = names.filter(Boolean).slice(0, 3);
    return [
        { id: 'friends', day: 1, title: people.length ? `Ask ${people.join(', ')}` : 'Ask three people you know', text: `Start with ${kit.firstAsk}. One message each, not a group text. People say yes to a person.`,
            copies: people.length ? people.map((n) => ({ label: `For ${n}`, text: kit.friend(n) })) : [{ label: 'Message', text: kit.friend('') }] },
        { id: 'look', day: 1, title: 'Go and look', text: 'Stand there for ten minutes. Take one photo from the street. You’ll use it as your “before”.' },
        { id: 'permit', day: 2, title: s.permitTitle, text: s.permitText, copies: kit.permit ? [{ label: 'What to write', text: kit.permit }] : [] },
        { id: 'day', day: 3, title: 'Pick the day', text: 'About ten days from now works best. A weekend morning, 90 minutes. Then post the event so people can sign up. An adult has to host it.',
            pickDay: true, page: { id: 'volunteer', label: 'Post the event' } },
        { id: 'post', day: 4, title: 'Tell your town', text: 'Post the first one today, then one every few days. Use your own photo.', copies: kit.posts, needsLive: true },
        { id: 'flyer', day: 5, title: 'Put up five flyers', text: 'Library, laundromat, cafe, school, corner store. Ask before you tape.', flyer: true, needsLive: true },
        { id: 'group', day: 6, title: 'Ask one group', text: 'One club, class, team or faith group. One group can bring ten people at once.', copies: kit.say, needsLive: true },
        { id: 'home', day: 7, title: 'Make a group for it', text: 'A group keeps people together after day one: a page, a chat, and the full guide as a checklist everyone can see.', start: getProjectGroup(s.project) },
        { id: 'jobs', day: 8, title: 'Give everyone a job', text: 'People come back when they’re needed. Write to each person who’s in and ask them to take one job.', jobs: true, needsLive: true },
        { id: 'safety', day: 10, title: 'Check it’s safe', text: null, safety: true },
        { id: 'remind', day: 12, title: 'Remind everyone', text: 'The day before, one message each.', copies: [{ label: 'Reminder', text: kit.remind }], needsLive: true },
        { id: 'meet', day: 13, title: 'Do it', text: 'Say hello to everyone by name, do the work, and take the “after” photo from the same spot.', needsLive: true },
        { id: 'log', day: 14, title: 'Count it, say thanks, set the next one', text: 'Log what you did, ask others to log theirs, and thank every person the same day.', copies: [{ label: 'Thank you', text: kit.thanks }], log: true, needsLive: true },
    ];
}
