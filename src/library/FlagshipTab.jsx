// The Blueprint tab on a flagship idea's page: a link to the Library and the full plan.
import React from 'react';
import { getFlagship } from '../data/library/flagships';
import FlagshipPlan from './FlagshipPlan';

export default function FlagshipTab({ slug, onOpenInLibrary }) {
    const plan = getFlagship(slug);
    if (!plan) return null;
    return (
        <div>
            <div className="lib-idea-banner">
                <span style={{ fontSize: 26 }} aria-hidden="true">{plan.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>Flagship {plan.kind === 'invention' ? 'invention' : 'plan'}</strong>
                    <div style={{ fontSize: '0.85rem', opacity: 0.85 }}>Blueprint, budget and five-year financials. Move the slider to size it for your town, then download the sheets.</div>
                </div>
                <button type="button" className="ds-btn ds-btn-secondary is-sm" onClick={onOpenInLibrary}>Open in Library</button>
            </div>
            <FlagshipPlan plan={plan} compact />
        </div>
    );
}
