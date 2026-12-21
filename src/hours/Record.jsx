// One month's record, as the volunteer prints it and as a checker sees it.
import React, { useState } from 'react';
import { Button } from '../redesign/ui';
import { checkLink, prettyCode } from './api';
import { showDay, showMonth, showStamp, showTime } from './words';
import Qr from './Qr';

export default function Record({ record: r, t, lang, actions = true }) {
    const [copied, setCopied] = useState(false);
    const link = checkLink(r.code);
    const contact = [r.contact_name, r.contact_role].filter(Boolean).join(', ');
    const copy = async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
    };
    return (
        <div className="hc-record-wrap">
            <article className="hc-record hc-print" aria-label={t('rec_title')} data-testid="hours-record">
                <h2 className="hc-record-title">{t('rec_title')}</h2>
                <dl className="hc-facts">
                    <div><dt>{t('rec_name')}</dt><dd>{r.name}</dd></div>
                    <div><dt>{t('rec_month')}</dt><dd>{showMonth(r.month, lang)}</dd></div>
                    <div><dt>{t('rec_total')}</dt><dd className="hc-big">{showTime(r.minutes)}</dd></div>
                    <div><dt>{t('rec_group')}</dt><dd>{r.group}<br /><span className="hc-soft">{t(`kind_${r.kind}`)} · {r.city}, {r.state}</span></dd></div>
                    <div className="is-wide"><dt>{t('rec_contact')}</dt><dd>{contact}<br /><span className="hc-soft">{[r.contact_phone, r.contact_email].filter(Boolean).join(' · ')}</span></dd></div>
                </dl>
                <table className="hc-lines">
                    <thead><tr><th scope="col">{t('rec_date')}</th><th scope="col">{t('rec_what')}</th><th scope="col">{t('rec_time')}</th><th scope="col">{t('rec_by')}</th></tr></thead>
                    <tbody>
                        {(r.lines || []).map((l, i) => (
                            <tr key={i}><td>{showDay(l.date, lang)}</td><td>{l.activity}</td><td>{showTime(l.minutes)}</td><td>{l.by}</td></tr>
                        ))}
                    </tbody>
                </table>
                <div className="hc-record-foot">
                    <Qr text={link} size={92} />
                    <div>
                        <p><strong>{t('rec_code', { link: `${window.location.host}/?page=hours`, code: prettyCode(r.code) })}</strong></p>
                        <p className="hc-soft">{t('rec_made', { date: showStamp(r.issued_at, lang) })}. {t('rec_note')}</p>
                    </div>
                </div>
            </article>
            {actions && (
                <div className="ds-row ds-wrap hc-noprint" style={{ '--gap': '8px' }}>
                    <Button kind="primary" onClick={() => window.print()}>{t('rec_print')}</Button>
                    <Button onClick={copy}>{copied ? t('rec_copied') : t('rec_copy')}</Button>
                </div>
            )}
        </div>
    );
}
