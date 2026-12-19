import React from 'react';
import { GROUPS, setVariant } from './variants';

// Floating picker for the card / post / create-flow mockups. Shows on the dev
// server, or on any build once ?card=, ?post=, ?flow= or ?mockups is in the URL.
const VariantSwitcher = () => {
    const params = new URLSearchParams(window.location.search);
    const visible = import.meta.env.DEV || params.has('mockups') || GROUPS.some((g) => params.has(g.key));
    const [open, setOpen] = React.useState(true);
    if (!visible) return null;

    const current = (g) => {
        const v = params.get(g.key);
        return g.options.find((o) => o.id === v) || g.options[0];
    };

    return (
        <div className="mk-switcher" role="region" aria-label="Layout mockups">
            <button type="button" className="mk-switcher-toggle" onClick={() => setOpen((o) => !o)}>
                Mockups {open ? '▾' : '▸'}
            </button>
            {open && GROUPS.map((g) => {
                const active = current(g);
                return (
                    <div key={g.key} className="mk-switcher-group">
                        <div className="mk-switcher-label">{g.label}</div>
                        <div className="mk-switcher-list">
                            {g.options.map((o) => (
                                <button
                                    key={o.id}
                                    type="button"
                                    className={`mk-switcher-btn ${o.id === active.id ? 'active' : ''}`}
                                    onClick={() => setVariant(g.key, o.id)}
                                    title={o.blurb}
                                >
                                    {o.label}
                                </button>
                            ))}
                        </div>
                        {active.id !== 'current' && <div className="mk-switcher-blurb">{active.blurb}</div>}
                    </div>
                );
            })}
        </div>
    );
};

export default VariantSwitcher;
