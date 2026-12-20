// The swipe feed's brain. Pure functions (no React, no browser APIs) so
// `npm run test:swipe` runs the same code the app does.
//
// How it works, in plain words:
// 1. Every card starts with a base score from 0 to 1 that its source gives it.
//    Ideas use the same ranking as For You (staff weights, pins, boosts and
//    Claude's quality and spam scores once the AI pass is on).
// 2. A small "taste" learned on this device nudges that score: which topics and
//    which kinds of card this person lingers on, opens, votes for or skips.
//    The topics they picked in the welcome count from the start.
// 3. Cards are dealt in small batches. Each slot goes to the kind of card that
//    is furthest behind its share of the mix, so the feed stays varied, and
//    nobody's posts or one topic can take over a run of cards.
// 4. One idea slot in seven goes to a topic the person hasn't shown interest
//    in, so the feed never shrinks into a bubble.
// The taste never leaves the device and can be reset from the Tune sheet.
import { THEMES, getCategory } from '../data/categories.js';

export const KINDS = ['idea', 'task', 'person', 'club', 'poll'];
export const KIND_LABELS = { idea: 'Ideas', task: 'Tasks you could help with', person: 'People', club: 'Clubs', poll: 'Polls' };

// Share of the feed each kind of card aims for, before taste adjusts it.
export const DEFAULT_MIX = Object.freeze({ idea: 0.56, task: 0.14, person: 0.1, club: 0.1, poll: 0.1 });

// How much each signal moves the taste for the card's topic and kind (-1 to 1).
export const SIGNALS = Object.freeze({
    open: 0.2, vote: 0.25, save: 0.3, share: 0.3, comment: 0.25,
    follow: 0.25, join: 0.3, help: 0.35, poll_vote: 0.2,
    less: -0.5, skip: -0.05,
});

export const LINGER_MS = 2500; // on screen this long counts as interest
export const SKIP_MS = 1200;   // gone sooner than this counts as a skip
export const TASTE_HALF_LIFE_DAYS = 14;
export const EXPLORE_EVERY = 7;

const themeIds = THEMES.map((t) => t.id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

export const emptyTaste = () => ({ v: 1, themes: {}, kinds: {}, events: 0, updatedAt: 0 });

/** Topic (theme id) of anything with a category. */
export const themeOfCategory = (category) => (category ? getCategory(category)?.theme || null : null);

/** Older taste fades: halves every TASTE_HALF_LIFE_DAYS. */
export function decayTaste(taste, now = Date.now()) {
    const t = taste && taste.v === 1 ? taste : emptyTaste();
    if (!t.updatedAt) return { ...t, updatedAt: now };
    const days = Math.max(0, (now - t.updatedAt) / 864e5);
    if (days < 0.01) return t;
    const f = Math.pow(0.5, days / TASTE_HALF_LIFE_DAYS);
    const fade = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, Math.round(num(v) * f * 1000) / 1000]).filter(([, v]) => Math.abs(v) >= 0.005));
    return { ...t, themes: fade(t.themes), kinds: fade(t.kinds), updatedAt: now };
}

/**
 * Taste after one thing happened to a card. `signal` is a key of SIGNALS or
 * 'dwell' with `dwellMs`. Returns a new object; the old one is untouched.
 */
export function learn(taste, item, signal, { dwellMs = 0, now = Date.now() } = {}) {
    const t = taste && taste.v === 1 ? taste : emptyTaste();
    let delta = 0;
    if (signal === 'dwell') {
        if (dwellMs >= LINGER_MS) delta = Math.min(0.12, 0.03 * (dwellMs / LINGER_MS));
        else if (dwellMs > 0 && dwellMs < SKIP_MS) delta = SIGNALS.skip;
    } else {
        delta = num(SIGNALS[signal]);
    }
    if (!delta || !item) return t;
    const themes = { ...t.themes };
    const kinds = { ...t.kinds };
    if (item.theme && themeIds.includes(item.theme)) themes[item.theme] = clamp(num(themes[item.theme]) + delta, -1, 1);
    if (item.kind && KINDS.includes(item.kind)) {
        // A "not interested" is about the post, not every post of its kind.
        const kindDelta = signal === 'less' ? delta / 5 : delta / 2;
        kinds[item.kind] = clamp(num(kinds[item.kind]) + kindDelta, -1, 1);
    }
    return { ...t, themes, kinds, events: num(t.events) + 1, updatedAt: now };
}

/** Topic bias from the Tune sheet: 'more' | 'less' per theme. */
const biasValue = (bias, theme) => (bias?.[theme] === 'more' ? 0.5 : bias?.[theme] === 'less' ? -0.7 : 0);

/** Personal score for one card, and the short reason shown on it. */
export function scoreItem(item, { taste = emptyTaste(), interests = [], bias = {}, now = Date.now() } = {}) {
    const theme = item.theme;
    const themeTaste = theme ? num(taste.themes?.[theme]) : 0;
    const picked = theme && interests.includes(theme);
    const kindTaste = num(taste.kinds?.[item.kind]);
    const ageH = item.createdAt ? Math.max(0, (now - Date.parse(item.createdAt)) / 36e5) : null;
    const fresh = ageH !== null && Number.isFinite(ageH) && ageH < 48 ? 0.12 * (1 - ageH / 48) : 0;
    const score = clamp(num(item.base), 0, 1)
        + 0.55 * themeTaste
        + (picked ? 0.25 : 0)
        + biasValue(bias, theme)
        + 0.2 * kindTaste
        + fresh;
    const themeLabel = THEMES.find((t) => t.id === theme)?.label;
    let reason = item.reason || null;
    if (!reason) {
        if (bias?.[theme] === 'more' && themeLabel) reason = `You asked for more ${themeLabel}`;
        else if (themeTaste > 0.25 && themeLabel) reason = `Because you like ${themeLabel}`;
        else if (picked && themeLabel) reason = `You picked ${themeLabel}`;
        else if (fresh > 0.06) reason = 'New';
        else if (num(item.base) > 0.8) reason = 'Popular right now';
        else reason = null;
    }
    return { score, reason };
}

// Small seeded random numbers, so a batch is the same every time for the same input.
export function seededRandom(seed = 1) {
    let s = (Math.floor(num(seed, 1)) >>> 0) || 1;
    return () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >> 17;
        s ^= s << 5; s >>>= 0;
        return s / 4294967296;
    };
}

/** Each kind's target share, after taste and the kinds the person turned off. */
export function kindTargets({ mix = DEFAULT_MIX, taste = emptyTaste(), off = [], available = KINDS } = {}) {
    const raw = {};
    for (const k of KINDS) {
        if (off.includes(k) || !available.includes(k)) continue;
        raw[k] = num(mix[k]) * (1 + 0.8 * clamp(num(taste.kinds?.[k]), -1, 1));
    }
    const total = Object.values(raw).reduce((a, b) => a + b, 0) || 1;
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v / total]));
}

const tooClose = (item, recent) => {
    // Same author within the last 4 cards, or the same topic 3 times running.
    const last4 = recent.slice(-4);
    if (item.authorKey && last4.some((r) => r.authorKey && r.authorKey === item.authorKey)) return true;
    const last2 = recent.slice(-2);
    if (item.theme && last2.length === 2 && last2.every((r) => r.theme === item.theme)) return true;
    // Never two of the same non-idea kind in a row.
    const prev = recent[recent.length - 1];
    if (prev && item.kind !== 'idea' && prev.kind === item.kind) return true;
    return false;
};

/**
 * Deal the next `size` cards from `pool` (cards not shown yet).
 * `recent` is the cards just shown (for variety rules), `counts` how many of
 * each kind have been shown so far. Returns { batch, rest }.
 */
export function nextBatch(pool, {
    size = 10, taste = emptyTaste(), interests = [], bias = {}, off = [], mix = DEFAULT_MIX,
    recent = [], counts = {}, seed = 1, now = Date.now(),
} = {}) {
    const rng = seededRandom(seed);
    const usable = (pool || []).filter((it) => it && KINDS.includes(it.kind) && !off.includes(it.kind) && !(it.theme && bias?.[it.theme] === 'hide'));
    const scored = usable.map((it) => ({ it, ...scoreItem(it, { taste, interests, bias, now }) }));
    const byKind = Object.fromEntries(KINDS.map((k) => [k, scored.filter((s) => s.it.kind === k).sort((a, b) => b.score - a.score)]));
    const available = KINDS.filter((k) => byKind[k].length > 0);
    const targets = kindTargets({ mix, taste, off, available });
    const shown = { ...Object.fromEntries(KINDS.map((k) => [k, num(counts[k])])) };
    const liked = new Set(Object.entries(taste.themes || {}).filter(([, v]) => v > 0.1).map(([k]) => k));
    for (const t of interests) liked.add(t);
    const batch = [];
    const recentRun = [...recent];
    let ideaSlots = num(counts.idea);

    while (batch.length < size) {
        const total = Object.values(shown).reduce((a, b) => a + b, 0) + 1;
        const kinds = available.filter((k) => byKind[k].length > 0);
        if (kinds.length === 0) break;
        // The kind furthest behind its share goes next.
        kinds.sort((a, b) => (targets[b] * total - shown[b]) - (targets[a] * total - shown[a]));
        let picked = null;
        for (const k of kinds) {
            const list = byKind[k];
            let idx = -1;
            if (k === 'idea' && (ideaSlots + 1) % EXPLORE_EVERY === 0) {
                // Exploration: a well-ranked idea from a topic they haven't shown interest in.
                const outside = list.map((s, i) => ({ s, i })).filter(({ s }) => s.it.theme && !liked.has(s.it.theme) && !tooClose(s.it, recentRun));
                if (outside.length) {
                    const pick = outside[Math.floor(rng() * Math.min(outside.length, 5))];
                    idx = pick.i;
                    list[idx] = { ...list[idx], reason: 'Something different' };
                }
            }
            if (idx < 0) idx = list.findIndex((s) => !tooClose(s.it, recentRun));
            if (idx >= 0) { picked = { k, s: list.splice(idx, 1)[0] }; break; }
        }
        if (!picked) {
            // Only variety rules stand in the way: take the best card left anyway.
            const k = kinds[0];
            picked = { k, s: byKind[k].shift() };
        }
        const card = { ...picked.s.it, reason: picked.s.reason, score: Math.round(picked.s.score * 1000) / 1000 };
        batch.push(card);
        recentRun.push(card);
        shown[picked.k] += 1;
        if (picked.k === 'idea') ideaSlots += 1;
    }
    const taken = new Set(batch.map((c) => c.key));
    return { batch, rest: (pool || []).filter((it) => !taken.has(it.key)) };
}

/** Keys seen within `days`, from the { key: time } map kept on the device. */
export function recentlySeen(seen = {}, { days = 3, now = Date.now() } = {}) {
    const cut = now - days * 864e5;
    return new Set(Object.entries(seen || {}).filter(([, t]) => num(t) >= cut).map(([k]) => k));
}

/** Keep the seen map small: drop entries older than 14 days and keep the newest 1,500. */
export function pruneSeen(seen = {}, { now = Date.now(), keepDays = 14, max = 1500 } = {}) {
    const cut = now - keepDays * 864e5;
    const rows = Object.entries(seen || {}).filter(([, t]) => num(t) >= cut).sort((a, b) => num(b[1]) - num(a[1])).slice(0, max);
    return Object.fromEntries(rows);
}

/**
 * Should a break card come next? After `minutes` of swiping (0 = never), and
 * sooner late at night (after 10 minutes between 11 pm and 5 am).
 */
export function breakDue({ activeMs = 0, minutes = 20, sinceBreakMs = activeMs, hour = 12 } = {}) {
    if (!minutes) return null;
    const late = hour >= 23 || hour < 5;
    if (late && sinceBreakMs >= 10 * 60000) return 'late';
    if (sinceBreakMs >= minutes * 60000) return 'time';
    return null;
}
