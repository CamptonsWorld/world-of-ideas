// The Missions page: a 3D globe of local ideas, volunteer days, missions and
// work already done; the list of open missions (nearest first once you pick a
// place), missions you post or are doing, and (for moderators) held missions
// and proofs nobody has checked in a week. Zoomed in, a tap on the globe drops
// a pin to post a mission there.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { openIdeaById } from '../impact/api';
import { OPEN_EVENT_KEY } from '../volunteer/api';
import MissionCard from './MissionCard';
import MissionForm from './MissionForm';
import { MISSION_TEMPLATES } from './templates';
import { searchPlaces } from './geocode';
import {
    MISSION_KINDS, MISSION_CATEGORIES, PIN_COLORS, OPEN_MISSION_KEY, globePins, listMissions, getMission, runHousekeeping,
    distanceKm,
} from './api';
import { CATEGORIES as SITE_CATEGORIES } from '../../data/categories';
import JoinLink from '../../auth/JoinLink';

const MissionGlobe = lazy(() => import('./MissionGlobe'));

const LAYERS = [
    { id: 'mission', label: 'Missions', color: PIN_COLORS.mission },
    { id: 'event', label: 'Volunteer days', color: PIN_COLORS.event },
    { id: 'idea', label: 'Ideas', color: PIN_COLORS.idea },
    { id: 'done', label: '✓ Done', color: PIN_COLORS.done },
];
const QUICK_TEMPLATES = ['beach-cleanup', 'tree-planting', 'food-drive', 'park-cleanup', 'repair-cafe'];
const NEARBY_KM = 50;
const siteColor = (cat) => SITE_CATEGORIES.find((c) => c.id === MISSION_CATEGORIES[cat]?.site)?.color || 'var(--color-border)';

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

// "Go to a place": type a town, pick it, and the globe flies there.
function PlaceSearch({ onGo }) {
    const [text, setText] = useState('');
    const [results, setResults] = useState([]);
    const [busy, setBusy] = useState(false);
    const go = async (e) => {
        e.preventDefault();
        if (text.trim().length < 2) return;
        setBusy(true);
        try {
            const rows = await searchPlaces(text);
            if (rows.length === 1) { onGo(rows[0]); setResults([]); } else setResults(rows);
        } catch { setResults([]); } finally { setBusy(false); }
    };
    return (
        <form onSubmit={go} role="search" style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap', position: 'relative' }}>
            <input aria-label="Go to a place" value={text} onChange={(e) => { setText(e.target.value); setResults([]); }} placeholder="Go to a town or city"
                style={{ ...ui.input, width: 190, padding: '0.35rem 0.7rem', fontSize: '0.82rem' }} />
            <button type="submit" disabled={busy} style={{ ...ui.btnGhost, padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}>{busy ? '…' : 'Go'}</button>
            {results.length > 0 && (
                <div role="listbox" aria-label="Places" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 20, marginTop: 4, background: 'var(--bg-surface)',
                    border: '1px solid var(--color-border)', borderRadius: 12, boxShadow: '0 10px 24px rgba(0,0,0,.18)', padding: 4, minWidth: 240 }}>
                    {results.map((r) => (
                        <button key={`${r.label}-${r.lat}`} type="button" role="option" aria-selected={false} onClick={() => { onGo(r); setResults([]); setText(r.city); }}
                            style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'none', padding: '0.4rem 0.6rem', cursor: 'pointer',
                                fontFamily: 'inherit', fontSize: '0.85rem', color: 'var(--color-text-main)', borderRadius: 8 }}>{r.label}</button>
                    ))}
                </div>
            )}
        </form>
    );
}

export default function MissionsPage() {
    const { user, isModerator, setCurrentPage } = useAppContext();
    const [layers, setLayers] = useState(['mission', 'event', 'idea', 'done']);
    const [pins, setPins] = useState([]);
    const [pinError, setPinError] = useState('');
    const [focus, setFocus] = useState(null);
    const [origin, setOrigin] = useState(null); // { lat, lng, name } for "nearest first"
    const [draft, setDraft] = useState(null); // a pin dropped for a new mission
    const [canDrop, setCanDrop] = useState(false);
    const [tab, setTab] = useState('open');
    const [kind, setKind] = useState('');
    const [category, setCategory] = useState('');
    const [where, setWhere] = useState('all');
    const [missions, setMissions] = useState(null);
    const [error, setError] = useState('');
    const [posting, setPosting] = useState(null); // null, or the form's preset
    const [notice, setNotice] = useState('');
    const [focusId, setFocusId] = useState(peekOpen);
    const [focused, setFocused] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const formRef = useRef(null);
    const reload = useCallback(() => setReloadKey((k) => k + 1), []);

    const tabs = useMemo(() => [
        { id: 'open', label: 'Open' },
        ...(user ? [{ id: 'doing', label: 'I\u2019m doing' }, { id: 'mine', label: 'I posted' }] : []),
        ...(isModerator ? [{ id: 'review', label: 'Review' }] : []),
    ], [user, isModerator]);

    const startPosting = useCallback((preset) => {
        setPosting(preset || {});
        setNotice('');
        setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    }, []);

    // "Post it" on a good deed in the volunteer program (src/program) opens the
    // form with that deed's template.
    useEffect(() => {
        let id = null;
        try { id = localStorage.getItem('woi_post_mission_template'); localStorage.removeItem('woi_post_mission_template'); } catch { /* private mode */ }
        if (id && user && MISSION_TEMPLATES.some((t) => t.id === id)) startPosting({ templateId: id });
    }, [user, startPosting]);

    // Links from notifications (/?mission=<id>) land here.
    useEffect(() => {
        clearOpen();
        const onOpen = () => { const id = peekOpen(); clearOpen(); if (id) { setFocusId(id); setTab('open'); } };
        window.addEventListener('woi-open-mission', onOpen);
        return () => window.removeEventListener('woi-open-mission', onOpen);
    }, []);

    // Signing up from a mission finishes taking it (src/join/JoinFollowUp.jsx); show that here too.
    useEffect(() => {
        window.addEventListener('woi-joined', reload);
        return () => window.removeEventListener('woi-joined', reload);
    }, [reload]);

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

    // The type filter applies to the globe as well as the list.
    const shownPins = useMemo(() => pins.filter((p) => {
        if (p.pin_type === 'mission' && kind && p.kind !== kind) return false;
        if (category && (p.pin_type === 'mission' || (p.pin_type === 'done' && p.kind === 'mission')) && p.category !== category) return false;
        if (category && (p.pin_type === 'done' && p.kind === 'event')) return false;
        return true;
    }), [pins, kind, category]);
    const counts = useMemo(() => LAYERS.reduce((acc, l) => ({ ...acc, [l.id]: pins.filter((p) => p.pin_type === l.id).length }), {}), [pins]);
    // Only the types something is filed under, so the row stays short.
    const typesInUse = useMemo(() => new Set([
        ...pins.filter((p) => p.pin_type === 'mission' || (p.pin_type === 'done' && p.kind === 'mission')).map((p) => p.category),
        ...(missions || []).map((m) => m.category),
    ]), [pins, missions]);

    const onSelectPin = useCallback((p) => {
        if (p.pin_type === 'idea') { openIdeaById(p.id); return; }
        if (p.pin_type === 'event' || (p.pin_type === 'done' && p.kind === 'event')) {
            try { localStorage.setItem(OPEN_EVENT_KEY, p.id); } catch { /* private mode */ }
            setCurrentPage('volunteer');
            setTimeout(() => window.dispatchEvent(new Event('woi-open-event')), 0);
            return;
        }
        setFocusId(p.id);
        setTab('open');
        setTimeout(() => document.getElementById('missions-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    }, [setCurrentPage]);

    const goTo = useCallback((place) => {
        setFocus({ lat: place.lat, lng: place.lng, altitude: 0.25 });
        setOrigin({ lat: place.lat, lng: place.lng, name: place.city || place.label });
        setDraft(null);
    }, []);

    const nearMe = () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
            (pos) => goTo({ lat: pos.coords.latitude, lng: pos.coords.longitude, city: 'you' }),
            () => setNotice('Couldn\u2019t get your location. Type a town in "Go to" instead.'),
            { maximumAge: 600000, timeout: 10000 },
        );
    };

    const toggleLayer = (id) => setLayers((ls) => (ls.includes(id) ? ls.filter((x) => x !== id) : [...ls, id]));

    // Nearest first once there's a place to measure from; remote missions go last.
    const withDistance = useMemo(() => (missions || []).filter((m) => m.id !== focused?.id).map((m) => ({
        m, km: origin && !m.is_remote ? distanceKm(origin, m) : null,
    })), [missions, focused, origin]);
    // Real missions come before demo ones, so the first things in the list can be taken.
    const shown = useMemo(() => [...withDistance].sort((a, b) => Number(!!a.m.is_seed) - Number(!!b.m.is_seed)
        || (origin ? (a.km ?? Infinity) - (b.km ?? Infinity) : 0)), [withDistance, origin]);
    const nearbyCount = origin ? withDistance.filter((x) => !x.m.is_seed && x.km != null && x.km <= NEARBY_KM).length : 0;

    const globeHint = draft
        ? null
        : canDrop ? 'Tap an empty spot on the map to post a mission there.' : 'Zoom in on a town to post a mission there.';

    return (
        <div style={{ maxWidth: 1000, margin: '0 auto', padding: '1rem', color: 'var(--color-text-main)' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '0.9rem' }}>
                <div style={{ maxWidth: 600 }}>
                    <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Missions</h1>
                    <p style={{ ...ui.muted, margin: '0.3rem 0 0', fontSize: '0.92rem' }}>
                        Small, real things to go and do: a beach cleanup, a tree, a map of your street. Take one, send proof, and earn impact points or coins when it's confirmed.
                    </p>
                </div>
                {user && !posting && <button type="button" onClick={() => startPosting({})} style={ui.btnPrimary}>Post a mission</button>}
            </header>

            {user && !posting && (
                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', marginBottom: '0.9rem', overflowX: 'auto', paddingBottom: 2 }}>
                    <span style={{ ...ui.muted, fontWeight: 700, fontSize: '0.8rem', flexShrink: 0 }}>Start one:</span>
                    {QUICK_TEMPLATES.map((id) => MISSION_TEMPLATES.find((t) => t.id === id)).map((t) => (
                        <button key={t.id} type="button" onClick={() => startPosting({ templateId: t.id })}
                            style={{ ...ui.btnGhost, padding: '0.28rem 0.7rem', fontSize: '0.8rem', flexShrink: 0 }}>{t.emoji} {t.name}</button>
                    ))}
                    <button type="button" onClick={() => startPosting({})} style={{ ...ui.btnLink, flexShrink: 0 }}>More…</button>
                </div>
            )}

            {posting && (
                <div ref={formRef} style={{ marginBottom: '1rem', scrollMarginTop: 80 }}>
                    <MissionForm key={JSON.stringify(posting.templateId || posting.copyFrom?.id || posting.lat || 'blank')} preset={posting}
                        onCancel={() => { setPosting(null); setDraft(null); }}
                        onDone={(m) => {
                            setPosting(null);
                            setDraft(null);
                            const live = m?.status === 'review'
                                ? 'Posted. A moderator checks it before it goes live (first paid missions, and anything that looks like a scam).'
                                : 'Your mission is live. People nearby can take it now.';
                            const ask = m?.askNote === 'asked' ? ' Your sponsor ask is on the Sponsors page too.'
                                : m?.askNote ? ` The sponsor ask didn't post: ${m.askNote}` : '';
                            setNotice(live + ask);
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
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <PlaceSearch onGo={goTo} />
                        <button type="button" onClick={nearMe} style={ui.btnLink}>📍 Near me</button>
                        <button type="button" onClick={() => { setFocus({ lat: 20, lng: 0, altitude: 2.2 }); setOrigin(null); setDraft(null); }} style={ui.btnLink}>Whole world</button>
                    </div>
                </div>
                <Suspense fallback={<div style={{ height: typeof window !== 'undefined' && window.innerWidth < 640 ? Math.round(Math.min(300, window.innerHeight * 0.38)) : 520, borderRadius: 20, background: '#020409', color: '#dfe6e9', display: 'grid', placeItems: 'center' }}>Loading the globe…</div>}>
                    <MissionGlobe pins={shownPins} onSelect={onSelectPin} focus={focus} draft={draft}
                        onDropPin={(spot) => { setDraft(spot); setNotice(''); }} onZoomChange={setCanDrop}
                        height={typeof window !== 'undefined' && window.innerWidth < 640 ? Math.round(Math.min(300, window.innerHeight * 0.38)) : 520} />
                </Suspense>
                {draft && !posting && (
                    <div role="status" style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.5rem', padding: '0.55rem 0.8rem',
                        borderRadius: 12, background: 'var(--bg-panel)', border: '1px dashed var(--color-primary)' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>📍 Pin dropped here.</span>
                        {user
                            ? <button type="button" onClick={() => startPosting({ lat: draft.lat, lng: draft.lng })} style={{ ...ui.btnPrimary, padding: '0.3rem 0.8rem' }}>Post a mission here</button>
                            : <JoinLink reason="Join to post a mission here.">Join to post a mission here</JoinLink>}
                        <button type="button" onClick={() => setDraft(null)} style={ui.btnLink}>Clear</button>
                    </div>
                )}
                {pinError && <div role="alert" style={{ ...ui.error, marginTop: '0.4rem' }}>{pinError}</div>}
                <div style={{ ...ui.muted, marginTop: '0.4rem', fontSize: '0.78rem' }}>
                    {globeHint && user ? `${globeHint} ` : ''}Pins for events and missions are placed to about 1 km. Exact meeting details go only to people who signed up. Check marks show work done in the last year.
                </div>
            </section>

            <section id="missions-list" aria-label="Missions">
                <div role="group" aria-label="Mission type" style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '0.4rem', marginBottom: '0.5rem' }}>
                    <button type="button" aria-pressed={!category} onClick={() => setCategory('')}
                        style={{ ...ui.btnGhost, padding: '0.28rem 0.75rem', fontSize: '0.8rem', flexShrink: 0, borderWidth: 2,
                            borderColor: !category ? 'var(--color-secondary)' : 'var(--color-border)' }}>All types</button>
                    {Object.entries(MISSION_CATEGORIES).filter(([id]) => typesInUse.has(id) || category === id).map(([id, c]) => (
                        <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(category === id ? '' : id)}
                            style={{ ...ui.btnGhost, padding: '0.28rem 0.75rem', fontSize: '0.8rem', flexShrink: 0, borderWidth: 2,
                                borderColor: category === id ? siteColor(id) : 'var(--color-border)', background: category === id ? 'var(--bg-panel)' : 'transparent' }}>
                            {c.emoji} {c.label}
                        </button>
                    ))}
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.8rem' }}>
                    <Segmented options={tabs} value={tab} onChange={(id) => { setTab(id); setFocusId(null); }} label="Missions" />
                    <Segmented options={[{ id: 'all', label: 'Anywhere' }, { id: 'local', label: 'In person' }, { id: 'remote', label: 'Remote' }]} value={where} onChange={setWhere} label="Where" />
                    <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value)} style={{ ...ui.input, width: 'auto' }}>
                        <option value="">All kinds</option>
                        {Object.entries(MISSION_KINDS).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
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
                {origin && tab === 'open' && (
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.7rem', fontSize: '0.88rem' }}>
                        <strong>{nearbyCount === 0 ? 'Nothing open within 50 km yet.' : `${nearbyCount} open within 50 km.`}</strong>
                        <span style={ui.muted}>Nearest first{origin.name && origin.name !== 'you' ? ` from ${origin.name}` : ''}.</span>
                        {nearbyCount === 0 && user && (
                            <button type="button" onClick={() => startPosting({ lat: Math.round(origin.lat * 100) / 100, lng: Math.round(origin.lng * 100) / 100, city: origin.name !== 'you' ? origin.name : '' })}
                                style={{ ...ui.btnGhost, padding: '0.28rem 0.75rem', fontSize: '0.8rem' }}>Be the first: post one here</button>
                        )}
                        <button type="button" onClick={() => setOrigin(null)} style={ui.btnLink}>Clear</button>
                    </div>
                )}
                {error && <div role="alert" style={{ ...ui.error, marginBottom: '0.8rem' }}>{error}</div>}
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                    {focused && (
                        <MissionCard key={`focus-${focused.id}`} mission={focused} defaultOpen onChanged={reload}
                            onShowOnMap={(m) => setFocus({ lat: m.lat, lng: m.lng })} onCopy={(m) => startPosting({ copyFrom: m })} />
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
                    {shown.map(({ m, km }) => (
                        <MissionCard key={m.id} mission={m} distanceKm={km} onChanged={reload} onCopy={(x) => startPosting({ copyFrom: x })}
                            onShowOnMap={(x) => {
                                setFocus({ lat: x.lat, lng: x.lng });
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }} />
                    ))}
                </div>
            </section>
        </div>
    );
}
