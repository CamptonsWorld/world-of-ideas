// A profile's Trust: level, progress, what the points came from, the evidence,
// and skills vouched for by teammates. Anyone can see it; teammates can vouch.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import { useFeatures } from '../../features';
import { ui } from '../plan/ui';
import { getTrust, vouchSkill, unvouchSkill, reverseImpact, trustLevel, KIND_LABELS, openIdeaById } from './api';

export const TrustBadge = ({ level, size = 'md' }) => {
    const info = trustLevel(level);
    const small = size === 'sm';
    return (
        <span title={info.hint} style={{
            display: 'inline-flex', alignItems: 'center', gap: '0.3rem', borderRadius: '999px',
            padding: small ? '1px 8px' : '3px 10px', fontSize: small ? '0.7rem' : '0.78rem', fontWeight: 800,
            color: info.color, background: `${info.color}1a`, border: `1px solid ${info.color}55`, whiteSpace: 'nowrap',
        }}>
            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: info.color }} />
            {info.label}
        </span>
    );
};

const when = (iso) => {
    const d = new Date(iso);
    const days = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (days < 1) return 'today';
    if (days < 2) return 'yesterday';
    if (days < 30) return `${days} days ago`;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const Stat = ({ value, label }) => (
    <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-text-main)', lineHeight: 1.1 }}>{value}</div>
        <div style={{ ...ui.muted, fontSize: '0.78rem' }}>{label}</div>
    </div>
);

export default function TrustPanel({ userId, suggestedSkills = [] }) {
    const { user } = useAppContext();
    const spreadOn = useFeatures().isOn('spread_score');
    const [trust, setTrust] = useState(null);
    const [error, setError] = useState('');
    const [skill, setSkill] = useState('');
    const [busy, setBusy] = useState(false);
    const [reversing, setReversing] = useState(null);
    const [reason, setReason] = useState('');
    const isStaff = ['admin', 'moderator'].includes(user?.role);

    const load = useCallback(async () => {
        if (!userId) return;
        try {
            setTrust(await getTrust(userId));
            setError('');
        } catch (e) {
            setError(e.message);
        }
    }, [userId]);
    useEffect(() => { setTrust(null); load(); }, [load]);

    // Spread (sharing and upvoted comments) is shown here but kept out of Trust.
    const [spread, setSpread] = useState(null);
    useEffect(() => {
        let active = true;
        if (!userId) return undefined;
        supabase.from('profiles').select('spread_points').eq('id', userId).maybeSingle()
            .then(({ data }) => { if (active) setSpread(data?.spread_points ?? null); }, () => {});
        return () => { active = false; };
    }, [userId]);

    const run = async (fn) => {
        setBusy(true);
        setError('');
        try { await fn(); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    if (!trust) {
        return <div style={ui.muted}>{error || 'Loading Trust\u2026'}</div>;
    }

    const level = trustLevel(trust.level);
    const next = trust.next_level ? trustLevel(trust.next_level) : null;
    const progress = next ? Math.min(100, Math.round(((trust.score - level.at) / (next.at - level.at)) * 100)) : 100;
    const counts = trust.counts || {};
    const mineSkills = new Set((trust.skills || []).filter((s) => s.mine).map((s) => s.skill));
    const suggestions = [...new Set(suggestedSkills.map((s) => String(s).replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase()).filter((s) => s.length >= 2))]
        .filter((s) => !mineSkills.has(s)).slice(0, 6);

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ ...ui.card, display: 'grid', gap: '0.9rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <TrustBadge level={trust.level} />
                    <span style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--color-text-main)' }}>Trust {trust.score}</span>
                    <span style={ui.muted}>{level.hint}</span>
                </div>
                {next && (
                    <div>
                        <div style={{ height: 8, borderRadius: 999, background: 'var(--bg-pill)', overflow: 'hidden' }}>
                            <div style={{ width: `${progress}%`, height: '100%', background: level.color }} />
                        </div>
                        <div style={{ ...ui.muted, fontSize: '0.78rem', marginTop: '0.3rem' }}>
                            {next.at - trust.score} more to {next.label}
                        </div>
                    </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.75rem' }}>
                    <Stat value={trust.points_30d} label="Impact points, last 30 days" />
                    <Stat value={counts.task_done || 0} label="Tasks confirmed" />
                    <Stat value={counts.milestone_done || 0} label="Milestones reached" />
                    <Stat value={counts.review || 0} label="Work they confirmed" />
                    {(counts.volunteer_hours || 0) > 0 && <Stat value={counts.volunteer_hours} label="Volunteer shifts" />}
                    {spreadOn && spread > 0 && <Stat value={spread} label="Spread: people brought in, upvoted comments" />}
                </div>
                <div style={{ ...ui.muted, fontSize: '0.78rem' }}>
                    Trust only counts work someone else confirmed. Votes and coins never count, and points from the last
                    12 months count double what older ones do.
                </div>
            </div>

            <div style={ui.card}>
                <h4 style={ui.sectionTitle}>Skills teammates vouch for</h4>
                {(trust.skills || []).length === 0 ? (
                    <div style={ui.muted}>No vouches yet. People who have worked with them on an idea can add one.</div>
                ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                        {trust.skills.map((s) => (
                            <span key={s.skill} style={{ ...ui.chip, fontSize: '0.8rem', color: 'var(--color-text-main)' }}>
                                {s.skill} <strong>{'\u00d7'}{s.n}</strong>
                                {s.mine && (
                                    <button type="button" style={{ ...ui.btnLink, fontSize: '0.72rem' }} disabled={busy}
                                        onClick={() => run(() => unvouchSkill(userId, s.skill))}
                                        aria-label={`Take back your vouch for ${s.skill}`}>undo</button>
                                )}
                            </span>
                        ))}
                    </div>
                )}
                {trust.can_vouch && (
                    <form style={{ display: 'grid', gap: '0.5rem', marginTop: '0.8rem' }}
                        onSubmit={(e) => { e.preventDefault(); if (skill.trim()) run(async () => { await vouchSkill(userId, skill); setSkill(''); }); }}>
                        <div style={{ ...ui.muted, fontSize: '0.8rem' }}>You've worked together. What are they good at?</div>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <input style={{ ...ui.input, flex: 1 }} value={skill} maxLength={40} placeholder="A skill, like design or organizing"
                                aria-label="Skill to vouch for" onChange={(e) => setSkill(e.target.value)} />
                            <button type="submit" style={ui.btnPrimary} disabled={busy || !skill.trim()}>Vouch</button>
                        </div>
                        {suggestions.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                {suggestions.map((s) => (
                                    <button key={s} type="button" style={{ ...ui.chip, cursor: 'pointer', border: 'none' }}
                                        onClick={() => setSkill(s)}>+ {s}</button>
                                ))}
                            </div>
                        )}
                    </form>
                )}
            </div>

            <div style={ui.card}>
                <h4 style={ui.sectionTitle}>Where the points came from</h4>
                {(trust.recent || []).length === 0 ? (
                    <div style={ui.muted}>Nothing confirmed yet. Points arrive when someone else confirms a finished task.</div>
                ) : (
                    <div style={{ display: 'grid' }}>
                        {trust.recent.map((e) => (
                            <div key={e.id} style={{ display: 'grid', gap: '0.3rem', padding: '0.6rem 0', borderTop: '1px solid var(--color-border)' }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem', flexWrap: 'wrap' }}>
                                    <strong style={{ color: 'var(--color-secondary)', minWidth: '3.2rem' }}>+{e.points}</strong>
                                    <span style={{ fontWeight: 700, color: 'var(--color-text-main)' }}>{KIND_LABELS[e.kind] || e.kind}</span>
                                    {e.note && <span style={{ color: 'var(--color-text-main)' }}>{'\u201c'}{e.note}{'\u201d'}</span>}
                                </div>
                                <div style={{ ...ui.muted, fontSize: '0.78rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingLeft: '3.8rem' }}>
                                    {e.idea_title && (
                                        <button type="button" style={{ ...ui.btnLink, fontSize: '0.78rem' }} onClick={() => openIdeaById(e.idea_id)}>{e.idea_title}</button>
                                    )}
                                    {e.confirmed_by_name && <span>confirmed by {e.confirmed_by_name}</span>}
                                    <span>{when(e.created_at)}</span>
                                    {isStaff && reversing !== e.id && (
                                        <button type="button" style={{ ...ui.btnLink, fontSize: '0.78rem' }} onClick={() => { setReversing(e.id); setReason(''); }}>Reverse</button>
                                    )}
                                </div>
                                {isStaff && reversing === e.id && (
                                    <form style={{ display: 'flex', gap: '0.5rem', paddingLeft: '3.8rem' }}
                                        onSubmit={(ev) => { ev.preventDefault(); run(async () => { await reverseImpact(e.id, reason); setReversing(null); }); }}>
                                        <input style={{ ...ui.input, flex: 1 }} value={reason} placeholder="Why are these points being removed?"
                                            aria-label="Reason for reversing" onChange={(ev) => setReason(ev.target.value)} />
                                        <button type="submit" style={ui.btnDanger} disabled={busy || !reason.trim()}>Remove points</button>
                                        <button type="button" style={ui.btnGhost} onClick={() => setReversing(null)}>Cancel</button>
                                    </form>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
            {error && <div style={ui.error}>{error}</div>}
        </div>
    );
}
