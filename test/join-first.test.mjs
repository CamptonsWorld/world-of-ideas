// "What can you help with?": which three things a newcomer is offered, who gets
// the short menu, and the calendar file after they join.
// Run: npm run test:join-first
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HELP_WITH, calendarFile, dayChoices, eventPick, helpGroupOf, isNewcomer, missionPick, pickThree } from '../src/join/picks.js';
import { rankClubs, rankIdeas, pickFirstSteps } from '../src/onboarding/picks.js';
import { MAIN_NAV, NEWCOMER_NAV } from '../src/pages.js';

const now = Date.parse('2026-12-22T18:00:00Z');
const day = (n) => new Date(now + n * 864e5).toISOString();
const PHX = { lat: 33.45, lng: -112.07 };
const mission = (id, category, extra = {}) => ({
  id, title: id, category, description: '', is_seed: false, status: 'open', kind: 'volunteer', is_remote: true, effort: 'hour', slots: 50, taken: 0, deadline: day(30), ...extra,
});
const STARTERS = [
  mission('drain', 'cleanup'), mission('litter', 'cleanup'), mission('kit', 'care'), mission('blood', 'care'),
  mission('council', 'outreach'), mission('shade', 'research'), mission('welcome', 'outreach'), mission('translate', 'translate'),
];
const ids = (r) => r.picks.map((p) => p.id);

test('demo, full, ended, paid and already-taken missions are never offered', () => {
  const bad = [
    mission('demo', 'cleanup', { is_seed: true }), mission('unknown', 'cleanup', { is_seed: undefined }), mission('full', 'cleanup', { taken: 50 }),
    mission('over', 'cleanup', { deadline: day(-1) }), mission('paid', 'build', { kind: 'paid' }), mission('mine', 'care', { creator_id: 'me' }),
    mission('doing', 'care', { my_status: 'claimed' }), mission('held', 'care', { status: 'review' }),
  ];
  for (const m of bad) assert.equal(missionPick(m, { userId: 'me', now }), null, m.id);
  assert.ok(missionPick(mission('dropped', 'care', { my_status: 'withdrawn' }), { userId: 'me', now }), 'a dropped one can be taken again');
  assert.equal(eventPick({ id: 'e', is_seed: true, starts_at: day(2), kind: 'cleanup' }, { now }), null);
  assert.equal(eventPick({ id: 'e', is_seed: false, status: 'cancelled', starts_at: day(2), kind: 'cleanup' }, { now }), null);
});

test('a newcomer sees three different kinds of help, all doable today', () => {
  const r = pickThree({ missions: [...STARTERS, mission('demo', 'food', { is_seed: true })], now });
  assert.equal(r.picks.length, 3);
  assert.equal(new Set(r.picks.map((p) => p.group)).size, 3);
  assert.ok(r.picks.every((p) => p.where === 'yours'), 'hands-on, on their own street');
  assert.ok(r.more);
});

test('near beats online once we know the town, and far away is left out', () => {
  const near = mission('mesa', 'planting', { is_remote: false, lat: 33.42, lng: -111.83, city: 'Mesa, AZ' });
  const far = mission('boston', 'food', { is_remote: false, lat: 42.36, lng: -71.06, city: 'Boston, MA' });
  const event = { id: 'wash', title: 'Wash cleanup', kind: 'cleanup', is_seed: false, status: 'scheduled', starts_at: day(4), ends_at: day(4.1), is_online: false, lat: 33.44, lng: -112.05, spots: 20 };
  const r = pickThree({ missions: [...STARTERS, near, far], events: [event], origin: PHX, now });
  assert.equal(r.picks[0].id, 'wash');
  assert.ok(ids(r).includes('mesa') || pickThree({ missions: [...STARTERS, near, far], events: [event], origin: PHX, help: 'cleanup', now }).picks.some((p) => p.id === 'mesa'));
  for (let turn = 0; turn < 6; turn += 1) assert.ok(!ids(pickThree({ missions: [...STARTERS, near, far], events: [event], origin: PHX, turn, now })).includes('boston'));
});

test('picking a kind of help shows it first and says honestly when there are too few', () => {
  const r = pickThree({ missions: STARTERS, help: 'cleanup', now });
  assert.equal(r.matched, 2);
  assert.deepEqual(r.picks.slice(0, 2).map((p) => p.group), ['cleanup', 'cleanup']);
  assert.equal(r.picks.length, 3);
  assert.equal(pickThree({ missions: [mission('a', 'translate')], help: 'cleanup', now }).matched, 0);
});

test('"Show three others" walks through everything and comes back round', () => {
  const seen = new Set();
  for (let turn = 0; turn < 3; turn += 1) ids(pickThree({ missions: STARTERS, turn, now })).forEach((id) => seen.add(id));
  assert.equal(seen.size, STARTERS.length);
  assert.deepEqual(ids(pickThree({ missions: STARTERS, turn: 3, now })), ids(pickThree({ missions: STARTERS, turn: 0, now })));
});

test('with too few missions, real ideas fill the row; demo ideas never do', () => {
  const ideas = [{ id: 'team', title: 'Tool library', is_seed: false, votes: 0 }, { id: 'demo', title: 'Demo', is_seed: true, votes: 99 }, { id: 'old', title: 'No flag', votes: 5 }];
  const r = pickThree({ missions: [STARTERS[0]], ideas, now });
  assert.deepEqual(ids(r), ['drain', 'team']);
  assert.ok(!pickThree({ missions: STARTERS, ideas, now }).picks.some((p) => p.kind === 'idea'));
  assert.deepEqual(pickThree({ now }).picks, []);
});

test('every kind of help has a home, and meeting in person is never "From home"', () => {
  assert.equal(HELP_WITH.length, 4);
  assert.equal(helpGroupOf('outreach'), 'home');
  assert.equal(helpGroupOf('outreach', true), 'neighbors');
  assert.equal(helpGroupOf('something-new'), 'home');
});

test('the short menu is for visitors and new members who have not joined anything', () => {
  const after = '2026-12-23T00:00:00Z';
  assert.equal(isNewcomer({}), true, 'visitor');
  assert.equal(isNewcomer({ signedIn: true, createdAt: after }), true);
  assert.equal(isNewcomer({ signedIn: true, createdAt: after, joined: true }), false);
  assert.equal(isNewcomer({ signedIn: true, createdAt: after, staff: true }), false);
  assert.equal(isNewcomer({ signedIn: true, createdAt: '2026-12-20T00:00:00Z' }), false, 'earlier members keep the menu they know');
  assert.equal(isNewcomer({ signedIn: true }), false, 'not sure: hide nothing');
  assert.equal(isNewcomer({ fullMenu: true }), false, '"Show everything now"');
  assert.deepEqual(NEWCOMER_NAV, ['home', 'missions', 'groups']);
  for (const id of NEWCOMER_NAV) assert.ok(MAIN_NAV.some((p) => p.id === id));
});

test('days to pick: today, tomorrow and the weekend, never past the deadline', () => {
  const tuesday = new Date(2026, 11, 22, 9);
  assert.deepEqual(dayChoices(tuesday).map((d) => d.getDay()), [2, 3, 6, 0]);
  assert.equal(dayChoices(tuesday, new Date(2026, 11, 23, 20).getTime()).length, 2);
});

test('the calendar file is an all-day entry, or the real times of a volunteer day', () => {
  const file = calendarFile({ id: 'm1', title: 'Clear a drain, then rest; really', link: 'https://x.test/mi/m1', day: '2026-12-31', now });
  assert.match(file, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.match(file, /SUMMARY:Clear a drain\\, then rest\\; really/);
  assert.match(calendarFile({ id: 'e1', title: 'Wash', link: '', startsAt: now, endsAt: now + 72e5, now }), /DTSTART:20261222T180000Z\r\nDTEND:20261222T200000Z/);
});

test('the welcome suggests no demo clubs, ideas or their tasks', () => {
  assert.equal(rankClubs([{ id: 'c1', name: 'Demo club', is_seed: true }, { id: 'c2', name: 'Real club' }]).length, 1);
  assert.deepEqual(rankIdeas([{ id: 'i1', title: 'Demo', is_seed: true }, { id: 'i2', title: 'Real' }]).map((r) => r.item.id), ['i2']);
  const steps = pickFirstSteps({ ideas: [{ id: 'i1', title: 'Demo', is_seed: true }], tasks: [{ task_id: 't1', idea_id: 'i1', title: 'Demo task' }, { id: 'm1', mission: true, title: 'Litter pick' }] });
  assert.deepEqual(steps.tasks.map((t) => t.item.title), ['Litter pick']);
});
