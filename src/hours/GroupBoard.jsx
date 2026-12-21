// A coordinator's screen for one group: confirm hours, add paper hours, see
// volunteers, print the door poster and change settings.
import React, { useCallback, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Page, PageHeader, Card, Button, Chip, Stat, Tabs } from '../redesign/ui';
import { addCoordinator, addEntry, addVolunteer, cardLink, confirmHours, doorLink, groupBoard, newCard, newDoorCode, prettyCode, removeCoordinator, setMinutes, voidEntry } from './api';
import { monthOf, shiftMonth, showDay, showMonth, showTime } from './words';
import { Field, Say } from './bits';
import GroupForm from './GroupForm';
import Qr from './Qr';

const clock = (ts, tz) => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
const toMinutes = (h, m) => Math.round((Number(h) || 0) * 60 + (Number(m) || 0));

function TimeInput({ value, onChange }) {
    return (
        <span className="hc-time">
            <input className="ds-input" type="number" min={0} max={16} inputMode="numeric" aria-label="Hours" value={value.h} onChange={(e) => onChange({ ...value, h: e.target.value })} /> h
            <input className="ds-input" type="number" min={0} max={59} inputMode="numeric" aria-label="Minutes" value={value.m} onChange={(e) => onChange({ ...value, m: e.target.value })} /> min
        </span>
    );
}

// One visit, with "fix the time" and "remove".
function Visit({ e, tz, picked, onPick, act }) {
    const [mode, setMode] = useState('');
    const [time, setTime] = useState({ h: Math.floor((e.minutes || 0) / 60), m: (e.minutes || 0) % 60 });
    const [why, setWhy] = useState('');
    const span = e.started_at ? `${clock(e.started_at, tz)}${e.ended_at ? ` to ${clock(e.ended_at, tz)}` : ''}` : '';
    const name = <><strong>{e.name}</strong> · {e.activity}<br /><span className="hc-soft">{[showDay(e.work_date), span, e.source === 'paper' && 'from a paper sheet', e.by && `confirmed by ${e.by}`].filter(Boolean).join(' · ')}</span></>;
    return (
        <li className="hc-visit">
            <div className="hc-visit-row">
                {onPick ? <label className="hc-inline"><input type="checkbox" checked={picked} onChange={() => onPick(e.id)} /><span>{name}</span></label> : <div>{name}</div>}
                <strong className="hc-num">{e.minutes ? showTime(e.minutes) : 'Here now'}</strong>
            </div>
            <div className="ds-row" style={{ '--gap': '12px' }}>
                {!e.by && <button type="button" className="ds-link" onClick={() => setMode(mode === 'time' ? '' : 'time')}>{e.minutes ? 'Fix the time' : 'Sign them out'}</button>}
                <button type="button" className="ds-link" onClick={() => setMode(mode === 'void' ? '' : 'void')}>Remove</button>
            </div>
            {mode === 'time' && (
                <form className="hc-row-form" onSubmit={(ev) => { ev.preventDefault(); void act(() => setMinutes(e.id, toMinutes(time.h, time.m))).then((ok) => ok && setMode('')); }}>
                    <TimeInput value={time} onChange={setTime} /><Button size="sm" kind="primary" type="submit">Save time</Button>
                </form>
            )}
            {mode === 'void' && (
                <form className="hc-row-form" onSubmit={(ev) => { ev.preventDefault(); void act(() => voidEntry(e.id, why)); }}>
                    <input className="ds-input" required minLength={3} maxLength={300} aria-label="Why remove it?" placeholder="Why? The volunteer sees this." value={why} onChange={(ev) => setWhy(ev.target.value)} />
                    <Button size="sm" type="submit">Remove this visit</Button>
                </form>
            )}
        </li>
    );
}

function Confirm({ b, act }) {
    const [off, setOff] = useState([]); // unticked ids
    const [saw, setSaw] = useState(false);
    const picked = b.waiting.filter((e) => !off.includes(e.id)).slice(0, 200).map((e) => e.id);
    const flip = (id) => setOff((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
    return (
        <div className="hc-stack">
            {b.open.length > 0 && <Card><h2 className="ds-h3">Signed in now</h2><ul className="hc-visits">{b.open.map((e) => <Visit key={e.id} e={e} tz={b.group.timezone} act={act} />)}</ul></Card>}
            <Card>
                <h2 className="ds-h3">Waiting for you</h2>
                {b.waiting.length === 0 ? <p className="ds-muted">Nothing to confirm. New visits show up here when volunteers sign out.</p> : (
                    <>
                        <ul className="hc-visits">{b.waiting.map((e) => <Visit key={`${e.id}-${e.minutes}`} e={e} tz={b.group.timezone} picked={!off.includes(e.id)} onPick={flip} act={act} />)}</ul>
                        <label className="hc-inline hc-promise"><input type="checkbox" checked={saw} onChange={(e) => setSaw(e.target.checked)} /><span>I or someone on our team saw this work happen, and the times are right.</span></label>
                        <Button kind="primary" disabled={!saw || !picked.length} onClick={() => act(() => confirmHours(picked, saw)).then((ok) => ok && setSaw(false))}>Confirm {picked.length} {picked.length === 1 ? 'visit' : 'visits'}</Button>
                    </>
                )}
            </Card>
        </div>
    );
}

function Volunteers({ b, act }) {
    const [name, setName] = useState('');
    const [card, setCard] = useState(null);
    const [find, setFind] = useState('');
    const list = b.volunteers.filter((v) => v.name.toLowerCase().includes(find.trim().toLowerCase()));
    const give = (fn) => act(async () => { setCard(await fn()); setName(''); });
    return (
        <div className="hc-stack">
            {card && (
                <Card role="status">
                    <p className="hc-label">Card for {card.name}</p>
                    <p className="hc-bigcode">{prettyCode(card.card)}</p>
                    <p>Give this to the volunteer now. It is not shown again. They can scan this with their phone to keep it:</p>
                    <Qr text={cardLink(card.card)} />
                    <div><Button onClick={() => setCard(null)}>Done</Button></div>
                </Card>
            )}
            <Card>
                <form className="hc-row-form" onSubmit={(e) => { e.preventDefault(); void give(() => addVolunteer(b.group.id, name)); }}>
                    <input className="ds-input" required minLength={2} maxLength={80} aria-label="First and last name" placeholder="First and last name" value={name} onChange={(e) => setName(e.target.value)} />
                    <Button kind="primary" type="submit">Add a volunteer</Button>
                </form>
                <p className="hc-soft">Volunteers can also add themselves at the door. Please don&apos;t ask why someone wants a record.</p>
            </Card>
            <Card>
                <div className="hc-visit-row"><h2 className="ds-h3">{b.volunteers.length} {b.volunteers.length === 1 ? 'volunteer' : 'volunteers'}</h2><span className="hc-soft">Confirmed in {showMonth(b.month)}</span></div>
                {b.volunteers.length > 8 && <input className="ds-input" aria-label="Find a volunteer" placeholder="Find a volunteer" value={find} onChange={(e) => setFind(e.target.value)} />}
                <ul className="hc-visits">{list.map((v) => (
                    <li key={v.id} className="hc-visit-row"><span><strong>{v.name}</strong><br /><button type="button" className="ds-link" onClick={() => give(() => newCard(v.id))}>Lost card: make a new one</button></span><span className="hc-num">{showTime(v.minutes)}</span></li>
                ))}</ul>
            </Card>
        </div>
    );
}

function Paper({ b, act }) {
    const [f, setF] = useState({ who: '', date: b.today, what: '', time: { h: '', m: '' } });
    const [saved, setSaved] = useState('');
    const add = async () => {
        const v = b.volunteers.find((x) => x.id === f.who);
        const ok = await act(() => addEntry(f.who, f.date, toMinutes(f.time.h, f.time.m), f.what));
        if (ok) { setSaved(`Added for ${v?.name}. It is waiting under Confirm.`); setF((o) => ({ ...o, who: '', time: { h: '', m: '' } })); }
    };
    return (
        <Card>
            <h2 className="ds-h3">Add hours from a paper sheet</h2>
            {b.volunteers.length === 0 ? <p className="ds-muted">Add a volunteer first.</p> : (
                <form className="hc-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
                    <Field label="Volunteer"><select className="ds-input" required value={f.who} onChange={(e) => { setSaved(''); setF({ ...f, who: e.target.value }); }}><option value="">Pick a person</option>{b.volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
                    <Field label="Date"><input className="ds-input" type="date" required max={b.today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
                    <Field label="What they did"><input className="ds-input" required minLength={2} maxLength={120} value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} placeholder="Sorting food" /></Field>
                    <div className="hc-field"><span className="hc-label">Time</span><TimeInput value={f.time} onChange={(time) => setF({ ...f, time })} /></div>
                    <Say tone="go" text={saved} />
                    <div><Button kind="primary" type="submit">Add these hours</Button></div>
                </form>
            )}
        </Card>
    );
}

function DoorTab({ b, act }) {
    const [sure, setSure] = useState(false);
    const link = doorLink(b.group.door_code);
    return (
        <div className="hc-stack">
            <Card>
                <div className="hc-poster hc-print">
                    <p className="hc-poster-name">{b.group.name}</p>
                    <h2>Volunteers: sign in here</h2>
                    <h2 lang="es">Voluntarios: regístrense aquí</h2>
                    <Qr text={link} size={260} />
                    <p>Scan with your phone when you arrive, and again when you leave. No app or account.</p>
                    <p lang="es">Escanee con su teléfono al llegar y otra vez al salir. Sin aplicación ni cuenta.</p>
                </div>
                <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                    <Button kind="primary" onClick={() => window.print()}>Print the poster</Button>
                    <a className="ds-btn ds-btn-secondary" href={link} target="_blank" rel="noopener noreferrer">Open sign-in on this device</a>
                </div>
            </Card>
            <Card>
                <h2 className="ds-h3">New sign-in code</h2>
                <p>Use this if the link gets out and people sign in from home. The old poster stops working. Cards keep working.</p>
                {sure ? <Button onClick={() => act(() => newDoorCode(b.group.id)).then(() => setSure(false))}>Yes, make a new code</Button> : <Button onClick={() => setSure(true)}>Make a new code</Button>}
            </Card>
        </div>
    );
}

function Settings({ b, act, reload }) {
    const [user, setUser] = useState('');
    return (
        <div className="hc-stack">
            <Card>
                <h2 className="ds-h3">Coordinators</h2>
                <p className="hc-soft">They can confirm hours. Have at least two, so nobody confirms their own.</p>
                <ul className="hc-visits">{b.coordinators.map((c) => (
                    <li key={c.id} className="hc-visit-row"><span><strong>{c.name}</strong> <span className="hc-soft">{c.handle && `@${c.handle}`}</span></span>
                        {b.coordinators.length > 1 && <button type="button" className="ds-link" onClick={() => act(() => removeCoordinator(b.group.id, c.id))}>Remove</button>}</li>
                ))}</ul>
                <form className="hc-row-form" onSubmit={(e) => { e.preventDefault(); void act(() => addCoordinator(b.group.id, user)).then((ok) => ok && setUser('')); }}>
                    <input className="ds-input" required aria-label="Their World of Ideas handle" placeholder="@handle" value={user} onChange={(e) => setUser(e.target.value)} />
                    <Button type="submit">Add</Button>
                </form>
            </Card>
            <Card><h2 className="ds-h3">Group details</h2><GroupForm key={b.group.name} group={b.group} onSaved={reload} onCancel={reload} /></Card>
        </div>
    );
}

export default function GroupBoard({ id, onBack }) {
    const [b, setB] = useState(null);
    const [month, setMonth] = useState(null);
    const [tab, setTab] = useState('confirm');
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        try { setB(await groupBoard(id, month)); } catch (e) { setError(e.message); }
    }, [id, month]);
    useEffect(() => { void load(); }, [load]);
    // Runs a change, then loads the board again. True when it worked.
    const act = async (fn) => {
        setError('');
        try { await fn(); await load(); return true; } catch (e) { setError(e.message); return false; }
    };
    if (!b) return <Page className="hc-page">{error ? <Say text={error} /> : <div className="ds-loading" role="status"><span className="ds-spinner" aria-hidden="true" /></div>}<Button onClick={onBack}>Back</Button></Page>;
    const g = b.group;
    const total = b.confirmed.reduce((n, e) => n + e.minutes, 0);
    return (
        <Page className="hc-page">
            <PageHeader icon={Clock} eyebrow="Hours That Count" title={g.name} subtitle={`${g.city}, ${g.state}`} actions={<Button onClick={onBack}>Back</Button>} />
            {g.status === 'pending' && <Card quiet className="hc-status"><Chip tone="gold">Being checked</Chip><span>You can sign people in and confirm hours now. Volunteers can make records once our team has checked the group.</span></Card>}
            {g.status === 'paused' && <Card quiet className="hc-status"><Chip>Paused</Chip><span>{g.staff_note || 'Our team paused this group.'}</span></Card>}
            <div className="hc-stats">
                <Stat label="Waiting to confirm" value={b.waiting.length} />
                <Stat label="Here now" value={b.open.length} />
                <Stat label={`Confirmed in ${showMonth(b.month)}`} value={showTime(total)} />
            </div>
            <Tabs value={tab} onChange={(t) => { setTab(t); setError(''); }} tabs={[{ id: 'confirm', label: 'Confirm', count: b.waiting.length || null }, { id: 'people', label: 'Volunteers' }, { id: 'paper', label: 'Paper hours' }, { id: 'month', label: 'Past hours' }, { id: 'door', label: 'Door poster' }, { id: 'settings', label: 'Settings' }]} />
            <Say text={error} />
            <div className="hc-tabbody">
                {tab === 'confirm' && <Confirm b={b} act={act} />}
                {tab === 'people' && <Volunteers b={b} act={act} />}
                {tab === 'paper' && <Paper b={b} act={act} />}
                {tab === 'door' && <DoorTab b={b} act={act} />}
                {tab === 'settings' && <Settings b={b} act={act} reload={load} />}
                {tab === 'month' && (
                    <Card>
                        <div className="hc-month">
                            <Button size="sm" aria-label="Month before" onClick={() => setMonth(shiftMonth(b.month, -1))}>‹</Button><strong>{showMonth(b.month)}</strong>
                            <Button size="sm" aria-label="Month after" disabled={b.month >= monthOf(b.today)} onClick={() => setMonth(shiftMonth(b.month, 1))}>›</Button>
                        </div>
                        {b.confirmed.length === 0 ? <p className="ds-muted">No confirmed hours in this month.</p> : <ul className="hc-visits">{b.confirmed.map((e) => <Visit key={e.id} e={e} tz={g.timezone} act={act} />)}</ul>}
                    </Card>
                )}
            </div>
        </Page>
    );
}
