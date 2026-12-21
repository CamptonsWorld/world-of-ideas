// One pledge, with the buttons each side needs: the team accepts, declines and
// confirms what arrived; the sponsor marks it delivered or withdraws; a
// moderator approves or removes a held pledge.
import React, { useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { openIdeaById } from '../impact/api';
import { SCAN_FLAGS } from '../roles/api';
import { OPEN_MISSION_KEY } from '../missions/api';
import { PLEDGE_KINDS, PLEDGE_STATUS, describePledge, decidePledge, updateMyPledge, moderateSponsorship } from './api';
import { SHOW_EXAMPLE_LABELS } from '../../data/exampleLabels.js';

export const openMission = (id, setCurrentPage) => {
    try { localStorage.setItem(OPEN_MISSION_KEY, id); } catch { /* private mode */ }
    setCurrentPage('missions');
    setTimeout(() => window.dispatchEvent(new Event('woi-open-mission')), 0);
    window.scrollTo(0, 0);
};

export default function PledgeRow({ pledge: p, onChanged, compact = false, showTarget = true }) {
    const { viewProfile, isModerator, setCurrentPage } = useAppContext();
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const kind = PLEDGE_KINDS[p.kind] || PLEDGE_KINDS.cash;
    const status = PLEDGE_STATUS[p.status] || { label: p.status, color: 'var(--color-text-muted)' };

    const run = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); setNote(''); onChanged?.(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    const teamCanAnswer = p.is_team && !p.is_mine && p.status === 'offered';
    const teamCanConfirm = p.is_team && !p.is_mine && ['accepted', 'delivered'].includes(p.status);
    const mineCanDeliver = p.is_mine && ['accepted', 'not_received'].includes(p.status);
    const mineCanWithdraw = p.is_mine && ['review', 'offered', 'accepted'].includes(p.status);
    const modCanReview = isModerator && p.status === 'review';
    const needsNote = teamCanAnswer || (teamCanConfirm && p.status === 'delivered') || modCanReview;

    const name = (
        <span style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {p.sponsor_id ? (
                <button type="button" onClick={() => viewProfile(p.sponsor_id)}
                    style={{ ...ui.btnLink, color: 'var(--color-text-main)', fontSize: '0.95rem', textDecoration: 'none', fontWeight: 800 }}>
                    {p.sponsor_name}
                </button>
            ) : <span style={{ fontWeight: 800 }}>{p.sponsor_name}</span>}
            {p.sponsor_verified && (
                <span style={{ ...ui.chip, color: '#0984e3' }} title="Verified identity">
                    ✓ {p.sponsor_verified_type === 'organization' ? 'Verified organization' : 'Verified'}
                </span>
            )}
        </span>
    );

    if (compact) {
        return (
            <li style={{ display: 'flex', gap: '0.5rem', alignItems: 'baseline', flexWrap: 'wrap', fontSize: '0.88rem' }}>
                <span aria-hidden="true">{kind.emoji}</span>
                {name}
                <span>{describePledge(p)}</span>
                <span style={{ ...ui.chip, color: status.color }}>{status.label}</span>
            </li>
        );
    }

    return (
        <article style={{ ...ui.card, padding: '0.85rem 1rem', borderLeft: `4px solid ${status.color.startsWith('var') ? 'var(--color-border)' : status.color}` }}>
            <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'flex-start' }}>
                <div aria-hidden="true" style={{ fontSize: '1.5rem', lineHeight: 1 }}>{kind.emoji}</div>
                <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        {name}
                        <span style={{ ...ui.chip, color: status.color, fontWeight: 800 }}>{status.label}</span>
                        {SHOW_EXAMPLE_LABELS && p.is_seed && <span style={ui.chip} title="An example from the World of Ideas team">Example</span>}
                        {p.fund_entry_id && <span style={{ ...ui.chip, color: '#27ae60' }} title="Recorded on the public Idea Fund ledger">In the Idea Fund ledger</span>}
                    </div>
                    <div style={{ fontWeight: 700 }}>
                        {describePledge(p)}
                        {showTarget && (p.mission_title || p.idea_title) && (
                            <>
                                {' for '}
                                {p.mission_id ? (
                                    <button type="button" onClick={() => openMission(p.mission_id, setCurrentPage)} style={{ ...ui.btnLink, fontSize: 'inherit', color: 'var(--color-secondary)', textAlign: 'left' }}>
                                        {p.mission_title}
                                    </button>
                                ) : (
                                    <button type="button" onClick={() => openIdeaById(p.idea_id)} style={{ ...ui.btnLink, fontSize: 'inherit', color: 'var(--color-secondary)', textAlign: 'left' }}>
                                        {p.idea_title}
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                    {p.ask_title && <div style={ui.muted}>Answers the ask "{p.ask_title}"</div>}
                    {p.message && <div style={{ fontSize: '0.9rem', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>"{p.message}"</div>}
                    {p.kind === 'grant' && p.conditions && <div style={{ fontSize: '0.86rem' }}><strong>Grant terms:</strong> {p.conditions}</div>}
                    {p.team_note && <div style={ui.muted}><strong>Team:</strong> {p.team_note}</div>}
                    {(p.scan_flags || []).length > 0 && p.status === 'review' && (
                        <div role="note" style={{ fontSize: '0.84rem', padding: '0.45rem 0.6rem', borderRadius: '10px', background: 'rgba(253,203,110,0.15)', border: '1px solid rgba(225,112,85,0.35)' }}>
                            <strong>Held for a moderator because it:</strong> {p.scan_flags.map((f) => SCAN_FLAGS[f] || f).join('; ')}
                        </div>
                    )}
                    {p.review_note && <div style={ui.muted}><strong>Moderator:</strong> {p.review_note}</div>}
                    <div style={{ ...ui.muted, fontSize: '0.76rem' }}>
                        Offered {new Date(p.created_at).toLocaleDateString()}
                        {p.fulfilled_at ? ` · received ${new Date(p.fulfilled_at).toLocaleDateString()}` : ''}
                    </div>

                    {(teamCanAnswer || teamCanConfirm || mineCanDeliver || mineCanWithdraw || modCanReview) && (
                        <div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.2rem' }}>
                            {needsNote && (
                                <input aria-label="Note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} style={ui.input}
                                    placeholder={modCanReview ? 'Note to the sponsor (needed to remove)'
                                        : teamCanAnswer ? 'Note to the sponsor: how to hand it over, or why not (optional)'
                                            : 'What happened (needed to say it hasn\u2019t arrived)'} />
                            )}
                            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                                {teamCanAnswer && <>
                                    <button type="button" disabled={busy} onClick={() => run(() => decidePledge(p.id, 'accept', note))} style={ui.btnPrimary}>Accept</button>
                                    <button type="button" disabled={busy} onClick={() => run(() => decidePledge(p.id, 'decline', note))} style={ui.btnGhost}>Decline</button>
                                </>}
                                {teamCanConfirm && (
                                    <button type="button" disabled={busy} onClick={() => run(() => decidePledge(p.id, 'received', note))} style={ui.btnPrimary}>We received it</button>
                                )}
                                {teamCanConfirm && p.status === 'delivered' && (
                                    <button type="button" disabled={busy} onClick={() => run(() => decidePledge(p.id, 'not_received', note))} style={ui.btnGhost}>It hasn't arrived</button>
                                )}
                                {mineCanDeliver && (
                                    <button type="button" disabled={busy} onClick={() => run(() => updateMyPledge(p.id, 'delivered'))} style={ui.btnPrimary}>I've delivered it</button>
                                )}
                                {mineCanWithdraw && (
                                    <button type="button" disabled={busy} onClick={() => run(() => updateMyPledge(p.id, 'withdraw'))} style={ui.btnLink}>Withdraw</button>
                                )}
                                {modCanReview && <>
                                    <button type="button" disabled={busy} onClick={() => run(() => moderateSponsorship('pledge', p.id, true, note))} style={ui.btnPrimary}>Approve</button>
                                    <button type="button" disabled={busy} onClick={() => run(() => moderateSponsorship('pledge', p.id, false, note))} style={ui.btnDanger}>Remove</button>
                                </>}
                            </div>
                        </div>
                    )}
                    {error && <div role="alert" style={ui.error}>{error}</div>}
                </div>
            </div>
        </article>
    );
}
