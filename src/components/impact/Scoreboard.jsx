// The do-good scoreboard: impact points for people, clubs and cities, this
// week, this month or all time, optionally for one cause.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { CATEGORIES, THEMES, categoriesInTheme } from '../../data/categories';
import { ui } from '../plan/ui';
import { getScoreboard, getMyImpact } from './api';

const PERIODS = [
    { id: 'week', label: 'This week' },
    { id: 'month', label: 'This month' },
    { id: 'all', label: 'All time' },
];
const SCOPES = [
    { id: 'people', label: 'People' },
    { id: 'clubs', label: 'Clubs' },
    { id: 'cities', label: 'Cities' },
];

export const Segmented = ({ options, value, onChange, label }) => (
    <div role="tablist" aria-label={label} style={{ display: 'inline-flex', background: 'var(--bg-pill)', borderRadius: '999px', padding: 3, gap: 2 }}>
        {options.map((o) => (
            <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}
                style={{
                    border: 'none', borderRadius: '999px', padding: '0.35rem 0.85rem', fontFamily: 'inherit',
                    fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
                    background: value === o.id ? 'var(--bg-panel)' : 'transparent',
                    color: value === o.id ? 'var(--color-text-main)' : 'var(--color-text-muted)',
                    boxShadow: value === o.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}>{o.label}</button>
        ))}
    </div>
);

export const Avatar = ({ src, name }) => {
    const isImage = typeof src === 'string' && /^https?:\/\//.test(src);
    if (isImage) return <img src={src} alt="" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />;
    return (
        <span aria-hidden="true" style={{
            width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'inline-flex', alignItems: 'center',
            justifyContent: 'center', background: 'var(--bg-pill)', fontWeight: 800, color: 'var(--color-text-muted)',
        }}>{src || String(name || '?').slice(0, 1).toUpperCase()}</span>
    );
};

export default function Scoreboard() {
    const { user, viewProfile } = useAppContext();
    const [period, setPeriod] = useState('week');
    const [scope, setScope] = useState('people');
    const [category, setCategory] = useState('');
    const [rows, setRows] = useState(null);
    const [me, setMe] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        setRows(null);
        setError('');
        getScoreboard({ period, scope, category: category || null, limit: 50 })
            .then((r) => { if (active) setRows(r); })
            .catch((e) => { if (active) { setRows([]); setError(e.message); } });
        return () => { active = false; };
    }, [period, scope, category]);

    useEffect(() => {
        let active = true;
        if (!user?.id) { setMe(null); return undefined; }
        getMyImpact(period).then((m) => { if (active) setMe(m); }).catch(() => {});
        return () => { active = false; };
    }, [user?.id, period]);

    const periodLabel = PERIODS.find((p) => p.id === period).label.toLowerCase();

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ ...ui.card, display: 'grid', gap: '0.4rem' }}>
                <div style={{ fontWeight: 800, color: 'var(--color-text-main)', fontSize: '1.05rem' }}>Points for doing good</div>
                <div style={ui.muted}>
                    Impact points come only from work someone else confirmed: tasks and milestones finished, and other
                    people's work checked. Votes and coins never count, and points can't be bought or traded.
                </div>
                {me && (
                    <div style={{ marginTop: '0.3rem', fontWeight: 700, color: 'var(--color-text-main)' }}>
                        You: {me.points} points {periodLabel}
                        {me.points > 0 ? `, #${me.rank} of ${me.ranked}` : '. Take a task from "Needs you" to get on the board.'}
                    </div>
                )}
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
                <Segmented label="Who" options={SCOPES} value={scope} onChange={setScope} />
                <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Cause"
                    style={{ ...ui.input, width: 'auto', borderRadius: '999px', padding: '0.4rem 0.8rem' }}>
                    <option value="">Every cause</option>
                    {THEMES.map((t) => <optgroup key={t.id} label={t.label}>{categoriesInTheme(t.id).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>)}
                </select>
            </div>

            {rows === null ? (
                <div style={ui.muted}>Loading the scoreboard{'\u2026'}</div>
            ) : rows.length === 0 ? (
                <div style={{ ...ui.card, ...ui.muted }}>
                    {error || `No confirmed work ${periodLabel} yet${category ? ' for this cause' : ''}.`}
                </div>
            ) : (
                <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.5rem' }}>
                    {rows.map((r) => {
                        const isMe = scope === 'people' && r.id === user?.id;
                        const clickable = scope === 'people';
                        return (
                            <li key={`${scope}-${r.id}`}>
                                <button type="button" disabled={!clickable} onClick={() => clickable && viewProfile?.(r.id)}
                                    style={{
                                        ...ui.card, width: '100%', display: 'flex', alignItems: 'center', gap: '0.8rem', textAlign: 'left',
                                        cursor: clickable ? 'pointer' : 'default', fontFamily: 'inherit', color: 'inherit',
                                        padding: '0.7rem 1rem', borderColor: isMe ? 'var(--color-secondary)' : 'var(--color-border)',
                                    }}>
                                    <span style={{
                                        width: '2rem', textAlign: 'right', fontWeight: 800, flexShrink: 0,
                                        color: r.rank <= 3 ? 'var(--color-secondary)' : 'var(--color-text-muted)',
                                    }}>{r.rank}</span>
                                    <Avatar src={r.avatar} name={r.name} />
                                    <span style={{ flex: 1, minWidth: 0 }}>
                                        <span style={{ display: 'block', fontWeight: 700, color: 'var(--color-text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {r.name || 'Someone'}{isMe ? ' (you)' : ''}
                                        </span>
                                        <span style={{ ...ui.muted, fontSize: '0.78rem' }}>
                                            {r.actions} confirmed {r.actions === 1 ? 'action' : 'actions'}
                                            {scope !== 'people' ? ` by ${r.people} ${r.people === 1 ? 'person' : 'people'}` : ''}
                                        </span>
                                    </span>
                                    <span style={{ textAlign: 'right', flexShrink: 0 }}>
                                        <span style={{ display: 'block', fontWeight: 800, fontSize: '1.15rem', color: 'var(--color-text-main)' }}>{r.points}</span>
                                        <span style={{ ...ui.muted, fontSize: '0.72rem' }}>points</span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
            )}
        </div>
    );
}
