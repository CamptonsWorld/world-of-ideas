// One mission: details, taking it (with the age step for in-person and paid
// missions), sending proof, the poster's review of proofs, reporting, and the
// moderator's review.
import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { TrustBadge } from '../impact/TrustPanel';
import { openIdeaById, levelForScore } from '../impact/api';
import { SCAN_FLAGS } from '../roles/api';
import MissionSponsors from '../sponsors/MissionSponsors';
import { Gate } from '../../features';
import {
    MISSION_KINDS, MISSION_CATEGORIES, EFFORTS, CLAIM_LABELS, REPORT_REASONS, formatReward, daysLeft, formatKm, missionLink,
    listClaims, claimMission, dropMission, submitProof, reviewClaim, cancelMission, reviewMission, reportMission,
} from './api';
import { SHOW_EXAMPLE_LABELS } from '../../data/exampleLabels.js';
import { askToJoin } from '../../auth/joinPrompt';
import { rememberWanted, showAfterJoin } from '../../join/api';

const ShareSheet = lazy(() => import('../../share/ShareSheet'));

const STATUS_CHIPS = {
    review: { text: 'Waiting for a moderator', color: '#e17055' },
    full: { text: 'All spots taken', color: 'var(--color-text-muted)' },
    done: { text: 'Done', color: '#27ae60' },
    expired: { text: 'Ended', color: 'var(--color-text-muted)' },
    cancelled: { text: 'Cancelled', color: 'var(--color-text-muted)' },
    removed: { text: 'Removed', color: 'var(--color-primary)' },
};

const safeHttps = (url) => (typeof url === 'string' && /^https:\/\//i.test(url) ? url : null);

function Claims({ mission, onChanged }) {
    const { viewProfile } = useAppContext();
    const [rows, setRows] = useState(null);
    const [notes, setNotes] = useState({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        try { setRows(await listClaims(mission.id)); setError(''); } catch (e) { setError(e.message); }
    }, [mission.id]);
    useEffect(() => { void load(); }, [load]);

    const act = async (claimId, decision) => {
        setBusy(true); setError('');
        try { await reviewClaim(claimId, decision, notes[claimId]); await load(); onChanged?.(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    return (
        <div style={{ padding: '0.8rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
            <div style={{ fontWeight: 800 }}>People on this mission</div>
            {rows === null && <div style={ui.muted}>Loading…</div>}
            {rows && rows.length === 0 && <div style={{ ...ui.muted, marginTop: '0.3rem' }}>Nobody yet. Share it with people nearby.</div>}
            {error && <div role="alert" style={ui.error}>{error}</div>}
            <ul style={{ listStyle: 'none', margin: '0.5rem 0 0', padding: 0, display: 'grid', gap: '0.6rem' }}>
                {(rows || []).map((c) => {
                    const link = safeHttps(c.proof_url);
                    return (
                        <li key={c.id} style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
                            <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <button type="button" onClick={() => viewProfile(c.user_id)} style={{ ...ui.btnLink, color: 'var(--color-text-main)', fontSize: '0.92rem', textDecoration: 'none', fontWeight: 800 }}>
                                    {c.display_name || 'Someone'}
                                </button>
                                {c.verified && <span style={{ ...ui.chip, color: '#0984e3' }}>✓ Verified</span>}
                                <TrustBadge level={levelForScore(c.trust || 0)} size="sm" />
                                <span style={ui.chip}>{CLAIM_LABELS[c.status] || c.status}</span>
                            </div>
                            {(c.proof_note || link) && (
                                <div style={{ fontSize: '0.9rem', margin: '0.35rem 0', lineHeight: 1.45 }}>
                                    {c.proof_note && <div style={{ whiteSpace: 'pre-wrap' }}>{c.proof_note}</div>}
                                    {link && <a href={link} target="_blank" rel="noopener noreferrer nofollow ugc" style={{ fontWeight: 700 }}>Open proof ↗</a>}
                                </div>
                            )}
                            {c.status === 'submitted' && (
                                <div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.3rem' }}>
                                    <input aria-label="Note to them" maxLength={500} value={notes[c.id] || ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })}
                                        placeholder="Note (needed to ask for changes or turn it down)" style={ui.input} />
                                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                                        <button type="button" disabled={busy} onClick={() => act(c.id, 'approve')} style={ui.btnPrimary}>
                                            Confirm{mission.kind === 'paid' ? '' : ` (${formatReward(mission)})`}
                                        </button>
                                        <button type="button" disabled={busy} onClick={() => act(c.id, 'changes')} style={ui.btnGhost}>Ask for more</button>
                                        <button type="button" disabled={busy} onClick={() => act(c.id, 'reject')} style={ui.btnLink}>Turn down</button>
                                    </div>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export default function MissionCard({ mission: m, onChanged, defaultOpen = false, onShowOnMap, onCopy, distanceKm = null }) {
    const { user, isModerator } = useAppContext();
    const { ageBand, confirmAge } = usePlans();
    const [open, setOpen] = useState(defaultOpen);
    const [birthDate, setBirthDate] = useState('');
    const [askAge, setAskAge] = useState(false);
    const [proofUrl, setProofUrl] = useState('');
    const [proofNote, setProofNote] = useState('');
    const [reporting, setReporting] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [reason, setReason] = useState(REPORT_REASONS[0]);
    const [details, setDetails] = useState('');
    const [modNote, setModNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);

    const kind = MISSION_KINDS[m.kind] || MISSION_KINDS.volunteer;
    const cat = MISSION_CATEGORIES[m.category] || MISSION_CATEGORIES.other;
    const adultsOnly = m.kind === 'paid' || !m.is_remote;
    const isPoster = !!user && user.id === m.creator_id;
    const manage = !!m.can_manage && !!user;
    // Demo missions show what one looks like; there is nobody to do them with, so they are never offered.
    const canTake = !m.is_seed && !isPoster && m.status === 'open' && (!m.my_status || ['withdrawn', 'expired'].includes(m.my_status));
    const chip = STATUS_CHIPS[m.status];
    const spotsLeft = Math.max(0, (m.slots || 0) - (m.taken || 0));

    const run = async (fn, msg) => {
        setBusy(true); setError(''); setNotice('');
        try { await fn(); if (msg) setNotice(msg); onChanged?.(); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
    };

    const pick = { kind: 'mission', id: m.id, title: m.title, place: m.place_name || m.city || '', ends: m.deadline ? new Date(m.deadline).getTime() : null, adultsOnly };
    const claim = async () => {
        if (await run(() => claimMission(m.id), 'You\u2019re on it. Send proof here when you\u2019re done.')) showAfterJoin(pick);
    };

    const take = async () => {
        setError(''); setNotice('');
        if (!user) { rememberWanted(pick); askToJoin('Join to take this mission. It’s free.', { mission: m.id }); return; }
        if (adultsOnly && ageBand && ageBand !== '18+') {
            setError('In-person and paid missions are for adults (18+). Remote missions are open to you.');
            return;
        }
        if (adultsOnly && !ageBand) { setAskAge(true); setOpen(true); return; }
        await claim();
    };

    const confirmAndTake = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try {
            const band = await confirmAge(birthDate);
            setAskAge(false);
            if (band !== '18+') { setError('Thanks. In-person and paid missions are for adults, but remote missions are open to you.'); return; }
        } catch (err) { setError(err.message); return; } finally { setBusy(false); }
        await claim();
    };

    const sendProof = async (e) => {
        e.preventDefault();
        if (await run(() => submitProof(m.id, proofUrl.trim(), proofNote.trim()), 'Proof sent. The poster will confirm it.')) {
            setProofUrl(''); setProofNote('');
        }
    };

    return (
        <article id={`mission-${m.id}`} style={{ ...ui.card, borderLeft: `4px solid ${kind.color}` }}>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                <div style={{ fontSize: '1.6rem', lineHeight: 1 }} aria-hidden="true">{cat.emoji}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, lineHeight: 1.3 }}>
                            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
                                style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                                {m.title}
                            </button>
                        </h3>
                        <span style={{ ...ui.chip, color: kind.color === '#fdcb6e' ? '#b7791f' : kind.color, fontWeight: 800 }}>{kind.label}</span>
                        {chip && <span style={{ ...ui.chip, color: chip.color }}>{chip.text}</span>}
                        {m.my_status && <span style={{ ...ui.chip, color: 'var(--color-secondary)' }}>{CLAIM_LABELS[m.my_status]}</span>}
                        {manage && m.waiting_proofs > 0 && <span style={{ ...ui.chip, color: '#e17055' }}>{m.waiting_proofs} proof{m.waiting_proofs > 1 ? 's' : ''} to check</span>}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', marginTop: '0.2rem' }}>
                        {formatReward(m)}{m.kind === 'paid' ? ' · paid directly by the poster' : ''}
                    </div>
                    <div style={{ ...ui.muted, marginTop: '0.15rem' }}>
                        {m.is_remote ? '💻 Remote' : `📍 ${m.place_name ? `${m.place_name}, ` : ''}${m.city}`}
                        {distanceKm != null ? ` (${formatKm(distanceKm)})` : ''}
                        {` · ${EFFORTS[m.effort] || ''}`}
                        {` · ${spotsLeft} of ${m.slots} spot${m.slots > 1 ? 's' : ''} left`}
                        {m.status === 'open' || m.status === 'full' ? ` · ${daysLeft(m.deadline)}` : ''}
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem', alignItems: 'center' }}>
                        <span style={ui.chip}>{cat.emoji} {cat.label}</span>
                        {m.idea_title && (
                            <button type="button" onClick={() => openIdeaById(m.idea_id)} style={{ ...ui.chip, border: 'none', cursor: 'pointer', fontFamily: 'inherit', maxWidth: '100%', minWidth: 0 }}>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>💡 {m.idea_title}</span>
                            </button>
                        )}
                        {m.group_name && <span style={ui.chip}>🔮 {m.group_name}</span>}
                        {m.event_title && <span style={ui.chip}>📅 Part of {m.event_title}</span>}
                        {SHOW_EXAMPLE_LABELS && m.is_seed && <span style={ui.chip} title="An example mission from the World of Ideas team">Example</span>}
                    </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-end', flexShrink: 0 }}>
                    {canTake && <button type="button" disabled={busy} onClick={take} style={ui.btnPrimary}>Take it</button>}
                    {m.is_seed && onCopy && !isPoster && (
                        <button type="button" onClick={() => (user ? onCopy(m) : askToJoin('Join to run one like this near you. It\u2019s free.'))} style={ui.btnGhost}>Run one like this</button>
                    )}
                    {m.my_status === 'claimed' && (
                        <button type="button" disabled={busy} onClick={() => run(() => dropMission(m.id), 'Dropped. The spot is free for someone else.')} style={ui.btnGhost}>Drop</button>
                    )}
                    {onShowOnMap && !m.is_remote && m.lat != null && (
                        <button type="button" onClick={() => onShowOnMap(m)} style={ui.btnLink}>Show on map</button>
                    )}
                    <button type="button" onClick={() => setOpen(!open)} style={ui.btnLink}>{open ? 'Less' : manage ? 'Manage' : 'Details'}</button>
                </div>
            </div>

            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, fontSize: '0.86rem', marginTop: '0.5rem' }}>{notice}</div>}
            {error && <div role="alert" style={{ ...ui.error, marginTop: '0.5rem' }}>{error}</div>}

            {open && (
                <div style={{ marginTop: '0.8rem', paddingTop: '0.8rem', borderTop: '1px solid var(--color-border)', display: 'grid', gap: '0.6rem' }}>
                    {m.description && <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{m.description}</p>}
                    {m.proof_hint && <div style={{ fontSize: '0.88rem' }}><strong>Proof that counts:</strong> {m.proof_hint}</div>}
                    {m.kind === 'paid' && m.pay_note && <div style={{ fontSize: '0.88rem' }}><strong>How pay works:</strong> {m.pay_note}</div>}
                    {m.kind === 'reward' && m.escrow != null && (
                        <div style={{ ...ui.muted }}>🔒 {Number(m.escrow).toLocaleString()} coins are set aside for this mission and paid out as work is confirmed.</div>
                    )}
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.88rem' }}>
                        <span style={{ fontWeight: 700, color: 'var(--color-text-muted)' }}>Posted by</span>
                        {m.creator_name || 'Someone'}
                        {m.creator_verified && <span style={{ ...ui.chip, color: '#0984e3' }}>✓ Verified</span>}
                        <TrustBadge level={levelForScore(m.creator_trust || 0)} size="sm" />
                        <span style={ui.muted}>· {m.done} done</span>
                    </div>
                    {!m.is_remote && (
                        <div style={{ ...ui.muted, lineHeight: 1.5 }}>
                            Meet in public, bring a friend if you can, and tell someone where you'll be. Missions never need your home address.
                        </div>
                    )}

                    {askAge && (
                        <form onSubmit={confirmAndTake} style={{ display: 'grid', gap: '0.5rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)' }}>
                            <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' }}>
                                Date of birth <span style={{ ...ui.muted, fontWeight: 500 }}>In-person and paid missions are for adults. We only keep whether you're 13 to 17 or 18+, never the date.</span>
                                <input aria-label="Date of birth" type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} style={{ ...ui.input, maxWidth: '220px' }} />
                            </label>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="submit" disabled={busy || !birthDate} style={ui.btnPrimary}>Continue</button>
                                <button type="button" onClick={() => setAskAge(false)} style={ui.btnGhost}>Cancel</button>
                            </div>
                        </form>
                    )}

                    {m.my_status === 'claimed' && (
                        <form onSubmit={sendProof} style={{ display: 'grid', gap: '0.5rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)' }}>
                            <div style={{ fontWeight: 800 }}>Send proof</div>
                            {m.my_decision_note && <div style={{ fontSize: '0.86rem' }}><strong>The poster asked:</strong> {m.my_decision_note}</div>}
                            <input aria-label="Link to a photo or doc" type="url" pattern="https://.*" maxLength={500} value={proofUrl} onChange={(e) => setProofUrl(e.target.value)}
                                placeholder="https:// link to a photo, album or doc (optional)" style={ui.input} />
                            <textarea aria-label="What you did" maxLength={2000} value={proofNote} onChange={(e) => setProofNote(e.target.value)}
                                placeholder="What you did, and anything you counted or measured" style={{ ...ui.input, minHeight: '70px' }} />
                            <div><button type="submit" disabled={busy || (!proofUrl.trim() && !proofNote.trim())} style={ui.btnPrimary}>Send proof</button></div>
                        </form>
                    )}
                    {m.my_status === 'rejected' && m.my_decision_note && <div style={ui.muted}><strong>Poster's note:</strong> {m.my_decision_note}</div>}
                    {m.kind === 'paid' && !manage && (
                        <div style={{ ...ui.muted, lineHeight: 1.5 }}>
                            Pay is settled directly with the poster. A real poster never asks you to pay, buy a kit, or move to WhatsApp or Telegram. If they do, report it. <FieldGuideLink articleId="spot-scams" />
                        </div>
                    )}

                    {manage && (m.scan_flags || []).length > 0 && (
                        <div role="note" style={{ padding: '0.6rem 0.75rem', borderRadius: '10px', background: 'rgba(253,203,110,0.15)', border: '1px solid rgba(225,112,85,0.35)', fontSize: '0.86rem' }}>
                            <div style={{ fontWeight: 800, marginBottom: '0.25rem' }}>Held for a moderator because it:</div>
                            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>{m.scan_flags.map((f) => <li key={f}>{SCAN_FLAGS[f] || f}</li>)}</ul>
                        </div>
                    )}
                    {manage && m.review_note && <div style={ui.muted}><strong>Moderator:</strong> {m.review_note}</div>}

                    {isModerator && m.status === 'review' && (
                        <div style={{ display: 'grid', gap: '0.4rem', padding: '0.7rem', borderRadius: '12px', border: '1px solid var(--color-border)' }}>
                            <div style={{ fontWeight: 800 }}>Moderator review</div>
                            <input aria-label="Note to the poster" maxLength={500} value={modNote} onChange={(e) => setModNote(e.target.value)}
                                placeholder="Note to the poster (needed to remove)" style={ui.input} />
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="button" disabled={busy} onClick={() => run(() => reviewMission(m.id, true, modNote), 'Approved. It is live.')} style={ui.btnPrimary}>Approve</button>
                                <button type="button" disabled={busy} onClick={() => run(() => reviewMission(m.id, false, modNote), 'Removed. The poster was told why.')} style={ui.btnDanger}>Remove</button>
                            </div>
                        </div>
                    )}

                    {manage && ['open', 'full', 'review'].includes(m.status) && (
                        <div><button type="button" disabled={busy} onClick={() => run(() => cancelMission(m.id), 'Cancelled. Unused bounty coins are back in the wallet.')} style={ui.btnLink}>Cancel mission</button></div>
                    )}
                    {manage && m.status !== 'removed' && <Claims mission={m} onChanged={onChanged} />}
                    {['open', 'full', 'done'].includes(m.status) && <Gate feature="sponsors_grants"><MissionSponsors mission={m} manage={manage} /></Gate>}

                    {['open', 'full', 'done'].includes(m.status) && (
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <button type="button" onClick={() => setSharing(true)} style={ui.btnPrimary}>📣 Share</button>
                            <button type="button" onClick={async () => {
                                try { await navigator.clipboard.writeText(missionLink(m.id)); setNotice('Link copied. Share it with people nearby.'); }
                                catch { setNotice(missionLink(m.id)); }
                            }} style={ui.btnGhost}>🔗 Copy link</button>
                            {sharing && (
                                <Suspense fallback={null}>
                                    <ShareSheet kind="mission" id={m.id} data={m} isOwner={Boolean(isPoster)}
                                        title="Share this mission" onClose={() => setSharing(false)} />
                                </Suspense>
                            )}
                            {user && onCopy && !m.is_seed && (
                                <button type="button" onClick={() => onCopy(m)} style={ui.btnGhost}>
                                    {manage ? '🔁 Post it again' : m.is_remote ? '➕ Post one like this' : '➕ Run this in your area'}
                                </button>
                            )}
                        </div>
                    )}
                    {!manage && user && !isPoster && (
                        reporting ? (
                            <div style={{ display: 'grid', gap: '0.4rem' }}>
                                <select aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} style={ui.input}>
                                    {REPORT_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                                </select>
                                <input aria-label="Details" maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Anything else a moderator should know (optional)" style={ui.input} />
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button type="button" disabled={busy} onClick={async () => { if (await run(() => reportMission(m.id, reason, details), 'Thanks. A moderator will look at it.')) setReporting(false); }} style={ui.btnDanger}>Send report</button>
                                    <button type="button" onClick={() => setReporting(false)} style={ui.btnGhost}>Cancel</button>
                                </div>
                            </div>
                        ) : (
                            <div><button type="button" onClick={() => setReporting(true)} style={ui.btnLink}>Report this mission</button></div>
                        )
                    )}
                </div>
            )}
        </article>
    );
}
