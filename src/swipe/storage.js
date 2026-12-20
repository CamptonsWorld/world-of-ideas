// What the swipe feed remembers, kept only in this browser (localStorage):
// the learned taste, which cards were seen and when, and the Tune settings.
// Nothing here is sent anywhere. "Reset what the feed learned" clears it.
import { decayTaste, emptyTaste, pruneSeen } from './blend';

const key = (name, userId) => `woi_swipe_${name}_v1:${userId || 'guest'}`;
const read = (k, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? fallback; } catch { return fallback; }
};
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode or full */ } };

export const DEFAULT_PREFS = Object.freeze({ breakMinutes: 20, off: [], bias: {} });

export const loadTaste = (userId) => decayTaste(read(key('taste', userId), emptyTaste()));
export const saveTaste = (userId, taste) => write(key('taste', userId), taste);

export const loadSeen = (userId) => pruneSeen(read(key('seen', userId), {}));
export const saveSeen = (userId, seen) => write(key('seen', userId), pruneSeen(seen));

export const loadPrefs = (userId) => {
    const p = read(key('prefs', userId), {});
    return {
        breakMinutes: [0, 10, 20, 40].includes(Number(p?.breakMinutes)) ? Number(p.breakMinutes) : DEFAULT_PREFS.breakMinutes,
        off: Array.isArray(p?.off) ? p.off.filter((k) => k !== 'idea') : [],
        bias: p?.bias && typeof p.bias === 'object' ? p.bias : {},
    };
};
export const savePrefs = (userId, prefs) => write(key('prefs', userId), prefs);

/** Forget the learned taste and the seen list (Tune settings stay). */
export const resetLearning = (userId) => {
    try {
        localStorage.removeItem(key('taste', userId));
        localStorage.removeItem(key('seen', userId));
    } catch { /* */ }
};

// "Swipe up" hint shows until the first swipe.
const HINT_KEY = 'woi_swipe_hint_done';
export const hintDone = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return true; } };
export const markHintDone = () => { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* */ } };
