// Feedback, bug reports and suggestions: the member side. The rules live in
// the database (supabase/migrations/20270105700000_feedback.sql); staff tools
// are in the admin repo (console/FeedbackInbox.jsx).
// Public code: never import from src/admin/ here.
import { supabase } from '../supabaseClient';
import { getDebugSnapshot } from '../debug/runtimeDebug';

export const SHOT_BUCKET = 'feedback-shots';
const UPDATE = '20270105700000_feedback.sql';

const clean = (error) => {
    const msg = String(error?.message || 'Something went wrong. Please try again.');
    if (/could not find the function|does not exist|schema cache/i.test(msg)) return `Feedback isn't switched on yet (database update ${UPDATE}).`;
    return msg.replace(/^forbidden:\s*/i, '').replace(/^./, (c) => c.toUpperCase());
};
const rpc = async (fn, args = {}) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};

export const KINDS = [
    { id: 'bug', label: 'Something is broken', short: 'Bug', hint: 'A button, page or step that does not work', emoji: '🐞' },
    { id: 'idea', label: 'An idea or suggestion', short: 'Idea', hint: 'Something to add, change or make easier', emoji: '💡' },
    { id: 'question', label: 'A question', short: 'Question', hint: 'How something works, or where to find it', emoji: '❓' },
    { id: 'praise', label: 'Something I like', short: 'Praise', hint: 'Tell the team what is working', emoji: '💚' },
];
export const KIND_BY_ID = Object.fromEntries([...KINDS, { id: 'other', short: 'Other', emoji: '✉️' }].map((k) => [k.id, k]));

export const STATUS_TONE = {
    new: 'inbox', triaged: 'inbox', planned: 'ranks', in_progress: 'needs', done: 'volunteer', wont_do: 'night', duplicate: 'night', fluff: 'night',
};

// Page and device details sent with a report (the sender can turn this off).
// Never personal: no email, no messages, no cookies, no form text.
export function collectContext(page) {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const ua = String(nav.userAgent || '');
    const BROWSERS = [['Edge', /Edg\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Safari', /Version\/(\d+)[\d.]* .*Safari/]];
    const hit = BROWSERS.map(([name, re]) => [name, re.exec(ua)]).find(([, m]) => m);
    const browser = hit ? `${hit[0]} ${hit[1][1]}` : 'Other';
    const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS'
        : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Other';
    const errors = getDebugSnapshot().events
        .filter((e) => e.level === 'error')
        .slice(-5)
        .map((e) => `${e.scope}: ${e.data?.error?.message || e.data?.message || e.message}`.slice(0, 300));
    const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true);
    return {
        page: page || '',
        path: typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}`.slice(0, 200) : '',
        browser,
        os,
        device: typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'mouse',
        viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
        lang: nav.language || '',
        theme: typeof document !== 'undefined' ? (document.body?.classList.contains('dark-mode') ? 'dark' : 'light') : '',
        layout: typeof document !== 'undefined' ? document.body?.dataset?.variant || '' : '',
        version: String(import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA || '').slice(0, 12),
        online: nav.onLine !== false,
        app: !!standalone,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        errors,
    };
}

// Screenshots: PNG, JPEG or WebP up to 5 MB, into the sender's own folder.
export async function uploadShot(userId, file) {
    if (!file) return { success: true, data: null };
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return { success: false, reason: 'Screenshots can be PNG, JPEG or WebP.' };
    if (file.size > 5 * 1024 * 1024) return { success: false, reason: 'That picture is over 5 MB. Try a smaller one.' };
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const key = `${userId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from(SHOT_BUCKET).upload(key, file, { contentType: file.type, upsert: false });
    if (error) return { success: false, reason: 'The screenshot did not upload. You can send without it.' };
    return { success: true, data: key };
}

export const sendFeedback = ({ kind, title, body, expected = '', steps = '', page = '', context = {}, screenshot = null, contact = '' }) =>
    rpc('feedback_send', {
        p_kind: kind, p_title: title, p_body: body, p_expected: expected, p_steps: steps, p_page: page,
        p_context: context, p_screenshot: screenshot, p_contact: contact,
    });
export const myFeedback = () => rpc('feedback_mine', { p_limit: 50 });
export const knownIssues = () => rpc('feedback_public');
export const meToo = (id, on = true) => rpc('feedback_me_too', { p_id: id, p_on: on });

// Open the feedback sheet from anywhere: openFeedback(), openFeedback('bug'),
// openFeedback('mine'), or openFeedback('bug', { note }) to start with words.
export const openFeedback = (what = '', prefill = null) => {
    if (prefill) { try { sessionStorage.setItem('woi_feedback_prefill', JSON.stringify(prefill)); } catch { /* private mode */ } }
    window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: what ? `feedback:${what}` : 'feedback' }));
};
export const takePrefill = () => {
    try {
        const raw = sessionStorage.getItem('woi_feedback_prefill');
        sessionStorage.removeItem('woi_feedback_prefill');
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
};

// Words shared by two texts, for "is it one of these?" while typing.
const words = (s) => new Set(String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4));
export function lookalikes(text, list, max = 3) {
    const mine = words(text);
    if (mine.size < 2) return [];
    return list
        .map((it) => {
            const theirs = words(it.title);
            let shared = 0;
            for (const w of mine) if (theirs.has(w)) shared += 1;
            return { it, score: shared / Math.max(Math.min(mine.size, theirs.size), 1), shared };
        })
        .filter((x) => x.shared >= 2 && x.score >= 0.4)
        .sort((a, b) => b.score - a.score)
        .slice(0, max)
        .map((x) => x.it);
}
