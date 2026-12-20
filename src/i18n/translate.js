// Translating posts, without sending them anywhere we pay for.
//
// 1. On-device: desktop Chrome (138+) has a built-in translator
//    (the Translator and LanguageDetector APIs). The text never leaves the
//    device and there is no cost. The first use of a language pair may
//    download a small model.
// 2. Otherwise: a "Translate with Google" link that opens the text in Google
//    Translate in a new tab. Nothing is sent until the person clicks, and
//    the link says it opens Google.
import { guessLanguage } from './detect.js';
import { languageByCode } from './languages.js';

const hasTranslator = () => typeof self !== 'undefined' && 'Translator' in self;
const hasDetector = () => typeof self !== 'undefined' && 'LanguageDetector' in self;
export const canTranslateOnDevice = hasTranslator;

const base = (tag) => String(tag || '').toLowerCase().split(/[-_]/)[0];

// The browser's detector when it is ready to use without a download,
// otherwise our own guess. Resolves to a language code or null.
let detectorPromise = null;
async function browserDetector() {
    if (!hasDetector()) return null;
    if (!detectorPromise) {
        detectorPromise = (async () => {
            const state = await self.LanguageDetector.availability();
            if (state !== 'available') return null;
            return self.LanguageDetector.create();
        })().catch(() => null);
    }
    return detectorPromise;
}

const detected = new Map();
export async function detectLanguage(text) {
    const key = String(text || '').slice(0, 500);
    if (detected.has(key)) return detected.get(key);
    let code = guessLanguage(text);
    try {
        const detector = await browserDetector();
        if (detector) {
            const [top] = await detector.detect(key);
            if (top && top.confidence >= 0.6 && top.detectedLanguage !== 'und') code = base(top.detectedLanguage);
        }
    } catch { /* keep our own guess */ }
    detected.set(key, code);
    return code;
}

// Translate Markdown line by line so headings, lists, quotes, photos and code
// keep their shape; only the words are sent to the translator.
const LINE = /^(\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)*)(.*)$/;
export async function translateMarkdown(text, translateLine) {
    const lines = String(text || '').split('\n');
    const out = [];
    let inCode = false;
    for (const line of lines) {
        if (/^\s*(```|~~~)/.test(line)) { inCode = !inCode; out.push(line); continue; }
        if (inCode || !/\p{L}/u.test(line) || /^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(line)) { out.push(line); continue; }
        const [, prefix, body] = line.match(LINE);
        out.push(prefix + await translateLine(body));
    }
    return out.join('\n');
}

const translators = new Map();
export async function translateOnDevice(text, from, to, onProgress) {
    if (!hasTranslator()) throw new Error('unsupported');
    const pair = { sourceLanguage: from, targetLanguage: to };
    const key = `${from}>${to}`;
    if (!translators.has(key)) {
        translators.set(key, (async () => {
            const state = await self.Translator.availability(pair);
            if (state === 'unavailable') throw new Error('unavailable');
            return self.Translator.create({
                ...pair,
                monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded)); },
            });
        })());
    }
    let translator;
    try {
        translator = await translators.get(key);
    } catch (err) {
        translators.delete(key);
        throw err;
    }
    return translateMarkdown(text, (line) => translator.translate(line));
}

export function googleTranslateUrl(text, to) {
    const target = languageByCode(to)?.google || to;
    const params = new URLSearchParams({ sl: 'auto', tl: target, text: String(text || '').slice(0, 4000), op: 'translate' });
    return `https://translate.google.com/?${params.toString()}`;
}
