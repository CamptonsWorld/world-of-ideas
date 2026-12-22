// One volunteer event: details, signing up (with the age and safety steps for
// in-person events), the private address for people with a spot, and the
// organizer's roster for checking people in afterwards.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { TrustBadge } from '../impact/TrustPanel';
import { openIdeaById, levelForScore as levelFor } from '../impact/api';
import HostEventForm from './HostEventForm';
import {
    kindInfo, formatWhen, whereLabel, eventHours,
    getEventPrivate, getRoster, signUp, cancelSignup, checkIn, markNoShow, completeEvent, cancelEvent,
} from './api';
import { askToJoin } from '../../auth/joinPrompt';
import { rememberWanted, showAfterJoin } from '../../join/api';

const STATUS_LABELS = {
    going: 'Going', waitlist: 'On the waitlist', attended: 'Checked in', no_show: 'Didn\u2019t come', cancelled: 'Cancelled',
};

const Row = ({ label, children }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '7.5rem 1fr', gap: '0.5rem', fontSize: '0.88rem', lineHeight: 1.45 }}>
        <div style={{ fontWeight: 700, color: 'var(--color-text-muted)' }}>{label}</div>
        <div style={{ whiteSpace: 'pre-wrap' }}>{children}</div>
    </div>
);

function Roster({ event, onChanged, onPrint }) {
    const { viewProfile } = useAppContext();
    const [rows, setRows] = useState(null);
    const [hours, setHours] = useState({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const defaultHours = eventHours(event);
    const now = Date.now();
    const checkInOpen = now >= new Date(event.starts_at).getTime() - 36e5
        && now <= new Date(event.ends_at).getTime() + 14 * 864e5 && event.status !== 'cancelled';

    const load = useCallback(async () => {
        try { setRows(await getRoster(event.id)); setError(''); } catch (e) { setError(e.message); }
    }, [event.id]);
    useEffect(() => { void load(); }, [load]);

    const act = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); await load(); onChanged?.(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    const people = (rows || []).filter((r) => r.user_id !== event.organizer_id && r.status !== 'cancelled');
    return (
        <div style={{ marginTop: '0.8rem', padding: '0.8rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
                <div style={{ fontWeight: 800 }}>Sign-ups</div>
                <button type="button" onClick={() => onPrint?.(people)} style={ui.btnLink}>Print sign-in sheet</button>
            </div>
            {!checkInOpen && event.status === 'scheduled' && (
                <div style={{ ...ui.muted, marginTop: '0.3rem' }}>Check-in opens when the event starts and stays open for 14 days after.</div>
            )}
            {rows === null && <div style={ui.muted}>Loading…</div>}
            {rows && people.length === 0 && <div style={{ ...ui.muted, marginTop: '0.4rem' }}>Nobody has signed up yet.</div>}
            <ul style={{ listStyle: 'none', margin: '0.5rem 0 0', padding: 0, display: 'grid', gap: '0.45rem' }}>
                {people.map((r) => {
                    const canCheck = checkInOpen && ['going', 'waitlist', 'no_show'].includes(r.status);
                    return (
                        <li key={r.user_id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            <button type="button" onClick={() => viewProfile(r.user_id)} style={{ ...ui.btnLink, color: 'var(--color-text-main)', fontSize: '0.9rem', textDecoration: 'none', fontWeight: 700 }}>
                                {r.display_name || 'Someone'}
                            </button>
                            <TrustBadge level={levelFor(r.trust || 0)} size="sm" />
                            <span style={ui.chip}>{r.status === 'attended' ? `Checked in · ${Number(r.hours)} h` : STATUS_LABELS[r.status]}</span>
                            {canCheck && (
                                <span style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center', marginLeft: 'auto' }}>
                                    <input aria-label={`Hours for ${r.display_name}`} type="number" min={0.5} max={8} step={0.5}
                                        value={hours[r.user_id] ?? defaultHours} onChange={(e) => setHours({ ...hours, [r.user_id]: e.target.value })}
                                        style={{ ...ui.input, width: '4.5rem', padding: '0.3rem 0.45rem' }} />
                                    <span style={ui.muted}>h</span>
                                    <button type="button" disabled={busy} onClick={() => act(() => checkIn(event.id, r.user_id, Number(hours[r.user_id] ?? defaultHours)))} style={ui.btnPrimary}>Check in</button>
                                    {r.status !== 'no_show' && (
                                        <button type="button" disabled={busy} onClick={() => act(() => markNoShow(event.id, r.user_id))} style={ui.btnLink}>Didn't come</button>
                                    )}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ul>
            {error && <div role="alert" style={{ ...ui.error, marginTop: '0.4rem' }}>{error}</div>}
            <div style={{ ...ui.muted, marginTop: '0.6rem' }}>Checked-in hours pay 10 impact points an hour, up to 8 hours.</div>
        </div>
    );
}

export default function EventCard({ event, onChanged, onPrint, onHost, defaultOpen = false, compact = false }) {
    const { user, isModerator } = useAppContext();
    const { ageBand, confirmAge } = usePlans();
    const [open, setOpen] = useState(defaultOpen);
    const [priv, setPriv] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [gate, setGate] = useState(null); // 'age' | 'safety'
    const [birthDate, setBirthDate] = useState('');
    const [safetyRead, setSafetyRead] = useState(false);
    const [editing, setEditing] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [reason, setReason] = useState('');

    const kind = kindInfo(event.kind);
    const isOrganizer = !!user && user.id === event.organizer_id;
    const mine = ['going', 'attended'].includes(event.my_status) || isOrganizer;
    const ended = new Date(event.ends_at).getTime() < Date.now();
    const full = event.going >= event.spots;
    const scheduled = event.status === 'scheduled';

    useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
    useEffect(() => {
        let active = true;
        if (!open || !mine) { setPriv(null); return undefined; }
        getEventPrivate(event.id).then((p) => { if (active) setPriv(p); }).catch(() => { /* not mine */ });
        return () => { active = false; };
    }, [open, mine, event.id, event.my_status]);

    const run = async (fn, msg) => {
        setBusy(true); setError(''); setNotice('');
        try { await fn(); if (msg) setNotice(msg); onChanged?.(); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
    };

    const pick = { kind: 'event', id: event.id, title: event.title, place: [event.place_name, event.city].filter(Boolean).join(', '), startsAt: new Date(event.starts_at).getTime(), ends: new Date(event.ends_at).getTime(), adultsOnly: !event.is_online };
    const doSignUp = () => run(async () => {
        const row = await signUp(event.id);
        setGate(null);
        setOpen(true);
        if (row?.status === 'waitlist') setNotice('You\u2019re on the waitlist. We\u2019ll tell you if a spot opens.');
        else {
            setNotice('You\u2019re going. The exact place is below.');
            showAfterJoin(pick);
        }
    });

    const startSignUp = () => {
        setError(''); setNotice('');
        if (!user) { rememberWanted(pick); askToJoin('Join to sign up for this event.', { event: event.id }); return; }
        if (event.is_online) { void doSignUp(); return; }
        if (!ageBand) { setGate('age'); return; }
        if (ageBand !== '18+') { setError('In-person events are for adults (18+). Online events are open to you.'); return; }
        setSafetyRead(false);
        setGate('safety');
    };

    const submitAge = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try {
            const band = await confirmAge(birthDate);
            setBirthDate('');
            if (band === '18+') { setSafetyRead(false); setGate('safety'); }
            else { setGate(null); setError('Thanks. In-person events are for adults, but online events are open to you.'); }
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (editing) {
        return (
            <HostEventForm event={event} privateDetails={priv}
                onCancel={() => setEditing(false)}
                onDone={() => { setEditing(false); setNotice('Saved.'); onChanged?.(); }} />
        );
    }

    const statusChip = event.status !== 'scheduled'
        ? <span style={{ ...ui.chip, color: event.status === 'cancelled' ? 'var(--color-primary)' : '#27ae60' }}>{event.status === 'cancelled' ? 'Cancelled' : 'Completed'}</span>
        : event.my_status && STATUS_LABELS[event.my_status] && !isOrganizer
            ? <span style={{ ...ui.chip, color: 'var(--color-secondary)' }}>{STATUS_LABELS[event.my_status]}</span>
            : null;

    return (
        <article id={`event-${event.id}`} style={{ ...ui.card, padding: compact ? '0.8rem 0.9rem' : ui.card.padding }}>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                <div aria-hidden="true" style={{
                    width: 44, height: 44, borderRadius: '12px', background: 'var(--bg-pill)', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.35rem',
                }}>{kind.emoji}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, lineHeight: 1.3 }}>
                            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
                                style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                                {event.title}
                            </button>
                        </h3>
                        {statusChip}
                    </div>
                    <div style={{ ...ui.muted, marginTop: '0.15rem' }}>{formatWhen(event.starts_at, event.ends_at)}</div>
                    <div style={{ ...ui.muted }}>{event.is_online ? '💻 Online' : `📍 ${whereLabel(event)}`}</div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem', alignItems: 'center' }}>
                        <span style={ui.chip}>{kind.label}</span>
                        <span style={ui.chip}>{event.going} of {event.spots} going{event.waitlist ? ` · ${event.waitlist} waiting` : ''}</span>
                        {event.idea_title && !compact && (
                            <button type="button" onClick={() => openIdeaById(event.idea_id)} style={{ ...ui.chip, border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
                                💡 {event.idea_title}
                            </button>
                        )}
                        {event.group_name && <span style={ui.chip}>🔮 {event.group_name}</span>}
                    </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-end', flexShrink: 0 }}>
                    {/* Demo days show what one looks like; nobody will be there, so there is no sign-up. */}
                    {event.is_seed && scheduled && !ended && user && onHost && <button type="button" onClick={onHost} style={ui.btnGhost}>Host one like this</button>}
                    {!event.is_seed && scheduled && !ended && !isOrganizer && !['going', 'waitlist'].includes(event.my_status) && (
                        <button type="button" disabled={busy} onClick={startSignUp} style={ui.btnPrimary}>{full ? 'Join waitlist' : 'Sign up'}</button>
                    )}
                    {scheduled && !ended && !isOrganizer && ['going', 'waitlist'].includes(event.my_status) && (
                        <button type="button" disabled={busy} onClick={() => run(() => cancelSignup(event.id), 'You\u2019re off the list. Thanks for letting the organizer know.')} style={ui.btnGhost}>
                            {event.my_status === 'waitlist' ? 'Leave waitlist' : 'Can\u2019t make it'}
                        </button>
                    )}
                    <button type="button" onClick={() => setOpen(!open)} style={ui.btnLink}>{open ? 'Less' : isOrganizer ? 'Manage' : 'Details'}</button>
                </div>
            </div>

            {gate === 'age' && (
                <form onSubmit={submitAge} style={{ marginTop: '0.7rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)', display: 'grid', gap: '0.45rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>In-person events are for adults. What's your date of birth?</div>
                    <div style={ui.muted}>We only keep whether you're 13 to 17 or 18+, never the date. You can only set this once.</div>
                    <input aria-label="Date of birth" type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} style={{ ...ui.input, maxWidth: '220px' }} />
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button type="submit" disabled={busy || !birthDate} style={ui.btnPrimary}>Confirm</button>
                        <button type="button" onClick={() => setGate(null)} style={ui.btnGhost}>Cancel</button>
                    </div>
                </form>
            )}
            {gate === 'safety' && (
                <div style={{ marginTop: '0.7rem', padding: '0.85rem', borderRadius: '12px', background: 'rgba(253,203,110,0.15)', border: '1px solid rgba(225,112,85,0.35)', display: 'grid', gap: '0.45rem' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>This event is in person. Before you go:</div>
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.88rem' }}>
                        <li>It meets in a public place. If it moves somewhere private, don't go.</li>
                        <li>Bring a buddy if you can, and tell someone where you'll be and when you'll be back.</li>
                        <li>You can leave at any time, for any reason.</li>
                    </ul>
                    <div style={{ fontSize: '0.85rem' }}>Read the full guide: <FieldGuideLink articleId="before-you-meet" /></div>
                    <label style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', fontSize: '0.88rem' }}>
                        <input type="checkbox" checked={safetyRead} onChange={(e) => setSafetyRead(e.target.checked)} />
                        I've read this and will meet somewhere public.
                    </label>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button type="button" disabled={busy || !safetyRead} onClick={doSignUp} style={ui.btnPrimary}>{full ? 'Join waitlist' : 'Sign up'}</button>
                        <button type="button" onClick={() => setGate(null)} style={ui.btnGhost}>Cancel</button>
                    </div>
                </div>
            )}

            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, fontSize: '0.86rem', marginTop: '0.5rem' }}>{notice}</div>}
            {error && <div role="alert" style={{ ...ui.error, marginTop: '0.5rem' }}>{error}</div>}

            {open && (
                <div style={{ marginTop: '0.8rem', paddingTop: '0.8rem', borderTop: '1px solid var(--color-border)', display: 'grid', gap: '0.45rem' }}>
                    {event.description && <p style={{ margin: '0 0 0.3rem', fontSize: '0.92rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{event.description}</p>}
                    <Row label="Organizer">
                        <span style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            {event.organizer_name || 'Someone'}
                            <TrustBadge level={levelFor(event.organizer_trust || 0)} size="sm" />
                        </span>
                    </Row>
                    {event.bring && <Row label="Bring">{event.bring}</Row>}
                    {event.safety_notes && <Row label="Safety">{event.safety_notes}</Row>}
                    {mine && priv && (priv.address || priv.meeting_link || priv.contact_note) && (
                        <div style={{ padding: '0.6rem 0.75rem', borderRadius: '10px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)', display: 'grid', gap: '0.35rem' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Only for people with a spot</div>
                            {priv.address && <Row label="Address">{priv.address}</Row>}
                            {priv.meeting_link && <Row label="Link"><a href={priv.meeting_link} target="_blank" rel="noopener noreferrer">{priv.meeting_link}</a></Row>}
                            {priv.contact_note && <Row label="Find us">{priv.contact_note}</Row>}
                        </div>
                    )}
                    {!mine && !event.is_online && scheduled && (
                        <div style={ui.muted}>The exact meeting point is shared with people who sign up.</div>
                    )}
                    {!event.is_online && (
                        <div style={ui.muted}>New to in-person events? Read <FieldGuideLink articleId="before-you-meet" />.</div>
                    )}

                    {(isOrganizer || isModerator) && scheduled && (
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.3rem' }}>
                            {isOrganizer && !ended && <button type="button" onClick={() => setEditing(true)} style={ui.btnGhost}>Edit</button>}
                            {isOrganizer && Date.now() >= new Date(event.ends_at).getTime() - 30 * 6e4 && (
                                <button type="button" disabled={busy} onClick={() => run(() => completeEvent(event.id), 'Marked complete. Thanks for organizing.')} style={ui.btnPrimary}>Mark complete</button>
                            )}
                            {!cancelling && <button type="button" onClick={() => setCancelling(true)} style={ui.btnDanger}>Cancel event</button>}
                        </div>
                    )}
                    {cancelling && (
                        <div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.3rem' }}>
                            <input aria-label="Reason for cancelling" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)}
                                placeholder="Why? Everyone who signed up is told." style={ui.input} />
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="button" disabled={busy} onClick={async () => { if (await run(() => cancelEvent(event.id, reason), 'Event cancelled. Everyone who signed up was told.')) setCancelling(false); }} style={ui.btnDanger}>Cancel the event</button>
                                <button type="button" onClick={() => setCancelling(false)} style={ui.btnGhost}>Keep it</button>
                            </div>
                        </div>
                    )}
                    {isOrganizer && event.status !== 'cancelled' && (
                        <Roster event={event} onChanged={onChanged} onPrint={(people) => onPrint?.(event, people)} />
                    )}
                </div>
            )}
        </article>
    );
}

