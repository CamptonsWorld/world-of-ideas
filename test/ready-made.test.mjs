// Ready-made club pages: every starter keeps the small-ask recipe, and the
// suggested day leaves time for a check. Run: npm run test:ready-made
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS, firstSaturday, starterById, starterPage } from '../src/redesign/club/starters.js';
import { THEMES } from '../src/data/categories.js';
import { FIELD_GUIDE_ARTICLES } from '../src/data/fieldGuide.js';

test('every first event is small, in reach, and ends with "bring one friend"', () => {
  for (const { id, event } of STARTERS) {
    assert.ok(event.hours <= 2, `${id} is two hours or less`);
    assert.ok(event.spots <= 20, `${id} is a small group`);
    assert.match(event.description.split('\n').pop(), /^Please bring one friend/, id);
    assert.ok(event.bring && event.safety, id);
  }
});

test('the starter text stays nonpartisan and has no em-dashes', () => {
  const text = JSON.stringify(STARTERS);
  assert.doesNotMatch(text, /democrat|republican|\bvote\b|\belect/i);
  assert.doesNotMatch(text, /\u2014/);
});

test('links stay short and every theme exists', () => {
  assert.equal(new Set(STARTERS.map((s) => s.id)).size, STARTERS.length);
  for (const s of STARTERS) {
    assert.match(s.id, /^[a-z-]{3,20}$/);
    assert.ok(THEMES.some((t) => t.label === s.category), s.id);
  }
  assert.equal(starterById('nope'), null);
  assert.equal(starterPage('nope', { name: ' A ' }).name, 'A');
});

test('the suggested day is a Saturday between 9 and 15 days off', () => {
  for (let n = 0; n < 14; n += 1) {
    const now = new Date(2026, 11, 21 + n, 22, 15);
    const d = firstSaturday(now);
    const away = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    assert.equal(d.getDay(), 6);
    assert.ok(away >= 9 && away <= 15, `${away} days`);
  }
});

test('the guide on asking people to help exists', () => {
  const a = FIELD_GUIDE_ARTICLES.find((x) => x.id === 'ask-people-to-help');
  assert.ok(a && a.check.length >= 3);
});
