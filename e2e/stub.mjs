// Fixed answers for every outside call the site makes, so journey tests run
// the same way every time with no live database. Anything not listed gets an
// empty answer; outside images and scripts are blocked.
import fs from 'node:fs';

const FEATURES_FILE = new URL('../src/features.jsx', import.meta.url);
// Every site switch, read from src/features.jsx: on, as on the live site.
export const SWITCHES = [...fs.readFileSync(FEATURES_FILE, 'utf8').matchAll(/^ {4}(\w+): \{ label:/gm)].map((m) => m[1]);

export const IDEA = {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Repair cafe at the public library',
    description: 'Neighbours fix lamps, bikes and clothes together once a month.',
    type: 'invention', category: 'community', tags: ['repair'], status: 'open',
    author_id: '22222222-2222-4222-8222-222222222222', author_name: 'Pat', author: 'Pat',
    votes: 3, view_count: 0, created_at: new Date().toISOString(),
};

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

// opts.flags: switch states to change, e.g. { email_links: 'on' }.
// opts.agentSide: false answers the Agent side's reads as a database that has not been upgraded yet.
// opts.rpc: answers for database functions, e.g. { hours_card: (args) => ({ ok: true }) }.
// Returns a list that collects OAuth sign-in starts (their redirect_to).
export async function stubSite(page, opts = {}) {
    const flags = { ...Object.fromEntries(SWITCHES.map((k) => [k, 'on'])), email_links: 'off', ...(opts.flags || {}) };
    const oauth = [];
    page.on('pageerror', (e) => { (page.errors ||= []).push(e.message); });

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
        if (path.startsWith('/auth/')) return json({ message: 'no session' }, 401);
        if (path.endsWith('/rest/v1/feature_flags')) return json(Object.entries(flags).map(([key, state]) => ({ key, state })));
        if (path.endsWith('/rpc/fetch_ideas_feed')) return json([IDEA]);
        if (path.endsWith('/rest/v1/ideas')) {
            const id = url.searchParams.get('id');
            const one = route.request().headers().accept?.includes('vnd.pgrst.object');
            if (one) return json(IDEA);
            return json(!id || id.includes(IDEA.id) ? [IDEA] : []);
        }
        if (path.includes('/rpc/')) {
            const fn = path.split('/').pop();
            const answer = opts.rpc?.[fn];
            if (answer) return json(answer(route.request().postDataJSON() || {}));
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
