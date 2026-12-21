// Every notification must open the right page when tapped. These checks run
// each link the database saves through src/notify/notificationLink.js and make
// sure the app knows where it goes.
// Run: npm run test:notify-links
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notificationTarget, STAFF_TOOL_BY_TYPE } from '../src/notify/notificationLink.js';
import { PAGES as PAGE_LIST } from '../src/pages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// Staff console tool and section ids (admin repo console/sections.js, plus its
// old-name aliases). Keep in step when a tool is added there.
const STAFF_TOOLS = new Set([
  'today', 'waiting', 'reports', 'calendar', 'raids', 'safety_rules', 'appeals', 'returning', 'users', 'identity',
  'requests', 'content', 'civic', 'questions', 'causes', 'ranking', 'onsite', 'launch', 'scale', 'health', 'marketing',
  'signups', 'business', 'team', 'program', 'yes', 'ask', 'board', 'ai', 'my_ideas', 'library', 'pitch', 'oversight',
  'feedback', 'hours',
]);

const app = read('src/App.jsx');
const listIn = (name) => [...app.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`))[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
// App.jsx opens ?page= for every page in src/pages.js except NOT_LINKABLE, plus the Commons pages.
const NOT_LINKABLE = listIn('NOT_LINKABLE');
const PAGES = new Set([...PAGE_LIST.map((p) => p.id).filter((id) => !NOT_LINKABLE.includes(id)), ...listIn('COMMONS_PAGES')]);
const ITEM_PARAMS = new Set([...app.match(/const ITEM_LINKS = \{([\s\S]*?)\n\};/)[1].matchAll(/^\s+(\w+): \{/gm)].map((m) => m[1]));
const OTHER_PARAMS = new Set(['idea', 'profile', 'club', 'messages', 'settings', 'create', 'unsubscribe', 'tab', 'thread', 'wiki', 'policy', 'mini', 'poll', 'bill', 'campaign', 'feedback']);
const PATHS = new Set(['/', '/rules', '/safety', '/helpers', '/apply']);
// Addresses the app reads itself. Each needs a route in vercel.json, or a visitor who loads it gets a 404.
const ROUTED = [...PATHS, '/admin', '/agents'].filter((p) => p !== '/');

// Every literal link the migrations save on a notification.
const saved = () => {
  const dir = path.join(ROOT, 'supabase/migrations');
  const links = new Set();
  for (const f of fs.readdirSync(dir)) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of sql.matchAll(/'(\/(?:\?[a-z_]+=[a-z_-]*|admin(?:\?tab=[a-z_]+)?|rules|safety|helpers|apply)(?:&[a-z_]+=[a-z_-]+)?)'/g)) links.add(m[1]);
  }
  return [...links];
};

const check = (href, label) => {
  const url = new URL(href, 'https://worldofideas.earth');
  assert.ok(PATHS.has(url.pathname), `${label}: unknown page path ${url.pathname}`);
  for (const [k, v] of url.searchParams) {
    if (k === 'page') assert.ok(PAGES.has(v), `${label}: /?page=${v} is not a page the app opens`);
    else if (k === 'founder') assert.ok(STAFF_TOOLS.has(v), `${label}: /?founder=${v} is not a staff tool`);
    else assert.ok(ITEM_PARAMS.has(k) || OTHER_PARAMS.has(k), `${label}: the app does not read ?${k}=`);
  }
};

test('every link the database saves opens a page the app knows', () => {
  const links = saved();
  assert.ok(links.length > 20, 'found the saved links');
  for (const link of links) {
    for (const type of ['info', ...Object.keys(STAFF_TOOL_BY_TYPE)]) {
      const t = notificationTarget({ link: link.endsWith('=') ? `${link}x` : link, type });
      assert.ok(t && t.inApp, `${link} should open in the app`);
      check(t.href.replace(/=x$/, '='), `${link} (${type})`);
    }
  }
});

test('every page address the app reads has a route on the server', () => {
  const sources = new Set(JSON.parse(read('vercel.json')).rewrites.map((r) => r.source));
  for (const p of ROUTED) assert.ok(sources.has(p), `${p} has no route in vercel.json, so opening it gives a 404`);
  const inApp = [...app.matchAll(/pagePath === '(\/[a-z]+)'/g)].map((m) => m[1]);
  assert.ok(inApp.length >= 4, 'found the addresses App.jsx reads');
  for (const p of inApp) assert.ok(ROUTED.includes(p), `${p}: add it to PATHS here and to vercel.json`);
});

test('staff alerts saved as /admin open the tool that handles them', () => {
  for (const [type, tool] of Object.entries(STAFF_TOOL_BY_TYPE)) {
    assert.ok(STAFF_TOOLS.has(tool), `${type} -> ${tool}`);
    assert.equal(notificationTarget({ link: '/admin', type }).href, `/?founder=${tool}`);
  }
  assert.equal(notificationTarget({ link: '/admin', type: 'safety_urgent' }).href, '/?founder=reports');
  assert.equal(notificationTarget({ link: '/admin', type: 'appeal' }).href, '/?founder=appeals');
  assert.equal(notificationTarget({ link: '/admin?tab=safety', type: 'x' }).href, '/?founder=reports');
  assert.equal(notificationTarget({ link: '/?page=admin', type: 'daily_question' }).href, '/?founder=questions');
  assert.equal(notificationTarget({ link: '/?founder=staff' }).href, '/?founder=reports');
  assert.equal(notificationTarget({ link: '/admin', type: 'something_new' }).href, '/?founder=today');
  assert.equal(notificationTarget({ link: null, type: 'appeal' }).href, '/?founder=appeals');
});

test('ideas, profiles, share links and outside links', () => {
  assert.equal(notificationTarget({ link: '/?idea=abc' }).href, '/?idea=abc');
  assert.equal(notificationTarget({ ideaId: 'abc' }).href, '/?idea=abc');
  assert.equal(notificationTarget({ link: '/profile/u1' }).href, '/profile/u1');
  assert.equal(notificationTarget({ link: 'https://worldofideas.earth/i/abc?r=1' }).href, '/i/abc?r=1');
  assert.equal(notificationTarget({ link: 'https://www.worldofideas.earth/rules' }).href, '/rules');
  assert.deepEqual(notificationTarget({ link: 'https://988lifeline.org/' }), { href: 'https://988lifeline.org/', inApp: false });
  assert.equal(notificationTarget({ link: 'javascript:alert(1)' }), null);
  assert.equal(notificationTarget({ link: 'http://evil.example/' }), null);
  assert.equal(notificationTarget({ type: 'info' }), null);
});
