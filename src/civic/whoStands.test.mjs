import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { statusOf, officialsFor, districtsIn, initials, STATUS } from './whoStands.js';

const A = { id: 'a', name: 'Ann B. Cole', body: 'state_house', district: '12' };
const B = { id: 'b', name: 'Dee Fox', body: 'state_senate', district: '2' };
const G = { id: 'g', name: 'Gov', body: 'governor', district: null };
const U = { id: 'u', name: 'Us', body: 'us_house', district: '4' };
const item = { id: 'i', bodies: ['state_house', 'state_senate'] };
const board = (records, pause = null) => ({ officials: [A, B, G, U], items: [item], records, pause });
const r = (official_id, side) => ({ official_id, item_id: 'i', side });

test('a record lines up or not with the pick, both ways', () => {
  assert.equal(statusOf(board([r('a', 'for')]), A, item, 'for'), 'match');
  assert.equal(statusOf(board([r('a', 'for')]), A, item, 'against'), 'miss');
  assert.equal(statusOf(board([r('a', 'against')]), A, item, 'against'), 'match');
});
test('conflicts are mixed, an absence is neither, a gap is never a no', () => {
  assert.equal(statusOf(board([r('a', 'for'), r('a', 'against')]), A, item, 'for'), 'mixed');
  assert.equal(statusOf(board([r('a', 'absent')]), A, item, 'for'), 'absent');
  assert.equal(statusOf(board([r('a', 'absent'), r('a', 'for')]), A, item, 'for'), 'match');
  assert.equal(statusOf(board([]), A, item, 'for'), 'none');
  assert.equal(statusOf(board([]), G, item, 'for'), 'na');
});
test('nothing is compared during an election pause or without a pick', () => {
  assert.equal(statusOf(board([r('a', 'for')], { label: 'Primary' }), A, item, 'for'), 'record');
  assert.equal(statusOf(board([r('a', 'for')]), A, item, undefined), 'record');
});
test('districts pick the officials, and the order never changes', () => {
  assert.deepEqual(officialsFor(board([]), { leg: '12', cong: '4' }).map((o) => o.id), ['a', 'g', 'u']);
  assert.deepEqual(officialsFor(board([]), {}).map((o) => o.id), ['g']);
  assert.deepEqual(districtsIn({ officials: [A, { ...A, district: '3' }] }, 'state_house'), ['3', '12']);
  assert.equal(initials('Ann B. Cole'), 'AC');
});
test('the page has no party, score, percent or endorsement in it', () => {
  const page = fs.readFileSync(new URL('./WhoStandsScreen.jsx', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(page, /democrat|republican|% match|match(ing)? score|best match/i);
  assert.ok(!Object.values(STATUS).some((s) => /good|bad|best|worst/i.test(s)));
});
