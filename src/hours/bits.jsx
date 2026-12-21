// Small shared pieces for the pages that need no account.
import React from 'react';
import { keepLang } from './words';

export const LangButton = ({ lang, setLang, t }) => (
    <button type="button" className="ds-link hc-lang" lang={lang === 'en' ? 'es' : 'en'}
        onClick={() => { const next = lang === 'en' ? 'es' : 'en'; keepLang(next); setLang(next); }}>{t('other')}</button>
);

export const Say = ({ text, tone = 'warn' }) => (text ? <p className="hc-msg" data-tone={tone} role={tone === 'warn' ? 'alert' : 'status'}>{text}</p> : null);

export const Field = ({ label, hint, children }) => (
    <label className="hc-field"><span className="hc-label">{label}</span>{children}{hint && <span className="hc-soft">{hint}</span>}</label>
);

export const CodeInput = (props) => (
    <input className="ds-input hc-code" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck="false" maxLength={16} {...props} />
);
