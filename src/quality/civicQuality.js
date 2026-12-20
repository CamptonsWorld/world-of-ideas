// Quality checks for polls, mini ideas and policy drafts, in the browser.
// Mirrors woi_poll_quality(), woi_mini_quality() and woi_policy_quality() in
// supabase/migrations/20270104950000_civic_ranking.sql so the forms can show
// the score while people type. Low scores never block a post: they rank lower,
// and polls and mini ideas under the floor show in New but not in Trending or
// Hot. `npm run test:civic-ranking` keeps the browser and the database in step.
// No imports beyond ideaQuality.js, no browser APIs: Node runs this in tests.
import { wordCount, uniqueWordRatio, isShouting, spamSignals } from './ideaQuality.js';

// The defaults of the matching rows in feed_ranking_weights.
export const POLL_FLOOR = 40;
export const MINI_FLOOR = 35;

const LEADING_RE = /(obviously|everyone knows|everybody knows|don.?t you (agree|think)|wouldn.?t you agree|isn.?t it (true|obvious)|only an idiot|any idiot|of course|stupid|idiots?|morons?|clearly the best|clearly the worst)/;
const NEUTRAL_OPTION_RE = /^(other|none|none of (these|the above)|not sure|unsure|don.?t know|no opinion|neither|undecided|something else)/;

export const YES_NO_OPTIONS = ['Yes', 'No', 'Not sure'];
export const SCALE_OPTIONS = ['Strongly disagree', 'Disagree', 'Not sure', 'Agree', 'Strongly agree'];

export const isLeading = (text) => LEADING_RE.test(String(text || '').toLowerCase());

// { score, checks: [{ key, points, max }] }
export const scorePoll = ({ question = '', details = '', kind = 'choice', options = [], topic = 'general' } = {}) => {
    const q = String(question || '').trim();
    const d = String(details || '').trim();
    const wq = wordCount(q);
    const wd = wordCount(d);
    const opts = kind === 'yes_no' ? YES_NO_OPTIONS : kind === 'scale' ? SCALE_OPTIONS : (options || []);
    // Choices with at least two characters: "A" and "B" say nothing.
    const n = opts.filter((o) => [...String(o || '').trim()].length >= 2).length;
    const cQuestion = wq >= 5 && wq <= 30 && (kind === 'scale' || /[?？؟]\s*$/.test(q)) ? 25
        : wq >= 5 && wq <= 30 ? 15 : wq >= 3 ? 8 : 0;
    const cContext = wd >= 20 ? 25 : wd >= 8 ? 12 : 0;
    const cChoices = kind === 'yes_no' || kind === 'scale' ? 20
        : (n >= 3 ? 12 : n === 2 ? 8 : 0) + (opts.some((o) => NEUTRAL_OPTION_RE.test(String(o || '').trim().toLowerCase())) ? 8 : 0);
    const cTopic = (topic || 'general') !== 'general' ? 10 : 0;
    const cFair = isLeading(`${q} ${d}`) ? 0 : 10;
    const cClean = isShouting(`${q} ${d}`, 15) || spamSignals(`${q} ${d} ${opts.join(' ')}`).length > 0 ? 0 : 10;
    const checks = [
        { key: 'question', points: cQuestion, max: 25 },
        { key: 'context', points: cContext, max: 25 },
        { key: 'choices', points: cChoices, max: 20 },
        { key: 'topic', points: cTopic, max: 10 },
        { key: 'fair', points: cFair, max: 10 },
        { key: 'clean', points: cClean, max: 10 },
    ];
    return { score: checks.reduce((s, c) => s + c.points, 0), checks };
};

export const POLL_CHECK_INFO = {
    question: { label: 'A clear question', tip: 'Ask it in 5 to 30 words and end with a question mark.' },
    context: { label: 'Some context', tip: 'Say why it matters in two or three sentences (about 20 words).' },
    choices: { label: 'Fair choices', tip: 'Give three or more choices, and one like "Not sure" or "Other".' },
    topic: { label: 'A topic', tip: 'Pick a topic so the right people find it.' },
    fair: { label: 'Asked neutrally', tip: 'Leave out words that push one answer, like "obviously" or "don\u2019t you agree".' },
    clean: { label: 'No shouting or spam', tip: 'Skip all caps, links and ads.' },
};

export const scoreMini = ({ body = '', topic = 'general' } = {}) => {
    const v = String(body || '').trim();
    const w = wordCount(v);
    const cLength = w >= 8 && w <= 60 ? 35 : w >= 5 && w <= 7 ? 20 : w >= 3 ? 8 : 0;
    const cPurpose = /(^|[^a-z])(for|so|to|because|help|helps|lets|would|could|instead|without|using|with)([^a-z]|$)/.test(v.toLowerCase()) ? 25 : 0;
    const cTopic = (topic || 'general') !== 'general' ? 15 : 0;
    const cWords = w >= 3 && uniqueWordRatio(v) >= 0.6 ? 10 : 0;
    const cClean = !isShouting(v, 15) && spamSignals(v).length === 0 ? 15 : 0;
    const checks = [
        { key: 'length', points: cLength, max: 35 },
        { key: 'purpose', points: cPurpose, max: 25 },
        { key: 'topic', points: cTopic, max: 15 },
        { key: 'words', points: cWords, max: 10 },
        { key: 'clean', points: cClean, max: 15 },
    ];
    return { score: checks.reduce((s, c) => s + c.points, 0), checks };
};

export const MINI_CHECK_INFO = {
    length: { label: 'Enough to picture it', tip: 'Use 8 or more words.' },
    purpose: { label: 'Who or what it\u2019s for', tip: 'Say who it helps or why, like "for renters" or "so kids can\u2026".' },
    topic: { label: 'A topic', tip: 'Pick a topic.' },
    words: { label: 'Your own words', tip: 'Avoid repeating the same words.' },
    clean: { label: 'No shouting or spam', tip: 'Skip all caps, links and ads.' },
};

const SECTION_RE = /(^|\n)\s*(#{1,4}\s|section\s+[0-9]|sec\.\s*[0-9]|[0-9]{1,2}[.)]\s)/gi;
const POLICY_PROBLEM_RE = /(^|[^a-z])(problem|issue|because|today|currently|right now|lack|shortage|cannot|can.?t|too expensive|unsafe|families|residents|students|workers|communit)/;
const POLICY_HOW_RE = /(cost|fund|budget|pay for|paid for|enforce|penalt|fine[sd]? |report|deadline|takes effect|effective date|within [0-9]+|by 20[0-9]{2})/;

export const scorePolicy = ({ title = '', summary = '', body = '', scope = 'local', place = '' } = {}) => {
    void title;
    const s = String(summary || '');
    const b = String(body || '');
    const text = `${s} ${b}`.toLowerCase();
    const ws = wordCount(s);
    const wb = wordCount(b);
    const sections = (b.match(SECTION_RE) || []).length;
    const checks = [
        { key: 'summary', points: ws >= 25 ? 20 : ws >= 10 ? 10 : 0, max: 20 },
        { key: 'depth', points: wb >= 300 ? 25 : wb >= 120 ? 15 : wb >= 40 ? 6 : 0, max: 25 },
        { key: 'sections', points: sections >= 3 ? 15 : sections >= 1 ? 7 : 0, max: 15 },
        { key: 'place', points: ['global', 'organization'].includes(scope) || String(place || '').trim() ? 10 : 0, max: 10 },
        { key: 'problem', points: POLICY_PROBLEM_RE.test(text) ? 10 : 0, max: 10 },
        { key: 'how', points: POLICY_HOW_RE.test(text) ? 10 : 0, max: 10 },
        { key: 'own', points: wb >= 40 && uniqueWordRatio(b) >= 0.35 && !isShouting(b, 30) ? 10 : 0, max: 10 },
    ];
    return { score: checks.reduce((t, c) => t + c.points, 0), checks };
};

// The tips for the checks that are short of their points.
export const tipsFor = (checks = [], info = POLL_CHECK_INFO) =>
    checks.filter((c) => c.points < c.max && info[c.key]).map((c) => ({ key: c.key, ...info[c.key] }));
