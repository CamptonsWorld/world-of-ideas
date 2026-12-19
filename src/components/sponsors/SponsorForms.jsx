// The two small forms: a sponsor's pledge, and a team's ask for support.
import React, { useState } from 'react';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { PLEDGE_KINDS, CURRENCIES, pledgeSupport, createAsk } from './api';

const label = { fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' };
const hint = { ...ui.muted, fontWeight: 500 };
const box = { display: 'grid', gap: '0.6rem', padding: '0.8rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)' };

// target: { missionId } or { ideaId } or { askId, accepts }. currency: the ask's, to start with.
export function PledgeForm({ target, title, currency = 'USD', onDone, onCancel }) {
    const kinds = Object.keys(PLEDGE_KINDS).filter((k) => !target.accepts || target.accepts.includes(k));
    const [f, setF] = useState({ kind: kinds[0], amount: '', currency: CURRENCIES.includes(currency) ? currency : 'USD', inKind: '', message: '', conditions: '', showName: true });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (patch) => setF((x) => ({ ...x, ...patch }));

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try { onDone?.(await pledgeSupport({ ...f, missionId: target.missionId, ideaId: target.ideaId, askId: target.askId })); } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    return (
        <form onSubmit={submit} style={box}>
            <div style={{ fontWeight: 800 }}>Sponsor {title ? `"${title}"` : 'this'}</div>
            <div role="radiogroup" aria-label="Kind of support" style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {kinds.map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={f.kind === k} onClick={() => set({ kind: k })}
                        style={{ ...ui.btnGhost, padding: '0.3rem 0.75rem', fontSize: '0.82rem', borderColor: f.kind === k ? 'var(--color-secondary)' : 'var(--color-border)', borderWidth: 2 }}>
                        {PLEDGE_KINDS[k].emoji} {PLEDGE_KINDS[k].label}
                    </button>
                ))}
            </div>
            <div style={hint}>{PLEDGE_KINDS[f.kind].blurb}</div>
            {f.kind === 'in_kind' && (
                <label style={label}>What you're giving
                    <input required maxLength={300} value={f.inKind} onChange={(e) => set({ inKind: e.target.value })} placeholder="e.g. 40 pairs of gloves and 100 bags" style={ui.input} />
                </label>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <label style={{ ...label, flex: '1 1 160px' }}>{f.kind === 'in_kind' ? 'Rough value (optional)' : 'Amount'}
                    <input type="number" min={1} step="0.01" required={f.kind !== 'in_kind'} value={f.amount} onChange={(e) => set({ amount: e.target.value })} style={ui.input} />
                </label>
                <label style={{ ...label, flex: '0 1 120px' }}>Currency
                    <select value={f.currency} onChange={(e) => set({ currency: e.target.value })} style={ui.input}>
                        {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                </label>
            </div>
            <label style={label}>A note to the team
                <textarea maxLength={1000} value={f.message} onChange={(e) => set({ message: e.target.value })} placeholder="Why you're backing it, and how to arrange the handover." style={{ ...ui.input, minHeight: '60px' }} />
            </label>
            {f.kind === 'grant' && (
                <label style={label}>Grant terms
                    <textarea maxLength={2000} value={f.conditions} onChange={(e) => set({ conditions: e.target.value })} placeholder="What you need back: a short report, photos, receipts, a deadline." style={{ ...ui.input, minHeight: '60px' }} />
                </label>
            )}
            <label style={{ ...label, display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input type="checkbox" checked={f.showName} onChange={(e) => set({ showName: e.target.checked })} />
                Show my name on the sponsor wall
            </label>
            <div style={{ ...hint, lineHeight: 1.5 }}>
                Money and goods go directly to the team, not through World of Ideas. The pledge shows on the public sponsor wall once the team accepts it, and counts as received when they confirm it arrived. Sponsoring needs a verified identity, or Builder Trust to back something as an individual. <FieldGuideLink articleId="spot-scams" />
            </div>
            {error && <div role="alert" style={ui.error}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" disabled={busy} style={ui.btnPrimary}>{busy ? 'Sending…' : 'Offer support'}</button>
                <button type="button" onClick={onCancel} style={ui.btnGhost}>Cancel</button>
            </div>
        </form>
    );
}

// target: { missionId } or { ideaId }
export function AskForm({ target, onDone, onCancel }) {
    const [f, setF] = useState({ title: '', whatFor: '', amountGoal: '', currency: 'USD', accepts: ['cash', 'in_kind', 'grant'] });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (patch) => setF((x) => ({ ...x, ...patch }));
    const toggle = (k) => set({ accepts: f.accepts.includes(k) ? f.accepts.filter((x) => x !== k) : [...f.accepts, k] });

    const submit = async (e) => {
        e.preventDefault();
        if (f.accepts.length === 0) { setError('Pick at least one kind of support.'); return; }
        setBusy(true); setError('');
        try { onDone?.(await createAsk({ ...f, missionId: target.missionId, ideaId: target.ideaId })); } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    return (
        <form onSubmit={submit} style={box}>
            <div style={{ fontWeight: 800 }}>Ask for sponsors</div>
            <label style={label}>What you need
                <input required minLength={3} maxLength={120} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Gloves and bags for 4 cleanups" style={ui.input} />
            </label>
            <label style={label}>What it pays for
                <textarea maxLength={2000} value={f.whatFor} onChange={(e) => set({ whatFor: e.target.value })} placeholder="Be specific. Sponsors back clear, small asks." style={{ ...ui.input, minHeight: '60px' }} />
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <label style={{ ...label, flex: '1 1 160px' }}>Goal (optional)
                    <input type="number" min={1} step="0.01" value={f.amountGoal} onChange={(e) => set({ amountGoal: e.target.value })} style={ui.input} />
                </label>
                <label style={{ ...label, flex: '0 1 120px' }}>Currency
                    <select value={f.currency} onChange={(e) => set({ currency: e.target.value })} style={ui.input}>
                        {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                </label>
            </div>
            <div style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap' }}>
                {Object.entries(PLEDGE_KINDS).map(([k, v]) => (
                    <label key={k} style={{ ...label, display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                        <input type="checkbox" checked={f.accepts.includes(k)} onChange={() => toggle(k)} /> {v.label}
                    </label>
                ))}
            </div>
            <div style={hint}>Never ask sponsors for passwords or bank logins, and never charge them a fee. Asks that look like that wait for a moderator.</div>
            {error && <div role="alert" style={ui.error}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" disabled={busy} style={ui.btnPrimary}>{busy ? 'Posting…' : 'Post ask'}</button>
                <button type="button" onClick={onCancel} style={ui.btnGhost}>Cancel</button>
            </div>
        </form>
    );
}
