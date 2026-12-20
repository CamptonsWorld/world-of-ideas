// Staff list of Raid Shields from the last 7 days, with an End button for live ones.
// Shown at the top of the Safety Queue. Hidden when there is nothing to show.
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { buildIdeaLink } from '../utils/deepLinks';

const KIND = { auto: 'Automatic', calm: 'Calm mode (page leader)', staff: 'Staff' };
const TYPE = { idea: 'Idea', discussion: 'Discussion', guide: 'Guide', group: 'Club' };

const RaidShieldAdmin = () => {
    const [rows, setRows] = useState([]);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        const { data, error: e } = await supabase.rpc('admin_raid_shields');
        if (!e) setRows(data || []);
    }, []);
    useEffect(() => { void load(); }, [load]);

    const end = async (r) => {
        setError('');
        const { error: e } = await supabase.rpc('set_calm_mode', { p_type: r.target_type, p_id: r.target_id, p_on: false });
        if (e) setError(e.message); else void load();
    };

    if (rows.length === 0) return null;
    return (
        <div style={{ padding: '0.8rem 1rem', border: '1px solid rgba(253,203,110,0.9)', borderRadius: '12px', background: 'rgba(253,203,110,0.1)' }}>
            <div style={{ fontWeight: 800, marginBottom: '0.4rem' }}>Raid Shield, last 7 days</div>
            <div style={{ display: 'grid', gap: '0.4rem' }}>
                {rows.map((r) => (
                    <div key={r.id} style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.86rem' }}>
                        <strong>{r.live ? 'On' : 'Ended'}</strong>
                        <span>{TYPE[r.target_type] || r.target_type}</span>
                        {r.target_type === 'idea'
                            ? <a href={buildIdeaLink(r.target_id)} target="_blank" rel="noreferrer">open</a>
                            : <code style={{ fontSize: '0.75rem' }}>{r.target_id.slice(0, 8)}</code>}
                        <span style={{ color: 'var(--color-text-muted)' }}>{KIND[r.kind] || r.kind}{r.reason ? `: ${r.reason}` : ''}</span>
                        <span style={{ color: 'var(--color-text-muted)' }}>{r.waiting} waiting</span>
                        <span style={{ color: 'var(--color-text-muted)' }}>until {new Date(r.ended_at || r.ends_at).toLocaleString()}</span>
                        {r.live && <button type="button" onClick={() => end(r)} style={{ borderRadius: '999px', border: '1px solid var(--color-border)', background: 'transparent', cursor: 'pointer', padding: '0.2rem 0.7rem', fontWeight: 700 }}>End now</button>}
                    </div>
                ))}
            </div>
            {error && <div style={{ color: 'var(--color-primary)', fontWeight: 600, marginTop: '0.4rem' }}>{error}</div>}
        </div>
    );
};

export default RaidShieldAdmin;
