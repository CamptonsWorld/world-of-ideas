import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { buildIdeaLink, buildProfileLink } from '../utils/deepLinks';
import { fetchModerationQueue, moderateTarget } from './moderationApi';

const KIND_LABELS = {
    idea: 'Idea',
    idea_comment: 'Idea comment',
    discussion: 'Discussion',
    discussion_comment: 'Discussion comment',
    guide: 'Guide',
    guide_comment: 'Guide comment',
    group: 'Club',
    profile: 'Profile',
};

const ago = (ts) => {
    const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
};

// Staff view of open reports: one card per reported thing, most reported first.
const ModerationQueue = ({ onChanged }) => {
    const { banUser } = useAppContext();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busyKey, setBusyKey] = useState(null);
    const [confirmKey, setConfirmKey] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        const res = await fetchModerationQueue(200);
        setItems(res.items);
        setError(res.success ? '' : res.reason);
        setLoading(false);
    }, []);

    useEffect(() => { void load(); }, [load]);

    const keyOf = (it) => `${it.target_type}:${it.target_id}`;

    const act = async (it, action) => {
        const key = keyOf(it);
        setBusyKey(key);
        setError('');
        const res = await moderateTarget(it.target_type, it.target_id, action);
        setBusyKey(null);
        setConfirmKey(null);
        if (!res.success) { setError(res.reason); return; }
        setItems(prev => prev.filter(x => keyOf(x) !== key));
        onChanged?.();
    };

    const ban = async (it) => {
        const key = `ban:${it.author_id}`;
        if (confirmKey !== key) { setConfirmKey(key); return; }
        setBusyKey(key);
        const res = await banUser(it.author_id, `Reported: ${(it.reasons || []).join(', ')}`.slice(0, 500));
        setBusyKey(null);
        setConfirmKey(null);
        if (!res?.success) { setError(res?.reason || 'Could not ban this account.'); return; }
        setItems(prev => prev.map(x => (x.author_id === it.author_id ? { ...x, author_banned: true } : x)));
    };

    if (loading && items.length === 0) {
        return <div style={{ color: 'var(--color-text-muted)' }}>Loading reports…</div>;
    }

    return (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
                <div style={{ color: 'var(--color-text-muted)' }}>
                    {items.length === 0 ? 'Nothing reported right now.' : `${items.length} reported ${items.length === 1 ? 'thing' : 'things'}, most reported first.`}
                </div>
                <button onClick={() => void load()} disabled={loading} style={chip(false)}>{loading ? 'Refreshing…' : 'Refresh'}</button>
            </div>
            {error && <div role="alert" style={{ color: '#d63031' }}>{error}</div>}

            {items.map(it => {
                const key = keyOf(it);
                const busy = busyKey === key;
                const confirmingRemove = confirmKey === `remove:${key}`;
                const link = it.idea_id ? buildIdeaLink(it.idea_id)
                    : it.target_type === 'profile' ? buildProfileLink(it.target_id) : null;
                const canRemove = it.target_type !== 'profile' && it.still_exists;
                return (
                    <div key={key} style={{ padding: '1rem', border: '1px solid var(--color-border)', borderRadius: '12px', background: 'var(--bg-card)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <span style={pill('rgba(99,110,114,0.12)', 'var(--color-text-main)')}>{KIND_LABELS[it.target_type] || it.target_type}</span>
                            <span style={pill(it.report_count >= 3 ? 'rgba(214,48,49,0.14)' : 'rgba(253,203,110,0.25)', it.report_count >= 3 ? '#d63031' : 'var(--color-text-main)')}>
                                {it.report_count} {it.report_count === 1 ? 'report' : 'reports'}
                            </span>
                            {(it.reasons || []).map(r => <span key={r} style={pill('transparent', 'var(--color-text-muted)', true)}>{r}</span>)}
                            <span style={{ marginLeft: 'auto', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>last {ago(it.last_reported_at)}</span>
                        </div>

                        <div style={{ marginTop: '0.7rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {it.still_exists ? (it.preview || <em style={{ color: 'var(--color-text-muted)' }}>No text</em>) : <em style={{ color: 'var(--color-text-muted)' }}>Already deleted by its author.</em>}
                        </div>

                        <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                            by {it.author_name || 'unknown'}
                            {it.author_banned && <span style={{ marginLeft: '0.4rem', color: '#d63031', fontWeight: 700 }}>banned</span>}
                            {link && <> · <a href={link} target="_blank" rel="noopener noreferrer">open</a></>}
                        </div>

                        {(it.details || []).length > 0 && (
                            <ul style={{ margin: '0.6rem 0 0', paddingLeft: '1.1rem', fontSize: '0.88rem', color: 'var(--color-text-main)' }}>
                                {it.details.map((d, i) => <li key={i} style={{ marginBottom: '0.2rem' }}>"{d}"</li>)}
                            </ul>
                        )}

                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem', flexWrap: 'wrap' }}>
                            {canRemove && (
                                confirmingRemove ? (
                                    <>
                                        <button disabled={busy} onClick={() => void act(it, 'remove')} style={chip(true)}>{busy ? 'Removing…' : 'Yes, remove it'}</button>
                                        <button disabled={busy} onClick={() => setConfirmKey(null)} style={chip(false)}>Keep it</button>
                                    </>
                                ) : (
                                    <button disabled={busy} onClick={() => setConfirmKey(`remove:${key}`)} style={chip(true)}>Remove</button>
                                )
                            )}
                            <button disabled={busy} onClick={() => void act(it, 'dismiss')} style={chip(false)}>
                                {it.still_exists ? 'Dismiss reports' : 'Close reports'}
                            </button>
                            {it.author_id && !it.author_banned && (
                                <button disabled={busyKey === `ban:${it.author_id}`} onClick={() => void ban(it)} style={chip(false, true)}>
                                    {confirmKey === `ban:${it.author_id}` ? `Confirm ban of ${it.author_name || 'author'}` : 'Ban author'}
                                </button>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

const pill = (bg, color, outline = false) => ({
    fontSize: '0.75rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: bg, color,
    border: outline ? '1px solid var(--color-border)' : 'none',
});

const chip = (primary, danger = false) => ({
    padding: '0.4rem 0.9rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem',
    border: primary ? 'none' : `1px solid ${danger ? 'rgba(214,48,49,0.5)' : 'var(--color-border)'}`,
    background: primary ? '#d63031' : 'transparent',
    color: primary ? '#fff' : (danger ? '#d63031' : 'var(--color-text-main)'),
});

export default ModerationQueue;
