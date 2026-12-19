// Feed ranking in the browser. Mirrors public.woi_idea_rank_scores in
// supabase/migrations/20261225100000_best_ideas_rise.sql (first written in
// 20261219200000_feed_ranking.sql) so the "For You" feed keeps the same order
// when the database ranking can't be reached (offline, mock data, or an older
// database). Keep the two in step.

export const DEFAULT_RANKING_WEIGHTS = Object.freeze({
    base: 1,
    votes: 1,
    comments: 2,
    shares: 3,
    saves: 2,
    views: 0.02,
    quality: 20,
    completeness: 10,
    reputation: 5,
    new_author: 3,
    progress: 4,
    work_freshness: 1,
    gravity: 1.5,
    age_offset_hours: 2,
    spam_penalty: 0.9,
    author_repeat: 0.3,
    category_repeat: 0.08,
});

const num = (v, d = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
};
const len = (v) => (typeof v === 'string' ? v.length : 0);
const nonEmptyArray = (v) => Array.isArray(v) && v.length > 0;

// Share (0..1) of the "complete idea" checklist an idea fills in.
export function ideaCompleteness(idea) {
    const i = idea || {};
    const checks = [
        len(i.description) >= 80,
        len(i.markdown_body ?? i.body) >= 400,
        !!(i.title_image || i.thumbnail_url || i.titleImage || i.thumbnail),
        nonEmptyArray(i.roles_needed ?? i.rolesNeeded),
        nonEmptyArray(i.resources_needed ?? i.resourcesNeeded),
        nonEmptyArray(i.tags),
        !!(i.city || (i.lat !== null && i.lat !== undefined && i.lat !== '')),
    ];
    return checks.filter(Boolean).length / 7;
}

const createdMs = (idea) => {
    const raw = idea?.created_at ?? idea?.createdAt ?? idea?.timestamp;
    const t = typeof raw === 'number' ? raw : Date.parse(raw);
    return Number.isFinite(t) ? t : Date.now();
};

// Rows: idea objects. Optional extras per idea: saves, author_influence,
// author_submissions, ai_quality, ai_spam_risk, boost, pinned, hidden,
// progress_people (different people with confirmed work in the last 30 days)
// and last_work_at (when the latest of that work was confirmed).
// Returns the visible ideas in feed order, each with { id, score, pinned, idea }.
export function rankIdeas(rows, weights = DEFAULT_RANKING_WEIGHTS, { now = Date.now(), maxInfluence } = {}) {
    const w = { ...DEFAULT_RANKING_WEIGHTS, ...(weights || {}) };
    const list = Array.isArray(rows) ? rows : [];
    const topInfluence = Math.max(1, num(maxInfluence, 0) || Math.max(0, ...list.map((r) => num(r?.author_influence))));

    const scored = list.map((i) => {
        const engagement = Math.max(0,
            num(i.votes) * w.votes + num(i.comment_count ?? i.commentCount) * w.comments
            + num(i.shares) * w.shares + num(i.saves) * w.saves + num(i.view_count ?? i.views) * w.views);
        const quality = num(i.ai_quality) * w.quality;
        const completeness = ideaCompleteness(i) * w.completeness;
        const reputation = (Math.log(1 + Math.max(0, num(i.author_influence))) / Math.log(1 + topInfluence)) * w.reputation;
        const hasAuthor = i.author_submissions !== undefined && i.author_submissions !== null;
        const newAuthor = hasAuthor && num(i.author_submissions) <= 3 ? w.new_author : 0;
        const people = Math.min(10, Math.max(0, Math.floor(num(i.progress_people))));
        const progress = people * w.progress;
        const ageHours = Math.max(0, (now - createdMs(i)) / 3600000);
        // Confirmed work turns back the clock, further when more people do it.
        const lastWork = i.last_work_at ? Date.parse(i.last_work_at) : NaN;
        const workHours = Number.isFinite(lastWork) ? Math.max(0, (now - lastWork) / 3600000) : null;
        const decayAge = workHours === null
            ? ageHours
            : ageHours - w.work_freshness * (Math.min(people, 3) / 3) * Math.max(ageHours - workHours, 0);
        const decay = 1 / Math.pow(Math.max(decayAge + w.age_offset_hours, 0.1), w.gravity);
        const boost = i.boost === undefined || i.boost === null ? 1 : num(i.boost, 1);
        const spam = 1 - num(i.ai_spam_risk) * w.spam_penalty;
        const pre = (w.base + engagement + quality + completeness + reputation + newAuthor + progress) * decay * boost * spam;
        return {
            id: i.id,
            idea: i,
            pinned: !!i.pinned,
            hidden: !!i.hidden,
            authorKey: String(i.author_id || i.id),
            category: String(i.category ?? i.type ?? ''),
            pre,
        };
    }).filter((r) => !r.hidden);

    // Diversity: nth idea by the same author / in the same category keeps
    // (1 - penalty)^(n - 1) of its score.
    const byPre = [...scored].sort((a, b) => b.pre - a.pre);
    const authorSeen = new Map();
    const categorySeen = new Map();
    for (const r of byPre) {
        const a = authorSeen.get(r.authorKey) || 0;
        const c = categorySeen.get(r.category) || 0;
        authorSeen.set(r.authorKey, a + 1);
        categorySeen.set(r.category, c + 1);
        r.score = r.pre * Math.pow(1 - w.author_repeat, a) * Math.pow(1 - w.category_repeat, c);
    }

    return scored
        .sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || (b.score - a.score) || (createdMs(b.idea) - createdMs(a.idea)))
        .map(({ id, score, pinned, idea }) => ({ id, score, pinned, idea }));
}
