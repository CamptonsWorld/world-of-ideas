// A slim strip above the home feed: the next flagship day, its countdown and
// one tap to the plan. Shows only while the flagship_missions switch is on.
import React from 'react';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../features';
import { flagshipsInOrder, flagshipPhase, daysUntil } from '../../data/flagshipMissions';
import { OPEN_FLAGSHIP_KEY } from './api';

export default function FlagshipBanner() {
    const { setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    if (!isOn('flagship_missions')) return null;
    const next = flagshipsInOrder().find((m) => flagshipPhase(m) !== 'done');
    if (!next) return null;
    const phase = flagshipPhase(next);
    const when = phase === 'live' ? 'Happening now' : daysUntil(next) === 1 ? 'Tomorrow' : `In ${daysUntil(next)} days`;
    const open = () => {
        try { localStorage.setItem(OPEN_FLAGSHIP_KEY, next.slug); } catch { /* private mode */ }
        setCurrentPage('flagship');
        setTimeout(() => window.dispatchEvent(new Event('woi-open-flagship')), 0);
    };
    return (
        <button type="button" onClick={open} aria-label={`${next.name}: ${next.dateLabel}. See the plan`}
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
            </span>
            <span style={{ fontWeight: 800, fontSize: '0.85rem', whiteSpace: 'nowrap' }}>I’m in →</span>
        </button>
    );
}
