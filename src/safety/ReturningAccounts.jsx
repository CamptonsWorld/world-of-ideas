import React, { useCallback, useEffect, useState } from 'react';
import { decideReturningAccount, fetchReturningAccounts } from './safetyApi';

const fmtDay = (ts) => (ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');

const SIGNAL_WORDS = {
    device: 'the same browser',
    email: 'the same email (ignoring dots and +tags)',
    network: 'the same network address',
};
const signalText = (signals = []) => {
    const words = signals.map((s) => SIGNAL_WORDS[s] || s);
    if (words.length <= 1) return words[0] || 'something';
    return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
};

// Staff: accounts that look like a banned person coming back. A strong match
// (same browser or email, made around or after the ban) holds the account's
// new posts until someone decides here. Weak ones change nothing.
const ReturningAccounts = () => {
    const [status, setStatus] = useState('open');
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        const res = await fetchReturningAccounts(status);
        setItems(res.items);
        setError(res.success ? '' : res.reason);
        setLoading(false);
    }, [status]);
    useEffect(() => { void load(); }, [load]);

    return (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
            <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
                New accounts that share a browser, email or network with a banned account. A match is a hint, not proof:
                families and housemates share computers and Wi-Fi. Only you decide. The person never learns which account matched.
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {[['open', 'Waiting'], ['all', 'All']].map(([id, label]) => (
                        <button key={id} type="button" onClick={() => setStatus(id)} style={chip(status === id)} aria-pressed={status === id}>{label}</button>
                    ))}
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                    <span style={{ color: 'var(--color-text-muted)' }}>
                        {loading && items.length === 0 ? 'Loading…' : items.length === 0 ? 'Nothing waiting.' : `${items.length} shown`}
                    </span>
                    <button type="button" onClick={() => void load()} disabled={loading} style={chip(false)}>{loading ? 'Refreshing…' : 'Refresh'}</button>
                </div>
            </div>
            {error && <div role="alert" style={{ color: '#d63031' }}>{error}</div>}
            {items.map((c) => (
                <CaseItem key={c.case_id} c={c} onError={setError}
                    onDone={() => (status === 'open' ? setItems((p) => p.filter((x) => x.case_id !== c.case_id)) : void load())} />
            ))}
        </div>
    );
};

const CaseItem = ({ c, onDone, onError }) => {
    const [notes, setNotes] = useState('');
    const [busy, setBusy] = useState('');
    const [confirmBan, setConfirmBan] = useState(false);
    const decide = async (decision) => {
        setBusy(decision);
        const res = await decideReturningAccount(c.case_id, decision, notes);
        setBusy('');
        if (!res.success) { onError(res.reason); return; }
        onDone();
    };
    const strong = c.strength === 'strong';
    return (
        <div style={{ padding: '1rem', border: `1px solid ${strong && c.status === 'open' ? '#e17055' : 'var(--color-border)'}`, borderRadius: '12px', background: 'var(--bg-card)' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
                <b>{c.user_name || 'Member'}</b>
                {c.user_handle && <span style={{ color: 'var(--color-text-muted)' }}>@{c.user_handle}</span>}
                <span style={{ color: 'var(--color-text-muted)' }}>· joined {fmtDay(c.user_joined)}</span>
                <span style={pill(strong)}>{strong ? 'Strong match' : 'Weak match'}</span>
                {c.status !== 'open' && <span style={pill(false)}>{STATUS_WORDS[c.status] || c.status}</span>}
            </div>
            <div style={{ marginTop: '0.4rem' }}>
                Shares {signalText(c.signals)} with <b>{c.banned_name || 'a deleted account'}</b>
                {c.banned_handle && <span style={{ color: 'var(--color-text-muted)' }}> @{c.banned_handle}</span>}
                {c.banned_at && <>, banned {fmtDay(c.banned_at)}</>}
                {c.ban_reason && <span style={{ color: 'var(--color-text-muted)' }}> ({c.ban_reason})</span>}.
            </div>
            <div style={{ marginTop: '0.3rem', fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
                {c.status === 'open' && (strong
                    ? `Their new posts wait for review${c.user_held ? `: ${c.user_held} waiting now (also in the Safety Queue)` : ''}.`
                    : 'Nothing is held. Have a look at their posts if something seems off.')}
                {c.status !== 'open' && c.decided_by_name && `Decided by ${c.decided_by_name} on ${fmtDay(c.decided_at)}${c.notes ? `: ${c.notes}` : ''}.`}
            </div>
            {c.user_note && (
                <div style={{ marginTop: '0.5rem' }}><b>Their note:</b> <span style={{ whiteSpace: 'pre-wrap' }}>{c.user_note}</span></div>
            )}
            {c.status === 'open' && (
                <>
                    <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why (a ban shows this to the person)" maxLength={300}
                        aria-label="Moderator note"
                        style={{ width: '100%', boxSizing: 'border-box', marginTop: '0.7rem', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--color-border)', background: 'var(--bg-panel)', color: 'var(--color-text-main)' }} />
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button type="button" disabled={!!busy} onClick={() => void decide('different_person')} style={chip(true)}>
                            {busy === 'different_person' ? 'Saving…' : 'Not the same person'}
                        </button>
                        {!confirmBan ? (
                            <button type="button" disabled={!!busy} onClick={() => setConfirmBan(true)} style={chip(false)}>Same person: ban</button>
                        ) : (
                            <>
                                <span style={{ fontSize: '0.88rem' }}>Ban this account? They can appeal.</span>
                                <button type="button" disabled={!!busy} onClick={() => void decide('same_person')} style={{ ...chip(false), borderColor: '#d63031', color: '#d63031' }}>
                                    {busy === 'same_person' ? 'Banning…' : 'Yes, ban'}
                                </button>
                                <button type="button" disabled={!!busy} onClick={() => setConfirmBan(false)} style={chip(false)}>Cancel</button>
                            </>
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

const STATUS_WORDS = { same_person: 'Same person, banned', different_person: 'Not the same person', closed: 'Closed' };

const pill = (strong) => ({
    padding: '0.1rem 0.55rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700,
    background: strong ? 'rgba(225, 112, 85, 0.15)' : 'var(--bg-panel)', color: strong ? '#c0392b' : 'var(--color-text-muted)',
});

const chip = (primary) => ({
    padding: '0.4rem 0.9rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem',
    border: primary ? 'none' : '1px solid var(--color-border)',
    background: primary ? '#00b894' : 'transparent',
    color: primary ? '#fff' : 'var(--color-text-main)',
});

export default ReturningAccounts;
