// One open role: details, applying (with the age step for paid and in-person
// roles), reporting, the team's applicant list, and the moderator's review.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { CATEGORIES } from '../../data/categories';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { TrustBadge } from '../impact/TrustPanel';
import { openIdeaById, levelForScore } from '../impact/api';
import RoleForm from './RoleForm';
import {
    DURATIONS, SCAN_FLAGS, REPORT_REASONS, formatPay,
    listApplications, applyToRole, withdrawApplication, decideApplication, completeRoleWork,
    closeRole, reviewRole, reportRole,
} from './api';
import { askToJoin } from '../../auth/joinPrompt';

const APP_LABELS = {
    applied: 'Applied', shortlisted: 'Shortlisted', accepted: 'Accepted', declined: 'Not this time',
    withdrawn: 'Withdrawn', completed: 'Work confirmed',
};
const STATUS_CHIPS = {
    review: { text: 'Waiting for a moderator', color: '#e17055' },
    filled: { text: 'Filled', color: '#27ae60' },
    closed: { text: 'Closed', color: 'var(--color-text-muted)' },
    removed: { text: 'Removed', color: 'var(--color-primary)' },
};
const categoryLabel = (id) => CATEGORIES.find((c) => c.id === id) || null;

function Applicants({ role, onChanged }) {
    const { viewProfile } = useAppContext();
    const [rows, setRows] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        try { setRows(await listApplications(role.id)); setError(''); } catch (e) { setError(e.message); }
    }, [role.id]);
    useEffect(() => { void load(); }, [load]);

    const act = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); await load(); onChanged?.(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    return (
        <div style={{ marginTop: '0.8rem', padding: '0.8rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
            <div style={{ fontWeight: 800 }}>Applicants</div>
            {rows === null && <div style={ui.muted}>Loading…</div>}
            {rows && rows.length === 0 && <div style={{ ...ui.muted, marginTop: '0.3rem' }}>No applications yet. Share the role with people who'd be good at it.</div>}
            <ul style={{ listStyle: 'none', margin: '0.5rem 0 0', padding: 0, display: 'grid', gap: '0.6rem' }}>
                {(rows || []).map((a) => (
                    <li key={a.id} style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
                        <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            <button type="button" onClick={() => viewProfile(a.applicant_id)} style={{ ...ui.btnLink, color: 'var(--color-text-main)', fontSize: '0.92rem', textDecoration: 'none', fontWeight: 800 }}>
                                {a.display_name || 'Someone'}
                            </button>
                            {a.verified && <span title="Verified identity" style={{ ...ui.chip, color: '#0984e3' }}>✓ Verified</span>}
                            <TrustBadge level={levelForScore(a.trust || 0)} size="sm" />
                            <span style={ui.chip}>{APP_LABELS[a.status] || a.status}</span>
                            {(a.vouched_skills || []).map((s) => <span key={s} style={ui.chip}>👍 {s}</span>)}
                        </div>
                        <div style={{ fontSize: '0.9rem', margin: '0.35rem 0', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>{a.message}</div>
                        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                            {a.status === 'applied' && <button type="button" disabled={busy} onClick={() => act(() => decideApplication(a.id, 'shortlisted'))} style={ui.btnGhost}>Shortlist</button>}
                            {['applied', 'shortlisted'].includes(a.status) && (
                                <>
                                    <button type="button" disabled={busy} onClick={() => act(() => decideApplication(a.id, 'accepted'))} style={ui.btnPrimary}>Accept</button>
                                    <button type="button" disabled={busy} onClick={() => act(() => decideApplication(a.id, 'declined'))} style={ui.btnLink}>Decline</button>
                                </>
                            )}
                            {a.status === 'accepted' && (
                                <button type="button" disabled={busy} onClick={() => act(() => completeRoleWork(a.id))} style={ui.btnPrimary}>
                                    Confirm work done{role.kind === 'volunteer' ? ' (+50 points)' : ''}
                                </button>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
            {error && <div role="alert" style={{ ...ui.error, marginTop: '0.4rem' }}>{error}</div>}
            <div style={{ ...ui.muted, marginTop: '0.6rem' }}>Accepted people join the {role.idea_id ? 'crew' : 'club'}. Keep conversations in World of Ideas messages until you've met.</div>
        </div>
    );
}

export default function RoleCard({ role, onChanged, defaultOpen = false, compact = false }) {
    const { user, isModerator } = useAppContext();
    const { ageBand, confirmAge } = usePlans();
    const [open, setOpen] = useState(defaultOpen);
    const [applying, setApplying] = useState(false);
    const [message, setMessage] = useState('');
    const [birthDate, setBirthDate] = useState('');
    const [reporting, setReporting] = useState(false);
    const [reason, setReason] = useState(REPORT_REASONS[0]);
    const [details, setDetails] = useState('');
    const [editing, setEditing] = useState(false);
    const [modNote, setModNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);

    const paid = role.kind === 'paid';
    const adultsOnly = paid || !role.is_remote;
    const isPoster = !!user && user.id === role.poster_id;
    const manage = !!role.can_manage && !!user;
    const canApply = !!user && !isPoster && role.status === 'open' && (!role.my_status || role.my_status === 'withdrawn');
    const cat = categoryLabel(role.category);
    const chip = STATUS_CHIPS[role.status];

    const run = async (fn, msg) => {
        setBusy(true); setError(''); setNotice('');
        try { await fn(); if (msg) setNotice(msg); onChanged?.(); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
    };

    const startApply = () => {
        setError(''); setNotice('');
        if (!user) { askToJoin('Join to apply for this role.', { role: role.id }); return; }
        if (adultsOnly && ageBand && ageBand !== '18+') {
            setError(`${paid ? 'Paid' : 'In-person'} roles are for adults (18+). Remote volunteer roles are open to you.`);
            return;
        }
        setApplying(true);
        setOpen(true);
    };

    const submitApply = async (e) => {
        e.preventDefault();
        if (adultsOnly && !ageBand) {
            setBusy(true); setError('');
            try {
                const band = await confirmAge(birthDate);
                if (band !== '18+') {
                    setApplying(false);
                    setError('Thanks. Paid and in-person roles are for adults, but remote volunteer roles are open to you.');
                    return;
                }
            } catch (err) { setError(err.message); return; } finally { setBusy(false); }
        }
        if (await run(() => applyToRole(role.id, message), 'Sent. The team will get back to you here.')) {
            setApplying(false);
            setMessage('');
        }
    };

    if (editing) {
        return <RoleForm role={role} onCancel={() => setEditing(false)} onDone={(r) => {
            setEditing(false);
            setNotice(r?.status === 'review' ? 'Saved. It looks like something a moderator should check, so it is paused until they do.' : 'Saved.');
            onChanged?.();
        }} />;
    }

    return (
        <article id={`role-${role.id}`} style={{ ...ui.card, padding: compact ? '0.8rem 0.9rem' : ui.card.padding }}>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, lineHeight: 1.3 }}>
                            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
                                style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                                {role.title}
                            </button>
                        </h3>
                        <span style={{ ...ui.chip, color: paid ? '#0984e3' : '#27ae60', fontWeight: 800 }}>{paid ? 'Paid' : 'Volunteer'}</span>
                        {chip && <span style={{ ...ui.chip, color: chip.color }}>{chip.text}</span>}
                        {role.my_status && <span style={{ ...ui.chip, color: 'var(--color-secondary)' }}>{APP_LABELS[role.my_status]}</span>}
                    </div>
                    {paid && <div style={{ fontWeight: 700, fontSize: '0.9rem', marginTop: '0.2rem' }}>{formatPay(role)}</div>}
                    <div style={{ ...ui.muted, marginTop: '0.15rem' }}>
                        {role.is_remote ? '💻 Remote' : `📍 ${role.city}`}
                        {role.hours_per_week ? ` · ${Number(role.hours_per_week)} h a week` : ''}
                        {` · ${DURATIONS[role.duration] || ''}`}
                        {role.openings > 1 ? ` · ${role.openings} people` : ''}
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem', alignItems: 'center' }}>
                        {(role.skills || []).map((s) => <span key={s} style={ui.chip}>{s}</span>)}
                        {role.idea_title && !compact && (
                            <button type="button" onClick={() => openIdeaById(role.idea_id)} style={{ ...ui.chip, border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
                                💡 {role.idea_title}
                            </button>
                        )}
                        {role.group_name && <span style={ui.chip}>🔮 {role.group_name}</span>}
                        {cat && !compact && <span style={ui.chip}>{cat.icon} {cat.label}</span>}
                    </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-end', flexShrink: 0 }}>
                    {canApply && !applying && <button type="button" disabled={busy} onClick={startApply} style={ui.btnPrimary}>Apply</button>}
                    {['applied', 'shortlisted'].includes(role.my_status) && (
                        <button type="button" disabled={busy} onClick={() => run(() => withdrawApplication(role.id), 'Application withdrawn.')} style={ui.btnGhost}>Withdraw</button>
                    )}
                    <button type="button" onClick={() => setOpen(!open)} style={ui.btnLink}>{open ? 'Less' : manage ? 'Manage' : 'Details'}</button>
                </div>
            </div>

            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, fontSize: '0.86rem', marginTop: '0.5rem' }}>{notice}</div>}
            {error && <div role="alert" style={{ ...ui.error, marginTop: '0.5rem' }}>{error}</div>}

            {open && (
                <div style={{ marginTop: '0.8rem', paddingTop: '0.8rem', borderTop: '1px solid var(--color-border)', display: 'grid', gap: '0.5rem' }}>
                    {role.description && <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{role.description}</p>}
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.88rem' }}>
                        <span style={{ fontWeight: 700, color: 'var(--color-text-muted)' }}>Posted by</span>
                        {role.poster_name || 'Someone'}
                        {role.poster_verified && <span title="Verified identity" style={{ ...ui.chip, color: '#0984e3' }}>✓ Verified</span>}
                        <TrustBadge level={levelForScore(role.poster_trust || 0)} size="sm" />
                        <span style={ui.muted}>· {role.applicants} applied</span>
                    </div>

                    {applying && (
                        <form onSubmit={submitApply} style={{ display: 'grid', gap: '0.5rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)' }}>
                            <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' }}>Why you're a good fit
                                <textarea required maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)}
                                    placeholder="What you've done before, what you'd like to learn, and how much time you have." style={{ ...ui.input, minHeight: '80px' }} />
                            </label>
                            {adultsOnly && !ageBand && (
                                <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' }}>
                                    Date of birth <span style={{ ...ui.muted, fontWeight: 500 }}>{paid ? 'Paid' : 'In-person'} roles are for adults. We only keep whether you're 13 to 17 or 18+, never the date.</span>
                                    <input aria-label="Date of birth" type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} style={{ ...ui.input, maxWidth: '220px' }} />
                                </label>
                            )}
                            <div style={{ ...ui.muted, lineHeight: 1.5 }}>
                                A real team never asks you to pay to apply, buy a kit, or move to WhatsApp or Telegram. If they do, report the role. <FieldGuideLink articleId="spot-scams" />
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="submit" disabled={busy || !message.trim()} style={ui.btnPrimary}>Send application</button>
                                <button type="button" onClick={() => setApplying(false)} style={ui.btnGhost}>Cancel</button>
                            </div>
                        </form>
                    )}

                    {manage && (role.scan_flags || []).length > 0 && (
                        <div role="note" style={{ padding: '0.6rem 0.75rem', borderRadius: '10px', background: 'rgba(253,203,110,0.15)', border: '1px solid rgba(225,112,85,0.35)', fontSize: '0.86rem' }}>
                            <div style={{ fontWeight: 800, marginBottom: '0.25rem' }}>Held for a moderator because it:</div>
                            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>{role.scan_flags.map((f) => <li key={f}>{SCAN_FLAGS[f] || f}</li>)}</ul>
                        </div>
                    )}
                    {manage && role.review_note && <div style={{ ...ui.muted }}><strong>Moderator:</strong> {role.review_note}</div>}

                    {isModerator && role.status === 'review' && (
                        <div style={{ display: 'grid', gap: '0.4rem', padding: '0.7rem', borderRadius: '12px', border: '1px solid var(--color-border)' }}>
                            <div style={{ fontWeight: 800 }}>Moderator review</div>
                            <input aria-label="Note to the poster" maxLength={500} value={modNote} onChange={(e) => setModNote(e.target.value)}
                                placeholder="Note to the poster (needed to remove)" style={ui.input} />
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="button" disabled={busy} onClick={() => run(() => reviewRole(role.id, true, modNote), 'Approved. It is live.')} style={ui.btnPrimary}>Approve</button>
                                <button type="button" disabled={busy} onClick={() => run(() => reviewRole(role.id, false, modNote), 'Removed. The poster was told why.')} style={ui.btnDanger}>Remove</button>
                            </div>
                        </div>
                    )}

                    {manage && role.status !== 'removed' && (
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button type="button" onClick={() => setEditing(true)} style={ui.btnGhost}>Edit</button>
                            {role.status === 'open' && <button type="button" disabled={busy} onClick={() => run(() => closeRole(role.id, 'filled'), 'Marked filled.')} style={ui.btnGhost}>Mark filled</button>}
                            {role.status === 'open' && <button type="button" disabled={busy} onClick={() => run(() => closeRole(role.id, 'closed'), 'Closed.')} style={ui.btnLink}>Close</button>}
                            {['filled', 'closed'].includes(role.status) && <button type="button" disabled={busy} onClick={() => run(() => closeRole(role.id, 'open'), 'Open again.')} style={ui.btnGhost}>Reopen</button>}
                        </div>
                    )}
                    {manage && role.status !== 'removed' && <Applicants role={role} onChanged={onChanged} />}

                    {!manage && user && !isPoster && (
                        reporting ? (
                            <div style={{ display: 'grid', gap: '0.4rem' }}>
                                <select aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} style={ui.input}>
                                    {REPORT_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                                </select>
                                <input aria-label="Details" maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Anything else a moderator should know (optional)" style={ui.input} />
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button type="button" disabled={busy} onClick={async () => { if (await run(() => reportRole(role.id, reason, details), 'Thanks. A moderator will look at it.')) setReporting(false); }} style={ui.btnDanger}>Send report</button>
                                    <button type="button" onClick={() => setReporting(false)} style={ui.btnGhost}>Cancel</button>
                                </div>
                            </div>
                        ) : (
                            <div><button type="button" onClick={() => setReporting(true)} style={ui.btnLink}>Report this role</button></div>
                        )
                    )}
                </div>
            )}
        </article>
    );
}
