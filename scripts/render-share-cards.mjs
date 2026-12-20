// Renders sample share cards to share-card-previews/*.png so the design can be
// checked without deploying, and refreshes public/og-default.png. Uses the same
// template the server uses.
//   npm run cards:preview
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { buildCardTree, CARD_FONTS, CARD_COLORWAYS, TYPE_LAYOUTS, CARD_WIDTH, CARD_HEIGHT } from '../src/share/cardTemplate.js';
import { getFlagshipMission } from '../src/data/flagshipMissions.js';
import { getChallenge } from '../src/data/challenges.js';

const require = createRequire(import.meta.url);
const fonts = CARD_FONTS.map(({ name, weight, style, file }) => ({ name, weight, style, data: readFileSync(require.resolve(file)) }));
const dataUri = (path, mime) => `data:${mime};base64,${readFileSync(new URL(path, import.meta.url)).toString('base64')}`;
const photo = dataUri('../src/assets/map_bg.png', 'image/jpeg');
const face = dataUri('../src/assets/founder.png', 'image/png');
const origin = 'https://worldofideas.earth';

const samples = {
    'idea-with-image': { kind: 'idea', data: {
        title: 'Solar canopies over every parking lot in America',
        description: 'Shade cars, charge EVs and power 30 million homes using land we have already paved over.',
        category: 'infrastructure', author_name: 'Campton Wilkins', author_avatar: face, title_image: photo,
        votes: 12840, comment_count: 412, forks: 96 } },
    'idea-text-only': { kind: 'idea', data: {
        title: 'A public library for tools',
        description: 'Borrow a drill, a sewing machine or a 3D printer the way you borrow a book. Neighborhood-run, membership funded.',
        category: 'philanthropy', author_name: 'Ada Rivers', votes: 342, comment_count: 28, forks: 4 } },
    'idea-long-title': { kind: 'idea', data: {
        title: 'Turn decommissioned shopping malls into vertical farms, maker spaces and affordable starter housing for young families',
        description: '<p>Malls are <b>dying</b> everywhere. Their roofs, loading docks and HVAC are perfect for indoor agriculture.</p>',
        category: 'ecology', author_name: 'Jordan Lee', votes: 1999, comment_count: 1, forks: 0 } },
    profile: { kind: 'profile', data: {
        display_name: 'Campton Wilkins', job: 'Founder', location: 'Austin, TX', avatar_url: face,
        bio: 'Building World of Ideas, a place where anyone can post an idea and find the people to make it real.',
        submissions: 37, ideas: 37, followers_count: 2480, influence: 9150, impact_points: 640, border_color: '#7d5fff',
        is_verified: true, trust_level: 'builder', member_number: 1, featured_work: 'Solar canopies over every parking lot',
        badges: [
            { key: 'founder', name: 'Founder', icon: 'crown', tone: 'coins', tier: 1 },
            { key: 'finisher', name: 'Finisher', icon: 'check-circle', tone: 'needs', tier: 2, tier_label: 'Silver' },
            { key: 'trusted', name: 'Trusted', icon: 'shield-check', tone: 'ranks', tier: 2, tier_label: 'Builder' },
        ] } },
    'profile-plain': { kind: 'profile', data: {
        display_name: 'Ada Rivers', job: 'Community organizer', location: 'Tucson, AZ',
        bio: 'Tool libraries, bike repair nights and anything that gets neighbours fixing things together.',
        ideas: 3, followers_count: 41, impact_points: 120, border_color: '#0f7f61' } },
    'profile-badge': { kind: 'profile', data: {
        display_name: 'Campton Wilkins', avatar_url: face, border_color: '#7d5fff',
        badge: { key: 'finisher', name: 'Finisher', icon: 'check-circle', tone: 'needs', tier: 2, tier_label: 'Silver', tier_count: 3,
            description: 'Finished tasks that a teammate confirmed.', progress: 12, unit: 'tasks', earned_at: '2026-12-20T00:00:00Z' } } },
    club: { kind: 'club', data: {
        name: 'Climate Builders', category: 'Technology', color: '#1DD1A1', member_count: 1204,
        description: 'Engineers, policy nerds and tinkerers shipping real climate fixes, one idea at a time.' } },
    'poll-hidden': { kind: 'poll', data: {
        question: 'Should every city publish its budget as a simple, searchable website?', kind: 'yes_no', scope: 'world', topic: 'policy',
        status: 'open', voters: 3410, countries: 41, show_results: false,
        options: [{ label: 'Yes', pct: null }, { label: 'No', pct: null }, { label: 'Not sure', pct: null }] } },
    'poll-results': { kind: 'poll', data: {
        question: 'What would most improve your neighborhood this year?', kind: 'choice', scope: 'community', topic: 'infrastructure',
        status: 'closed', voters: 1260, show_results: true,
        options: [{ label: 'Safer streets for walking and biking', pct: 48 }, { label: 'Better bus service', pct: 43 }, { label: 'More trees and shade', pct: 40 }, { label: 'A community garden or fridge', pct: 28 }] } },
    'poll-scale': { kind: 'poll', data: {
        question: 'Climate change is the most important problem my country faces.', kind: 'scale', scope: 'world', topic: 'ecology',
        status: 'open', voters: 5120, countries: 63, show_results: true,
        options: [{ label: 'Strongly disagree', pct: 9 }, { label: 'Disagree', pct: 11 }, { label: 'Not sure', pct: 12 }, { label: 'Agree', pct: 31 }, { label: 'Strongly agree', pct: 37 }] } },
    bill: { kind: 'bill', data: {
        title: 'Free school meals for every student', bill_number: 'EX-204', jurisdiction: 'Example State', topic: 'education',
        stage: 'floor', stage_label: 'Up for a vote', voters: 581, followers: 287 } },
    'flagship-earth-day': { kind: 'flagship', data: { ...getFlagshipMission('earth-day'), people: 1840, states: 37, crews: 212, cities: 160 } },
    'flagship-meetup': { kind: 'flagship', data: { ...getFlagshipMission('big-meetup'), people: 0, crews: 0, cities: 0 } },
    question: { kind: 'question', data: { question: 'If your block got one thing next month, what should it be?', choices: ['More trees', 'Benches', 'A safer crossing', 'A tool library'], theme: 'city', answers: 318 } },
    challenge: { kind: 'challenge', data: { ...getChallenge('meet-five'), people: 412, finished: 97 } },
    site: { kind: 'site' },
};

mkdirSync(new URL('../share-card-previews/', import.meta.url), { recursive: true });
for (const [name, input] of Object.entries(samples)) {
    const svg = await satori(buildCardTree({ ...input, origin }), { width: CARD_WIDTH, height: CARD_HEIGHT, fonts });
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: CARD_WIDTH } }).render().asPng();
    writeFileSync(new URL(`../share-card-previews/${name}.png`, import.meta.url), png);
    console.log(`share-card-previews/${name}.png`);
}

// Every colorway x type layout (share-card-previews/looks/).
mkdirSync(new URL('../share-card-previews/looks/', import.meta.url), { recursive: true });
for (const colorway of CARD_COLORWAYS) {
    for (const type of Object.keys(TYPE_LAYOUTS)) {
        for (const name of ['idea-with-image', 'idea-text-only', 'profile', 'club']) {
            const svg = await satori(buildCardTree({ ...samples[name], origin, colorway, type }), { width: CARD_WIDTH, height: CARD_HEIGHT, fonts });
            const png = new Resvg(svg, { fitTo: { mode: 'width', value: CARD_WIDTH } }).render().asPng();
            writeFileSync(new URL(`../share-card-previews/looks/${colorway}-${type}-${name}.png`, import.meta.url), png);
        }
    }
}
console.log('share-card-previews/looks/');

// The site-wide card used by index.html when a link is not an idea, profile or
// club. Committed to public/, so re-run this after changing the design.
{
    const svg = await satori(buildCardTree({ kind: 'site' }), { width: CARD_WIDTH, height: CARD_HEIGHT, fonts });
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: CARD_WIDTH } }).render().asPng();
    writeFileSync(new URL('../public/og-default.png', import.meta.url), png);
    console.log('public/og-default.png');
}
