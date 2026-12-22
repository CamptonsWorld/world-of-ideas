// The Volunteer page: upcoming volunteer days and online work sessions, the
// events you're part of, hosting an event, and the organizer kit.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import EventCard from './EventCard';
import HostEventForm from './HostEventForm';
import OrganizerKit from './OrganizerKit';
import EventChecks from './EventChecks';
import { EVENT_KINDS, OPEN_EVENT_KEY, getEvent, hostedNotice, listEvents, clearHostFor, peekHostFor } from './api';

const TABS = [
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'mine', label: 'My events' },
    { id: 'past', label: 'Past' },
    { id: 'kit', label: 'Organizer kit' },
];
const WHERE = [
    { id: 'all', label: 'Anywhere' },
    { id: 'person', label: 'In person' },
    { id: 'online', label: 'Online' },
];

const Segmented = ({ options, value, onChange, label }) => (
    <div role="tablist" aria-label={label} style={{ display: 'inline-flex', flexWrap: 'wrap', background: 'var(--bg-pill)', borderRadius: '999px', padding: 3, gap: 2 }}>
        {options.map((o) => (
            <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}
                style={{
                    border: 'none', borderRadius: '999px', padding: '0.35rem 0.85rem', fontFamily: 'inherit',
                    fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
                    background: value === o.id ? 'var(--bg-panel)' : 'transparent',
                    color: value === o.id ? 'var(--color-text-main)' : 'var(--color-text-muted)',
                    boxShadow: value === o.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}>{o.label}</button>
        ))}
    </div>
);

// The event to open, left by App.jsx for links like /?event=<id>.
const peekOpenEvent = () => { try { return localStorage.getItem(OPEN_EVENT_KEY) || null; } catch { return null; } };
const clearOpenEvent = () => { try { localStorage.removeItem(OPEN_EVENT_KEY); } catch { /* private mode */ } };

export default function VolunteerPage() {
    const { user } = useAppContext();
    const [tab, setTab] = useState('upcoming');
    const [where, setWhere] = useState('all');
    const [city, setCity] = useState('');
    const [cityQuery, setCityQuery] = useState('');
    const [kind, setKind] = useState('');
    const [events, setEvents] = useState(null);
    const [error, setError] = useState('');
    const [hosting, setHosting] = useState(peekHostFor); // null, or what the host form starts with
    const [notice, setNotice] = useState('');
    const [focusId, setFocusId] = useState(peekOpenEvent);
    const [focused, setFocused] = useState(null);
    const [kitFor, setKitFor] = useState(null); // { event, people }
    const [reloadKey, setReloadKey] = useState(0);
    const reload = useCallback(() => setReloadKey((k) => k + 1), []);

    // Links from notifications (/?event=<id>) land here.
    useEffect(() => {
        clearOpenEvent(); clearHostFor();
        const onOpen = () => { const id = peekOpenEvent(); clearOpenEvent(); if (id) { setFocusId(id); setTab('upcoming'); } };
        window.addEventListener('woi-open-event', onOpen);
        return () => window.removeEventListener('woi-open-event', onOpen);
    }, []);

    useEffect(() => {
        let active = true;
        if (!focusId) { setFocused(null); return undefined; }
        getEvent(focusId).then((e) => { if (active) setFocused(e); }).catch(() => { if (active) setFocused(null); });
        return () => { active = false; };
    }, [focusId, reloadKey]);

    useEffect(() => {
        const t = setTimeout(() => setCityQuery(city.trim()), 300);
        return () => clearTimeout(t);
    }, [city]);

    useEffect(() => {
        if (tab === 'kit') return undefined;
        let active = true;
        setError('');
        listEvents({
            scope: tab, city: tab === 'upcoming' && where !== 'online' ? cityQuery || null : null,
            online: tab === 'upcoming' ? (where === 'online' ? true : where === 'person' ? false : null) : null,
            limit: 60,
        })
            .then((rows) => { if (active) setEvents(rows); })
            .catch((e) => { if (active) { setEvents([]); setError(e.message); } });
        return () => { active = false; };
    }, [tab, where, cityQuery, reloadKey]);

    const shown = (events || []).filter((e) => (!kind || e.kind === kind) && e.id !== focused?.id);

    const host = () => { setHosting({}); setNotice(''); window.scrollTo({ top: 0, behavior: 'smooth' }); };

    if (kitFor) {
        return (
            <div style={{ maxWidth: 900, margin: '0 auto', padding: '1rem' }}>
                <OrganizerKit event={kitFor.event} people={kitFor.people} onBack={() => setKitFor(null)} />
            </div>
        );
    }

    return (
        <div style={{ maxWidth: 900, margin: '0 auto', padding: '1rem', color: 'var(--color-text-main)' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '1rem' }}>
                <div style={{ maxWidth: 560 }}>
                    <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Volunteer</h1>
                    <p style={{ ...ui.muted, margin: '0.3rem 0 0', fontSize: '0.92rem' }}>
                        Show up for an idea near you, or join an online work session. Every hour you're checked in for earns 10 impact points.
                    </p>
                </div>
                {user && !hosting && (
                    <button type="button" onClick={host} style={ui.btnPrimary}>Host an event</button>
                )}
            </header>

            {hosting && (
                <div style={{ marginBottom: '1rem' }}>
                    <HostEventForm preset={hosting} onCancel={() => setHosting(null)} onDone={(ev) => {
                        setHosting(null);
                        setNotice(hostedNotice(ev));
                        setFocusId(ev?.id || null);
                        setTab('upcoming');
                        reload();
                    }} />
                </div>
            )}
            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, marginBottom: '0.8rem' }}>{notice}</div>}
            <EventChecks reloadKey={reloadKey} onChanged={reload} />

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.8rem' }}>
                <Segmented options={TABS} value={tab} onChange={(id) => { setTab(id); setFocusId(null); }} label="Events" />
            </div>

            {tab === 'kit' ? (
                <OrganizerKit />
            ) : (
                <>
                    {tab === 'upcoming' && (
                        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
                            <Segmented options={WHERE} value={where} onChange={setWhere} label="Where" />
                            {where !== 'online' && (
                                <input aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} placeholder="City"
                                    style={{ ...ui.input, width: '11rem' }} />
                            )}
                            <select aria-label="Kind of event" value={kind} onChange={(e) => setKind(e.target.value)} style={{ ...ui.input, width: 'auto' }}>
                                <option value="">All kinds</option>
                                {Object.entries(EVENT_KINDS).map(([id, k]) => <option key={id} value={id}>{k.emoji} {k.label}</option>)}
                            </select>
                        </div>
                    )}

                    {error && <div role="alert" style={{ ...ui.error, marginBottom: '0.8rem' }}>{error}</div>}

                    <div style={{ display: 'grid', gap: '0.75rem' }}>
                        {focused && (
                            <EventCard key={`focus-${focused.id}`} event={focused} defaultOpen onChanged={reload}
                                onPrint={(event, people) => setKitFor({ event, people })} onHost={host} />
                        )}
                        {events === null && <div style={{ ...ui.muted, textAlign: 'center', padding: '2rem' }}>Loading events…</div>}
                        {events && shown.length === 0 && !focused && (
                            <div style={{ ...ui.card, textAlign: 'center', padding: '2rem 1rem' }}>
                                <div style={{ fontWeight: 800, marginBottom: '0.3rem' }}>
                                    {tab === 'mine' ? 'You haven\u2019t signed up for anything yet' : tab === 'past' ? 'No past events yet' : 'No events match'}
                                </div>
                                <div style={ui.muted}>
                                    {tab === 'mine'
                                        ? 'Find one under Upcoming, or host your own for an idea you lead.'
                                        : 'Try another city, or host one for an idea you care about.'}
                                </div>
                            </div>
                        )}
                        {shown.map((ev) => (
                            <EventCard key={ev.id} event={ev} onChanged={reload}
                                onPrint={(event, people) => setKitFor({ event, people })} onHost={host} />
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
