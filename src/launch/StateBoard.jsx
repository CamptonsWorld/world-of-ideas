// The every-state board on a big day: all 50 states plus DC on a tile map.
// Grey = nobody yet, light = people are in, full color = a host has a crew
// there. Head counts show from 3 people (under that: "a few"). Until anyone
// real is in, the demo set stands in and the board says so.
import React, { useEffect, useMemo, useState } from 'react';
import { ui } from '../components/plan/ui';
import { US_STATES, stateName } from '../data/usStates';
import { flagshipStates } from './api';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';

const COLS = 12;
const ROWS = 8;

export const stateLine = (s) => {
    if (!s) return '';
    if (s.hosts > 0) return `${s.name}: ${s.people ? `${s.people} people in` : 'people are in'}, ${s.hosts === 1 ? 'a host is ready' : `${s.hosts} hosts ready`}.`;
    if (s.lit) return `${s.name}: ${s.people ? `${s.people} people are in` : 'a few people are in'}. It needs a host.`;
    return `${s.name}: nobody yet. Be the first.`;
};

export default function StateBoard({ slug, color = '#2e7d32', refreshKey = 0, myState = '', onPickState, onShare }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [picked, setPicked] = useState(myState || '');

    useEffect(() => {
        let live = true;
        flagshipStates(slug).then((d) => { if (live) { setData(d); setError(''); } }).catch((e) => { if (live) setError(e.message); });
        return () => { live = false; };
    }, [slug, refreshKey]);
    useEffect(() => { if (myState) setPicked(myState); }, [myState]);

    const byCode = useMemo(() => Object.fromEntries((data?.states || []).map((s) => [s.code, s])), [data]);
    const sel = picked ? (byCode[picked] || { code: picked, name: stateName(picked), lit: false, hosts: 0 }) : null;

    if (error) return <div style={ui.error}>Couldn’t load the state board: {error}</div>;
    if (!data) return <div style={ui.muted}>Loading the state board…</div>;

    const tileStyle = (s) => {
        const base = {
            display: 'grid', placeItems: 'center', aspectRatio: '1 / 1', borderRadius: 8, fontWeight: 800,
            fontSize: 'clamp(0.55rem, 1.6vw, 0.8rem)', cursor: 'pointer', fontFamily: 'inherit', padding: 0,
            border: picked === s.code ? '2px solid var(--color-text-main)' : '1px solid var(--color-border)',
        };
        if (s.hosts > 0) return { ...base, background: color, color: '#fff' };
        if (s.lit) return { ...base, background: `${color}55`, color: 'var(--color-text-main)' };
        return { ...base, background: 'var(--bg-pill)', color: 'var(--color-text-muted)' };
    };

    const remaining = data.total - data.lit;
    return (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0.4rem 1.2rem' }}>
                <div><strong style={{ fontSize: '1.6rem' }}>{data.lit}</strong> <span style={ui.muted}>of {data.total} states lit</span></div>
                <div><strong style={{ fontSize: '1.2rem' }}>{data.hosted}</strong> <span style={ui.muted}>with a host</span></div>
                {SHOW_EXAMPLE_LABELS && data.example && <span style={ui.chip}>Example shading from demo crews, until real people join</span>}
            </div>
            <div role="group" aria-label="States on the board" style={{ display: 'grid', gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${ROWS}, auto)`, gap: 4, maxWidth: 620 }}>
                {US_STATES.map((st) => {
                    const s = byCode[st.code] || { ...st, lit: false, hosts: 0 };
                    return (
                        <button key={st.code} type="button" onClick={() => setPicked(st.code)} title={stateLine({ ...s, name: st.name })}
                            aria-label={stateLine({ ...s, name: st.name })} aria-pressed={picked === st.code}
                            style={{ ...tileStyle(s), gridRow: st.row + 1, gridColumn: st.col + 1 }}>
                            {st.code}
                        </button>
                    );
                })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.8rem', alignItems: 'center', ...ui.muted }}>
                <span><span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: 'var(--bg-pill)', border: '1px solid var(--color-border)', verticalAlign: 'middle' }} /> Nobody yet</span>
                <span><span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: `${color}55`, verticalAlign: 'middle' }} /> People are in</span>
                <span><span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: color, verticalAlign: 'middle' }} /> Has a host</span>
            </div>
            {sel && (
                <div style={{ display: 'grid', gap: '0.5rem', padding: '0.75rem', borderRadius: 12, background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
                    <strong>{stateLine(sel)}</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                        {onPickState && <button type="button" onClick={() => onPickState(sel.code)} style={ui.btnPrimary}>I’m in from {sel.name}</button>}
                        {onShare && (
                            <button type="button" onClick={() => onShare(sel.lit
                                ? `${sel.name} is lit up. Help it get a host:`
                                : `${sel.name} has nobody yet. Be the first:`)} style={ui.btnGhost}>
                                Ask people in {sel.name}
                            </button>
                        )}
                    </div>
                </div>
            )}
            {data.top.length > 0 && (
                <div style={{ display: 'grid', gap: '0.3rem' }}>
                    <div style={{ fontWeight: 800 }}>Busiest states</div>
                    <ol style={{ margin: 0, paddingLeft: '1.2rem', display: 'grid', gap: '0.2rem' }}>
                        {data.top.map((t) => <li key={t.code}>{t.name} <span style={ui.muted}>· {t.people} people</span></li>)}
                    </ol>
                </div>
            )}
            {remaining > 0 && onShare && (
                <button type="button" onClick={() => onShare(`We have ${data.lit} of ${data.total} states. Help us light up the rest:`)} style={{ ...ui.btnGhost, justifySelf: 'start' }}>
                    Help light up the other {remaining}
                </button>
            )}
        </div>
    );
}
