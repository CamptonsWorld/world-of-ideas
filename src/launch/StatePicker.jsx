// A US state picker that remembers your choice on this device. Optional:
// "Outside the US" leaves it empty.
import React from 'react';
import { ui } from '../components/plan/ui';
import { STATES_ALPHA } from '../data/usStates';

export default function StatePicker({ value, onChange, label = 'Your state', hint = '(optional: it lights up your state)', compact = false }) {
    return (
        <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', fontWeight: 700, maxWidth: compact ? 240 : 360 }}>
            <span>{label} {hint && <span style={{ ...ui.muted, fontWeight: 500 }}>{hint}</span>}</span>
            <select value={value || ''} onChange={(e) => onChange(e.target.value)} style={ui.input} aria-label={label}>
                <option value="">Outside the US, or skip</option>
                {STATES_ALPHA.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
        </label>
    );
}
