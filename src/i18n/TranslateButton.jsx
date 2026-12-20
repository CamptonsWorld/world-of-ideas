// "Translate" under a post, comment or message. The original always stays on
// screen; the translation appears underneath, labelled, with a way to hide it.
//
//   <TranslateButton text={post.body} />
//   <TranslateButton text={comment.text} render={(t) => <Markdown text={t} />} />
//
// It only shows when the text looks like it's in another language than the
// reader's (see detect.js). Where the browser can translate on the device,
// that's used; otherwise the button opens Google Translate in a new tab.
import React, { useEffect, useState } from 'react';
import { Languages, ExternalLink } from 'lucide-react';
import { useI18n, languageName, readingLanguage } from './index.jsx';
import { guessLanguage } from './detect.js';
import { canTranslateOnDevice, detectLanguage, googleTranslateUrl, translateOnDevice } from './translate.js';
import './translate.css';

const plain = (text) => <div className="woi-tr-text">{text}</div>;
const NON_LATIN = new Set(['ar', 'hi', 'zh', 'ja', 'ko', 'ru', 'uk', 'el', 'he', 'th', 'bn', 'ta', 'fa', 'ur']);
const isLatin = (text) => !/[^\p{Script=Latin}\P{L}]/u.test(text);

export default function TranslateButton({ text, render = plain, className }) {
    const { lang, t } = useI18n();
    const target = readingLanguage(lang);
    const source = String(text || '');
    // A quick guess right away; the browser's detector (if any) may refine it.
    const [from, setFrom] = useState(() => guessLanguage(source));
    const [state, setState] = useState('idle'); // idle | working | done | failed
    const [result, setResult] = useState('');
    const [progress, setProgress] = useState(null);

    useEffect(() => {
        let active = true;
        setFrom(guessLanguage(source));
        setState('idle');
        setResult('');
        if (source.trim().length > 1) detectLanguage(source).then((code) => { if (active && code) setFrom(code); });
        return () => { active = false; };
    }, [source]);

    if (source.trim().length < 2) return null;
    // Already in the reader's language: nothing to offer.
    if (from === target) return null;
    // Can't tell the language (short text): offer it only when the writing
    // system itself differs, e.g. English letters shown to a Hindi reader.
    if (!from && isLatin(source) === !NON_LATIN.has(target)) return null;

    const fromName = from ? languageName(from) : null;
    const google = googleTranslateUrl(source, target);
    const onDevice = canTranslateOnDevice() && from;

    const run = async () => {
        setState('working');
        setProgress(null);
        try {
            const out = await translateOnDevice(source, from, target, (p) => setProgress(p));
            setResult(out);
            setState('done');
        } catch {
            setState('failed');
        }
    };

    const label = t('tr.translateTo', { language: languageName(target) });
    return (
        <div className={`woi-tr${className ? ` ${className}` : ''}`}>
            {state === 'idle' && (onDevice ? (
                <button type="button" className="woi-tr-btn" onClick={run} title={label} aria-label={label}>
                    <Languages size={14} aria-hidden="true" /> {t('tr.translate')}
                </button>
            ) : (
                <a className="woi-tr-btn" href={google} target="_blank" rel="noopener noreferrer" title={t('tr.googleHint')}
                    aria-label={`${label}. ${t('tr.googleHint')}`}>
                    <Languages size={14} aria-hidden="true" /> {t('tr.translate')} <ExternalLink size={12} aria-hidden="true" />
                </a>
            ))}
            {state === 'working' && (
                <span className="woi-tr-status" role="status">
                    {t('tr.translating')}{progress != null && progress < 1 ? ` ${Math.round(progress * 100)}%` : ''}
                </span>
            )}
            {state === 'failed' && (
                <span className="woi-tr-status" role="status">
                    {t('tr.unavailable')}{' '}
                    <a className="woi-tr-btn" href={google} target="_blank" rel="noopener noreferrer" aria-label={`${t('tr.google')}. ${t('tr.googleHint')}`}>
                        {t('tr.google')} <ExternalLink size={12} aria-hidden="true" />
                    </a>
                </span>
            )}
            {state === 'done' && (
                <section className="woi-tr-box" lang={target} aria-label={t('tr.label')}>
                    <div className="woi-tr-head">
                        <span><Languages size={13} aria-hidden="true" /> {fromName ? t('tr.from', { language: fromName }) : t('tr.label')} · {t('tr.onDevice')}</span>
                        <button type="button" className="woi-tr-btn" onClick={() => setState('idle')}>{t('tr.hide')}</button>
                    </div>
                    <div dir="auto">{render(result)}</div>
                </section>
            )}
        </div>
    );
}
