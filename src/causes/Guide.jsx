// The 14-day guide for someone running a campaign: one next step at a time, with
// the words ready to copy. Ticks are saved; friends' names stay on this device.
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, ShieldCheck } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Avatar, Button, Card, Empty, Section, go } from '../redesign/ui';
import { buildKit, guideSteps, longDay } from './starters';
import { CopyBox, Flyer } from './bits';
import * as api from './causesApi';

const DAY = 864e5;
const plusDays = (n) => { const d = new Date(`${api.today()}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function StepBody({ step, c, kit, link, run, busy, reload }) {
    const { setCurrentPage } = useAppContext();
    return (
        <>
            {step.text && <p>{step.text}</p>}
            {step.safety && <p className="cz-safety"><ShieldCheck size={16} aria-hidden="true" /> {c.safety_note}</p>}
            {step.pickDay && (
                <label className="cb-day"><span>We meet on</span>
                    <input className="ts-input" type="date" value={c.event_on || ''} min={api.today()} max={plusDays(120)} disabled={busy}
                        onChange={async (e) => { const v = e.target.value; if (await run(() => api.setDay(c.id, v), v ? 'Day saved. Your words use it now.' : 'Day cleared.')) reload(); }} />
                </label>
            )}
            {step.page && <Button onClick={() => go(setCurrentPage, step.page.id)}>{step.page.label}</Button>}
            {step.start && (c.group ? <Button onClick={() => { api.openClub(c.group.id, 'project'); go(setCurrentPage, 'groups'); }}>Open {c.group.name}</Button>
                : <Button onClick={() => { api.startGroup(step.start); go(setCurrentPage, 'groups'); }}>Make the group</Button>)}
            {step.copies?.map((x) => <CopyBox key={x.label} {...x} />)}
            {step.flyer && <Flyer kit={kit} link={link} print />}
            {step.jobs && (c.helpers.length ? c.helpers.map((h, i) => {
                const j = kit.jobs[(h.job || (i % 3) + 1) - 1];
                return <CopyBox key={h.id} label={`For ${h.name}`} text={`Hi ${h.name}, I’m glad you’re in. Would you be our ${j.name.toLowerCase()}? ${j.does} Tell me if something else suits you better.`} />;
            }) : <p className="ds-muted">Nobody has tapped “I’m in” yet. Send your campaign’s link to three people.</p>)}
            {step.log && <Button onClick={() => window.dispatchEvent(new CustomEvent('woi-open-campaign', { detail: c.id }))}>Log what you did</Button>}
        </>
    );
}

export default function Guide({ id, run, busy, onBack, onEdit, onOpen, onFull }) {
    const [c, setC] = useState(null);
    const [error, setError] = useState('');
    const [picked, setPicked] = useState(null);
    const reload = useCallback(() => api.myGuide(id).then(setC).catch((e) => setError(e.message)), [id]);
    useEffect(() => { reload(); }, [reload]);
    useEffect(() => {
        const open = (e) => onOpen(e.detail);
        window.addEventListener('woi-open-campaign', open);
        return () => window.removeEventListener('woi-open-campaign', open);
    }, [onOpen]);

    const back = <button type="button" className="ds-link cb-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" /> All causes</button>;
    if (error) return <div className="cb-build">{back}<Empty icon="🌍" title="Can’t open this guide">{error}</Empty></div>;
    if (!c) return <div className="cb-build">{back}<p className="ds-muted">Loading…</p></div>;

    const live = c.status === 'live';
    const link = live ? api.campaignLink(c.id) : '';
    const kit = buildKit({ ...c, day: c.event_on, circles: [], link });
    const steps = guideSteps(kit, { names: api.namesFor(c.id) });
    const done = new Set(c.done);
    const locked = (s) => s.needsLive && !live;
    const next = steps.find((s) => !done.has(s.id) && !locked(s));
    const showing = steps.find((s) => s.id === picked) || next;
    const n = steps.filter((s) => done.has(s.id)).length;
    const dayNo = Math.min(14, Math.floor((Date.now() - new Date(c.started_at).getTime()) / DAY) + 1);
    const tick = async (s, on) => { const out = await run(() => api.markStep(c.id, s.id, on)); if (out) { setC((x) => ({ ...x, done: Array.isArray(out) ? out : x.done })); setPicked(null); } };

    return (
        <div className="cb-build">
            {back}
            <p className="ds-eyebrow">Your campaign, day {dayNo} of 14</p>
            <h1 className="ds-h1">{c.title}</h1>
            {c.status === 'review' && <p className="cb-note">Someone on our team is checking it. You can do the first steps now, and we’ll tell you when it’s live.</p>}
            {c.status === 'declined' && <div className="cb-note is-fix"><p><b>It needs a change:</b> {c.review_note}</p><Button kind="primary" onClick={() => onEdit(c)}>Fix it and send again</Button></div>}
            {c.status === 'paused' && <p className="cb-note">Paused: {c.paused_reason}</p>}
            {c.status !== 'declined' && (
                <>
                    <div className="cb-bar" role="img" aria-label={`${n} of ${steps.length} steps done`}><i style={{ width: `${(100 * n) / steps.length}%` }} /></div>
                    {showing ? (
                        <Card className="cb-step">
                            <p className="ds-eyebrow">{showing === next ? 'Your next step' : `Day ${showing.day}`}</p>
                            <h2>{showing.title}</h2>
                            <StepBody step={showing} c={c} kit={kit} link={link} run={run} busy={busy} reload={reload} />
                            {locked(showing) ? <p className="ds-muted">Opens when your campaign is live.</p>
                                : <Button kind={done.has(showing.id) ? 'secondary' : 'primary'} className="cb-big" disabled={busy} onClick={() => tick(showing, !done.has(showing.id))}>
                                    {done.has(showing.id) ? 'Not done after all' : <><Check size={16} aria-hidden="true" /> Done</>}</Button>}
                        </Card>
                    ) : <Card className="cb-step"><h2>{live ? 'You did it' : 'That’s all for now'}</h2><p>{live ? 'Every step is done. Pick the next day and go again. The second time is easier.' : 'The next steps open when your campaign is live. We’ll tell you.'}</p></Card>}
                    {live && <CopyBox label="Your campaign’s link" text={link} />}
                    <Section title={`Who’s in${c.helpers.length ? ` (${c.helpers.length})` : ''}`}>
                        {c.helpers.length ? <ul className="cb-people">{c.helpers.map((h) => <li key={h.id}><Avatar src={h.avatar} name={h.name} size={30} /> <b>{h.name}</b> <span className="ds-muted">{h.job ? kit.jobs[h.job - 1].name : 'Any job'}</span></li>)}</ul>
                            : <p className="ds-muted">{live ? 'Nobody yet. It usually starts with one friend you ask yourself.' : 'People can join once it’s live.'}</p>}
                        <p className="ds-muted cz-small">Only you see these names.</p>
                    </Section>
                </>
            )}
            <Section title="After the first two weeks">
                <Card className="pg-campaign"><span><b>The full guide</b><br />Every step to the finished thing, with costs, funding and the legal side.</span>
                    <Button onClick={() => onFull(kit.starter.project)}>Open the full guide</Button></Card>
            </Section>
            <Section title="All 14 days">
                <ol className="cb-steps">
                    {steps.map((s) => (
                        <li key={s.id}><button type="button" aria-current={showing?.id === s.id ? 'step' : undefined} data-done={done.has(s.id)} onClick={() => { setPicked(s.id); document.querySelector('.cb-build')?.scrollIntoView({ block: 'start' }); }}>
                            <i aria-hidden="true">{done.has(s.id) ? <Check size={13} /> : null}</i><span>{s.title}{done.has(s.id) && <span className="cb-sr"> (done)</span>}</span><small>{s.id === 'meet' && c.event_on ? longDay(c.event_on) : `Day ${s.day}`}</small>
                        </button></li>
                    ))}
                </ol>
            </Section>
        </div>
    );
}
