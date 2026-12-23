// Builds /sitemap.xml (api/sitemap.js). Pure functions, so `npm run test:sitemap`
// can check them without a network. Runs on Vercel's edge runtime: no Node APIs.
//
// What is listed: the main pages, real ideas (demo ideas are left out), public
// clubs, and, only while their feature switch is "on", published wiki pages and
// forum threads. People's profiles are never listed: members can be under 18,
// and a profile is theirs to share, not ours to push to search engines.

export const STATIC_PAGES = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/rules', changefreq: 'monthly', priority: '0.5' },
  { path: '/safety', changefreq: 'monthly', priority: '0.5' },
  { path: '/?page=needs', changefreq: 'daily', priority: '0.7' },
  { path: '/?page=groups', changefreq: 'daily', priority: '0.6' },
  { path: '/?page=library', changefreq: 'weekly', priority: '0.7' },
  { path: '/?page=fieldguide', changefreq: 'monthly', priority: '0.5' },
];

// Pages behind a feature switch: listed only once the switch is fully on.
export const FEATURE_PAGES = [
  { feature: 'forum', path: '/?page=forum', changefreq: 'daily', priority: '0.6' },
  { feature: 'wiki', path: '/?page=wiki', changefreq: 'weekly', priority: '0.6' },
  { feature: 'top_ideas', path: '/?page=top', changefreq: 'daily', priority: '0.6' },
  { feature: 'missions_globe', path: '/?page=missions', changefreq: 'daily', priority: '0.6' },
  { feature: 'campaign_builder', path: '/go/end-hunger-and-houselessness', changefreq: 'daily', priority: '0.7' },
  { feature: 'campaign_builder', path: '/go/micro-homes', changefreq: 'daily', priority: '0.7' },
  { feature: 'campaign_builder', path: '/go/earth-homes', changefreq: 'daily', priority: '0.7' },
  { feature: 'campaign_builder', path: '/go/food-gardens', changefreq: 'daily', priority: '0.7' },
  { feature: 'campaign_builder', path: '/go/free-groceries', changefreq: 'daily', priority: '0.7' },
  { feature: 'agent_side', path: '/agents', changefreq: 'daily', priority: '0.6' },
  { feature: 'impact_dashboard', path: '/?page=impact', changefreq: 'weekly', priority: '0.5' },
];

// A sitemap file holds at most 50,000 URLs; we stay well under.
export const LIMITS = { ideas: 5000, clubs: 2000, wiki: 2000, threads: 2000 };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{1,90}$/;

export const xmlEscape = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** YYYY-MM-DD, or null for anything that isn't a date. */
export const day = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

/** The switches that are fully on (not "staff", not "off"). */
export const onFeatures = (flags) => new Set((Array.isArray(flags) ? flags : [])
  .filter((f) => f && f.state === 'on' && typeof f.key === 'string').map((f) => f.key));

/** Every URL entry, in order, from the rows the anon key could read. */
export function sitemapEntries({ origin, flags = [], ideas = [], clubs = [], wiki = [], threads = [] }) {
  const base = String(origin || '').replace(/\/+$/, '');
  const on = onFeatures(flags);
  const out = [];
  const add = (path, { lastmod = null, changefreq, priority } = {}) => out.push({ loc: `${base}${path}`, lastmod, changefreq, priority });

  for (const p of STATIC_PAGES) add(p.path, p);
  for (const p of FEATURE_PAGES) if (on.has(p.feature)) add(p.path, p);

  for (const i of ideas.slice(0, LIMITS.ideas)) {
    if (!i || !UUID.test(String(i.id)) || i.is_seed) continue;
    add(`/idea/${i.id}`, { lastmod: day(i.updated_at || i.created_at), changefreq: 'weekly', priority: '0.8' });
  }
  for (const c of clubs.slice(0, LIMITS.clubs)) {
    if (!c || !UUID.test(String(c.id)) || c.is_seed || c.is_public === false) continue;
    add(`/club/${c.id}`, { lastmod: day(c.updated_at || c.created_at), changefreq: 'weekly', priority: '0.6' });
  }
  if (on.has('wiki')) {
    for (const w of wiki.slice(0, LIMITS.wiki)) {
      if (!w || !SLUG.test(String(w.slug)) || w.is_seed || (w.status && w.status !== 'published')) continue;
      add(`/?page=wiki&wiki=${w.slug}`, { lastmod: day(w.updated_at), changefreq: 'weekly', priority: '0.6' });
    }
  }
  if (on.has('forum')) {
    for (const t of threads.slice(0, LIMITS.threads)) {
      if (!t || !UUID.test(String(t.id)) || t.is_seed || t.held_at) continue;
      add(`/?page=forum&thread=${t.id}`, { lastmod: day(t.last_activity_at || t.created_at), changefreq: 'weekly', priority: '0.5' });
    }
  }
  return out;
}

export function sitemapXml(entries) {
  const urls = entries.map((e) => [
    '  <url>',
    `    <loc>${xmlEscape(e.loc)}</loc>`,
    e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
    e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
    e.priority ? `    <priority>${e.priority}</priority>` : null,
    '  </url>',
  ].filter(Boolean).join('\n'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
