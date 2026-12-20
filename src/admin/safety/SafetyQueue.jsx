import React, { useCallback, useEffect, useState } from 'react';
import { buildIdeaLink, buildProfileLink } from '@/utils/deepLinks';
import RaidShieldAdmin from './RaidShieldAdmin';
import { CATEGORY_LABELS, SEVERITY_LABELS, categoryLabel, fetchSafetyQueue, moderateContent } from '@/safety/safetyApi';

const KIND_LABELS = {
    idea: 'Idea',
    idea_comment: 'Idea comment',
    discussion: 'Discussion',
    discussion_comment: 'Discussion comment',
    guide: 'Guide',
    guide_comment: 'Guide comment',
    group: 'Club',
    group_post: 'Club post',
    group_chat_message: 'Club chat',
    chat_message: 'Idea chat',
    message: 'Direct message',
    profile: 'Profile',
};

const SEVERITY_COLORS = { 5: '#6c1d1d', 4: '#d63031', 3: '#e17055', 2: '#fdcb6e', 1: '#b2bec3' };

const ago = (ts) => {
    const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
};

// Staff queue: every reported or automatically flagged thing, most serious
// first. One decision per item: keep it up or remove it, with or without a strike.
const SafetyQueue = ({ onChanged }) => {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        const res = await fetchSafetyQueue(200);
        setItems(res.items);
        setError(res.success ? '' : res.reason);
        setLoading(false);
    }, []);

    useEffect(() => { void load(); }, [load]);

    const keyOf = (it) => `${it.target_type}:${it.target_id}`;
    const done = (it) => { setItems((prev) => prev.filter((x) => keyOf(x) !== keyOf(it))); onChanged?.(); };

    const heldCount = items.filter((i) => i.held).length;
    const urgent = items.filter((i) => i.severity >= 5).length;

    return (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
            <RaidShieldAdmin />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                <div style={{ color: 'var(--color-text-muted)' }}>
                    {loading && items.length === 0 ? 'Loading…'
                        : items.length === 0 ? 'Nothing to review right now.'
                            : `${items.length} to review${heldCount ? `, ${heldCount} hidden until you decide` : ''}${urgent ? `, ${urgent} urgent` : ''}. Most serious first.`}
                </div>
                <button onClick={() => void load()} disabled={loading} style={chip()}>{loading ? 'Refreshing…' : 'Refresh'}</button>
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                Keep it up if it doesn't break a rule, even if it's rude or unpopular. Child sexual content must also be reported to NCMEC at report.cybertip.org.
            </div>
            {error && <div role="alert" style={{ color: '#d63031' }}>{error}</div>}
            {items.map((it) => <QueueItem key={keyOf(it)} it={it} onDone={() => done(it)} onError={setError} />)}
        </div>
    );
};

const QueueItem = ({ it, onDone, onError }) => {
    const [category, setCategory] = useState('');
    const [strike, setStrike] = useState('none');
    const [notes, setNotes] = useState('');
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(null);

    const link = it.idea_id ? buildIdeaLink(it.idea_id) : it.target_type === 'profile' ? buildProfileLink(it.target_id) : null;
    const canRemove = it.target_type !== 'profile' && it.still_exists;

    const decide = async (action) => {
        const key = `${action}:${strike}`;
        if ((action === 'remove' || strike !== 'none') && confirming !== key) { setConfirming(key); return; }
        setBusy(true);
        const res = await moderateContent({ targetType: it.target_type, targetId: it.target_id, action, category: category || null, strike, notes });
        setBusy(false);
        setConfirming(null);
        if (!res.success) { onError(res.reason); return; }
        onDone();
    };

    const sev = it.severity || 1;
    const strikeLabel = strike === 'severe' ? ' and ban the author' : strike === 'strike' ? ' and give a strike' : '';

    return (
        <div style={{ padding: '1rem', border: '1px solid var(--color-border)', borderLeft: `5px solid ${SEVERITY_COLORS[sev]}`, borderRadius: '12px', background: 'var(--bg-card)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span style={pill(SEVERITY_COLORS[sev], '#fff')}>{SEVERITY_LABELS[sev]}</span>
                <span style={pill('rgba(99,110,114,0.12)', 'var(--color-text-main)')}>{KIND_LABELS[it.target_type] || it.target_type}</span>
                {it.held && <span style={pill('rgba(253,203,110,0.35)', '#7a4b00')}>Hidden until you decide</span>}
                {(it.categories || []).map((c) => <span key={c} style={pill('transparent', 'var(--color-text-main)', true)}>{categoryLabel(c)}</span>)}
                <span style={{ marginLeft: 'auto', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{ago(it.last_at)}</span>
            </div>

            <div style={{ marginTop: '0.7rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 6, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {it.still_exists ? (it.preview || <em style={{ color: 'var(--color-text-muted)' }}>No text</em>) : <em style={{ color: 'var(--color-text-muted)' }}>Already deleted.</em>}
            </div>

            <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                by {it.author_name || 'unknown'}{it.author_handle ? ` (@${it.author_handle})` : ''}
                {it.author_banned && <b style={{ marginLeft: '0.4rem', color: '#d63031' }}>banned</b>}
                {it.author_active_strikes > 0 && <span style={{ marginLeft: '0.4rem' }}>· {it.author_active_strikes} active {it.author_active_strikes === 1 ? 'strike' : 'strikes'}</span>}
                {link && <> · <a href={link} target="_blank" rel="noopener noreferrer">open</a></>}
            </div>

            <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
                {it.report_count > 0 && <div>{it.report_count} {it.report_count === 1 ? 'report' : 'reports'}: {(it.reasons || []).join(', ')}</div>}
                {(it.flag_rules || []).length > 0 && <div>Automatic check: {it.flag_rules.join(', ')}</div>}
            </div>
            {(it.categories || []).includes('self_harm') && (
                <div style={{ marginTop: '0.4rem', fontSize: '0.85rem', padding: '0.4rem 0.6rem', borderRadius: '8px', background: 'rgba(0,184,148,0.12)' }}>
                    The author was sent support resources. Self-harm talk isn't against the rules: keep it up unless it breaks another rule, and never give a strike for it.
                </div>
            )}
            {(it.details || []).length > 0 && (
                <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.1rem', fontSize: '0.86rem' }}>
                    {it.details.map((d, i) => <li key={i}>"{d}"</li>)}
                </ul>
            )}

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Rule broken" style={select}>
                    <option value="">Rule: the most serious one raised</option>
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <select value={strike} onChange={(e) => { setStrike(e.target.value); setConfirming(null); }} aria-label="Strike" style={select}>
                    <option value="none">No strike</option>
                    <option value="strike">Give a strike (next step on the ladder)</option>
                    <option value="severe">Severe: ban now</option>
                </select>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note to the author (optional)" maxLength={300} style={{ ...select, flex: '1 1 180px' }} />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                <button disabled={busy} onClick={() => void decide('release')} style={chip(false)}>
                    {confirming === `release:${strike}` ? `Confirm: keep it up${strikeLabel}` : (it.held ? 'Keep it up (unhide)' : 'Keep it up')}
                </button>
                {canRemove && (
                    <button disabled={busy} onClick={() => void decide('remove')} style={chip(true)}>
                        {busy ? 'Working…' : confirming === `remove:${strike}` ? `Confirm: remove${strikeLabel}` : 'Remove'}
                    </button>
                )}
                {confirming && <button disabled={busy} onClick={() => setConfirming(null)} style={chip(false)}>Cancel</button>}
            </div>
        </div>
    );
};

const select = { padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid var(--color-border)', background: 'var(--bg-panel)', color: 'var(--color-text-main)', fontSize: '0.85rem' };

const pill = (bg, color, outline = false) => ({
    fontSize: '0.75rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: bg, color,
    border: outline ? '1px solid var(--color-border)' : 'none',
});

const chip = (primary = false) => ({
    padding: '0.4rem 0.9rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem',
    border: primary ? 'none' : '1px solid var(--color-border)',
    background: primary ? '#d63031' : 'transparent',
    color: primary ? '#fff' : 'var(--color-text-main)',
});

export default SafetyQueue;
