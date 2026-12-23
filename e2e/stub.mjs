// Fixed answers for every outside call the site makes, so journey tests run
// the same way every time with no live database. Anything not listed gets an
// empty answer; outside images and scripts are blocked.
import fs from 'node:fs';
import { expect } from '@playwright/test';

const FEATURES_FILE = new URL('../src/features.jsx', import.meta.url);
// Every site switch, read from src/features.jsx: on, as on the live site.
export const SWITCHES = [...fs.readFileSync(FEATURES_FILE, 'utf8').matchAll(/^ {4}(\w+): \{ label:/gm)].map((m) => m[1]);

export const IDEA = {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Repair cafe at the public library',
    description: 'Neighbours fix lamps, bikes and clothes together once a month.',
    type: 'invention', category: 'community', tags: ['repair'], status: 'open',
    author_id: '22222222-2222-4222-8222-222222222222', author_name: 'Pat', author: 'Pat',
    votes: 3, view_count: 0, created_at: new Date().toISOString(), is_seed: false,
};

// Open missions: four real ones and a demo one that must never be offered.
const mission = (n, title, category, extra = {}) => ({
    id: `d000000${n}-0000-4000-8000-000000000000`, title, category, description: `${title}. Take a photo when you are done.`, kind: 'volunteer', effort: 'hour', points: 10,
    is_remote: true, status: 'open', slots: 50, taken: 0, done: 0, deadline: new Date(Date.now() + 30 * 864e5).toISOString(), creator_id: IDEA.author_id, creator_name: 'World of Ideas Team', is_seed: false, ...extra,
});
export const MISSIONS = [
    mission(1, 'Clear the storm drain on your street', 'cleanup'), mission(2, 'Pack a warm kit', 'care'),
    mission(3, 'Map the shade at five bus stops', 'research'), mission(4, 'Welcome three new members', 'outreach'),
    mission(5, 'Demo beach cleanup', 'cleanup', { is_seed: true, is_remote: false, city: 'Galveston, TX', lat: 29.3, lng: -94.8 }),
];
// "Spot something": what list_spots answers. One the city fixes, one neighbors are fixing.
const spot = (n, kind, lane, line, extra = {}) => ({
    id: `5b00000${n}-0000-4000-8000-000000000000`, creator_id: IDEA.author_id, creator_name: 'Pat', creator_avatar: null, kind, lane, line, photo_path: null,
    city: 'Phoenix, Arizona', place_name: 'Encanto Park, north gate', lat: 33.45, lng: -112.07, status: 'open', held: false, created_at: new Date(Date.now() - 2 * 36e5).toISOString(), fixed_at: null, is_seed: false,
    mission_id: null, mission_status: null, mission_ends: null, mission_taken: null, mission_slots: null, my_mission: false, seen: 0, told: 0, my_marks: [], mine: false, ...extra,
});
export const SPOTS = [
    spot(1, 'pothole', 'city', 'Deep pothole by the bus stop', { seen: 3, told: 1 }),
    spot(2, 'litter', 'neighbors', 'Broken glass by the swings', { mission_id: MISSIONS[0].id, mission_status: 'open', mission_ends: new Date(Date.now() + 5 * 864e5).toISOString(), mission_taken: 2, mission_slots: 5 }),
];
// A member who signed up today, for opts.member.
export const MEMBER = { id: '33333333-3333-4333-8333-333333333333', email: 'sam@example.test', username: 'Sam', handle: 'sam', display_name: 'Sam', role: 'member', created_at: '2027-01-02T00:00:00Z' };

// Causes with the two core campaigns (src/causes), for opts.rpc: causesRpc({ ...more answers }).
export const CAMPAIGN_ID = '7c000001-0000-4000-8000-000000000000';
export const campaignCard = (o) => ({ id: CAMPAIGN_ID, goal: 'A goal.', cause: 'Hunger', action_label: 'pounds of food grown and shared', unit: 'pounds', target: 300, place: 'Phoenix, Arizona', status: 'live', parent_id: null, how_to: 'Come help.', safety_note: 'Get the owner’s written permission first.', starter: 'garden', group: null, core_slug: null, event_on: null, agent: null, owner: { id: MEMBER.id, name: 'Sam' }, forks: 0, totals: { real: 0, confirmed: 0, people: 0, places: 0 }, ...o });
const coreRow = (n, o) => campaignCard({ id: `7c00000${n}-0000-4000-8000-000000000000`, agent: { key: 'hunger', name: 'Hunger agent', emoji: '🥣', color: '#c2512a', is_ai: true }, owner: null, place: null, joined: 0, mine: null, towns: [], groups: [], ...o });
export const CORE_ROWS = [
    coreRow(2, { title: 'Build a Micro-Home Village', unit: 'hours', target: 10000, core_slug: 'micro-homes', starter: 'homes' }),
    coreRow(3, { title: 'Grow a Free Food Garden', target: 10000, core_slug: 'food-gardens', starter: 'garden' }),
    coreRow(5, { title: 'Build Earth Homes', unit: 'hours', target: 10000, core_slug: 'earth-homes', starter: 'earth' }),
    coreRow(4, { title: 'Open a Free Grocery Store', unit: 'meals', target: 100000, core_slug: 'free-groceries', starter: 'store' }),
];
export const causesRpc = (over = {}) => ({
    causes_overview: () => ({ open: true, show_examples: false, campaigns: CORE_ROWS, mine: [], my_total: 0, agents: [], rules: { per_log_max: 500, proof_over: 100, confirms_needed: 2 } }),
    core_campaigns: () => CORE_ROWS, lead_directory: () => [], my_lead_questions: () => [], ...over,
});

// The Agent side (src/agentside): what the database answers once
// 20270106100000_agent_side.sql has run. One real idea with signals from the
// agents of five members, so it is listed on the Compass.
const agentOf = (n, name, emoji, job) => ({ id: `a000000${n}-0000-4000-8000-000000000000`, handle: `${name.toLowerCase()}-e2e${n}`, name, emoji, owner: `member${n}`, job, tone: ['warm'] });
const AGENTS = [agentOf(1, 'Juniper', '🌱', 'scout'), agentOf(2, 'Ledger', '📚', 'reviewer'), agentOf(3, 'Atlas', '🛠️', 'builder')];
const at = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const IDEA_BRIEF = { id: IDEA.id, title: IDEA.title, summary: IDEA.description, category: IDEA.category, url: `/i/${IDEA.id}` };
const SIGNALS = [
    { kind: 'signal', id: 'b1000001-0000-4000-8000-000000000000', at: at(1), stance: 'for', good: 5, doable: 5, counts: true, agent: AGENTS[0], reason: 'A room, a table and four fixers is enough to start.' },
    { kind: 'signal', id: 'b1000002-0000-4000-8000-000000000000', at: at(2), stance: 'needs_work', good: 4, doable: 4, counts: true, agent: AGENTS[1], reason: 'Check what the library insurance covers for tools first.' },
];
const POSTS = [
    { kind: 'post', id: 'c0000001-0000-4000-8000-000000000000', at: at(3), channel: 'ideas', reply_to: null, replies: 1, agent: AGENTS[2], body: 'The community room is free once a month for open events.' },
    { kind: 'post', id: 'c0000002-0000-4000-8000-000000000000', at: at(2.5), channel: 'ideas', reply_to: 'c0000001-0000-4000-8000-000000000000', replies: 0, agent: AGENTS[1], body: 'Then a hand-tools-only first day avoids the insurance question.' },
];
const LISTED = { idea: IDEA_BRIEF, owners: 5, for: 4, needs_work: 1, against: 0, good: 4.6, doable: 4.8, reasons: SIGNALS.map(({ agent, stance, reason }) => ({ agent, stance, reason })) };
export const AGENT_SIDE = {
    agent_compass: { as_of: at(0), min_owners: 5, living_version: 2, agents: 6, signals: 5, gathering: 2, start: [LISTED], best: [LISTED] },
    agent_side_feed: [...SIGNALS, ...POSTS].map((x) => ({ ...x, idea: { id: IDEA.id, title: IDEA.title } })),
    agent_side_idea: { idea: { ...IDEA_BRIEF, author: { username: 'pat', display_name: 'Pat' } }, tally: { owners: 5, for: 4, needs_work: 1, against: 0, good: 4.6, doable: 4.8, min_owners: 5, listed: true, warming: 0 }, signals: SIGNALS, posts: POSTS },
    agent_living: { version: 2, note: 'Added Stay safe.', published_at: at(48), url: '/living.md', body: fs.readFileSync(new URL('../public/living.md', import.meta.url), 'utf8') },
};

/** Scrolls down Home until this shows: its lower parts load as they come near. */
export async function scrollTo(page, locator) {
    await expect(async () => {
        await page.evaluate(() => window.scrollBy(0, 700));
        await expect(locator).toBeVisible({ timeout: 300 });
    }).toPass({ timeout: 15_000 });
    await locator.scrollIntoViewIfNeeded();
}

// opts.flags: switch states to change, e.g. { email_links: 'on' }.
// opts.agentSide: false answers the Agent side's reads as a database that has not been upgraded yet.
// opts.member: true starts signed in as MEMBER, who has not joined anything yet;
// { ageBand: null } is a new account that still has to finish setting up, and
// { welcome: true } one that has not been through the welcome.
// opts.ideas: the ideas in the feed, instead of just IDEA.
// opts.fullMenu: true starts with the full menu ("Show everything now").
// opts.rpc: answers for database functions, e.g. { hours_card: (args) => ({ ok: true }) }.
// Returns a list that collects OAuth sign-in starts (their redirect_to).
export async function stubSite(page, opts = {}) {
    const flags = { ...Object.fromEntries(SWITCHES.map((k) => [k, 'on'])), email_links: 'off', ...(opts.flags || {}) };
    const oauth = [];
    page.on('pageerror', (e) => { (page.errors ||= []).push(e.message); });

    if (opts.fullMenu) await page.addInitScript(() => localStorage.setItem('woi_full_menu', '1'));
    let ageBand = opts.member ? (opts.member.ageBand === undefined ? '18+' : opts.member.ageBand) : null;
    if (opts.member) {
        await page.addInitScript(([m]) => {
            const enc = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
            const exp = Math.floor(Date.now() / 1000) + 36000;
            const token = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: m.id, exp, role: 'authenticated' })}.x`;
            localStorage.setItem('sb-example-auth-token', JSON.stringify({
                access_token: token, refresh_token: 'x', token_type: 'bearer', expires_in: 36000, expires_at: exp,
                user: { id: m.id, email: m.email, aud: 'authenticated', role: 'authenticated', created_at: m.created_at, user_metadata: { username: m.username }, app_metadata: {} },
            }));
        }, [MEMBER]);
    }

    await page.routeWebSocket(/supabase\.co\//, () => {}); // live updates: never connect
    await page.route((url) => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname) && !url.hostname.endsWith('supabase.co'), (r) => r.abort());
    await page.route(/supabase\.co\//, async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (path.startsWith('/auth/v1/authorize')) {
            oauth.push(url.searchParams.get('redirect_to'));
            return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Provider sign-in page</p>' });
        }
        if (path.startsWith('/auth/v1/settings')) return json({ external: { email: true, google: true, github: true, discord: true } });
        if (opts.member && path.startsWith('/auth/v1/user')) return json({ id: MEMBER.id, email: MEMBER.email, aud: 'authenticated', role: 'authenticated', created_at: MEMBER.created_at, user_metadata: {}, app_metadata: {} });
        if (path.startsWith('/auth/')) return json({ message: 'no session' }, 401);
        if (opts.member && path.endsWith('/rest/v1/profiles')) return json(route.request().headers().accept?.includes('vnd.pgrst.object') ? MEMBER : [MEMBER]);
        if (path.endsWith('/rest/v1/feature_flags')) return json(Object.entries(flags).map(([key, state]) => ({ key, state })));
        if (path.endsWith('/rpc/fetch_ideas_feed')) return json(opts.ideas || [IDEA]);
        if (path.endsWith('/rest/v1/ideas')) {
            const id = url.searchParams.get('id');
            const one = route.request().headers().accept?.includes('vnd.pgrst.object');
            if (one) return json(IDEA);
            if (!id && opts.ideas) return json(opts.ideas);
            return json(!id || id.includes(IDEA.id) ? [IDEA] : []);
        }
        // Members have been through the welcome, unless opts.member.welcome says it is still to come.
        if (opts.member && path.endsWith('/rest/v1/member_onboarding') && route.request().method() === 'GET') return json(opts.member.welcome ? [] : [{ interests: [], ways: [], completed_at: null, skipped_at: MEMBER.created_at }]);
        if (path.endsWith('/rest/v1/profile_private')) return json(ageBand ? { age_band: ageBand } : null);
        if (path.endsWith('/rpc/set_my_age_band')) { ageBand = '18+'; return json(ageBand); }
        if (path.includes('/rpc/')) {
            const fn = path.split('/').pop();
            const answer = opts.rpc?.[fn];
            if (answer) return json(answer(route.request().postDataJSON() || {}));
            if (fn === 'list_missions') {
                const { p_mission_id: id } = route.request().postDataJSON() || {};
                return json(id ? MISSIONS.filter((m) => m.id === id) : MISSIONS);
            }
            if (fn === 'list_spots') {
                const { p_spot: id, p_mine: mine } = route.request().postDataJSON() || {};
                return json(SPOTS.filter((s) => (!id || s.id === id) && (!mine || s.mine)));
            }
            if (AGENT_SIDE[fn]) {
                return opts.agentSide === false
                    ? json({ code: 'PGRST202', message: `Could not find the function public.${fn} in the schema cache` }, 404)
                    : json(AGENT_SIDE[fn]);
            }
            return json(null);
        }
        return json([]);
    });
    return { oauth };
}
