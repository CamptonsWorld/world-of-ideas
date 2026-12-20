// Accessibility choices people make for themselves: text size, less motion,
// stronger contrast. Kept on the device (woi_a11y) and applied as attributes
// on <html>, so every screen (new layout and old) can follow them in CSS:
//   html[data-text-size='large' | 'larger']
//   html[data-motion='reduce']
//   html[data-contrast='more']
import { useCallback, useEffect, useState } from 'react';

const KEY = 'woi_a11y';
export const TEXT_SIZES = ['default', 'large', 'larger'];
export const A11Y_DEFAULTS = { text: 'default', motion: false, contrast: false };
const EVENT = 'woi-a11y-change';

export function loadA11y() {
    try {
        const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
        return {
            text: TEXT_SIZES.includes(raw.text) ? raw.text : 'default',
            motion: raw.motion === true,
            contrast: raw.contrast === true,
        };
    } catch {
        return { ...A11Y_DEFAULTS };
    }
}

export function applyA11y(s) {
    if (typeof document === 'undefined') return;
    const el = document.documentElement;
    if (s.text && s.text !== 'default') el.dataset.textSize = s.text; else delete el.dataset.textSize;
    if (s.motion) el.dataset.motion = 'reduce'; else delete el.dataset.motion;
    if (s.contrast) el.dataset.contrast = 'more'; else delete el.dataset.contrast;
}

export function saveA11y(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
    applyA11y(s);
    window.dispatchEvent(new CustomEvent(EVENT, { detail: s }));
}

// Applied as soon as the app's code loads, before the first paint of the app.
if (typeof window !== 'undefined') applyA11y(loadA11y());

// True when the person asked for less motion, here or in their device settings.
export function prefersLessMotion() {
    if (typeof window === 'undefined') return false;
    if (document.documentElement.dataset.motion === 'reduce') return true;
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function systemPrefersLessMotion() {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

// For components: the current settings and a setter that saves them.
export function useA11ySettings() {
    const [settings, setSettings] = useState(loadA11y);
    useEffect(() => {
        const onChange = (e) => setSettings(e.detail);
        window.addEventListener(EVENT, onChange);
        return () => window.removeEventListener(EVENT, onChange);
    }, []);
    const update = useCallback((patch) => {
        const next = { ...loadA11y(), ...patch };
        saveA11y(next);
    }, []);
    return [settings, update];
}

// Re-renders when "Reduce motion" changes (here or on the device).
export function useLessMotion() {
    const [less, setLess] = useState(prefersLessMotion);
    useEffect(() => {
        const sync = () => setLess(prefersLessMotion());
        window.addEventListener(EVENT, sync);
        const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        mq?.addEventListener?.('change', sync);
        return () => { window.removeEventListener(EVENT, sync); mq?.removeEventListener?.('change', sync); };
    }, []);
    return less;
}
