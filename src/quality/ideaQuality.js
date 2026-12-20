// The idea bar, in the browser. Mirrors woi_idea_quality_text() and
// woi_spam_signals() in supabase/migrations/20270104900000_idea_bar_polls_and_bills.sql
// so the post form can show the score while people type. The database runs
// the same checks again when an idea is posted (and adds checks that need
// your past posts: repeats, copies and bursts). `npm run test:idea-bar` keeps
// the two in step. No imports, no browser APIs: Node runs this file in tests.

// ASCII punctuation, as one regex character class body.
const PUNCT = '!-\\/:-@\\[-`{-~';
const WORD_RE = new RegExp(`[^${PUNCT}]`);
const EDGE_RE = new RegExp(`^[${PUNCT}]+|[${PUNCT}]+$`, 'g');

const tokens = (text) => String(text || '').split(/\s+/).filter((w) => WORD_RE.test(w));

export const wordCount = (text) => tokens(text).length;

export const uniqueWordRatio = (text) => {
    const words = tokens(text).map((w) => w.toLowerCase().replace(EDGE_RE, ''));
    return words.length ? new Set(words).size / words.length : 0;
};

export const isShouting = (text, min = 30) => {
    const s = String(text || '');
    const letters = s.replace(/[^A-Za-z]/g, '').length;
    const caps = s.replace(/[^A-Z]/g, '').length;
    return letters >= min && caps / Math.max(letters, 1) > 0.6;
};

const PROBLEM_RE = /(^|[^a-z])(problem|issue|because|today|currently|right now|struggl|waste|lack|shortage|can.?t|cannot|hard to|too expensive|too slow|costly|expensive|dangerous|unsafe|nobody|no one|people who|families|neighbou?rs|students|farmers|children|kids|seniors|patients|workers|communit|so that|in order to)/;
const HOW_RE = /(^|[^a-z])(would|will|could|using|uses|build|make|design|install|set up|works|step|app|platform|device|system|kit|program|service|network|plan|prototype|tool|sensor|website|map)/;
const NEXT_RE = /(first step|next step|start by|start with|to start|pilot|prototype|test it|trial|looking for|need help|volunteer|join|partner|budget|week|month)/;

export const spamSignals = (text) => {
    const t = String(text || '').slice(0, 6000);
    const l = t.toLowerCase();
    const s = [];
    if ((l.match(/https?:\/\/|www\./g) || []).length > 2) s.push('links');
    if (/(buy now|discount code|promo code|coupon|limited offer|limited time offer|click here|free money|giveaway|airdrop|guaranteed (income|returns|profit)|make money fast|work from home|casino|betting tips|onlyfans|followers for sale|cheap followers|seo services|forex signals|investment opportunity|double your money)/.test(l)) s.push('promo');
    if (/(whatsapp|telegram|t\.me\/|wa\.me\/|dm me|text me at|call me at)/.test(l)) s.push('contact');
    if (isShouting(t, 30)) s.push('shouting');
    if (/([A-Za-z])\1{7,}/.test(t) || /(^|[^a-z])([a-z]{2,})( +\2){4,}([^a-z]|$)/.test(l)) s.push('repeats');
    const toks = l.split(/[^a-z]+/);
    const long = toks.filter((x) => x.length >= 6);
    const bad = long.filter((x) => !/[aeiouy]/.test(x));
    if (bad.length >= 3 && bad.length / Math.max(long.length, 1) > 0.3) s.push('gibberish');
    return s;
};

// { score, words, checks: [{ key, points, max }] }
export const scoreIdeaText = ({ title = '', pitch = '', body = '', tags = 0, media = false, place = false, asks = 0 } = {}) => {
    const vTitle = String(title || '').trim();
    const vPitch = String(pitch || '').trim();
    const vBody = String(body || '');
    const text = `${vPitch} ${vBody}`.toLowerCase();
    const w = wordCount(vBody);
    const wp = wordCount(vPitch);
    const sentences = (vBody.match(/[.!?]+(\s|$)/g) || []).length + (w > 0 && !/[.!?]\s*$/.test(vBody) ? 1 : 0);
    const cTitle = wordCount(vTitle) >= 3 && vTitle.length >= 12 && vTitle.length <= 140 && !isShouting(vTitle, 8) && vTitle.toLowerCase() !== 'untitled idea' ? 10 : 0;
    const cPitch = wp >= 6 ? 10 : wp >= 3 ? 5 : 0;
    const cDepth = w >= 120 ? 25 : w >= 60 ? 18 : w >= 25 ? 10 : w >= 10 ? 4 : 0;
    const cProblem = w >= 10 && PROBLEM_RE.test(text) ? 15 : 0;
    const cHow = w >= 10 && HOW_RE.test(text) ? (sentences >= 2 ? 15 : 8) : 0;
    const cNext = Number(asks) > 0 || NEXT_RE.test(text) ? 10 : 0;
    const cSpecific = Math.min(10, (Number(tags) > 0 ? 4 : 0) + (/[0-9]/.test(vBody) ? 3 : 0) + (media || place ? 3 : 0));
    const cOwn = w >= 10 && uniqueWordRatio(vBody) >= 0.45 ? 5 : 0;
    return {
        score: cTitle + cPitch + cDepth + cProblem + cHow + cNext + cSpecific + cOwn,
        words: w,
        checks: [
            { key: 'title', points: cTitle, max: 10 },
            { key: 'pitch', points: cPitch, max: 10 },
            { key: 'depth', points: cDepth, max: 25 },
            { key: 'problem', points: cProblem, max: 15 },
            { key: 'how', points: cHow, max: 15 },
            { key: 'next', points: cNext, max: 10 },
            { key: 'specific', points: cSpecific, max: 10 },
            { key: 'own', points: cOwn, max: 5 },
        ],
    };
};

export const DEFAULT_BAR = 50;

// What each check means, and what to do when it is short.
export const CHECK_INFO = {
    title: { label: 'A clear title', tip: 'Use 3 or more words that say what it is, not just a name.' },
    pitch: { label: 'A one-line pitch', tip: 'One sentence a friend would get: what it does and for whom.' },
    depth: { label: 'Enough detail', tip: 'Aim for 60 words or more in the description.' },
    problem: { label: 'The problem and who it helps', tip: 'Say what is wrong today and who feels it.' },
    how: { label: 'How it would work', tip: 'Describe how it works, in two or more sentences.' },
    next: { label: 'A first step or an ask', tip: 'Name a first step, a pilot, or the help you need.' },
    specific: { label: 'Specifics', tip: 'Add a topic, a number, a place or a picture.' },
    own: { label: 'Your own words', tip: 'Avoid repeating the same words over and over.' },
};

export const SIGNAL_LABELS = {
    links: 'Lots of links',
    promo: 'Reads like an ad',
    contact: 'Asks people to contact you off the site',
    shouting: 'Mostly capital letters',
    repeats: 'Repeated words or letters',
    gibberish: 'Hard-to-read text',
    duplicate: 'The same as an idea you posted recently',
    copied: 'The same text as someone else\u2019s idea',
    burst: 'Several ideas in a short time',
    new_link: 'A link from a brand-new account',
};

// The whole check the post form shows. Lane: idea (passes), mini (under the
// bar), review (spam signs: posted, then a quick moderator check).
export const checkIdea = (input, { bar = DEFAULT_BAR, trusted = false } = {}) => {
    const r = scoreIdeaText(input);
    const signals = spamSignals(`${input?.title || ''} ${input?.pitch || ''} ${input?.body || ''}`);
    const lane = signals.length && !trusted ? 'review' : r.score >= bar ? 'idea' : 'mini';
    return { ...r, bar, signals, lane };
};

// The form's fields, in the shape the database scores them.
export const ideaInputFromForm = (form = {}, categories = []) => ({
    title: form.title || '',
    pitch: form.subtitle || '',
    body: form.body || '',
    tags: (Array.isArray(form.tags) ? form.tags.length : 0) + (Array.isArray(categories) ? categories.length : 0),
    media: !!(form.titleImage || form.thumbnail || form.imagePreview),
    place: !!(form.isLocal && form.locationCity),
    asks: (Array.isArray(form.peopleNeeded) ? form.peopleNeeded.length : 0) + (Array.isArray(form.resourcesNeeded) ? form.resourcesNeeded.length : 0),
});

// A mini idea from a full idea draft: the pitch, or the start of the text.
export const miniFromDraft = ({ title = '', pitch = '', body = '' } = {}) => {
    const base = [title, pitch || body].map((s) => String(s || '').trim()).filter(Boolean).join(': ');
    return base.length > 280 ? `${base.slice(0, 277).trimEnd()}...` : base;
};
