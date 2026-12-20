// Interface languages. Each one has a file in ./messages with the same code.
// To add a language: copy messages/en.js, translate the values (keep every
// {placeholder}), add a row here, and run `npm run test:i18n`.
//
// `google` is the code Google Translate uses for the "Translate with Google"
// fallback link, when it differs from ours.
export const LANGUAGES = [
    { code: 'en', name: 'English', native: 'English' },
    { code: 'es', name: 'Spanish', native: 'Español' },
    { code: 'fr', name: 'French', native: 'Français' },
    { code: 'pt', name: 'Portuguese', native: 'Português' },
    { code: 'de', name: 'German', native: 'Deutsch' },
    { code: 'ar', name: 'Arabic', native: 'العربية', dir: 'rtl' },
    { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
    { code: 'zh', name: 'Chinese (Simplified)', native: '中文（简体）', google: 'zh-CN' },
    { code: 'sw', name: 'Swahili', native: 'Kiswahili' },
    { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia' },
];

export const DEFAULT_LANGUAGE = 'en';

export const languageByCode = (code) => LANGUAGES.find((l) => l.code === code) || null;

// Best interface language for a list of browser language tags
// (navigator.languages), e.g. ['pt-BR', 'en-US'] -> 'pt'.
export function matchLanguage(tags) {
    for (const tag of tags || []) {
        const base = String(tag || '').toLowerCase().split(/[-_]/)[0];
        if (languageByCode(base)) return base;
    }
    return DEFAULT_LANGUAGE;
}
