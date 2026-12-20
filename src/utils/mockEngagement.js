// Realistic engagement numbers for demo (mock) content.
//
// Demo ideas come with a vote count. On their own, those votes sit next to
// 0 views, 0 shares and a couple of comments, which no real post ever has.
// This model fills in the other counters from the votes, the way they tend to
// relate on real social and idea sites:
//
//   views     Only a few viewers ever vote. Small posts are seen mostly by
//             engaged regulars (about 1 in 10 votes); big posts reach casual
//             readers, so the share who vote falls to about 1 in 20.
//   comments  About 5 to 6 comments per 100 votes, more on debate topics
//             (policy, philosophy, rights) and fewer on feel-good practical
//             ones (food, ecology, arts).
//   shares    About 1 share per 100 views, more for hopeful, practical,
//             visual topics people like to pass on.
//
// Each number gets its own fixed random wobble (from the idea's id), so no two
// ideas share the exact same ratios and the numbers never change on reload.
//
// supabase/seed_engagement.sql applies the same formula to the demo rows in
// the database, and supabase/seeds/demo_comments.mjs uses commentCount to
// decide how many demo comments each demo idea gets. Keep them in step.

// Comments per vote, by category (1 = average).
export const COMMENT_LEAN = {
    philosophy: 1.7, policy: 1.6, civil_rights: 1.5, spiritual: 1.5, economics: 1.4,
    ai: 1.4, gaming: 1.3, global: 1.2, business: 1.1, apps: 1.1,
    food: 0.8, ecology: 0.85, arts: 0.9, wellness: 0.9, offgrid: 0.9,
};

// Shares per view, by category (1 = average).
export const SHARE_LEAN = {
    food: 1.3, ecology: 1.3, offgrid: 1.3, sustainability: 1.2, health: 1.2, arts: 1.2,
    energy: 1.15, urban: 1.1, education: 1.1, philanthropy: 1.1,
    philosophy: 0.85, policy: 0.9, spiritual: 0.85, gaming: 0.9, economics: 0.9,
};

// Fixed 0..1 number from a string (FNV-1a). The database uses its own hash, so
// a given idea gets a different but equally fixed wobble there.
export function unitHash(text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0) / 0xffffffff;
}

const between = (lo, hi, u) => lo + (hi - lo) * u;

// Share of viewers who vote, for an idea with this many votes.
export function voteRate(votes) {
    const v = Math.max(0, Number(votes) || 0);
    const rate = 0.085 * Math.pow((v + 20) / 100, -0.18);
    return Math.min(0.14, Math.max(0.025, rate));
}

// Engagement for one idea. `key` is any stable id; `category` picks the lean.
export function ideaEngagement({ key, votes, category }) {
    const v = Math.max(0, Math.round(Number(votes) || 0));
    if (v === 0) return { views: 0, commentCount: 0, shares: 0 };
    const cat = String(category || '').toLowerCase();
    const views = Math.max(v, Math.round((v / voteRate(v)) * between(0.8, 1.25, unitHash(`${key}:views`))));
    const commentCount = Math.round(v * 0.055 * (COMMENT_LEAN[cat] ?? 1) * between(0.7, 1.35, unitHash(`${key}:comments`)));
    const shares = Math.min(v, Math.round(views * 0.009 * (SHARE_LEAN[cat] ?? 1) * between(0.7, 1.4, unitHash(`${key}:shares`))));
    return { views, commentCount, shares };
}

// Guides are read and re-read far more than they are voted on.
export function guideViews({ key, votes }) {
    const v = Math.max(0, Math.round(Number(votes) || 0));
    if (v === 0) return 0;
    return Math.round((v / 0.035) * between(0.8, 1.25, unitHash(`${key}:views`)));
}

// Forum threads are made for talking: roughly one reply for every two votes.
export function threadReplies({ key, votes }) {
    const v = Math.max(0, Math.round(Number(votes) || 0));
    if (v === 0) return 0;
    return Math.max(1, Math.round(v * 0.45 * between(0.7, 1.35, unitHash(`${key}:replies`))));
}

// Fill in views, comments and shares on a demo idea object (keeps its other fields).
export function withIdeaEngagement(idea) {
    const e = ideaEngagement({ key: idea.title || idea.id, votes: idea.votes, category: idea.type ?? idea.category });
    return { ...idea, views: e.views, commentCount: e.commentCount, shares: e.shares };
}
