// A branch preview may show a new feature before its database row exists; the
// live site never does (src/previewFlags.js). Run: npm run test:preview-flags
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeFlags } from '../src/previewFlags.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FEATURES = { forum: { label: 'Forum' }, coin_store: { label: 'Coins' }, agent_side: { label: 'The Agent side', preview: true } };
const rows = [{ key: 'forum', state: 'on' }, { key: 'coin_store', state: 'off' }];

test('the live site: a switch with no row is off', () => {
  assert.deepEqual(mergeFlags(FEATURES, rows, false), { forum: 'on', coin_store: 'off', agent_side: 'off' });
  assert.deepEqual(mergeFlags(FEATURES, null, false), { forum: 'off', coin_store: 'off', agent_side: 'off' });
});

test('a preview shows only features marked for it, and only while they have no row', () => {
  assert.deepEqual(mergeFlags(FEATURES, rows, true), { forum: 'on', coin_store: 'off', agent_side: 'on' });
  // A feature not marked for previews stays off without a row.
  assert.equal(mergeFlags(FEATURES, [{ key: 'forum', state: 'on' }], true).coin_store, 'off');
  // Once the row exists, the row decides.
  assert.equal(mergeFlags(FEATURES, [...rows, { key: 'agent_side', state: 'off' }], true).agent_side, 'off');
  assert.equal(mergeFlags(FEATURES, [...rows, { key: 'agent_side', state: 'staff' }], true).agent_side, 'staff');
  // If the switches can't be read at all, nothing is guessed.
  assert.equal(mergeFlags(FEATURES, null, true).agent_side, 'off');
});

test('only features whose database step may still be waiting are marked for previews, and the build flag comes from Vercel alone', () => {
  const features = fs.readFileSync(path.join(ROOT, 'src/features.jsx'), 'utf8');
  const marked = [...features.matchAll(/^ {4}(\w+): \{[^}]*preview: true/gm)].map((m) => m[1]);
  assert.deepEqual(marked, ['spots', 'good_deeds', 'ready_made_clubs', 'campaign_builder', 'agent_side']);
  assert.match(fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8'), /__WOI_PREVIEW__: JSON\.stringify\(process\.env\.VERCEL_ENV === 'preview'\)/);
});
