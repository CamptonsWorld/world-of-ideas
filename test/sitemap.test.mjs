// /sitemap.xml lists what search engines may index: the main pages, real ideas,
// public clubs, and wiki pages and forum threads only while those switches are on.
// Never profiles, demo rows, held threads or unpublished wiki pages.
// Run: npm run test:sitemap
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sitemapEntries, sitemapXml, xmlEscape, day, onFeatures, STATIC_PAGES } from '../api/_lib/sitemap.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const origin = 'https://worldofideas.earth';

test('lists the main pages first, with the site address', () => {
  const e = sitemapEntries({ origin: `${origin}/` });
  assert.equal(e.length, STATIC_PAGES.length);
  assert.equal(e[0].loc, `${origin}/`);
  assert.ok(e.some((x) => x.loc === `${origin}/rules`));
});

test('real ideas and public clubs are listed; demo rows and private clubs are not', () => {
  const e = sitemapEntries({
    origin,
    ideas: [{ id: ID(1), created_at: '2026-12-01T10:00:00Z' }, { id: ID(2), is_seed: true }, { id: 'not-a-uuid' }],
    clubs: [{ id: ID(3) }, { id: ID(4), is_public: false }, { id: ID(5), is_seed: true }],
  });
  const locs = e.map((x) => x.loc);
  assert.ok(locs.includes(`${origin}/idea/${ID(1)}`));
  assert.ok(!locs.includes(`${origin}/idea/${ID(2)}`));
  assert.ok(!locs.some((l) => l.includes('not-a-uuid')));
  assert.ok(locs.includes(`${origin}/club/${ID(3)}`));
  assert.ok(!locs.includes(`${origin}/club/${ID(4)}`) && !locs.includes(`${origin}/club/${ID(5)}`));
  assert.equal(e.find((x) => x.loc.endsWith(ID(1))).lastmod, '2026-12-01');
});

test('the Agent side is listed by its own address once its switch is on', () => {
  const at = (state) => sitemapEntries({ origin, flags: [{ key: 'agent_side', state }] }).map((x) => x.loc);
  assert.ok(at('on').includes(`${origin}/agents`));
  assert.ok(!at('staff').includes(`${origin}/agents`) && !at('off').includes(`${origin}/agents`));
});

test('wiki and forum follow their switches, and only show published, unheld posts', () => {
  const rows = {
    wiki: [{ slug: 'solar-tile', updated_at: '2026-12-02' }, { slug: 'draft-page', status: 'pending' }, { slug: 'Bad Slug' }],
    threads: [{ id: ID(6), last_activity_at: '2026-12-03' }, { id: ID(7), held_at: '2026-12-03' }],
  };
  const off = sitemapEntries({ origin, ...rows, flags: [{ key: 'wiki', state: 'staff' }, { key: 'forum', state: 'off' }] }).map((x) => x.loc);
  assert.ok(!off.some((l) => l.includes('page=wiki') || l.includes('page=forum')), 'staff-only and off switches list nothing');
  const on = sitemapEntries({ origin, ...rows, flags: [{ key: 'wiki', state: 'on' }, { key: 'forum', state: 'on' }] }).map((x) => x.loc);
  assert.ok(on.includes(`${origin}/?page=wiki`) && on.includes(`${origin}/?page=forum`));
  assert.ok(on.includes(`${origin}/?page=wiki&wiki=solar-tile`));
  assert.ok(!on.some((l) => l.includes('draft-page') || l.includes('Bad Slug')));
  assert.ok(on.includes(`${origin}/?page=forum&thread=${ID(6)}`) && !on.some((l) => l.includes(ID(7))));
});

test('profiles are never listed', () => {
  const e = sitemapEntries({ origin, flags: [{ key: 'forum', state: 'on' }], people: [{ id: ID(8) }] });
  assert.ok(!e.some((x) => /profile|\/u\//.test(x.loc)));
});

test('the XML is valid and escapes &', () => {
  const xml = sitemapXml(sitemapEntries({ origin, flags: [{ key: 'wiki', state: 'on' }], wiki: [{ slug: 'a-page' }] }));
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  assert.ok(xml.includes('/?page=wiki&amp;wiki=a-page'));
  assert.ok(!/&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml), 'no raw ampersands');
  assert.equal(xmlEscape(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
  assert.equal(day('nope'), null);
  assert.deepEqual([...onFeatures([{ key: 'a', state: 'on' }, { key: 'b', state: 'staff' }, null])], ['a']);
});

test('the endpoint reads with the anon key and skips tables it cannot read', async () => {
  process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_ANON_KEY = 'anon-key';
  process.env.SITE_URL = origin;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push(String(url));
    assert.equal(init.headers?.apikey, 'anon-key');
    const u = String(url);
    const body = u.includes('/feature_flags') ? [{ key: 'forum', state: 'on' }]
      : u.includes('/ideas') ? [{ id: ID(9), created_at: '2026-12-04' }]
        : u.includes('/discussions') ? null : [];
    return body === null ? new Response('nope', { status: 500 }) : new Response(JSON.stringify(body), { status: 200 });
  };
  const { default: handler } = await import('../api/sitemap.js');
  const res = await handler(new Request(`${origin}/sitemap.xml`));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/xml/);
  const xml = await res.text();
  assert.ok(xml.includes(`${origin}/idea/${ID(9)}`));
  assert.ok(xml.includes(`${origin}/?page=forum</loc>`), 'forum page listed while on');
  assert.ok(!calls.some((c) => c.includes('/wiki_pages')), 'wiki is not read while its switch is off');
  assert.ok(!calls.some((c) => c.includes('/profiles')), 'profiles are never read');
  assert.ok(calls.some((c) => c.includes('is_public=eq.true') && c.includes('/groups')));
});

test('robots.txt points at the sitemap and vercel.json serves it', () => {
  const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');
  assert.match(robots, /^Sitemap: https:\/\/worldofideas\.earth\/sitemap\.xml$/m);
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.ok(vercel.rewrites.some((r) => r.source === '/sitemap.xml' && r.destination === '/api/sitemap'));
  const fns = fs.readdirSync(path.join(ROOT, 'api')).filter((f) => f.endsWith('.js'));
  assert.ok(fns.length <= 12, `Vercel Hobby allows 12 functions; api/ has ${fns.length}`);
});
