// A slim strip above the home feed: the next flagship day, its countdown, a
// live "states lit" count for it, and one tap to the plan. Shows only while
// the flagship_missions switch is on.
//
// The count comes from flagship_states() (the same numbers as the big day's
// state board, so a state lights up from its first person and head counts
// never show here). It is read again every minute while the page is in view,
// and counts up when it changes. Until anyone real is in, the demo numbers
// stand in and the strip says "Example".
import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../features';
import { flagshipsInOrder, flagshipPhase, daysUntil } from '../../data/flagshipMissions';
import { stateName } from '../../data/usStates';
import { flagshipStates, getMyState } from '../../launch/api';
import { OPEN_FLAGSHIP_KEY } from './api';
import { SHOW_EXAMPLE_LABELS } from '../../data/exampleLabels.js';

const REFRESH_MS = 60 * 1000;

const prefersLessMotion = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

// The state board's totals for one big day, kept fresh while the page is visible.
export function useStatesLit(slug) {
    const [data, setData] = useState(null);
    useEffect(() => {
        if (!slug) return undefined;
        let live = true;
        const load = () => {
            if (document.visibilityState === 'hidden') return;
            flagshipStates(slug).then((d) => { if (live && d && d.total) setData(d); }).catch(() => { /* keep the last numbers */ });
        };
        load();
        const tick = setInterval(load, REFRESH_MS);
        document.addEventListener('visibilitychange', load);
        return () => { live = false; clearInterval(tick); document.removeEventListener('visibilitychange', load); };
    }, [slug]);
    return data;
}

// Counts up (or down) to a new number over about half a second.
export function useCountUp(value, ms = 700) {
    const [shown, setShown] = useState(value ?? 0);
    const from = useRef(0);
    useEffect(() => {
        if (value == null) return undefined;
        const start = from.current;
        from.current = value;
        if (start === value || prefersLessMotion() || typeof requestAnimationFrame !== 'function') { setShown(value); return undefined; }
        let raf = 0;
        const t0 = performance.now();
        const step = (now) => {
            const p = Math.min(1, (now - t0) / ms);
            const eased = 1 - (1 - p) ** 3;
            setShown(Math.round(start + (value - start) * eased));
            if (p < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [value, ms]);
    return shown;
}

// One short line about the viewer's own state (picked on a big day page or the
// daily question, and kept on this device only).
export const myStateLine = (data, code) => {
    if (!data || !code) return data && !data.example && data.lit === 0 ? 'Light up yours first' : 'Is yours lit?';
    const name = stateName(code);
    const s = (data.states || []).find((x) => x.code === code);
    if (!name) return 'Is yours lit?';
    if (s?.hosts > 0) return `${name} has a host`;
    if (s?.lit) return `${name} is lit`;
    return `Be the first in ${name}`;
};

export default function FlagshipBanner() {
    const { setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    const on = isOn('flagship_missions');
    const next = on ? flagshipsInOrder().find((m) => flagshipPhase(m) !== 'done') : null;
    const states = useStatesLit(next?.slug || null);
    const lit = useCountUp(states ? states.lit : null);
    if (!next) return null;

    const phase = flagshipPhase(next);
    const when = phase === 'live' ? 'Happening now' : daysUntil(next) === 1 ? 'Tomorrow' : `In ${daysUntil(next)} days`;
    const mine = states ? myStateLine(states, getMyState()) : '';
    // The bar follows the counted number, so it fills as the count goes up.
    const pct = states ? Math.min(100, (lit / states.total) * 100) : 0;
    const countText = states ? `${states.lit} of ${states.total} states lit` : '';
    const open = () => {
        try { localStorage.setItem(OPEN_FLAGSHIP_KEY, next.slug); } catch { /* private mode */ }
        setCurrentPage('flagship');
        setTimeout(() => window.dispatchEvent(new Event('woi-open-flagship')), 0);
    };
    const label = [`${next.name}: ${next.dateLabel}.`, states && `${SHOW_EXAMPLE_LABELS && states.example ? 'Example: ' : ''}${countText}.`, states && `${mine}.`, 'See the plan']
        .filter(Boolean).join(' ');
    return (
        <button type="button" onClick={open} aria-label={label} className="woi-flagship-banner"
            style={{
                display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', textAlign: 'left', cursor: 'pointer',
                fontFamily: 'inherit', color: 'var(--color-text-main)', margin: '0 0 1rem 0', padding: '0.8rem 1rem',
                borderRadius: 16, border: '1px solid var(--color-border)', borderLeft: `5px solid ${next.color}`,
                background: `linear-gradient(90deg, ${next.color}1f 0%, var(--bg-surface) 60%)`,
            }}>
            <span aria-hidden="true" style={{ fontSize: '1.7rem', lineHeight: 1 }}>{next.emoji}</span>
            <span style={{ display: 'grid', gap: 2, flex: 1, minWidth: 0 }}>
                <strong>{next.name} · <span style={{ fontWeight: 600 }}>{when}</span></strong>
                <span style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>{next.day}. {next.hook}</span>
                {states && (
                    <span aria-hidden="true" className="woi-states-lit" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.3rem 0.6rem', marginTop: 4, fontSize: '0.82rem' }}>
                        <span className="woi-live-dot" style={{ '--dot': next.color }} title="Live" />
                        <span style={{ position: 'relative', flex: '0 1 140px', minWidth: 80, height: 6, borderRadius: 99, background: 'var(--bg-pill, rgba(127,127,127,0.18))', overflow: 'hidden' }}>
                            <span style={{ position: 'absolute', inset: 0, width: `${pct}%`, background: next.color, borderRadius: 99 }} />
                        </span>
                        <span><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{lit}</strong> of {states.total} states lit</span>
                        <span style={{ fontWeight: 700 }}>{mine}</span>
                        {SHOW_EXAMPLE_LABELS && states.example && <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '1px 7px', borderRadius: 99, background: 'var(--bg-pill, rgba(127,127,127,0.18))' }}>Example</span>}
                    </span>
                )}
            </span>
            <span style={{ fontWeight: 800, fontSize: '0.85rem', whiteSpace: 'nowrap' }}>I’m in →</span>
        </button>
    );
}
