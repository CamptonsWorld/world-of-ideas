// A team's ask for sponsors, with progress toward the goal and a pledge form.
import React, { useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { openIdeaById } from '../impact/api';
import { SCAN_FLAGS } from '../roles/api';
import { PLEDGE_KINDS, money, closeAsk, moderateSponsorship } from './api';
import { PledgeForm } from './SponsorForms';
import { openMission } from './PledgeRow';
import { SHOW_EXAMPLE_LABELS } from '../../data/exampleLabels.js';

const ASK_STATUS = {
    review: { label: 'Waiting for a moderator', color: '#e17055' },
    met: { label: 'Goal met', color: '#27ae60' },
    closed: { label: 'Closed', color: 'var(--color-text-muted)' },
    removed: { label: 'Removed', color: 'var(--color-primary)' },
};

export default function AskCard({ ask: a, onChanged, onPledged, showTarget = true }) {
    const { user, isModerator, setCurrentPage } = useAppContext();
    const [pledging, setPledging] = useState(false);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const goal = Number(a.amount_goal || 0);
    const pledged = Number(a.pledged || 0);
    const received = Number(a.received || 0);
    const pct = (n) => (goal > 0 ? Math.min(100, Math.round((n / goal) * 100)) : 0);
    const chip = ASK_STATUS[a.status];

    const run = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); onChanged?.(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    return (
        <article style={{ ...ui.card, display: 'grid', gap: '0.45rem' }}>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>{a.title}</h3>
                {chip && <span style={{ ...ui.chip, color: chip.color, fontWeight: 800 }}>{chip.label}</span>}
                {SHOW_EXAMPLE_LABELS && a.is_seed && <span style={ui.chip} title="An example from the World of Ideas team">Example</span>}
            </div>
            {showTarget && (
                <div style={{ ...ui.muted, display: 'flex', gap: '0.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    {a.creator_name} is asking for
                    {a.mission_id ? (
                        <button type="button" onClick={() => openMission(a.mission_id, setCurrentPage)} style={{ ...ui.btnLink, fontSize: 'inherit', color: 'var(--color-secondary)', textAlign: 'left' }}>
                            🎯 {a.mission_title}{a.mission_city ? ` (${a.mission_city})` : ''}
                        </button>
                    ) : (
                        <button type="button" onClick={() => openIdeaById(a.idea_id)} style={{ ...ui.btnLink, fontSize: 'inherit', color: 'var(--color-secondary)', textAlign: 'left' }}>
                            💡 {a.idea_title}
                        </button>
                    )}
                </div>
            )}
            {a.what_for && <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{a.what_for}</p>}
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {(a.accepts || []).map((k) => <span key={k} style={ui.chip}>{PLEDGE_KINDS[k]?.emoji} {PLEDGE_KINDS[k]?.label || k}</span>)}
            </div>
            {goal > 0 && (
                <div>
                    <div aria-hidden="true" style={{ position: 'relative', height: 10, borderRadius: 999, background: 'var(--bg-pill)', overflow: 'hidden' }}>
                        <div style={{ position: 'absolute', inset: 0, width: `${pct(pledged)}%`, background: 'rgba(0,184,148,0.35)' }} />
                        <div style={{ position: 'absolute', inset: 0, width: `${pct(received)}%`, background: '#00b894' }} />
                    </div>
                    <div style={{ ...ui.muted, marginTop: '0.3rem', fontSize: '0.8rem' }}>
                        <strong style={{ color: 'var(--color-text-main)' }}>{money(received, a.currency)}</strong> received
                        {pledged > received ? ` · ${money(pledged, a.currency)} pledged` : ''} of {money(goal, a.currency)}
                        {` · ${a.supporters} sponsor${a.supporters === 1 ? '' : 's'}`}
                    </div>
                </div>
            )}
            {goal === 0 && a.supporters > 0 && <div style={ui.muted}>{a.supporters} sponsor{a.supporters === 1 ? '' : 's'} so far</div>}

            {a.is_team && (a.scan_flags || []).length > 0 && a.status === 'review' && (
                <div role="note" style={{ fontSize: '0.84rem' }}><strong>Held because it:</strong> {a.scan_flags.map((f) => SCAN_FLAGS[f] || f).join('; ')}</div>
            )}
            {a.is_team && a.review_note && <div style={ui.muted}><strong>Moderator:</strong> {a.review_note}</div>}

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {user && !a.is_team && a.status === 'open' && !pledging && (
                    <button type="button" onClick={() => setPledging(true)} style={ui.btnPrimary}>Sponsor this</button>
                )}
                {!user && a.status === 'open' && <span style={ui.muted}>Log in to sponsor this.</span>}
                {a.is_team && a.status === 'open' && <>
                    <button type="button" disabled={busy} onClick={() => run(() => closeAsk(a.id, 'met'))} style={ui.btnGhost}>Mark goal met</button>
                    <button type="button" disabled={busy} onClick={() => run(() => closeAsk(a.id, 'closed'))} style={ui.btnLink}>Close ask</button>
                </>}
                {a.is_team && ['met', 'closed'].includes(a.status) && (
                    <button type="button" disabled={busy} onClick={() => run(() => closeAsk(a.id, 'open'))} style={ui.btnLink}>Reopen</button>
                )}
            </div>
            {isModerator && a.status === 'review' && (
                <div style={{ display: 'grid', gap: '0.4rem' }}>
                    <input aria-label="Note to the team" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the team (needed to remove)" style={ui.input} />
                    <div style={{ display: 'flex', gap: '0.45rem' }}>
                        <button type="button" disabled={busy} onClick={() => run(() => moderateSponsorship('ask', a.id, true, note))} style={ui.btnPrimary}>Approve</button>
                        <button type="button" disabled={busy} onClick={() => run(() => moderateSponsorship('ask', a.id, false, note))} style={ui.btnDanger}>Remove</button>
                    </div>
                </div>
            )}
            {pledging && (
                <PledgeForm target={{ askId: a.id, accepts: a.accepts }} title={a.title} currency={a.currency} onCancel={() => setPledging(false)}
                    onDone={(p) => { setPledging(false); onPledged?.(p); onChanged?.(); }} />
            )}
            {error && <div role="alert" style={ui.error}>{error}</div>}
        </article>
    );
}
