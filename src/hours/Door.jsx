// Volunteer sign-in: /?page=hours&door=CODE, opened from the group's QR poster
// on a volunteer's phone or left open on a tablet by the door. No account. It
// goes back to the start by itself, so the next person never sees someone
// else's card.
import React, { useEffect, useState } from 'react';
import { DoorOpen } from 'lucide-react';
import { Page, PageHeader, Card, Button } from '../redesign/ui';
import { door, doorJoin, doorTap, prettyCode, saveCard, savedCards } from './api';
import { showTime } from './words';
import { LangButton, Say, Field, CodeInput } from './bits';

export default function Door({ code, t, lang, setLang }) {
    const [info, setInfo] = useState(null);
    const [step, setStep] = useState('start'); // start | join | card | what | done
    const [card, setCard] = useState(() => (savedCards().length === 1 ? savedCards()[0] : ''));
    const [name, setName] = useState('');
    const [who, setWho] = useState('');
    const [what, setWhat] = useState('');
    const [other, setOther] = useState(false);
    const [kept, setKept] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let live = true;
        door(code).then((d) => live && setInfo(d || { ok: false, error: 'broke' })).catch(() => live && setInfo({ ok: false, error: 'broke' }));
        return () => { live = false; };
    }, [code]);

    const reset = () => {
        setStep('start'); setName(''); setWho(''); setWhat(''); setOther(false); setKept(false); setResult(null); setError('');
        setCard(savedCards().length === 1 ? savedCards()[0] : '');
    };
    useEffect(() => {
        if (step === 'start') return undefined;
        const id = setTimeout(reset, step === 'done' ? 20000 : 180000);
        return () => clearTimeout(id);
    }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

    const run = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); } catch { setError(t('broke')); } finally { setBusy(false); }
    };
    const tap = (activity = '', c = card) => run(async () => {
        const r = await doorTap(code, c, activity);
        if (r?.ok) { setResult(r); setStep('done'); return; }
        if (r?.error === 'need_activity') { setWho(r.name || ''); setStep('what'); if (activity) setError(t('need_activity')); return; }
        setError(t(r?.error || 'broke'));
    });
    const join = () => run(async () => {
        const r = await doorJoin(code, name);
        if (!r?.ok) { setError(t(r?.error || 'broke')); return; }
        setCard(r.card); setWho(r.name); setStep('card');
    });

    const title = info?.ok ? info.name : t('door_eyebrow');
    return (
        <Page className="hc-page hc-narrow" >
            <div className="hc-top"><LangButton lang={lang} setLang={setLang} t={t} /></div>
            <div lang={lang}>
                <PageHeader icon={DoorOpen} eyebrow={t('door_eyebrow')} title={title} subtitle={info?.ok ? `${info.city}, ${info.state}` : undefined} />
                {!info && <div className="ds-loading" role="status"><span className="ds-spinner" aria-hidden="true" /></div>}
                {info && !info.ok && <Card><Say text={t(info.error)} /></Card>}

                {info?.ok && step === 'start' && (
                    <Card>
                        <form className="hc-form" onSubmit={(e) => { e.preventDefault(); void tap(); }}>
                            <h2 className="ds-h3">{t('door_have')}</h2>
                            <Field label={t('door_card')}><CodeInput value={prettyCode(card)} onChange={(e) => setCard(e.target.value)} placeholder="ABCD-EFGH" required /></Field>
                            <Button kind="primary" type="submit" block disabled={busy || !card}>{t('door_go')}</Button>
                        </form>
                        <Say text={error} />
                        <hr className="hc-rule" />
                        <Button block onClick={() => { setError(''); setStep('join'); }}>{t('door_new')}</Button>
                    </Card>
                )}

                {step === 'join' && (
                    <Card>
                        <form className="hc-form" onSubmit={(e) => { e.preventDefault(); void join(); }}>
                            <h2 className="ds-h3">{t('door_new')}</h2>
                            <Field label={t('door_name')} hint={t('door_name_hint')}><input className="ds-input" value={name} maxLength={80} minLength={2} required autoComplete="off" onChange={(e) => setName(e.target.value)} /></Field>
                            <Button kind="primary" type="submit" block disabled={busy || name.trim().length < 2}>{t('door_make')}</Button>
                        </form>
                        <Say text={error} />
                        <Button kind="ghost" onClick={reset}>{t('door_have')}</Button>
                    </Card>
                )}

                {step === 'card' && (
                    <Card>
                        <p className="hc-label">{t('card_is', { name: who })}</p>
                        <p className="hc-bigcode" data-testid="card-code">{prettyCode(card)}</p>
                        <p>{t('card_keep')}</p>
                        <div className="hc-form">
                            {kept ? <Say tone="go" text={t('card_kept')} /> : <Button block onClick={() => { saveCard(card); setKept(true); }}>{t('card_open')}</Button>}
                            <Button kind="primary" block onClick={() => setStep('what')}>{t('door_next')}</Button>
                        </div>
                    </Card>
                )}

                {step === 'what' && (
                    <Card>
                        <h2 className="ds-h3">{t('door_what')}</h2>
                        {who && <p className="hc-soft">{who}</p>}
                        <form className="hc-form" onSubmit={(e) => { e.preventDefault(); void tap(what); }}>
                            {!other && info.activities?.length > 0 ? (
                                <div className="hc-choices" role="group" aria-label={t('door_what')}>
                                    {info.activities.map((a) => <button key={a} type="button" aria-pressed={what === a} onClick={() => setWhat(a)}>{a}</button>)}
                                    <button type="button" aria-pressed={false} onClick={() => { setOther(true); setWhat(''); }}>{t('door_what_other')}</button>
                                </div>
                            ) : <input className="ds-input" value={what} maxLength={120} aria-label={t('door_what')} onChange={(e) => setWhat(e.target.value)} />}
                            <Button kind="primary" type="submit" block disabled={busy || what.trim().length < 2}>{t('door_start')}</Button>
                        </form>
                        <Say text={error} />
                    </Card>
                )}

                {step === 'done' && result && (
                    <Card role="status">
                        <p className="hc-done">{result.did === 'in' ? t('door_in', { name: result.name }) : t('door_out', { name: result.name, time: showTime(result.minutes) })}</p>
                        <p>{t(result.did === 'in' ? 'door_in_more' : 'door_out_more')}</p>
                        <Button kind="primary" block onClick={reset}>{t('door_done')}</Button>
                    </Card>
                )}
            </div>
        </Page>
    );
}
