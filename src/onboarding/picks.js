// Suggestions for the welcome and for Home: from the topics someone picks, the
// ideas, clubs and people to show them first. Real ones only, never demo rows.
// Pure functions, no React, so `npm run test:search` runs the same code.
import { THEMES, getCategory } from '../data/categories.js';

export const THEME_IDS = THEMES.map((t) => t.id);

// How people like to help. Same ids as the Library lenses
// (src/utils/libraryForYou.js), so the Library's For you follows these picks.
export const WAYS = [
    { id: 'maker', label: 'Make or invent things', icon: '🛠️' },
    { id: 'developer', label: 'Code or design', icon: '💻' },
    { id: 'organizer', label: 'Organize people', icon: '📣' },
    { id: 'builder', label: 'Build or fix things', icon: '🏗️' },
    { id: 'grower', label: 'Grow food', icon: '🌱' },
    { id: 'educator', label: 'Teach or explain', icon: '🍎' },
    { id: 'researcher', label: 'Research', icon: '🔬' },
    { id: 'city', label: 'Policy and cities', icon: '🏛️' },
    { id: 'funder', label: 'Fund or sponsor', icon: '💚' },
    { id: 'learner', label: 'Learn as I go', icon: '📚' },
];
export const WAY_IDS = WAYS.map((w) => w.id);
export const MAX_WAYS = 2;

// Words in a club's name or description that point at a theme. Clubs have no
// theme of their own yet, so this is how a club is matched to what people pick.
export const THEME_WORDS = {
    planet: ['climate', 'earth', 'green', 'solar', 'energy', 'nature', 'permaculture', 'solarpunk', 'ecolog', 'water', 'forest', 'tree', 'environment', 'sustainab', 'recycl', 'ocean', 'wildlife'],
    health: ['health', 'food', 'farm', 'garden', 'wellness', 'medic', 'nutrition', 'mental', 'care', 'kitchen'],
    cities: ['city', 'cities', 'urban', 'transit', 'housing', 'street', 'neighborhood', 'neighbourhood', 'bike', 'local'],
    civic: ['rights', 'government', 'policy', 'justice', 'vote', 'civic', 'law', 'democra', 'advoca'],
    learning: ['learn', 'teach', 'school', 'education', 'philosoph', 'book', 'study', 'research', 'explor', 'science', 'space'],
    economy: ['work', 'money', 'job', 'startup', 'business', 'co-op', 'coop', 'econom', 'fund', 'career'],
    tech: ['tech', 'digital', 'ai', 'software', 'code', 'coding', 'robot', 'blockchain', 'open source', 'open-source', 'hardware', 'maker', 'builder', 'engineer'],
    culture: ['art', 'music', 'film', 'design', 'culture', 'game', 'story', 'media', 'craft'],
    community: ['community', 'neighbor', 'neighbour', 'volunteer', 'mutual aid', 'together', 'friends', 'support'],
};

const lc = (v) => String(v ?? '').toLowerCase();
const logPop = (n, factor, cap) => Math.min(cap, Math.log(1 + Math.max(0, Number(n) || 0)) * factor);

/** Theme id of an idea, from its category. */
export const themeOfIdea = (idea) => getCategory(idea?.category || idea?.type || idea?.idea_category)?.theme || null;

// A word counts when it starts a word in the text ("earth" is not "art"); words of
// three letters or fewer must be the whole word ("ai" is not "aid").
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = new Map();
const hasWord = (text, w) => {
    if (!wordRe.has(w)) wordRe.set(w, new RegExp(`(^|[^a-z0-9])${esc(w)}${w.length <= 3 ? '($|[^a-z0-9])' : ''}`));
    return wordRe.get(w).test(text);
};

/** Themes a club's words point at, strongest first. */
export function clubThemes(club) {
    const text = `${lc(club?.name)} ${lc(club?.description)} ${lc(club?.category)}`;
    return THEME_IDS
        .map((t) => ({ t, hits: THEME_WORDS[t].filter((w) => hasWord(text, w)).length }))
        .filter((x) => x.hits > 0)
        .sort((a, b) => b.hits - a.hits)
        .map((x) => x.t);
}

const themeLabel = (id) => THEMES.find((t) => t.id === id)?.label || id;
const memberIds = (club) => (Array.isArray(club?.members) ? club.members.map((m) => String(m?.user_id ?? m?.id ?? m)) : []);
const memberCount = (club) => (Array.isArray(club?.members) ? club.members.length : Number(club?.member_count ?? 0) || 0);

/** Clubs ranked for this member. Leaves out clubs they are in, invite-only clubs and demo clubs (nobody is in those). */
export function rankClubs(clubs = [], { interests = [], userId = null } = {}) {
    const want = new Set(interests);
    return clubs
        .filter((c) => c && c.id && !c.is_seed && c.join_policy !== 'invite' && c.is_public !== false && !(userId && memberIds(c).includes(String(userId))))
        .map((c) => {
            const themes = clubThemes(c);
            const matched = themes.filter((t) => want.has(t));
            const score = matched.length * 10 + (themes[0] && want.has(themes[0]) ? 4 : 0)
                + logPop(memberCount(c), 4, 12) + (c.join_policy === 'request' ? -3 : 2);
            return { item: c, score, reason: matched.length ? `Because you picked ${themeLabel(matched[0])}` : '' };
        })
        .sort((a, b) => b.score - a.score || String(a.item.name).localeCompare(String(b.item.name)));
}

/** Ideas ranked for this member. Leaves out demo ideas, their own, and ones they already saved. */
export function rankIdeas(ideas = [], { interests = [], userId = null, savedIds = [] } = {}) {
    const want = new Set(interests);
    const saved = new Set(savedIds.map(String));
    const order = Object.fromEntries(interests.map((t, n) => [t, n]));
    return ideas
        .filter((i) => i && i.id && !i.is_seed && !saved.has(String(i.id)) && !(userId && String(i.author_id ?? i.authorId ?? '') === String(userId))
            && i.stage !== 'paused' && !i.held_at)
        .map((i) => {
            const theme = themeOfIdea(i);
            const hit = theme && want.has(theme);
            const votes = Number(i.votes ?? 0) + Number(i.base_votes ?? 0);
            const score = (hit ? 20 - Math.min(order[theme] ?? 0, 5) : 0)
                + logPop(votes, 3, 18)
                + (['planned', 'active'].includes(i.stage) ? 4 : 0)
                + (i.title_image || i.thumbnail_url || i.image ? 1 : 0);
            return { item: i, score, reason: hit ? `Because you picked ${themeLabel(theme)}` : '' };
        })
        .sort((a, b) => b.score - a.score || String(a.item.title).localeCompare(String(b.item.title)));
}

/** Takes turns between the topics they picked, so the first few ideas aren't all from one. */
export function mixTopics(ranked = [], interests = []) {
    const lines = interests.map((t) => ranked.filter((r) => themeOfIdea(r.item) === t));
    const longest = Math.max(0, ...lines.map((l) => l.length));
    const mixed = Array.from({ length: longest }, (_, n) => lines.map((l) => l[n])).flat().filter(Boolean);
    return [...mixed, ...ranked.filter((r) => !interests.includes(themeOfIdea(r.item)))];
}

/** People to follow. Leaves out demo people, themselves, and anyone they already follow. */
export function rankPeople(people = [], { interests = [], userId = null, following = [] } = {}) {
    const skip = new Set([...following, userId].filter(Boolean).map(String));
    return people
        .filter((p) => p && p.id && !p.is_seed && !skip.has(String(p.id)))
        .map((p) => {
            const text = `${lc(p.bio)} ${lc(p.job || p.jobTitle)} ${[...(p.expertise || []), ...(p.skills || [])].map(lc).join(' ')}`;
            const theme = interests.find((t) => (THEME_WORDS[t] || []).some((w) => hasWord(text, w)));
            const score = (theme ? 10 : 0) + (p.bio ? 4 : 0) + logPop(p.followersCount ?? p.followers_count, 2, 8) + logPop(p.submissions, 2, 6);
            return { item: p, score, reason: theme ? `Into ${themeLabel(theme)}` : '' };
        })
        .sort((a, b) => b.score - a.score || String(a.item.username).localeCompare(String(b.item.username)));
}

/** Ideas in the topics they picked come first; the order is otherwise kept. */
export const topicsFirst = (ideas = [], interests = []) => {
    if (!interests.length) return ideas;
    const want = new Set(interests);
    const hit = (i) => want.has(themeOfIdea(i));
    return [...ideas.filter(hit), ...ideas.filter((i) => !hit(i))];
};

/** Keep picks valid: known ids only, no repeats, within the limits. */
export function cleanPicks({ interests = [], ways = [] } = {}) {
    return {
        interests: [...new Set(interests)].filter((t) => THEME_IDS.includes(t)).slice(0, 9),
        ways: [...new Set(ways)].filter((w) => WAY_IDS.includes(w)).slice(0, MAX_WAYS),
    };
}
