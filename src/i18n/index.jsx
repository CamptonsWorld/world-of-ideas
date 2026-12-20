// Interface language for the whole app.
//
//   const t = useT();
//   t('nav.home')                          -> "Inicio"
//   t('shell.notificationsUnread', { count: 3 })
//   t('nav.commons', null, 'Commons')      -> the English fallback for a key
//                                             that has no translation yet
//
// English ships with the app; other languages load when someone picks them,
// so they cost nothing for everyone else. A missing key falls back to
// English, never to a blank. The choice is kept on the device (woi_lang);
// before anyone chooses, the browser's own language list decides.
// Posts are never auto-translated: see TranslateButton for that.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './messages/en.js';
import { DEFAULT_LANGUAGE, LANGUAGES, languageByCode, matchLanguage } from './languages.js';

const KEY = 'woi_lang';
const loaders = import.meta.glob(['./messages/*.js', '!./messages/en.js']);
const loaded = { en };

function initialLanguage() {
    if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
    try {
        const fromUrl = new URLSearchParams(window.location.search).get('lang');
        if (languageByCode(fromUrl)) { localStorage.setItem(KEY, fromUrl); return fromUrl; }
        const saved = localStorage.getItem(KEY);
        if (languageByCode(saved)) return saved;
    } catch { /* private mode */ }
    return matchLanguage(typeof navigator !== 'undefined' ? (navigator.languages || [navigator.language]) : []);
}

let current = initialLanguage();
// For plain functions (dates, numbers) that are not React components.
export const getLocale = () => current;

function applyToDocument(code) {
    if (typeof document === 'undefined') return;
    const el = document.documentElement;
    el.lang = code;
    el.dir = languageByCode(code)?.dir || 'ltr';
}
applyToDocument(current);
// Start fetching a saved language straight away, alongside the app's own code.
const initial = current;
const early = current !== 'en' && loaders[`./messages/${current}.js`]
    ? loaders[`./messages/${current}.js`]().then((mod) => { loaded[current] = mod.default; return mod.default; }).catch(() => en)
    : null;

export function format(text, vars) {
    if (!vars) return text;
    return String(text).replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m));
}

function makeT(dict) {
    return (key, vars, fallback) => format(dict?.[key] ?? en[key] ?? fallback ?? key, vars);
}

// A language's name, written in another language ("español", "Spanish", "西班牙语").
export function languageName(code, inLanguage = current) {
    try {
        const name = new Intl.DisplayNames([inLanguage], { type: 'language' }).of(code);
        if (name && name !== code) return name;
    } catch { /* older browsers */ }
    return languageByCode(code)?.name || code;
}

const I18nContext = createContext({
    lang: DEFAULT_LANGUAGE, dir: 'ltr', setLanguage: () => {}, t: makeT(en), languages: LANGUAGES,
});

export function I18nProvider({ children }) {
    const [lang, setLang] = useState(current);
    const [dict, setDict] = useState(() => loaded[current] || en);

    useEffect(() => {
        current = lang;
        applyToDocument(lang);
        if (loaded[lang]) { setDict(loaded[lang]); return undefined; }
        let active = true;
        const load = loaders[`./messages/${lang}.js`];
        if (!load) { setDict(en); return undefined; }
        const pending = early && lang === initial ? early : load().then((mod) => { loaded[lang] = mod.default; return mod.default; });
        pending.then((messages) => { if (active) setDict(messages); }).catch(() => { if (active) setDict(en); });
        return () => { active = false; };
    }, [lang]);

    const setLanguage = useCallback((code) => {
        if (!languageByCode(code)) return;
        try { localStorage.setItem(KEY, code); } catch { /* private mode */ }
        setLang(code);
    }, []);

    const value = useMemo(() => ({
        lang, dir: languageByCode(lang)?.dir || 'ltr', setLanguage, t: makeT(dict), languages: LANGUAGES,
    }), [lang, dict, setLanguage]);

    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
export const useT = () => useContext(I18nContext).t;

// The language posts should be translated into: the interface language, or,
// for someone who never picked one and whose browser speaks a language the
// menus don't have yet (Japanese, say), the browser's language.
export function readingLanguage(lang = current) {
    try { if (localStorage.getItem(KEY)) return lang; } catch { /* private mode */ }
    const browser = typeof navigator !== 'undefined' ? String(navigator.language || '').toLowerCase().split(/[-_]/)[0] : '';
    if (browser && /^[a-z]{2,3}$/.test(browser) && !languageByCode(browser)) return browser;
    return lang;
}
