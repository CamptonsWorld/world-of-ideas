// A volunteer's own hours, opened with a card code (no account), and the
// monthly record they can print. Cards kept on this phone are added together,
// so someone who helps at two places sees one total.
import React, { useCallback, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Page, PageHeader, Card, Button, Chip } from '../redesign/ui';
import { cardHours, cleanCode, dropCard, forgetMe, makeRecord, prettyCode, saveCard, savedCards } from './api';
import { monthOf, shiftMonth, showDay, showMonth, showTime } from './words';
import { LangButton, Say, Field, CodeInput } from './bits';
import Record from './Record';

const TONE = { confirmed: 'go', waiting: 'gold' };
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };
const sum = (list, status) => list.filter((e) => e.status === status).reduce((n, e) => n + (e.minutes || 0), 0);

export default function MyHours({ first, t, lang, setLang }) {
    const [cards, setCards] = useState(() => [...new Set([...savedCards(), first].filter(Boolean).map(cleanCode))]);
    const [data, setData] = useState({}); // code -> answer
    const [typed, setTyped] = useState('');
    const [month, setMonth] = useState(thisMonth);
    const [records, setRecords] = useState({}); // code -> record
    const [asking, setAsking] = useState('');
    const [msg, setMsg] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async (code) => {
        try { const d = await cardHours(code); setData((m) => ({ ...m, [code]: d || { ok: false, error: 'broke' } })); return d; }
        catch { setData((m) => ({ ...m, [code]: { ok: false, error: 'broke' } })); return null; }
    }, []);
    useEffect(() => { cards.forEach((c) => { if (!data[c]) void load(c); }); }, [cards]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { setRecords({}); setMsg(null); }, [month]);

    const add = async () => {
        const code = cleanCode(typed);
        if (!code) return;
        setBusy(true); setMsg(null);
        const d = await load(code);
        setBusy(false);
        if (d?.ok) { setCards((l) => [...new Set([...l, code])]); setTyped(''); } else setMsg({ text: t(d?.error || 'broke') });
    };
    const record = async (code) => {
        setBusy(true); setMsg(null);
        try {
            const r = await makeRecord(code, month);
            if (r?.ok) setRecords((m) => ({ ...m, [code]: r })); else setMsg({ text: t(r?.error || 'broke') });
        } catch { setMsg({ text: t('broke') }); } finally { setBusy(false); }
    };
    const gone = (code) => { dropCard(code); setCards((l) => l.filter((c) => c !== code)); setRecords((m) => ({ ...m, [code]: undefined })); };
    const forget = async (code) => {
        setBusy(true);
        try { const r = await forgetMe(code); if (r?.ok) { gone(code); setMsg({ text: t('my_forgot'), tone: 'go' }); } else setMsg({ text: t(r?.error || 'broke') }); }
        catch { setMsg({ text: t('broke') }); } finally { setBusy(false); setAsking(''); }
    };

    const open = cards.filter((c) => data[c]?.ok);
    const inMonth = (code) => data[code].entries.filter((e) => monthOf(e.work_date) === month);
    const total = open.reduce((n, c) => n + sum(inMonth(c), 'confirmed'), 0);
    const waiting = open.reduce((n, c) => n + sum(inMonth(c), 'waiting'), 0);

    return (
        <Page className="hc-page hc-narrow">
            <div className="hc-top hc-noprint"><LangButton lang={lang} setLang={setLang} t={t} /></div>
            <div lang={lang} className="hc-stack">
                <PageHeader icon={Clock} title={t('my_title')} subtitle={t('my_sub')} />
                {open.length > 0 && (
                    <Card className="hc-noprint">
                        <div className="hc-month">
                            <Button size="sm" aria-label={`${t('my_month')} -1`} onClick={() => setMonth((m) => shiftMonth(m, -1))}>‹</Button>
                            <strong>{showMonth(month, lang)}</strong>
                            <Button size="sm" aria-label={`${t('my_month')} +1`} disabled={month >= thisMonth()} onClick={() => setMonth((m) => shiftMonth(m, 1))}>›</Button>
                        </div>
                        <p className="hc-total" data-testid="hours-total">{showTime(total)}</p>
                        <p className="hc-soft hc-center">{t('my_total')}{open.length > 1 && ` ${t('my_total_more', { n: open.length })}`}</p>
                        <div className="hc-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (total / 4800) * 100)}%` }} /></div>
                        {waiting > 0 && <p className="hc-soft">{t('my_wait', { time: showTime(waiting) })}</p>}
                        <p className="hc-soft">{t('my_80')}</p>
                    </Card>
                )}
                {msg && <Say text={msg.text} tone={msg.tone} />}
                {cards.map((code) => {
                    const d = data[code];
                    if (!d) return <div key={code} className="ds-loading" role="status"><span className="ds-spinner" aria-hidden="true" /></div>;
                    if (!d.ok) {
                        return <Card key={code}><Say text={`${prettyCode(code)}: ${t(d.error)}`} /><Button size="sm" onClick={() => gone(code)}>{t('my_remove')}</Button></Card>;
                    }
                    const list = inMonth(code);
                    return (
                        <Card key={code}>
                            <div className="hc-noprint">
                                <h2 className="ds-h3">{d.group}</h2>
                                <p className="hc-soft">{d.name} · {d.city}, {d.state}</p>
                                {list.length === 0 && <p>{t('my_none')}</p>}
                                <ul className="hc-visits">
                                    {list.map((e, i) => (
                                        <li key={i}>
                                            <div><strong>{e.activity}</strong><br /><span className="hc-soft">{showDay(e.work_date, lang)}{e.minutes ? ` · ${showTime(e.minutes)}` : ''}{e.void_reason ? ` · ${e.void_reason}` : ''}</span></div>
                                            <Chip tone={TONE[e.status]}>{t(`st_${e.status}`)}</Chip>
                                        </li>
                                    ))}
                                </ul>
                                {!records[code] && sum(list, 'confirmed') > 0 && <Button kind="primary" disabled={busy} onClick={() => record(code)}>{t('my_make')}</Button>}
                            </div>
                            {records[code] && <Record record={records[code]} t={t} lang={lang} />}
                            <div className="ds-row ds-wrap hc-quiet hc-noprint" style={{ '--gap': '12px' }}>
                                {savedCards().includes(code)
                                    ? <button type="button" className="ds-link" onClick={() => gone(code)}>{t('my_remove')}</button>
                                    : <button type="button" className="ds-link" onClick={() => { saveCard(code); setCards((l) => [...l]); }}>{t('card_open')}</button>}
                                <button type="button" className="ds-link" onClick={() => setAsking(code)}>{t('my_forget')}</button>
                            </div>
                            {asking === code && (
                                <div className="hc-ask hc-noprint">
                                    <p>{t('my_forget_ask', { group: d.group })}</p>
                                    <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                                        <Button disabled={busy} onClick={() => forget(code)}>{t('my_forget_yes')}</Button>
                                        <Button kind="primary" onClick={() => setAsking('')}>{t('my_cancel')}</Button>
                                    </div>
                                </div>
                            )}
                        </Card>
                    );
                })}
                <Card className="hc-noprint">
                    <form className="hc-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
                        <Field label={open.length ? t('my_add') : t('door_card')}><CodeInput value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="ABCD-EFGH" /></Field>
                        <Button kind={open.length ? 'secondary' : 'primary'} type="submit" disabled={busy || !typed}>{open.length ? t('my_add') : t('my_show')}</Button>
                    </form>
                </Card>
            </div>
        </Page>
    );
}
