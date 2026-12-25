// One page list (src/pages.js) drives the menus, page colours, public pages,
// feature switches and the You screen. These checks keep it complete.
// Run: npm run test:pages
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, MAIN_NAV, COMMONS_NAV, AGENT_NAV, AGENT_SIDE_PAGES, SIDE_GROUPS, PAGE_BY_ID, TONE_BY_PAGE, PAGE_FEATURE, PUBLIC_PAGES, YOU_GROUPS, youTiles } from '../src/pages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('every page id is unique and has a label and a colour', () => {
  const ids = PAGES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate page id');
  for (const p of PAGES) {
    assert.ok(p.label && p.tone, `${p.id} needs a label and a tone`);
    assert.match(p.id, /^[a-z][a-z0-9-]*$/);
  }
});

test('every page the app can show is in the list', () => {
  const shown = [...read('src/App.jsx').matchAll(/currentPage === '([a-z-]+)'/g)].map((m) => m[1]);
  const missing = [...new Set(shown)].filter((id) => !TONE_BY_PAGE[id]);
  assert.deepEqual(missing, [], `add these to src/pages.js: ${missing.join(', ')}`);
});

test('menu entries have icons, and every switch named exists', () => {
  for (const p of [...MAIN_NAV, ...COMMONS_NAV, ...AGENT_NAV]) assert.ok(p.icon, `${p.id} needs an icon`);
  const features = read('src/features.jsx');
  for (const [page, key] of Object.entries(PAGE_FEATURE)) {
    assert.match(features, new RegExp(`\\b${key}: \\{ label:`), `${page} uses unknown switch ${key}`);
  }
});

test('the menus keep their order and Commons pages', () => {
  assert.deepEqual(MAIN_NAV.map((p) => p.id).slice(0, 5), ['home', 'swipe', 'start', 'library', 'needs']);
  assert.deepEqual(COMMONS_NAV.map((p) => p.id), ['forum', 'wiki', 'ai-helpers', 'top', 'votes', 'agents', 'mini', 'polls', 'bills']);
});

test('the Agent side has its own menu, one switch and one colour', () => {
  assert.deepEqual(AGENT_NAV.map((p) => p.id), ['compass', 'agent-feed', 'living']);
  assert.deepEqual([...AGENT_SIDE_PAGES].sort(), ['agent-feed', 'agent-idea', 'compass', 'living']);
  for (const id of AGENT_SIDE_PAGES) {
    assert.equal(PAGE_FEATURE[id], 'agent_side', `${id} is behind the Agent side switch`);
    assert.equal(TONE_BY_PAGE[id], 'agents');
  }
  // None of them sits in a people-side menu, and the app opens them from a link like the Commons pages.
  for (const p of [...MAIN_NAV, ...COMMONS_NAV]) assert.ok(!AGENT_SIDE_PAGES.includes(p.id));
  assert.match(read('src/App.jsx'), /COMMONS_PAGES = \[[^\]]*\.\.\.AGENT_SIDE_PAGES\]/);
});

test('public pages are the ones visitors may open from a link', () => {
  assert.deepEqual([...PUBLIC_PAGES].sort(), ['agent-feed', 'agent-idea', 'agents', 'ai-helpers', 'apply', 'bills', 'causes', 'compass', 'deeds', 'forum', 'fund', 'helpers', 'hours', 'library', 'living', 'mini', 'money', 'polls', 'rules', 'safety', 'spots', 'top', 'votes', 'wiki']);
  for (const id of PUBLIC_PAGES) assert.notEqual(TONE_BY_PAGE[id], 'staff', 'staff pages are never public');
});

test('You screen tiles sit in known rows, and switched-off pages drop out', () => {
  const groups = new Set(YOU_GROUPS.map((g) => g.id));
  for (const p of PAGES.filter((x) => x.you)) {
    assert.ok(groups.has(p.you.group), `${p.id} has unknown row ${p.you.group}`);
    assert.ok(p.you.hint, `${p.id} needs a hint`);
  }
  const allOn = YOU_GROUPS.flatMap((g) => youTiles(g.id).map((p) => p.id));
  const allOff = YOU_GROUPS.flatMap((g) => youTiles(g.id, { isOn: () => false }).map((p) => p.id));
  assert.ok(allOn.includes('forum') && !allOff.includes('forum'));
  assert.ok(allOff.includes('needs') && allOff.includes('helpers'), 'core pages always show');
  const opp = PAGES.find((p) => p.id === 'opportunities');
  assert.equal(opp.you.hint({ isOn: (f) => f === 'roles_paid' }), 'Volunteer and paid roles');
});

test('the shell, context and switches read the list instead of their own copies', () => {
  const shell = read('src/redesign/AppShell.jsx');
  assert.match(shell, /from '\.\.\/pages'/);
  assert.doesNotMatch(shell, /const (MAIN_NAV|COMMONS_NAV) = \[/);
  assert.doesNotMatch(shell, /export const TONE_BY_PAGE = \{/);
  assert.doesNotMatch(read('src/context/AppContext.jsx'), /const PUBLIC_PAGES = \[/);
  assert.doesNotMatch(read('src/features.jsx'), /export const PAGE_FEATURE = \{/);
  const you = read('src/redesign/screens/YouScreen.jsx');
  assert.match(you, /youTiles\(/);
  assert.doesNotMatch(you, /<Tile[^>]*nav\('(forum|wiki|needs|library|fund|store)'\)/, 'page tiles come from src/pages.js');
});

test('the sidebar groups stay short and only name real menu pages', () => {
  const ids = SIDE_GROUPS.flatMap((g) => g.ids);
  assert.equal(new Set(ids).size, ids.length, 'a page sits in two sidebar groups');
  for (const id of ids) assert.ok(PAGE_BY_ID[id]?.nav, `${id} is not a menu page`);
  for (const g of SIDE_GROUPS) assert.ok(g.ids.length <= 7, `${g.id} is too long`);
  assert.ok(SIDE_GROUPS[0].ids.includes('missions'), 'the Globe sits in the core places');
  assert.equal(SIDE_GROUPS.find((g) => g.id === 'commons')?.label, 'Commons');
});
