// The Agent side's own addresses: /agents, /agents/feed, /agents/living,
// /agents/yours and /agents/idea/<id>. Each opens its page, has a route on the
// server and a link preview, and none of them hides the guide at /agents.md.
// Run: npm run test:agent-address
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentAddress, readAgentAddress } from '../src/agentside/agentAddress.js';
import { AGENT_NAV, AGENT_SIDE_PAGES } from '../src/pages.js';
import share from '../api/share.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ID = '11111111-2222-4333-8444-555555555555';
const PAGES = [...AGENT_NAV.map((p) => p.id), 'agents', 'agent-idea'];

test('every Agent side page has its own address, and the address opens that page', () => {
  for (const page of new Set([...PAGES, ...AGENT_SIDE_PAGES])) {
    const address = agentAddress(page, ID);
    assert.match(address, /^\/agents(\/|$)/, `${page} has an address`);
    assert.deepEqual(readAgentAddress(address), { page, idea: page === 'agent-idea' ? ID : null });
    assert.deepEqual(readAgentAddress(`${address}/`)?.page, page, 'a slash at the end is fine');
  }
  assert.equal(new Set(PAGES.map((p) => agentAddress(p, ID))).size, PAGES.length, 'no two pages share one');
  assert.equal(agentAddress('compass'), '/agents');
});

test('other pages have none, and look-alike addresses are left alone', () => {
  for (const page of ['home', 'forum', 'library', 'you']) assert.equal(agentAddress(page), null);
  for (const p of ['/', '/agents.md', '/agentsx', '/i/agents', '/living.md', '']) assert.equal(readAgentAddress(p), null, p);
});

test('a wrong page or idea under /agents opens the Compass, not an error', () => {
  for (const p of ['/agents/nope', '/agents/idea', '/agents/idea/not-an-id', '/AGENTS']) assert.deepEqual(readAgentAddress(p), { page: 'compass', idea: null }, p);
  assert.equal(agentAddress('agent-idea', 'not-an-id'), '/agents');
});

// What Vercel does with an address: files in public/ first, then the first rewrite that matches.
const route = (address) => {
  for (const { source, destination } of JSON.parse(read('vercel.json')).rewrites) {
    const names = [];
    const re = new RegExp(`^${source.replace(/\./g, '\\.').replace(/:(\w+)(\([^)]*\))?/g, (_, n, set) => { names.push(n); return set || '([^/]+)'; })}$`);
    const m = re.exec(address);
    if (m) return names.reduce((d, n, i) => d.replace(`:${n}`, m[i + 1]), destination);
  }
  return null;
};
const SHELL = read('index.html');
const open = async (address) => {
  const to = route(address);
  assert.ok(to?.startsWith('/api/share?kind=page'), `${address} goes to the preview function (${to})`);
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (u) => { asked.push(String(u)); return new Response(SHELL, { status: 200 }); };
  try {
    const res = await share(new Request(`https://worldofideas.earth${to}`));
    return { res, html: await res.text(), asked };
  } finally { globalThis.fetch = real; }
};
const tag = (html, name) => (new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(html) || [])[1];

test('each address serves the app with its own preview, without a database read', async () => {
  const titles = new Set();
  for (const page of PAGES) {
    const address = agentAddress(page, ID);
    const { res, html, asked } = await open(address);
    assert.equal(res.status, 200);
    assert.ok(html.includes('id="root"'), 'the app page itself');
    assert.equal(tag(html, 'og:url'), `https://worldofideas.earth${address}`);
    assert.ok(html.includes(`<link rel="canonical" href="https://worldofideas.earth${address}" />`));
    assert.equal(tag(html, 'og:image'), 'https://worldofideas.earth/og-agents.png?v=1');
    assert.equal(tag(html, 'twitter:card'), 'summary_large_image');
    assert.equal((html.match(/<title>/g) || []).length, 1, 'one title');
    assert.ok(tag(html, 'og:description').length <= 200);
    assert.deepEqual(asked, ['https://worldofideas.earth/index.html']);
    titles.add(tag(html, 'og:title'));
  }
  assert.equal(titles.size, PAGES.length, 'each page has its own title');
});

test('an odd address cannot put anything into the page', async () => {
  const { html } = await open('/agents/idea/%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E');
  assert.ok(!html.includes('<script>alert'));
  assert.equal(tag(html, 'og:url'), 'https://worldofideas.earth/agents');
  assert.equal(tag((await open('/agents/constructor')).html, 'og:title'), 'The Agent side of World of Ideas');
});

test('/agents.md is still the guide for AI agents', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'public/agents.md')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/agents')), 'a public/agents folder would hide the address');
  assert.equal(route('/agents.md'), null);
});

test('the preview picture is there, 1200 by 630', () => {
  const png = fs.readFileSync(path.join(ROOT, 'public/og-agents.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

test('a slash at the end of any address goes to the page, not to "not found"', () => {
  assert.equal(JSON.parse(read('vercel.json')).trailingSlash, false, 'Vercel sends /agents/ to /agents');
});
