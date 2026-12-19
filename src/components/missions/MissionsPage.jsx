// The Missions page: a 3D globe of local ideas, volunteer days and missions,
// the list of open missions, missions you post or are doing, and (for
// moderators) held missions and proofs nobody has checked in a week.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { openIdeaById } from '../impact/api';
import { OPEN_EVENT_KEY } from '../volunteer/api';
import MissionCard from './MissionCard';
import MissionForm from './MissionForm';
import { MISSION_KINDS, MISSION_CATEGORIES, PIN_COLORS, OPEN_MISSION_KEY, globePins, listMissions, getMission, runHousekeeping } from './api';

const MissionGlobe = lazy(() => import('./MissionGlobe'));

const LAYERS = [
    { id: 'mission', label: 'Missions', color: PIN_COLORS.mission },
    { id: 'event', label: 'Volunteer days', color: PIN_COLORS.event },
    { id: 'idea', label: 'Ideas', color: PIN_COLORS.idea },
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

const peekOpen = () => { try { return localStorage.getItem(OPEN_MISSION_KEY) || null; } catch { return null; } };
const clearOpen = () => { try { localStorage.removeItem(OPEN_MISSION_KEY); } catch { /* private mode */ } };

export default function MissionsPage() {
    const { user, isModerator, setCurrentPage } = useAppContext();
    const [layers, setLayers] = useState(['mission', 'event', 'idea']);
    const [pins, setPins] = useState([]);
    const [pinError, setPinError] = useState('');
    const [focus, setFocus] = useState(null);
    const [tab, setTab] = useState('open');
    const [kind, setKind] = useState('');
    const [category, setCategory] = useState('');
    const [where, setWhere] = useState('all');
    const [missions, setMissions] = useState(null);
    const [error, setError] = useState('');
    const [posting, setPosting] = useState(false);
    const [notice, setNotice] = useState('');
    const [focusId, setFocusId] = useState(peekOpen);
    const [focused, setFocused] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const reload = useCallback(() => setReloadKey((k) => k + 1), []);

    const tabs = useMemo(() => [
        { id: 'open', label: 'Open' },
        ...(user ? [{ id: 'doing', label: 'I\u2019m doing' }, { id: 'mine', label: 'I posted' }] : []),
        ...(isModerator ? [{ id: 'review', label: 'Review' }] : []),
    ], [user, isModerator]);

    // Links from notifications (/?mission=<id>) land here.
    useEffect(() => {
        clearOpen();
        const onOpen = () => { const id = peekOpen(); clearOpen(); if (id) { setFocusId(id); setTab('open'); } };
        window.addEventListener('woi-open-mission', onOpen);
        return () => window.removeEventListener('woi-open-mission', onOpen);
    }, []);

    useEffect(() => {
        let active = true;
        if (!focusId) { setFocused(null); return undefined; }
        getMission(focusId).then((m) => {
            if (!active) return;
            setFocused(m);
            if (m && m.lat != null) setFocus({ lat: m.lat, lng: m.lng });
        }).catch(() => { if (active) setFocused(null); });
        return () => { active = false; };
    }, [focusId, reloadKey]);

    useEffect(() => {
        let active = true;
        globePins(layers).then((rows) => { if (active) { setPins(rows); setPinError(''); } })
            .catch((e) => { if (active) setPinError(e.message); });
        return () => { active = false; };
    }, [layers, reloadKey]);

    useEffect(() => {
        let active = true;
        setError('');
        setMissions(null);
        listMissions({ scope: tab, kind: kind || null, category: category || null, remote: where === 'remote' ? true : where === 'local' ? false : null })
            .then((rows) => { if (active) setMissions(rows); })
            .catch((e) => { if (active) { setMissions([]); setError(e.message); } });
        return () => { active = false; };
    }, [tab, kind, category, where, reloadKey]);

    const shownPins = useMemo(() => pins.filter((p) => p.pin_type !== 'mission' || !kind || p.kind === kind), [pins, kind]);
    const counts = useMemo(() => LAYERS.reduce((acc, l) => ({ ...acc, [l.id]: pins.filter((p) => p.pin_type === l.id).length }), {}), [pins]);

    const onSelectPin = useCallback((p) => {
        if (p.pin_type === 'idea') { openIdeaById(p.id); return; }
        if (p.pin_type === 'event') {
            try { localStorage.setItem(OPEN_EVENT_KEY, p.id); } catch { /* private mode */ }
            setCurrentPage('volunteer');
            setTimeout(() => window.dispatchEvent(new Event('woi-open-event')), 0);
            return;
        }
        setFocusId(p.id);
        setTab('open');
        setTimeout(() => document.getElementById('missions-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    }, [setCurrentPage]);

    const nearMe = () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
            (pos) => setFocus({ lat: pos.coords.latitude, lng: pos.coords.longitude, altitude: 0.25 }),
            () => setNotice('Couldn\u2019t get your location. Spin the globe and zoom in instead.'),
            { maximumAge: 600000, timeout: 10000 },
        );
    };

    const toggleLayer = (id) => setLayers((ls) => (ls.includes(id) ? ls.filter((x) => x !== id) : [...ls, id]));
    const shown = (missions || []).filter((m) => m.id !== focused?.id);

    return (
        <div style={{ maxWidth: 1000, margin: '0 auto', padding: '1rem', color: 'var(--color-text-main)' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '0.9rem' }}>
                <div style={{ maxWidth: 600 }}>
                    <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Missions</h1>
                    <p style={{ ...ui.muted, margin: '0.3rem 0 0', fontSize: '0.92rem' }}>
                        Small, real things to go and do: a beach cleanup, a tree, a map of your street. Take one, send proof, and earn impact points or coins when it's confirmed.
                    </p>
                </div>
                {user && !posting && <button type="button" onClick={() => { setPosting(true); setNotice(''); }} style={ui.btnPrimary}>Post a mission</button>}
            </header>

            {posting && (
                <div style={{ marginBottom: '1rem' }}>
                    <MissionForm onCancel={() => setPosting(false)} onDone={(m) => {
                        setPosting(false);
                        setNotice(m?.status === 'review'
                            ? 'Posted. A moderator checks it before it goes live (first paid missions, and anything that looks like a scam).'
                            : 'Your mission is live. People nearby can take it now.');
                        setFocusId(m?.id || null);
                        setTab('open');
                        reload();
                    }} />
                </div>
            )}
            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, marginBottom: '0.8rem' }}>{notice}</div>}

            <section aria-label="Globe" style={{ marginBottom: '1.2rem' }}>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.6rem' }}>
                    {LAYERS.map((l) => (
                        <button key={l.id} type="button" aria-pressed={layers.includes(l.id)} onClick={() => toggleLayer(l.id)}
                            style={{ ...ui.btnGhost, padding: '0.3rem 0.75rem', fontSize: '0.8rem', opacity: layers.includes(l.id) ? 1 : 0.5,
                                borderColor: layers.includes(l.id) ? l.color : 'var(--color-border)' }}>
                            <span aria-hidden="true" style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: l.color, marginRight: 6 }} />
                            {l.label}{layers.includes(l.id) ? ` ${counts[l.id] || 0}` : ''}
                        </button>
                    ))}
                    <button type="button" onClick={nearMe} style={{ ...ui.btnLink, marginLeft: 'auto' }}>📍 Near me</button>
                    <button type="button" onClick={() => setFocus({ lat: 20, lng: 0, altitude: 2.2 })} style={ui.btnLink}>Whole world</button>
                </div>
                <Suspense fallback={<div style={{ height: 520, borderRadius: 20, background: '#020409', color: '#dfe6e9', display: 'grid', placeItems: 'center' }}>Loading the globe…</div>}>
                    <MissionGlobe pins={shownPins} onSelect={onSelectPin} focus={focus} height={typeof window !== 'undefined' && window.innerWidth < 640 ? 400 : 520} />
                </Suspense>
                {pinError && <div role="alert" style={{ ...ui.error, marginTop: '0.4rem' }}>{pinError}</div>}
                <div style={{ ...ui.muted, marginTop: '0.4rem', fontSize: '0.78rem' }}>
                    Pins for events and missions are placed to about 1 km. Exact meeting details go only to people who signed up.
                </div>
            </section>

            <section id="missions-list" aria-label="Missions">
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.8rem' }}>
                    <Segmented options={tabs} value={tab} onChange={(id) => { setTab(id); setFocusId(null); }} label="Missions" />
                    <Segmented options={[{ id: 'all', label: 'Anywhere' }, { id: 'local', label: 'In person' }, { id: 'remote', label: 'Remote' }]} value={where} onChange={setWhere} label="Where" />
                    <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value)} style={{ ...ui.input, width: 'auto' }}>
                        <option value="">All kinds</option>
                        {Object.entries(MISSION_KINDS).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
                    </select>
                    <select aria-label="Type" value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...ui.input, width: 'auto' }}>
                        <option value="">All types</option>
                        {Object.entries(MISSION_CATEGORIES).map(([id, c]) => <option key={id} value={id}>{c.emoji} {c.label}</option>)}
                    </select>
                    {isModerator && tab === 'review' && (
                        <button type="button" onClick={async () => {
                            try {
                                const r = await runHousekeeping();
                                setNotice(`Tidied up: ${r.missions_expired} missions ended, ${r.claims_released} stale claims let go, ${r.coins_refunded} coins returned.`);
                                reload();
                            } catch (e) { setError(e.message); }
                        }} style={{ ...ui.btnLink, marginLeft: 'auto' }}>Run upkeep now</button>
                    )}
                </div>
                {error && <div role="alert" style={{ ...ui.error, marginBottom: '0.8rem' }}>{error}</div>}
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                    {focused && (
                        <MissionCard key={`focus-${focused.id}`} mission={focused} defaultOpen onChanged={reload}
                            onShowOnMap={(m) => setFocus({ lat: m.lat, lng: m.lng })} />
                    )}
                    {missions === null && <div style={{ ...ui.muted, textAlign: 'center', padding: '2rem' }}>Loading missions…</div>}
                    {missions && shown.length === 0 && !focused && (
                        <div style={{ ...ui.card, textAlign: 'center', padding: '2rem 1rem' }}>
                            <div style={{ fontWeight: 800, marginBottom: '0.3rem' }}>
                                {tab === 'doing' ? 'You haven\u2019t taken a mission yet' : tab === 'mine' ? 'You haven\u2019t posted a mission yet'
                                    : tab === 'review' ? 'Nothing waiting for a moderator' : 'No missions match'}
                            </div>
                            <div style={ui.muted}>
                                {tab === 'review' ? 'Held missions and proofs left unchecked for a week show up here.'
                                    : 'Spin the globe for something nearby, or post one for your street.'}
                            </div>
                        </div>
                    )}
                    {shown.map((m) => (
                        <MissionCard key={m.id} mission={m} onChanged={reload} onShowOnMap={(x) => {
                            setFocus({ lat: x.lat, lng: x.lng });
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                        }} />
                    ))}
                </div>
            </section>
        </div>
    );
}
