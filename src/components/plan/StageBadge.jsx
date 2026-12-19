import React from 'react';

export const STAGES = {
    spark: { label: 'Spark', color: '#c08b00', hint: 'Just posted. Help shape it with comments, forks and critiques.' },
    shaped: { label: 'Shaped', color: '#6c5ce7', hint: 'Has a goal. Next it needs milestones and tasks.' },
    planned: { label: 'Planned', color: '#0984e3', hint: 'Has a plan with tasks anyone can pick up.' },
    active: { label: 'Active', color: '#00a884', hint: 'People beyond the founder are getting work done.' },
    proven: { label: 'Proven', color: '#27ae60', hint: 'A milestone has been confirmed with evidence.' },
    paused: { label: 'Paused', color: '#7f8c8d', hint: 'The stewards have paused this plan.' },
};

const StageBadge = ({ stage, size = 'md' }) => {
    const s = STAGES[stage] || STAGES.spark;
    const small = size === 'sm';
    return (
        <span
            title={s.hint}
            style={{
                display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                padding: small ? '2px 7px' : '4px 9px', borderRadius: '6px',
                fontSize: small ? '0.65rem' : '0.7rem', fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase',
                color: s.color, background: `${s.color}1f`, border: `1px solid ${s.color}40`,
            }}
        >
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: s.color }} />
            {s.label}
        </span>
    );
};

export default StageBadge;
