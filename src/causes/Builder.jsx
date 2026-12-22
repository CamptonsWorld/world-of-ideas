// "Start a campaign": five questions, one at a time, then the whole campaign to
// look over and send. Works before they have an account and with AI off: the words
// come from starters.js. What they type is kept on this device until they send it.
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { Button, Card, Section } from '../redesign/ui';
import { Field } from '../redesign/club/shared';
import { askToJoin } from '../auth/joinPrompt';
import { getMyTown } from '../join/api';
import { CIRCLES, HOURS, STARTERS, buildKit, getStarter } from './starters';
import { CopyBox, Flyer } from './bits';
import * as api from './causesApi';

const BLANK = { starter: '', thing: '', place: '', fixed: '', circles: [], names: ['', '', ''], hours: 2, title: '', target: '' };
const PLACE = /^[\p{L}\s.,'-]{2,60}$/u;
const plainPlace = (s) => String(s || '').replace(/’/g, "'").trim();
const len = (s) => String(s || '').trim().length;
const REVIEW = 5;

const Choice = ({ on, children, ...rest }) => <button type="button" className="cb-choice" aria-pressed={on} {...rest}>{children}</button>;

export default function Builder({ starter, edit, run, busy, onBack, onSent }) {
    const { user } = useAppContext();
    const { ageBand } = usePlans();
    // edit: a campaign that was sent back, with its answers. Otherwise pick up the draft on this device.
    const [a, setA] = useState(() => {
        if (edit) return { ...BLANK, starter: edit.starter, thing: edit.thing, place: edit.place, fixed: edit.fixed, hours: edit.hours, title: edit.title, target: edit.target, names: [...api.namesFor(edit.id), '', '', ''].slice(0, 3), circles: ['friends'] };
        const draft = api.readDraft();
        const kept = draft && (!starter || draft.starter === starter) ? draft : {};
        return { ...BLANK, place: getMyTown()?.city || '', ...kept, ...(starter ? { starter } : {}) };
    });
    const s = getStarter(a.starter);
    const answered = s && len(a.thing) >= 3 && PLACE.test(plainPlace(a.place)) && len(a.fixed) >= 3 && a.circles.length > 0;
    const [step, setStep] = useState(answered ? REVIEW : 0);
    useEffect(() => { if (!edit) api.saveDraft(a); }, [a, edit]);
    useEffect(() => { document.querySelector('.cb-build')?.scrollIntoView({ block: 'start' }); }, [step]);

    const set = (patch) => setA((x) => ({ ...x, ...patch }));
    // The ready name and goal follow the answers until they write their own.
    const kit = useMemo(() => buildKit({ ...a, place: plainPlace(a.place) }), [a]);
    const choose = (key) => {
        const next = getStarter(key);
        set({ starter: key, thing: next.key === 'child' ? next.thing : (s?.key === 'child' ? '' : a.thing), fixed: next.key === 'child' ? next.fixed : (s?.key === 'child' ? '' : a.fixed), title: '', target: '' });
    };
    useEffect(() => { if (s?.key === 'child' && !a.thing) set({ thing: s.thing, fixed: s.fixed }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const ready = [s && len(a.thing) >= 3, PLACE.test(plainPlace(a.place)), len(a.fixed) >= 3, a.circles.length > 0, true];
    const minor = ageBand === '13-17';
    const send = async () => {
        if (!user) { askToJoin('Join to start your campaign. Your answers are saved on this device.', { build: '1' }); return; }
        const out = await run(() => api.startCampaign({ id: edit?.id, starter: a.starter, place: plainPlace(a.place), title: kit.title, goal: kit.goal, target: kit.target, thing: a.thing.trim(), fixed: a.fixed.trim(), hours: a.hours }));
        if (!out) return;
        api.saveNames(out.id, a.names.map((n) => n.trim()).filter(Boolean));
        if (!edit) api.saveDraft(null);
        onSent(out.id);
    };

    const questions = [
        <>
            <h2>What do you want to fix?</h2>
            <div className="cb-choices">
                {STARTERS.filter((x) => !(x.adults && minor)).map((x) => (
                    <Choice key={x.key} on={a.starter === x.key} onClick={() => choose(x.key)}><i aria-hidden="true">{x.emoji}</i><span><b>{x.label}</b><small>{x.hint}</small></span></Choice>
                ))}
            </div>
            {s && s.key !== 'child' && (
                <Field label="Name it in a few words" hint={`Like: ${s.thing}`}>
                    <input className="ts-input" value={a.thing} maxLength={90} onChange={(e) => set({ thing: e.target.value })} />
                </Field>
            )}
        </>,
        <>
            <h2>Where is it?</h2>
            <Field label="Town or city" hint="No street addresses. This part is public.">
                <input className="ts-input" value={a.place} maxLength={60} autoComplete="address-level2" onChange={(e) => set({ place: e.target.value })} />
            </Field>
            {len(a.place) > 1 && !ready[1] && <p className="ts-field-error" role="alert">Letters only, please. Just the town.</p>}
        </>,
        <>
            <h2>What does “fixed” look like?</h2>
            <p className="ds-muted">Say something you could take a photo of. That’s what people will show up for.</p>
            <Field label="Fixed means" hint={s ? `Like: ${s.fixed}` : ''}>
                <input className="ts-input" value={a.fixed} maxLength={120} onChange={(e) => set({ fixed: e.target.value })} />
            </Field>
        </>,
        <>
            <h2>Who do you already know?</h2>
            <p className="ds-muted">Your first helpers are people who already like you.</p>
            <div className="cb-choices is-small">
                {CIRCLES.map((c) => <Choice key={c.id} on={a.circles.includes(c.id)} onClick={() => set({ circles: a.circles.includes(c.id) ? a.circles.filter((x) => x !== c.id) : [...a.circles, c.id] })}>{c.label}</Choice>)}
            </div>
            <fieldset className="cb-names">
                <legend>Three first names (you can skip this)</legend>
                {a.names.map((n, i) => <input key={i} className="ts-input" aria-label={`Name ${i + 1}`} value={n} maxLength={30} autoComplete="off" onChange={(e) => set({ names: a.names.map((x, j) => (j === i ? e.target.value : x)) })} />)}
            </fieldset>
            <p className="ds-muted cz-small">Names stay on this device. We use them to write your messages, and we never see them.</p>
        </>,
        <>
            <h2>How much time do you have each week?</h2>
            <p className="ds-muted">Small is fine. This sizes your goal.</p>
            <div className="cb-choices is-small">
                {HOURS.map((h) => <Choice key={h.id} on={Number(a.hours) === h.id} onClick={() => set({ hours: h.id, target: '' })}>{h.label}</Choice>)}
            </div>
        </>,
    ];

    return (
        <div className="cb-build">
            <button type="button" className="ds-link cb-back" onClick={() => (step === 0 ? onBack() : setStep(step - 1))}><ArrowLeft size={15} aria-hidden="true" /> {step === 0 ? 'All causes' : 'Back'}</button>
            {step < REVIEW ? (
                <>
                    <h1 className="ds-h1">Start a campaign</h1>
                    <div className="cb-dots" role="img" aria-label={`Question ${step + 1} of 5`}>{questions.map((_, i) => <i key={i} data-on={i <= step} />)}</div>
                    <Card className="cb-question">
                        {questions[step]}
                        <Button kind="primary" className="cb-big" disabled={!ready[step]} onClick={() => setStep(step + 1)}>{step === 4 ? 'See my campaign' : 'Next'} <ArrowRight size={16} aria-hidden="true" /></Button>
                    </Card>
                </>
            ) : kit && (
                <>
                    <h1 className="ds-h1">Here’s your campaign</h1>
                    <p className="cb-hook">Change anything you like, then send it.</p>
                    <Card className="cb-question">
                        <Field label="Name"><input className="ts-input" value={a.title || kit.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} /></Field>
                        <Field label={`Goal (${kit.unit})`} hint={kit.starter.key === 'child' ? 'About 920 nets save about one life.' : 'Pick a number you can reach. You can always do it again.'}>
                            <input className="ts-input" type="number" min="1" max="100000" value={a.target || kit.target} onChange={(e) => set({ target: e.target.value })} />
                        </Field>
                        <p className="cb-goal">{kit.goal}</p>
                        <Button kind="primary" className="cb-big" disabled={busy || (a.title && len(a.title) < 5)} onClick={send}>{edit ? 'Send it again' : user ? 'Send it' : 'Join and send it'}</Button>
                        <p className="ds-muted cz-small">A person on our team checks it before anyone sees it. While you wait, your guide shows you what to do first.</p>
                    </Card>
                    <div className="cb-two">
                        <Section title="Your first day">
                            <Card><b>{kit.day.title}</b><p>{kit.day.length}. Bring: {kit.day.bring}.</p></Card>
                        </Section>
                        <Section title="Three jobs to give away">
                            <ul className="cb-jobs">{kit.jobs.map((j) => <li key={j.name}><b>{j.name}</b> {j.does}</li>)}</ul>
                        </Section>
                    </div>
                    <div className="cb-two">
                        <Section title="What to say">{kit.say.map((x) => <CopyBox key={x.label} {...x} />)}</Section>
                        <Section title="Your flyer"><Flyer kit={kit} /><p className="ds-muted cz-small">You can print it from your guide once the campaign is live. It gets a code people can scan.</p></Section>
                    </div>
                </>
            )}
        </div>
    );
}
