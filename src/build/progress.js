// How a build space is going, for the idea and club pages. A tribe made from an idea
// here shares a few counts with TribeCode's relay (TribeCode docs/TRIBE-ORIGIN.md):
// people, AI helpers, tasks done and open, and when it was last active. Never a
// name, a message or a file, and its host can turn it off. The relay answers at
// https://<name>.tribecode.org/_relay/progress without waking the tribe.
//
// Plain functions with no imports, so supabase/tests/tribecode.test.mjs can check them.

const NAME = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const WAIT_MS = 6000;
const KEEP_MS = 60_000;

export const progressUrl = (name) => (NAME.test(String(name || '')) ? `https://${name}.tribecode.org/_relay/progress` : null);

const count = (v) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 0 ? Math.min(n, 1e6) : 0;
};
const time = (v) => {
    const ms = Date.parse(String(v || ''));
    return Number.isFinite(ms) ? ms : null;
};

// Only what we show, as numbers. Anything else the answer holds is dropped.
export const cleanProgress = (j) => {
    if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
    return { people: count(j.people), agents: count(j.agents), done: count(j.done), open: count(j.open), active: time(j.active), started: time(j.started) };
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const ago = (ms, now = Date.now()) => {
    if (ms == null) return '';
    const s = Math.max(0, Math.round((now - ms) / 1000));
    if (s < 90) return 'just now';
    const m = Math.round(s / 60); if (m < 60) return `${m} minutes ago`;
    const h = Math.round(m / 60); if (h < 36) return plural(h, 'hour ago', 'hours ago');
    const d = Math.round(h / 24); if (d < 60) return plural(d, 'day ago', 'days ago');
    const mo = Math.round(d / 30); return plural(mo, 'month ago', 'months ago');
};

// "3 people · 2 AI helpers · 5 of 12 tasks done · active 2 hours ago"
export const progressParts = (p, now = Date.now()) => {
    if (!p) return [];
    const out = [plural(p.people, 'person', 'people')];
    if (p.agents) out.push(plural(p.agents, 'AI helper', 'AI helpers'));
    const total = p.done + p.open;
    out.push(total ? `${p.done} of ${plural(total, 'task', 'tasks')} done` : 'no tasks yet');
    if (p.active != null) out.push(`active ${ago(p.active, now)}`);
    return out;
};
export const progressLine = (p, now = Date.now()) => progressParts(p, now).join(' · ');

// Reads it, at most once a minute per tribe on this page. null when the tribe shares
// none, the relay can't be reached, or it takes too long.
const cache = new Map();
export const fetchProgress = async (name, { fetchImpl = globalThis.fetch, now = Date.now() } = {}) => {
    const url = progressUrl(name);
    if (!url || typeof fetchImpl !== 'function') return null;
    const hit = cache.get(name);
    if (hit && now - hit.at < KEEP_MS) return hit.p;
    let p = null;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), WAIT_MS) : null;
    try {
        const r = await fetchImpl(url, { credentials: 'omit', referrerPolicy: 'no-referrer', ...(ctrl ? { signal: ctrl.signal } : {}) });
        if (r && r.ok) p = cleanProgress(await r.json());
    } catch { p = null; } finally { if (timer) clearTimeout(timer); }
    cache.set(name, { at: now, p });
    return p;
};
export const forgetProgress = () => cache.clear();
