// "For you" order for the Library. Pure functions, no React, so the same code
// runs in the app and in `npm run test:library`.
//
// What counts, strongest first:
//   1. What the member says they are here to do (lenses) and the themes they pick.
//   2. What their profile skills suggest, when they picked nothing.
//   3. Themes of ideas they voted on, saved or posted.
//   4. Our own curation weight, flagship plans first, beginner items for newcomers.
// Then the list is mixed so one kind (say, ten tools in a row) never fills the top.
// Every item comes back with up to two plain reasons ("Because you build things").

export const LENSES = [
    { id: 'maker', label: 'Maker or inventor', short: 'Maker', icon: '🛠️', because: 'you make and invent things' },
    { id: 'builder', label: 'Builder or tradesperson', short: 'Builder', icon: '🏗️', because: 'you build things' },
    { id: 'organizer', label: 'Organizer or community lead', short: 'Organizer', icon: '📣', because: 'you organize people' },
    { id: 'grower', label: 'Grower or farmer', short: 'Grower', icon: '🌱', because: 'you grow food' },
    { id: 'developer', label: 'Developer or designer', short: 'Developer', icon: '💻', because: 'you build software' },
    { id: 'city', label: 'City or policy person', short: 'City', icon: '🏛️', because: 'you work on cities and policy' },
    { id: 'funder', label: 'Funder or sponsor', short: 'Funder', icon: '💚', because: 'you fund projects' },
    { id: 'researcher', label: 'Researcher or scientist', short: 'Researcher', icon: '🔬', because: 'you research' },
    { id: 'educator', label: 'Teacher or educator', short: 'Educator', icon: '🍎', because: 'you teach' },
    { id: 'learner', label: 'Student or just curious', short: 'Learner', icon: '📚', because: 'you are learning' },
];
const LENS_BY_ID = Object.fromEntries(LENSES.map((l) => [l.id, l]));

// Profile skill words -> lenses and themes. Lower-case substrings.
const SKILL_HINTS = [
    [['develop', 'program', 'software', 'react', 'python', 'javascript', 'coding', 'engineer', 'web', 'app', 'designer', 'ux'], ['developer'], ['tech']],
    [['3d', 'cad', 'maker', 'invent', 'prototype', 'electronic', 'arduino', 'weld', 'robot', 'hardware'], ['maker'], ['tech']],
    [['carpent', 'construct', 'electric', 'plumb', 'build', 'install', 'architect', 'solar', 'hvac'], ['builder'], ['cities', 'planet']],
    [['farm', 'garden', 'permaculture', 'grow', 'agri', 'soil', 'horticult', 'forest'], ['grower'], ['health', 'planet']],
    [['organiz', 'community', 'activis', 'volunteer', 'campaign', 'outreach', 'event'], ['organizer'], ['community']],
    [['policy', 'planning', 'urban', 'government', 'council', 'public admin', 'law'], ['city'], ['cities', 'civic']],
    [['finance', 'invest', 'fundrais', 'grant', 'philanthrop', 'accounting', 'banking'], ['funder'], ['economy']],
    [['research', 'scien', 'data', 'analys', 'statistic', 'ecolog', 'biolog', 'chemist', 'physic'], ['researcher'], ['learning']],
    [['teach', 'educat', 'tutor', 'professor', 'trainer', 'coach'], ['educator'], ['learning']],
    [['student', 'learning', 'curious'], ['learner'], ['learning']],
    [['health', 'nurse', 'doctor', 'medic', 'nutrition'], [], ['health']],
    [['climate', 'energy', 'sustainab', 'environment'], [], ['planet']],
];

/** Lenses and themes a profile's skills, expertise and job hint at. */
export function inferFromProfile(profile) {
    const words = [...(profile?.skills || []), ...(profile?.expertise || []), profile?.job || '', profile?.bio || '']
        .map((w) => String(w || '').toLowerCase()).join(' | ');
    const lenses = new Set();
    const themes = new Set();
    if (!words.trim()) return { lenses: [], themes: [] };
    for (const [keys, ls, ts] of SKILL_HINTS) {
        if (keys.some((k) => words.includes(k))) { ls.forEach((l) => lenses.add(l)); ts.forEach((t) => themes.add(t)); }
    }
    return { lenses: [...lenses], themes: [...themes] };
}

/**
 * Count how often each theme shows up in the ideas a member voted on, saved or posted.
 * `themeOf` maps an idea to its theme id (getCategory(idea.category).theme in the app).
 */
export function activityThemes({ ideas = [], votedIds = [], savedIds = [], authorId = null, themeOf }) {
    const voted = new Set(votedIds.map(String));
    const saved = new Set(savedIds.map(String));
    const counts = {};
    for (const idea of ideas) {
        const id = String(idea.id);
        const w = (saved.has(id) ? 2 : 0) + (voted.has(id) ? 1 : 0) + (authorId && String(idea.author_id) === String(authorId) ? 3 : 0);
        if (!w) continue;
        const t = themeOf(idea);
        if (t) counts[t] = (counts[t] || 0) + w;
    }
    return counts;
}

const overlap = (a = [], b = []) => a.filter((x) => b.includes(x));

/** Score one item and say why. Exported for tests. */
export function scoreItem(item, ctx, themeLabel = (t) => t) {
    const reasons = [];
    let score = (item.weight || 1) * 1.2;

    if (item.kind === 'flagship') score += 2;

    const lensHits = overlap(item.audiences, ctx.lenses);
    if (lensHits.length) {
        // Audiences are listed most-useful first, so an early match counts a little more.
        const first = Math.min(...lensHits.map((l) => item.audiences.indexOf(l)));
        score += 3 + Math.min(lensHits.length - 1, 1) * 1.5 + Math.max(0, 1 - first * 0.25);
        reasons.push({ w: 4, text: `Because ${LENS_BY_ID[lensHits[0]]?.because || 'of what you do'}` });
    } else {
        const hinted = overlap(item.audiences, ctx.inferredLenses);
        if (hinted.length) { score += 1.5; reasons.push({ w: 2, text: 'Fits the skills on your profile' }); }
    }

    const themeHits = overlap(item.themes, ctx.themes);
    if (themeHits.length) {
        score += 2.5 + Math.min(themeHits.length - 1, 1);
        reasons.push({ w: 3, text: `You follow ${themeLabel(themeHits[0])}` });
    } else if (overlap(item.themes, ctx.inferredThemes).length) {
        score += 0.75;
    }

    const maxCount = Math.max(1, ...Object.values(ctx.themeCounts || {}));
    const activity = (item.themes || []).reduce((s, t) => s + (ctx.themeCounts?.[t] || 0) / maxCount, 0);
    if (activity > 0) {
        score += Math.min(activity, 1.5) * 1.5;
        if (activity >= 0.5) reasons.push({ w: 2.5, text: 'Like ideas you back' });
    }

    const newcomer = ctx.lenses.includes('learner') || (!ctx.lenses.length && !ctx.themes.length && !Object.keys(ctx.themeCounts || {}).length);
    if (item.level === 'start' && newcomer) { score += 1; reasons.push({ w: 1, text: 'Good place to start' }); }
    if (item.level === 'expert' && ctx.lenses.includes('learner') && !ctx.lenses.some((l) => ['researcher', 'developer', 'maker'].includes(l))) score -= 1;
    if (item.level === 'expert' && ctx.lenses.some((l) => ['researcher', 'developer'].includes(l))) score += 0.4;

    if (ctx.savedIds?.has(item.id)) score -= 2;
    else if (ctx.openedIds?.has(item.id)) score -= 0.6;

    reasons.sort((a, b) => b.w - a.w);
    return { score, reasons: reasons.slice(0, 2).map((r) => r.text) };
}

/**
 * Rank items for a member.
 *   prefs   { lenses: [], themes: [] } chosen on the Library page
 *   signals { profile, themeCounts, savedIds: Set, openedIds: Set }
 */
export function rankForYou(items, prefs = {}, signals = {}, { themeLabel, limit } = {}) {
    const inferred = inferFromProfile(signals.profile);
    const ctx = {
        lenses: prefs.lenses || [],
        themes: prefs.themes || [],
        inferredLenses: (prefs.lenses || []).length ? [] : inferred.lenses,
        inferredThemes: inferred.themes,
        themeCounts: signals.themeCounts || {},
        savedIds: signals.savedIds || new Set(),
        openedIds: signals.openedIds || new Set(),
    };
    const scored = items.map((item) => ({ item, ...scoreItem(item, ctx, themeLabel) }));

    // Greedy mix: each pick makes the next item of the same kind or first theme
    // a little less likely, so the top of the list covers different things.
    const out = [];
    const kindSeen = {};
    const themeSeen = {};
    const pool = [...scored].sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
    while (pool.length && (!limit || out.length < limit)) {
        let best = 0;
        let bestScore = -Infinity;
        for (let i = 0; i < Math.min(pool.length, 25); i += 1) {
            const p = pool[i];
            const t = p.item.themes?.[0];
            const adj = p.score - 0.9 * (kindSeen[p.item.kind] || 0) - 0.45 * (themeSeen[t] || 0);
            if (adj > bestScore) { bestScore = adj; best = i; }
        }
        const [pick] = pool.splice(best, 1);
        kindSeen[pick.item.kind] = (kindSeen[pick.item.kind] || 0) + 1;
        const t = pick.item.themes?.[0];
        if (t) themeSeen[t] = (themeSeen[t] || 0) + 1;
        out.push(pick);
    }
    return out;
}

/** Plain search across title, summary, tags and source. All words must match. */
export function matchesSearch(item, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    const hay = [item.title, item.summary, item.tagline, item.source, ...(item.tags || [])].join(' ').toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
}
