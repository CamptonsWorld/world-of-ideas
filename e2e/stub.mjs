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

// opts.flags: switch states to change, e.g. { email_links: 'on' }.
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
            const answer = opts.rpc?.[path.split('/').pop()];
            if (answer) return json(answer(route.request().postDataJSON() || {}));
            return json(null);
        }
        return json([]);
    });
    return { oauth };
}
