// Raid Shield on one page (idea, discussion, guide or club).
//   * Everyone sees a short banner while Calm mode is on.
//   * The page's leaders can turn Calm mode on or off (a few times a month).
//   * Leaders, members with Helper Trust and moderators see how many newcomer
//     posts are waiting and release them one by one.
// Database: supabase/migrations/20261229000000_raid_shield_and_follow_through.sql
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

const box = {
    border: '1px solid rgba(253,203,110,0.9)', background: 'rgba(253,203,110,0.12)', borderRadius: '12px',
    padding: '0.7rem 0.9rem', marginBottom: '1rem', fontSize: '0.88rem', color: 'var(--color-text-main)',
};
const linkBtn = {
    background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit',
    fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-text-main)', textDecoration: 'underline',
};
const pillBtn = {
    borderRadius: '999px', border: '1px solid var(--color-border)', background: 'transparent', cursor: 'pointer',
    padding: '0.3rem 0.8rem', fontWeight: 700, fontSize: '0.8rem', color: 'var(--color-text-main)', fontFamily: 'inherit',
};

const until = (iso) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

const RaidShieldPanel = ({ targetType, targetId, onReleased }) => {
    const [state, setState] = useState(null);
    const [queue, setQueue] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        if (!targetId) return;
        const { data, error: e } = await supabase.rpc('fetch_raid_shield', { p_type: targetType, p_id: targetId });
        if (!e) setState(data);
    }, [targetType, targetId]);

    useEffect(() => { void load(); }, [load]);

    const act = async (fn) => {
        setBusy(true); setError('');
        try {
            const { error: e } = await fn();
            if (e) throw e;
            await load();
            return true;
        } catch (e) {
            setError(e.message || 'Something went wrong.');
            return false;
        } finally {
            setBusy(false);
        }
    };

    const openQueue = async () => {
        setBusy(true); setError('');
        const { data, error: e } = await supabase.rpc('fetch_shield_queue', { p_type: targetType, p_id: targetId });
        setBusy(false);
        if (e) { setError(e.message); return; }
        setQueue(data || []);
    };

    const release = async (row) => {
        const done = await act(() => supabase.rpc('release_shield_post', { p_post_type: row.post_type, p_post_id: row.post_id }));
        if (done) {
            setQueue((q) => (q || []).filter((r) => r.post_id !== row.post_id));
            onReleased?.();
        }
    };

    const setCalm = (on) => act(() => supabase.rpc('set_calm_mode', { p_type: targetType, p_id: targetId, p_on: on }));

    if (!state) return null;
    const { active, ends_at: endsAt, waiting = 0, can_manage: canManage, can_release: canRelease, calm_left: calmLeft, kind } = state;
    if (!active && !canManage && !(canRelease && waiting > 0)) return null;

    return (
        <div style={box} role={active ? 'status' : undefined}>
            {active ? (
                <div>
                    <strong>Calm mode is on until {until(endsAt)}.</strong>{' '}
                    Lots of new visitors arrived at once, so posts from accounts under {state.new_account_days} days old wait for a member to
                    release them, and everyone can post once every {state.slow_mode_minutes} minutes here. Nothing has been removed, and any view is welcome.
                </div>
            ) : (
                <div>
                    <strong>Calm mode</strong>{' '}
                    <span style={{ color: 'var(--color-text-muted)' }}>
                        If a crowd of new accounts shows up here, you can slow things down for 24 hours. {calmLeft} use{calmLeft === 1 ? '' : 's'} left this month.
                    </span>
                </div>
            )}

            <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                {canManage && !active && calmLeft > 0 && (
                    <button type="button" disabled={busy} style={pillBtn} onClick={() => setCalm(true)}>Turn on Calm mode</button>
                )}
                {canManage && active && kind === 'calm' && (
                    <button type="button" disabled={busy} style={pillBtn} onClick={() => setCalm(false)}>Turn off</button>
                )}
                {canRelease && waiting > 0 && !queue && (
                    <button type="button" disabled={busy} style={linkBtn} onClick={openQueue}>{waiting} post{waiting === 1 ? '' : 's'} from new accounts waiting: review</button>
                )}
            </div>

            {queue && (
                <ul style={{ listStyle: 'none', margin: '0.6rem 0 0', padding: 0, display: 'grid', gap: '0.5rem' }}>
                    {queue.length === 0 && <li style={{ color: 'var(--color-text-muted)' }}>Nothing is waiting.</li>}
                    {queue.map((row) => (
                        <li key={row.post_id} style={{ background: 'var(--bg-surface)', border: '1px solid var(--color-border)', borderRadius: '10px', padding: '0.5rem 0.7rem' }}>
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                                {row.author_name || 'New member'} · {new Date(row.created_at).toLocaleString()}
                            </div>
                            <div style={{ whiteSpace: 'pre-wrap', marginBottom: '0.4rem' }}>{row.excerpt}</div>
                            <button type="button" disabled={busy} style={pillBtn} onClick={() => release(row)}>Release</button>
                            <span style={{ marginLeft: '0.6rem', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                                Release anything made in good faith, even if you disagree. Use Report for rule breaks.
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {error && <div style={{ color: 'var(--color-primary)', fontWeight: 600, marginTop: '0.4rem' }}>{error}</div>}
        </div>
    );
};

export default RaidShieldPanel;
