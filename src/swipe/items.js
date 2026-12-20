// Turns ideas, tasks, people, clubs and polls into swipe cards:
// { key, kind, id, theme, authorKey, base (0..1), createdAt, reason, data }.
// Pure functions so `npm run test:swipe` can check the safety filters.
import { rankIdeas } from '../utils/feedRanking.js';
import { clubThemes } from '../onboarding/picks.js';
import { themeOfCategory } from './blend.js';

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const isoOf = (v) => {
    if (!v) return null;
    const t = typeof v === 'number' ? v : Date.parse(v);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
// 0..1 from a position in a ranked list (first = 1).
const fromRank = (i, n) => (n <= 1 ? 1 : 1 - i / (n - 1));
// 0..1 from a count, on a log scale against the biggest count.
const fromCount = (v, max) => (max <= 0 ? 0 : Math.log(1 + Math.max(0, num(v))) / Math.log(1 + max));

/** An idea the swipe feed may show: not hidden, held, removed or paused. */
export const ideaShowable = (i) => Boolean(i && i.id && i.title
    && !i.hidden && !i.is_hidden && !i.held_at && !i.removed_at && !i.deleted_at
    && !['removed', 'deleted', 'hidden', 'held'].includes(String(i.status || '').toLowerCase())
    && i.stage !== 'paused'
    && !String(i.id).startsWith('local_'));

/**
 * Ideas in For You order. `rankMap` is the database ranking (idea id -> rank),
 * or null to rank in the browser with the same formula.
 */
export function ideaItems(ideas = [], rankMap = null, { limit = 300 } = {}) {
    const list = (ideas || []).filter(ideaShowable);
    let ordered;
    if (rankMap && rankMap.size > 0) {
        // Ideas the ranking left out were hidden by staff; leave them out too,
        // except ones newer than anything ranked (just posted).
        const ranked = list.filter((i) => rankMap.has(String(i.id))).sort((a, b) => rankMap.get(String(a.id)) - rankMap.get(String(b.id)));
        const newest = Math.max(0, ...ranked.map((i) => num(i.timestamp)));
        const fresh = rankIdeas(list.filter((i) => !rankMap.has(String(i.id)) && num(i.timestamp) > newest)).map((r) => r.idea);
        ordered = [...fresh, ...ranked];
    } else {
        ordered = rankIdeas(list).map((r) => r.idea);
    }
    ordered = ordered.slice(0, limit);
    return ordered.map((i, n) => ({
        key: `idea:${i.id}`,
        kind: 'idea',
        id: i.id,
        theme: themeOfCategory(i.type || i.category),
        authorKey: i.author_id ? `u:${i.author_id}` : null,
        base: fromRank(n, ordered.length),
        createdAt: isoOf(i.created_at || i.timestamp),
        reason: null,
        data: i,
    }));
}

/** Open tasks from fetch_needs_you (already filtered for age and safety by the database). */
export function taskItems(rows = [], { limit = 40 } = {}) {
    const list = (rows || []).filter((t) => t && (t.task_id || t.id) && t.title).slice(0, limit);
    const max = Math.max(1, ...list.map((t) => num(t.score)));
    return list.map((t) => ({
        key: `task:${t.task_id || t.id}`,
        kind: 'task',
        id: t.task_id || t.id,
        theme: themeOfCategory(t.idea_category),
        authorKey: t.idea_id ? `idea:${t.idea_id}` : null,
        base: 0.35 + 0.65 * (num(t.score) / max),
        createdAt: null,
        // The size already shows as a chip, so "Takes about an hour" would say it twice.
        reason: t.reason && !/^takes about/i.test(t.reason) ? t.reason : null,
        data: t,
    }));
}

const personTheme = (p) => clubThemes({
    name: '',
    description: [p.bio, p.jobTitle, p.job, ...(p.skills || []), ...(p.expertise || [])].filter(Boolean).join(' '),
})[0] || null;

/** People worth meeting: not you, not people you follow, not banned or suspended. */
export function personItems(users = [], me = null, { limit = 60, now = Date.now() } = {}) {
    const following = new Set((me?.following || []).map(String));
    const list = (users || []).filter((p) => p && p.id && p.username
        && !(me && String(p.id) === String(me.id))
        && !following.has(String(p.id))
        && !p.is_banned && !p.banned_at
        && !(p.postingSuspendedUntil && Date.parse(p.postingSuspendedUntil) > now)
        && p.identityStatus !== 'blocked'
        && (p.bio || (p.skills || []).length || (p.expertise || []).length || num(p.influence) > 0));
    const max = Math.max(1, ...list.map((p) => num(p.influence)));
    return list
        .sort((a, b) => num(b.influence) - num(a.influence))
        .slice(0, limit)
        .map((p) => ({
            key: `person:${p.id}`,
            kind: 'person',
            id: p.id,
            theme: personTheme(p),
            authorKey: `u:${p.id}`,
            base: 0.3 + 0.7 * fromCount(p.influence, max),
            createdAt: null,
            reason: null,
            data: p,
        }));
}

const memberIds = (c) => (Array.isArray(c?.members) ? c.members.map((m) => String(m?.user_id ?? m?.id ?? m)) : []);
const memberCount = (c) => num(c?.memberCount ?? c?.member_count ?? (Array.isArray(c?.members) ? c.members.length : 0));

/** Public clubs you are not in yet (invite-only and hidden clubs are left out). */
export function clubItems(clubs = [], me = null, { limit = 40 } = {}) {
    const list = (clubs || []).filter((c) => c && c.id && c.name
        && c.join_policy !== 'invite' && c.is_public !== false && !c.is_hidden && !c.hidden && !c.held_at && !c.archived_at
        && !(me && memberIds(c).includes(String(me.id))));
    const max = Math.max(1, ...list.map(memberCount));
    return list
        .sort((a, b) => memberCount(b) - memberCount(a))
        .slice(0, limit)
        .map((c) => ({
            key: `club:${c.id}`,
            kind: 'club',
            id: c.id,
            theme: clubThemes(c)[0] || null,
            authorKey: `club:${c.id}`,
            base: 0.3 + 0.7 * fromCount(memberCount(c), max),
            createdAt: null,
            reason: null,
            data: c,
        }));
}

/** Polls from src/swipe/sources/polls.js (the server already drops held and removed ones). */
export function pollItems(polls = []) {
    const list = (polls || []).filter((p) => p && p.id && p.question && Array.isArray(p.options) && p.options.length >= 2);
    return list.map((p, n) => ({
        key: `poll:${p.id}`,
        kind: 'poll',
        id: p.id,
        theme: themeOfCategory(p.category),
        authorKey: p.ideaId ? `idea:${p.ideaId}` : `poll:${p.id}`,
        base: 0.4 + 0.6 * fromRank(n, list.length),
        createdAt: null,
        reason: null,
        data: p,
    }));
}

/**
 * Leave out everything from people you blocked: their ideas, tasks on their
 * ideas, and their own person card. `ideaAuthor` maps idea id -> author id.
 */
export function withoutBlocked(items = [], blocked, ideaAuthor = new Map()) {
    if (!blocked || !blocked.size) return items;
    return items.filter((c) => {
        const key = c.authorKey || '';
        if (key.startsWith('u:') && blocked.has(key.slice(2))) return false;
        if (key.startsWith('idea:') && blocked.has(String(ideaAuthor.get(key.slice(5)) || ''))) return false;
        return true;
    });
}
