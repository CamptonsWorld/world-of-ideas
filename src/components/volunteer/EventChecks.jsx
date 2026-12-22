// A new host's first in-person events wait for a person to check them
// (supabase/migrations/20270107100000_ready_made_clubs.sql). The sender sees
// what is waiting or was sent back; staff see the queue and decide.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { SCAN_FLAGS } from '../roles/api';
import { formatWhen, kindInfo, listEventChecks, reviewEventCheck, withdrawEventCheck } from './api';

const nameFlag = (f) => SCAN_FLAGS[f] || String(f).replace(/_/g, ' ');

function Mine({ row, onDone }) {
    const [error, setError] = useState('');
    const withdraw = async () => { setError(''); try { await withdrawEventCheck(row.id); onDone(); } catch (e) { setError(e.message); } };
    const back = row.status === 'declined';
    return (
        <article style={{ ...ui.card, display: 'grid', gap: '0.35rem' }}>
            <strong>{kindInfo(row.kind).emoji} {row.title}</strong>
            <span style={ui.muted}>{formatWhen(row.starts_at, row.ends_at)} · {row.place_name}, {row.city}</span>
            <span style={{ fontSize: '0.9rem' }}>{back ? <><strong>Needs a change:</strong> {row.note}</> : 'Waiting for a check. We’ll tell you when it opens.'}</span>
            {error && <div role="alert" style={ui.error}>{error}</div>}
            <div><button type="button" onClick={withdraw} style={ui.btnLink}>{back ? 'Dismiss' : 'Take it back'}</button>{back && <span style={ui.muted}> To fix it, host it again with the change.</span>}</div>
        </article>
    );
}

function Queue({ row, onDone }) {
    const { viewProfile } = useAppContext();
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const decide = async (yes) => {
        if (!yes && !note.trim()) { setError('Say why, so they can fix it.'); return; }
        setBusy(true); setError('');
        try { await reviewEventCheck(row, yes, note.trim() || null); onDone(); } catch (e) { setError(e.message); setBusy(false); }
    };
    return (
        <article style={{ ...ui.card, display: 'grid', gap: '0.45rem' }}>
            <strong>{kindInfo(row.kind).emoji} {row.title}</strong>
            <span style={ui.muted}>
                {formatWhen(row.starts_at, row.ends_at)} · {[row.place_name, row.address, row.city].filter(Boolean).join(', ')} · {row.spots} places
            </span>
            <span style={ui.muted}>
                <button type="button" onClick={() => viewProfile?.(row.organizer_id)} style={ui.btnLink}>{row.organizer_name || 'Someone'}</button>, member since {new Date(row.organizer_since).toLocaleDateString()}, for {row.group_name || row.idea_title}
            </span>
            {row.scan_flags?.length > 0 && <div style={{ ...ui.error, fontWeight: 700 }}>Look twice: {row.scan_flags.map(nameFlag).join('. ')}</div>}
            <div style={{ fontSize: '0.9rem', whiteSpace: 'pre-line' }} dir="auto">{row.description}</div>
            {row.safety_notes && <div style={{ fontSize: '0.9rem' }}><strong>Safety:</strong> {row.safety_notes}</div>}
            <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' }}>Note to the host (needed to send it back)
                <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} style={ui.input} />
            </label>
            {error && <div role="alert" style={ui.error}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" disabled={busy} onClick={() => decide(true)} style={ui.btnPrimary}>Approve</button>
                <button type="button" disabled={busy} onClick={() => decide(false)} style={ui.btnGhost}>Send back</button>
            </div>
        </article>
    );
}

export default function EventChecks({ reloadKey = 0, onChanged }) {
    const { user, canModerate } = useAppContext();
    const [mine, setMine] = useState([]);
    const [queue, setQueue] = useState([]);
    const load = useCallback(() => {
        if (!user) { setMine([]); setQueue([]); return; }
        listEventChecks('mine').then(setMine).catch(() => setMine([]));
        if (canModerate) listEventChecks('staff').then(setQueue).catch(() => setQueue([]));
    }, [user, canModerate]);
    useEffect(() => { load(); }, [load, reloadKey]);
    const done = () => { load(); onChanged?.(); };
    if (!mine.length && !queue.length) return null;
    return (
        <div style={{ display: 'grid', gap: '0.75rem', marginBottom: '1rem' }}>
            {queue.length > 0 && <><h2 style={{ ...ui.sectionTitle, margin: 0 }}>First events to check ({queue.length})</h2>{queue.map((r) => <Queue key={r.id} row={r} onDone={done} />)}</>}
            {mine.length > 0 && <><h2 style={{ ...ui.sectionTitle, margin: 0 }}>Your events waiting to open</h2>{mine.map((r) => <Mine key={r.id} row={r} onDone={done} />)}</>}
        </div>
    );
}
