// Onboarding suggestions: from the themes a new member picks (and how they like
// to help), choose one club to join, one idea to follow and one task to try.
// Pure functions, no React, so `npm run test:onboarding` runs the same code.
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

// Words in a task's skills or title that suit each way of helping.
export const WAY_WORDS = {
    maker: ['prototype', '3d', 'cad', 'electronic', 'hardware', 'make', 'invent', 'build'],
    developer: ['code', 'software', 'web', 'app', 'design', 'data', 'map', 'site', 'ui', 'ux'],
    organizer: ['outreach', 'event', 'organiz', 'community', 'social', 'recruit', 'host', 'contact', 'call'],
    builder: ['construct', 'carpent', 'install', 'solar', 'repair', 'build', 'fix', 'wiring'],
    grower: ['garden', 'farm', 'soil', 'plant', 'seed', 'compost', 'grow'],
    educator: ['teach', 'write', 'writing', 'guide', 'explain', 'training', 'workshop', 'translate'],
    researcher: ['research', 'data', 'analys', 'survey', 'study', 'source', 'review', 'interview'],
    city: ['policy', 'planning', 'council', 'permit', 'zoning', 'advoca', 'letter'],
    funder: ['fundrais', 'grant', 'budget', 'sponsor', 'donor', 'cost'],
    learner: [],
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
            return { item: c, score, reason: matched.length ? `Because you picked ${themeLabel(matched[0])}` : 'An active club to start with' };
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
            return { item: i, score, reason: hit ? `Because you picked ${themeLabel(theme)}` : 'Popular right now' };
        })
        .sort((a, b) => b.score - a.score || String(a.item.title).localeCompare(String(b.item.title)));
}

/** Open tasks (rows from fetch_needs_you) ranked for this member. */
export function rankTasks(tasks = [], { interests = [], ways = [] } = {}) {
    const want = new Set(interests);
    return tasks
        .filter((t) => t && (t.task_id || t.id))
        .map((t) => {
            const theme = themeOfIdea({ category: t.idea_category });
            const hit = theme && want.has(theme);
            const text = `${lc(t.title)} ${lc(t.details)} ${(t.skills || []).map(lc).join(' ')}`;
            const way = ways.find((w) => (WAY_WORDS[w] || []).some((k) => hasWord(text, k)));
            const score = (hit ? 12 : 0) + (way ? 6 : 0) + (Number(t.score) || 0)
                + (t.size === 'hour' ? 4 : t.size === 'day' ? 1 : 0)
                + (t.is_remote ? 2 : 0)
                + (ways.includes('learner') && t.size === 'hour' ? 2 : 0);
            const reason = way ? `Fits how you like to help`
                : hit ? `Because you picked ${themeLabel(theme)}`
                    : t.size === 'hour' ? 'Takes about an hour' : (t.reason || 'Needs a hand');
            return { item: t, score, reason };
        })
        .sort((a, b) => b.score - a.score || String(a.item.title).localeCompare(String(b.item.title)));
}

/** One club, one idea and one task, with a few spares for "Show another". */
export function pickFirstSteps({ interests = [], ways = [], ideas = [], clubs = [], tasks = [], userId = null, savedIds = [] } = {}, spares = 4) {
    const clubsRanked = rankClubs(clubs, { interests, userId }).slice(0, spares + 1);
    const ideasRanked = rankIdeas(ideas, { interests, userId, savedIds }).slice(0, spares + 1);
    // Don't suggest a task on the same idea we suggest following, when there is another.
    const demo = new Set(ideas.filter((i) => i?.is_seed).map((i) => String(i.id)));
    const tasksAll = rankTasks(tasks.filter((t) => !demo.has(String(t?.idea_id))), { interests, ways });
    const firstIdea = ideasRanked[0]?.item?.id;
    const tasksRanked = [...tasksAll.filter((t) => String(t.item.idea_id) !== String(firstIdea)), ...tasksAll.filter((t) => String(t.item.idea_id) === String(firstIdea))]
        .slice(0, spares + 1);
    return { clubs: clubsRanked, ideas: ideasRanked, tasks: tasksRanked };
}

/** Keep picks valid: known ids only, no repeats, within the limits. */
export function cleanPicks({ interests = [], ways = [] } = {}) {
    return {
        interests: [...new Set(interests)].filter((t) => THEME_IDS.includes(t)).slice(0, 9),
        ways: [...new Set(ways)].filter((w) => WAY_IDS.includes(w)).slice(0, MAX_WAYS),
    };
}
