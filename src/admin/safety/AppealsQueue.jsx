import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '@/context/AppContext';
import { OUTCOME_LABELS, categoryLabel, decideAppeal, fetchPendingAppeals } from '@/safety/safetyApi';

const fmtDay = (ts) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// Staff: pending appeals. The moderator who gave a strike can't decide its appeal.
const AppealsQueue = () => {
    const { user } = useAppContext();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        const res = await fetchPendingAppeals();
        setItems(res.items);
        setError(res.success ? '' : res.reason);
        setLoading(false);
    }, []);
    useEffect(() => { void load(); }, [load]);

    return (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <div style={{ color: 'var(--color-text-muted)' }}>
                    {loading && items.length === 0 ? 'Loading…' : items.length === 0 ? 'No appeals waiting.' : `${items.length} waiting, oldest first.`}
                </div>
                <button onClick={() => void load()} disabled={loading} style={chip(false)}>{loading ? 'Refreshing…' : 'Refresh'}</button>
            </div>
            {error && <div role="alert" style={{ color: '#d63031' }}>{error}</div>}
            {items.map((a) => <AppealItem key={a.id} a={a} mine={a.strike?.issued_by === user?.id} onDone={() => setItems((p) => p.filter((x) => x.id !== a.id))} onError={setError} />)}
        </div>
    );
};

const AppealItem = ({ a, mine, onDone, onError }) => {
    const [notes, setNotes] = useState('');
    const [busy, setBusy] = useState(false);
    const s = a.strike || {};
    const quoted = s.snapshot && (s.snapshot.text || s.snapshot.content || s.snapshot.body || s.snapshot.title);
    const decide = async (overturn) => {
        setBusy(true);
        const res = await decideAppeal(a.id, overturn, notes);
        setBusy(false);
        if (!res.success) { onError(res.reason); return; }
        onDone();
    };
    return (
        <div style={{ padding: '1rem', border: '1px solid var(--color-border)', borderRadius: '12px', background: 'var(--bg-card)' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
                <b>{a.person?.display_name || 'Member'}</b>
                {a.person?.handle && <span style={{ color: 'var(--color-text-muted)' }}>@{a.person.handle}</span>}
                <span style={{ color: 'var(--color-text-muted)' }}>· {categoryLabel(s.category)} · {OUTCOME_LABELS[s.outcome] || s.outcome}{s.severe ? ' (severe)' : ''} · strike {s.created_at ? fmtDay(s.created_at) : ''}</span>
            </div>
            {s.reason && <div style={{ marginTop: '0.3rem', fontSize: '0.9rem' }}>Moderator's note: {s.reason}</div>}
            {quoted && <blockquote style={{ margin: '0.5rem 0', padding: '0.4rem 0.8rem', borderLeft: '3px solid var(--color-border)', color: 'var(--color-text-muted)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{String(quoted).slice(0, 500)}</blockquote>}
            <div style={{ marginTop: '0.5rem' }}><b>Their appeal:</b> {a.message}</div>
            {mine ? (
                <div style={{ marginTop: '0.7rem', fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>You gave this strike, so another moderator has to decide.</div>
            ) : (
                <>
                    <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note to the member (shown to them)" maxLength={300}
                        style={{ width: '100%', boxSizing: 'border-box', marginTop: '0.7rem', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--color-border)', background: 'var(--bg-panel)', color: 'var(--color-text-main)' }} />
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                        <button disabled={busy} onClick={() => void decide(true)} style={chip(true)}>Grant: remove the strike{s.outcome !== 'warning' ? ' and lift the penalty' : ''}</button>
                        <button disabled={busy} onClick={() => void decide(false)} style={chip(false)}>Uphold the strike</button>
                    </div>
                </>
            )}
        </div>
    );
};

const chip = (primary) => ({
    padding: '0.4rem 0.9rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem',
    border: primary ? 'none' : '1px solid var(--color-border)',
    background: primary ? '#00b894' : 'transparent',
    color: primary ? '#fff' : 'var(--color-text-main)',
});

export default AppealsQueue;
