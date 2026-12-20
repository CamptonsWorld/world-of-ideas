// Language and accessibility: interface language, text size, less motion and
// stronger contrast. Opens from the globe button in the top bar and from the
// sidebar. Everything is saved on this device straight away.
import React from 'react';
import { Sheet } from '../redesign/ui';
import { useI18n } from '../i18n/index.jsx';
import { TEXT_SIZES, systemPrefersLessMotion, useA11ySettings } from './settings';

const SAMPLE_SIZE = { default: 16, large: 19, larger: 22 };

export default function SettingsSheet({ onClose }) {
    const { lang, setLanguage, languages, t } = useI18n();
    const [a11y, update] = useA11ySettings();
    const systemMotion = systemPrefersLessMotion();

    return (
        <Sheet title={t('settings.title')} onClose={onClose}>
            <div className="woi-settings">
                <fieldset>
                    <legend>{t('settings.language')}</legend>
                    <p className="woi-hint">{t('settings.languageHint')}</p>
                    <div className="woi-langs">
                        {languages.map((l) => (
                            <label key={l.code} className="woi-choice" lang={l.code} dir={l.dir || 'ltr'}>
                                <input type="radio" name="woi-lang" value={l.code} checked={lang === l.code} onChange={() => setLanguage(l.code)} />
                                <span className="woi-choice-main">{l.native}</span>
                                {l.native !== l.name && <span className="woi-choice-sub" lang="en" dir="ltr">{l.name}</span>}
                            </label>
                        ))}
                    </div>
                    {lang !== 'en' && <p className="woi-hint" style={{ marginTop: 10 }}>{t('settings.partial')}</p>}
                </fieldset>

                <fieldset>
                    <legend>{t('settings.textSize')}</legend>
                    <div className="woi-sizes">
                        {TEXT_SIZES.map((size) => (
                            <label key={size} className="woi-choice">
                                <input type="radio" name="woi-text-size" value={size} checked={a11y.text === size} onChange={() => update({ text: size })} />
                                <span className="woi-sample" aria-hidden="true" style={{ fontSize: SAMPLE_SIZE[size] }}>Aa</span>
                                <span className="woi-choice-sub">{t(`settings.text.${size}`)}</span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                <div>
                    <label className="woi-toggle">
                        <input type="checkbox" checked={a11y.motion || systemMotion} disabled={systemMotion} onChange={(e) => update({ motion: e.target.checked })} />
                        <span className="woi-toggle-text"><b>{t('settings.motion')}</b><span>{t('settings.motionHint')}</span></span>
                    </label>
                    <label className="woi-toggle">
                        <input type="checkbox" checked={a11y.contrast} onChange={(e) => update({ contrast: e.target.checked })} />
                        <span className="woi-toggle-text"><b>{t('settings.contrast')}</b><span>{t('settings.contrastHint')}</span></span>
                    </label>
                </div>

                <p className="woi-note">{t('settings.saved')}</p>
            </div>
        </Sheet>
    );
}
