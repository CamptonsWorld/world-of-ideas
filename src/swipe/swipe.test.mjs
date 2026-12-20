// npm run test:swipe
// Checks the swipe feed's mix and learning (src/swipe/blend.js) and the
// safety filters that decide which ideas, people, clubs and polls may appear
// (src/swipe/items.js). Pure functions, no browser.
import assert from 'node:assert/strict';
import {
    learn, decayTaste, emptyTaste, scoreItem, nextBatch, kindTargets, breakDue, recentlySeen, pruneSeen,
    LINGER_MS, TASTE_HALF_LIFE_DAYS, DEFAULT_MIX,
} from './blend.js';
import { ideaItems, personItems, clubItems, taskItems, pollItems, ideaShowable, withoutBlocked } from './items.js';

let passed = 0;
const test = (name, fn) => {
    try { fn(); passed += 1; console.log(`  ok  ${name}`); } catch (err) { console.error(`  FAIL ${name}\n${err.stack}`); process.exitCode = 1; }
};

const NOW = Date.parse('2027-01-10T12:00:00Z');
const card = (kind, n, extra = {}) => ({ key: `${kind}:${n}`, kind, id: `${kind}${n}`, theme: 'planet', authorKey: `a${n}`, base: 0.5, ...extra });

// ---------- learning ----------
test('lingering on a card raises its topic and kind', () => {
    const t = learn(emptyTaste(), card('idea', 1, { theme: 'tech' }), 'dwell', { dwellMs: LINGER_MS * 2, now: NOW });
    assert.ok(t.themes.tech > 0);
    assert.ok(t.kinds.idea > 0);
    assert.equal(t.events, 1);
});

test('a quick skip lowers the topic a little; a medium stay changes nothing', () => {
    const skip = learn(emptyTaste(), card('idea', 1, { theme: 'tech' }), 'dwell', { dwellMs: 400, now: NOW });
    assert.ok(skip.themes.tech < 0 && skip.themes.tech > -0.1);
    const meh = learn(emptyTaste(), card('idea', 1, { theme: 'tech' }), 'dwell', { dwellMs: 1800, now: NOW });
    assert.deepEqual(meh.themes, {});
});

test('"Not interested" pushes the topic down hard but the kind only a little', () => {
    const t = learn(emptyTaste(), card('club', 1, { theme: 'civic' }), 'less', { now: NOW });
    assert.ok(t.themes.civic <= -0.5);
    assert.ok(t.kinds.club > -0.2 && t.kinds.club < 0);
});

test('taste stays between -1 and 1 and ignores unknown topics and kinds', () => {
    let t = emptyTaste();
    for (let i = 0; i < 20; i += 1) t = learn(t, card('idea', 1, { theme: 'health' }), 'save', { now: NOW });
    assert.equal(t.themes.health, 1);
    const odd = learn(emptyTaste(), { kind: 'spam', theme: 'nope' }, 'save', { now: NOW });
    assert.deepEqual(odd.themes, {});
    assert.deepEqual(odd.kinds, {});
});

test('taste fades by half every half-life', () => {
    const t = { ...emptyTaste(), themes: { tech: 0.8 }, kinds: { person: -0.4 }, updatedAt: NOW };
    const later = decayTaste(t, NOW + TASTE_HALF_LIFE_DAYS * 864e5);
    assert.ok(Math.abs(later.themes.tech - 0.4) < 0.01);
    assert.ok(Math.abs(later.kinds.person + 0.2) < 0.01);
});

// ---------- scoring ----------
test('liked topics, picked topics and "More" raise a score; "Less" lowers it', () => {
    const it = card('idea', 1, { theme: 'tech', base: 0.5 });
    const plain = scoreItem(it, { now: NOW }).score;
    assert.ok(scoreItem(it, { taste: { ...emptyTaste(), themes: { tech: 0.6 } }, now: NOW }).score > plain);
    assert.ok(scoreItem(it, { interests: ['tech'], now: NOW }).score > plain);
    assert.ok(scoreItem(it, { bias: { tech: 'more' }, now: NOW }).score > plain);
    assert.ok(scoreItem(it, { bias: { tech: 'less' }, now: NOW }).score < plain);
});

test('a card explains itself', () => {
    const r = scoreItem(card('idea', 1, { theme: 'tech' }), { taste: { ...emptyTaste(), themes: { tech: 0.5 } }, now: NOW }).reason;
    assert.match(r, /Because you like Tech & science/);
    assert.equal(scoreItem(card('task', 1, { reason: 'Matches your skills' }), { now: NOW }).reason, 'Matches your skills');
    assert.equal(scoreItem(card('idea', 2, { createdAt: new Date(NOW - 3600e3).toISOString() }), { now: NOW }).reason, 'New');
});

// ---------- dealing ----------
const themes = ['planet', 'health', 'cities', 'civic', 'learning', 'economy', 'tech', 'culture', 'community'];
const bigPool = () => [
    ...Array.from({ length: 120 }, (_, n) => card('idea', n, { theme: themes[n % 9], authorKey: `u${n % 12}`, base: 1 - n / 120 })),
    ...Array.from({ length: 20 }, (_, n) => card('task', n, { theme: themes[n % 9], authorKey: `idea:${n % 5}` })),
    ...Array.from({ length: 15 }, (_, n) => card('person', n, { theme: themes[n % 9], authorKey: `p${n}` })),
    ...Array.from({ length: 15 }, (_, n) => card('club', n, { theme: themes[n % 9], authorKey: `c${n}` })),
    ...Array.from({ length: 10 }, (_, n) => card('poll', n, { theme: themes[n % 9], authorKey: `poll${n}` })),
];

const dealAll = (pool, opts = {}, rounds = 6) => {
    let rest = pool;
    const out = [];
    const counts = {};
    for (let r = 0; r < rounds; r += 1) {
        const { batch, rest: left } = nextBatch(rest, { size: 10, recent: out.slice(-6), counts, seed: r + 1, now: NOW, ...opts });
        batch.forEach((c) => { counts[c.kind] = (counts[c.kind] || 0) + 1; });
        out.push(...batch);
        rest = left;
    }
    return { out, rest };
};

test('the feed mixes kinds close to their shares', () => {
    const { out } = dealAll(bigPool());
    assert.equal(out.length, 60);
    const share = (k) => out.filter((c) => c.kind === k).length / out.length;
    assert.ok(Math.abs(share('idea') - DEFAULT_MIX.idea) < 0.1, `ideas ${share('idea')}`);
    for (const k of ['task', 'person', 'club', 'poll']) assert.ok(share(k) > 0.04 && share(k) < 0.22, `${k} ${share(k)}`);
});

test('no card is dealt twice and the rest is what was not dealt', () => {
    const pool = bigPool();
    const { out, rest } = dealAll(pool);
    assert.equal(new Set(out.map((c) => c.key)).size, out.length);
    assert.equal(out.length + rest.length, pool.length);
});

test('variety: same author never within 4 cards, no two polls or clubs back to back', () => {
    const { out } = dealAll(bigPool());
    for (let i = 1; i < out.length; i += 1) {
        const near = out.slice(Math.max(0, i - 4), i);
        assert.ok(!near.some((c) => c.authorKey === out[i].authorKey), `author repeat at ${i}`);
        if (out[i].kind !== 'idea') assert.notEqual(out[i].kind, out[i - 1].kind, `kind repeat at ${i}`);
    }
});

test('one idea in seven explores a topic the person has not shown interest in', () => {
    const taste = { ...emptyTaste(), themes: { planet: 0.9 } };
    const { out } = dealAll(bigPool(), { taste, interests: ['planet'] });
    const explore = out.filter((c) => c.reason === 'Something different');
    assert.ok(explore.length >= 3, `explored ${explore.length}`);
    assert.ok(explore.every((c) => c.theme !== 'planet'));
});

test('kinds turned off and hidden topics never appear', () => {
    const { out } = dealAll(bigPool(), { off: ['person', 'poll'], bias: { culture: 'hide' } });
    assert.ok(!out.some((c) => c.kind === 'person' || c.kind === 'poll'));
    assert.ok(!out.some((c) => c.theme === 'culture'));
});

test('liking a kind gives it more of the mix', () => {
    const base = kindTargets({});
    const more = kindTargets({ taste: { ...emptyTaste(), kinds: { person: 0.9 } } });
    assert.ok(more.person > base.person * 1.4);
    assert.ok(Math.abs(Object.values(more).reduce((a, b) => a + b, 0) - 1) < 1e-9);
});

test('the same input deals the same cards', () => {
    const a = nextBatch(bigPool(), { seed: 7, now: NOW }).batch.map((c) => c.key);
    const b = nextBatch(bigPool(), { seed: 7, now: NOW }).batch.map((c) => c.key);
    assert.deepEqual(a, b);
});

test('a small pool still deals everything, even when variety rules get in the way', () => {
    const pool = [card('poll', 1, { authorKey: 'x' }), card('poll', 2, { authorKey: 'x' }), card('poll', 3, { authorKey: 'x' })];
    const { batch, rest } = nextBatch(pool, { size: 10, now: NOW });
    assert.equal(batch.length, 3);
    assert.equal(rest.length, 0);
});

// ---------- what may appear ----------
const idea = (id, extra = {}) => ({ id, title: `Idea ${id}`, type: 'energy', votes: 5, timestamp: NOW - 864e5, author_id: `author-${id}`, ...extra });

test('held, hidden, removed and paused ideas never appear', () => {
    const list = [
        idea('a'), idea('b', { held_at: '2027-01-01' }), idea('c', { hidden: true }), idea('d', { status: 'removed' }),
        idea('e', { stage: 'paused' }), idea('f', { is_hidden: true }), idea('local_g'), idea('h', { title: '' }),
    ];
    assert.deepEqual(ideaItems(list).map((c) => c.id), ['a']);
    assert.equal(ideaShowable(null), false);
});

test('ideas follow the database ranking; ones it left out are skipped unless brand new', () => {
    const list = [idea('a'), idea('b'), idea('c'), idea('new', { timestamp: NOW })];
    const rank = new Map([['b', 1], ['a', 2]]); // c was hidden by staff
    const out = ideaItems(list, rank).map((c) => c.id);
    assert.deepEqual(out, ['new', 'b', 'a']);
    assert.equal(ideaItems(list, rank)[1].base, 0.5);
    assert.equal(ideaItems([idea('x', { type: 'energy' })])[0].theme, 'planet');
});

test('people: not you, not people you follow, not banned or suspended, not empty profiles', () => {
    const me = { id: 'me', following: ['f1'] };
    const people = [
        { id: 'me', username: 'Me', bio: 'hi' },
        { id: 'f1', username: 'Followed', bio: 'hi' },
        { id: 'b1', username: 'Banned', bio: 'hi', is_banned: true },
        { id: 's1', username: 'Suspended', bio: 'hi', postingSuspendedUntil: new Date(NOW + 864e5).toISOString() },
        { id: 's2', username: 'Was suspended', bio: 'solar gardens', postingSuspendedUntil: new Date(NOW - 864e5).toISOString() },
        { id: 'e1', username: 'Empty' },
        { id: 'ok', username: 'Builder', skills: ['solar'], influence: 40 },
    ];
    const out = personItems(people, me, { now: NOW });
    assert.deepEqual(out.map((c) => c.id), ['ok', 's2']);
    assert.equal(out[0].theme, 'planet');
});

test('clubs: public ones you are not in; invite-only and hidden ones never', () => {
    const me = { id: 'me' };
    const clubs = [
        { id: 'c1', name: 'Solar club', description: 'solar energy', members: ['x', 'y'] },
        { id: 'c2', name: 'Mine', members: ['me'] },
        { id: 'c3', name: 'Secret', join_policy: 'invite' },
        { id: 'c4', name: 'Hidden', is_hidden: true },
        { id: 'c5', name: 'Private', is_public: false },
    ];
    const out = clubItems(clubs, me);
    assert.deepEqual(out.map((c) => c.id), ['c1']);
    assert.equal(out[0].theme, 'planet');
});

test('tasks and polls need the basics', () => {
    assert.equal(taskItems([{ task_id: 't1', title: 'Map the bike lanes', idea_category: 'infrastructure', score: 4 }, { task_id: 't2' }]).length, 1);
    assert.equal(pollItems([
        { id: 'p1', question: 'Which park first?', options: [{ id: 'a' }, { id: 'b' }] },
        { id: 'p2', question: 'One option?', options: [{ id: 'a' }] },
    ]).length, 1);
});

test('people you blocked vanish: their ideas, tasks on their ideas and their card', () => {
    const cards = [
        { key: 'idea:1', authorKey: 'u:bad' },
        { key: 'idea:2', authorKey: 'u:ok' },
        { key: 'task:9', authorKey: 'idea:1' },
        { key: 'task:8', authorKey: 'idea:2' },
        { key: 'person:bad', authorKey: 'u:bad' },
        { key: 'club:c', authorKey: 'club:c' },
    ];
    const ideaAuthor = new Map([['1', 'bad'], ['2', 'ok']]);
    assert.deepEqual(withoutBlocked(cards, new Set(['bad']), ideaAuthor).map((c) => c.key), ['idea:2', 'task:8', 'club:c']);
    assert.equal(withoutBlocked(cards, new Set(), ideaAuthor).length, cards.length);
});

// ---------- well-being ----------
test('the break card comes after the chosen minutes, sooner late at night, never when off', () => {
    assert.equal(breakDue({ sinceBreakMs: 19 * 60000, minutes: 20, hour: 14 }), null);
    assert.equal(breakDue({ sinceBreakMs: 20 * 60000, minutes: 20, hour: 14 }), 'time');
    assert.equal(breakDue({ sinceBreakMs: 11 * 60000, minutes: 20, hour: 23 }), 'late');
    assert.equal(breakDue({ sinceBreakMs: 11 * 60000, minutes: 20, hour: 3 }), 'late');
    assert.equal(breakDue({ sinceBreakMs: 90 * 60000, minutes: 0, hour: 2 }), null);
});

test('seen cards: recent ones are skipped, old ones are forgotten', () => {
    const seen = { a: NOW - 864e5, b: NOW - 5 * 864e5, c: NOW - 20 * 864e5 };
    assert.deepEqual([...recentlySeen(seen, { days: 3, now: NOW })], ['a']);
    assert.deepEqual(Object.keys(pruneSeen(seen, { now: NOW })).sort(), ['a', 'b']);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
