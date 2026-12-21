import { ideaCoverSrc } from '../data/ideaCovers.js';
// Site search: the parts with no React, so the same code runs in the app and in
// `npm run test:search`.
//
// The server function search_site() (supabase/migrations/20261231700000_onboarding_and_search.sql,
// with forum threads and wiki pages added in 20270103250000_search_commons.sql)
// searches everything in the database. The browser also searches what it already
// has (ideas and people it has loaded, clubs, the Library and the Field Guide,
// which ship with the app, and members' guides), so results show up at once,
// work before the migration runs, and still work if the network drops. Both use the same rules: every word has to
// appear somewhere, and a title match beats a match further down the text.

export const KINDS = [
    { id: 'idea', label: 'Ideas', one: 'Idea', tone: 'ideas' },
    { id: 'person', label: 'People', one: 'Person', tone: 'people' },
    { id: 'club', label: 'Clubs', one: 'Club', tone: 'clubs' },
    { id: 'library', label: 'Library', one: 'Library', tone: 'library' },
    { id: 'work', label: 'Work', one: 'Work', tone: 'needs' },
    { id: 'forum', label: 'Forum', one: 'Thread', tone: 'forum', feature: 'forum' },
    { id: 'wiki', label: 'Wiki', one: 'Wiki page', tone: 'wiki', feature: 'wiki' },
    { id: 'guide', label: 'Guides', one: 'Guide', tone: 'guide' },
];
export const KIND_IDS = KINDS.map((k) => k.id);

/** The kinds this visitor can see: Forum and Wiki sit behind their feature switches. */
export const visibleKinds = (isOn = () => true) => KINDS.filter((k) => !k.feature || isOn(k.feature)).map((k) => k.id);

// Kinds of work, and the feature switch each one sits behind (src/features.jsx).
// Plan tasks are part of the core site (Needs you), so they have no switch.
export const WORK_TYPES = {
    task: { label: 'Task', feature: null },
    role: { label: 'Role', feature: 'roles_marketplace' },
    mission: { label: 'Mission', feature: 'missions_globe' },
    event: { label: 'Volunteer day', feature: 'volunteer_days' },
};

export const MAX_QUERY = 100;
export const MAX_WORDS = 6;

/** Lower-case, single-spaced, at most 100 characters. */
export function normalizeQuery(q) {
    return String(q ?? '').slice(0, MAX_QUERY).replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The words of a search, at most six. */
export function wordsOf(q) {
    const n = normalizeQuery(q);
    return n ? n.split(' ').filter(Boolean).slice(0, MAX_WORDS) : [];
}

/** True when every word appears somewhere in the text. */
export function hitAll(text, words) {
    if (!words.length) return false;
    const hay = String(text ?? '').toLowerCase();
    return words.every((w) => hay.includes(w));
}

/** Same scale as woi_search_title_score() in the migration. */
export function titleScore(title, phrase, words) {
    const t = String(title ?? '').toLowerCase();
    if (!t) return 15;
    if (t === phrase) return 100;
    if (t.startsWith(phrase)) return 70;
    if (hitAll(t, words)) return 45;
    return 15;
}

const joinText = (...parts) => parts.flat().filter((p) => p !== null && p !== undefined && p !== '').map(String).join(' ');
const pop = (n, factor, cap) => Math.min(cap, Math.log(1 + Math.max(0, Number(n) || 0)) * factor);
const clip = (s, n = 160) => {
    const t = String(s ?? '').replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
// Markdown and HTML out of a preview line.
export const plain = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/[#*_`>~[\]()!|]/g, ' ');
export { clip };

const sectionText = (sections) => (Array.isArray(sections) ? sections : [])
    .map((sec) => joinText(sec?.heading, sec?.text, Array.isArray(sec?.list) ? sec.list : [])).join(' ');

/** Turn the browser's own data into search rows (same shape as search_site). */
export function localRows({ ideas = [], people = [], clubs = [], library = [], fieldGuide = [], guides = [] } = {}, words) {
    const phrase = words.join(' ');
    const rows = [];
    for (const i of ideas) {
        if (!i || !i.id) continue;
        const text = joinText(i.title, i.description, i.tags || [], i.category || i.type, i.city, i.author || i.author_name);
        if (!hitAll(text, words)) continue;
        const votes = Number(i.votes ?? 0) + Number(i.base_votes ?? 0);
        rows.push({
            kind: 'idea', id: String(i.id), title: i.title || 'Untitled idea',
            subtitle: clip(plain(i.description || i.body || i.markdown_body)),
            image: i.thumbnail_url || i.title_image || i.image || ideaCoverSrc(i) || null,
            meta: { category: i.category || i.type, stage: i.stage, votes, city: i.city },
            score: titleScore(i.title, phrase, words) + pop(votes, 3, 20),
        });
    }
    for (const p of people) {
        if (!p || !p.id || p.is_banned) continue;
        const name = p.display_name || p.username || p.handle || 'Member';
        const text = joinText(p.display_name, p.username, p.handle, p.job, p.location, p.skills || [], p.expertise || []);
        if (!hitAll(text, words)) continue;
        const followers = p.followers_count ?? p.followersCount ?? 0;
        rows.push({
            kind: 'person', id: String(p.id), title: name,
            subtitle: clip(p.job || p.location || p.bio, 120),
            image: p.avatar_url || p.avatar || null,
            meta: { handle: p.handle || null, verified: !!p.is_verified, location: p.location || '', followers },
            score: titleScore(joinText(p.display_name, p.username), phrase, words)
                + (p.handle && String(p.handle).toLowerCase().startsWith(phrase) ? 30 : 0) + pop(followers, 3, 15),
        });
    }
    for (const g of clubs) {
        if (!g || !g.id) continue;
        if (!hitAll(joinText(g.name, g.description, g.category), words)) continue;
        const members = Array.isArray(g.members) ? g.members.length : Number(g.member_count ?? g.members ?? 0) || 0;
        rows.push({
            kind: 'club', id: String(g.id), title: g.name || 'Club',
            subtitle: clip(g.description), image: g.banner_url || null,
            meta: { badge: g.badge, color: g.color, category: g.category, members, join_policy: g.join_policy },
            score: titleScore(g.name, phrase, words) + pop(members, 4, 15),
        });
    }
    for (const item of library) {
        if (!item || !item.id) continue;
        const text = joinText(item.title, item.summary, item.tagline, item.source, item.tags || [], item.place);
        if (!hitAll(text, words)) continue;
        rows.push({
            kind: 'library', id: String(item.id), title: item.title,
            subtitle: clip(item.summary || item.tagline),
            image: null,
            meta: { library_kind: item.kind, icon: item.icon, themes: item.themes || [], slug: item.slug || null },
            // Flagship plans and stronger picks first when titles tie.
            score: titleScore(item.title, phrase, words) + (Number(item.weight) || 1) * 2,
        });
    }
    // The Field Guide (how the site works, staying safe): reviewed articles that ship with the app.
    for (const a of fieldGuide) {
        if (!a || !a.id) continue;
        if (!hitAll(joinText(a.title, a.summary, sectionText(a.sections)), words)) continue;
        rows.push({
            kind: 'guide', id: `fg:${a.id}`, title: a.title, subtitle: clip(a.summary), image: null,
            meta: { type: 'field', article: a.id, chapter: a.chapter, chapter_title: a.chapterTitle || null },
            // Official answers first when titles tie.
            score: titleScore(a.title, phrase, words) + 6,
        });
    }
    // Guides members wrote (already loaded for the Guides page).
    for (const g of guides) {
        if (!g || !g.id) continue;
        if (!hitAll(joinText(g.title, g.snippet, g.category, g.author_name, plain(g.content).slice(0, 20000)), words)) continue;
        const votes = Number(g.votes ?? 0) + Number(g.base_votes ?? 0);
        rows.push({
            kind: 'guide', id: `g:${g.id}`, title: g.title || 'Guide', subtitle: clip(plain(g.snippet || g.content)), image: null,
            meta: { type: 'member', guide_id: String(g.id), category: g.category || null, author: g.author_name || g.profiles?.username || null, votes },
            score: titleScore(g.title, phrase, words) + pop(votes, 3, 10),
        });
    }
    return rows;
}

/**
 * Merge server and local rows, drop duplicates (the server copy wins, it is
 * fresher), hide work whose feature is still switched off, and keep the best
 * `perKind` of each kind in score order.
 */
export function mergeResults(serverRows = [], local = [], { perKind = 6, kinds = KIND_IDS, isOn = () => true } = {}) {
    const seen = new Map();
    for (const r of [...serverRows, ...local]) {
        if (!r || !r.kind || !r.id || !kinds.includes(r.kind)) continue;
        const info = KINDS.find((k) => k.id === r.kind);
        if (info?.feature && !isOn(info.feature)) continue;
        if (r.kind === 'work') {
            const type = WORK_TYPES[r.meta?.type];
            if (!type || (type.feature && !isOn(type.feature))) continue;
        }
        const key = `${r.kind}:${r.id}`;
        if (!seen.has(key)) seen.set(key, { ...r, score: Number(r.score) || 0 });
    }
    const groups = {};
    for (const r of seen.values()) (groups[r.kind] ||= []).push(r);
    const out = {};
    for (const k of kinds) {
        const list = (groups[k] || []).sort((a, b) => b.score - a.score || String(a.title).localeCompare(String(b.title)));
        if (list.length) out[k] = list.slice(0, perKind);
    }
    return out;
}

/** Results in one list, best kind first, for arrow-key moves. */
export function flatten(grouped, kinds = KIND_IDS) {
    const order = [...kinds].sort((a, b) => (grouped[b]?.[0]?.score || 0) - (grouped[a]?.[0]?.score || 0));
    return order.flatMap((k) => grouped[k] || []);
}

// ---- recent searches (this browser only) -------------------------------------------------
export const RECENT_KEY = 'woi_recent_searches_v1';

export function addRecent(list, q, max = 6) {
    const n = String(q ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY);
    if (n.length < 2) return list;
    return [n, ...list.filter((x) => x.toLowerCase() !== n.toLowerCase())].slice(0, max);
}

/** Where a result goes: a link the app already knows how to open. */
export function linkFor(row) {
    if (!row) return null;
    const id = encodeURIComponent(row.id);
    switch (row.kind) {
        case 'idea': return `/?idea=${id}`;
        case 'person': return `/?profile=${id}`;
        case 'club': return `/?club=${id}`;
        case 'library':
            return row.meta?.library_kind === 'flagship' || String(row.id).startsWith('plan:')
                ? `/?page=library&plan=${encodeURIComponent(row.meta?.slug || String(row.id).replace(/^plan:/, ''))}`
                : `/?page=library&item=${id}`;
        case 'work': {
            const t = row.meta?.type;
            if (t === 'task') return row.meta?.idea_id ? `/?idea=${encodeURIComponent(row.meta.idea_id)}&tab=plan` : null;
            if (t === 'role') return `/?role=${id}`;
            if (t === 'mission') return `/?mission=${id}`;
            if (t === 'event') return `/?event=${id}`;
            return null;
        }
        case 'forum': return `/?page=forum&thread=${id}`;
        case 'wiki': return `/?page=wiki&wiki=${id}`;
        case 'guide':
            if (row.meta?.type === 'field') return `/?page=fieldguide&guide=${encodeURIComponent(row.meta.article || String(row.id).replace(/^fg:/, ''))}`;
            return null; // members' guides open in the app (no address of their own yet)
        default: return null;
    }
}
