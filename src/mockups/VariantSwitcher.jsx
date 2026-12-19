import React from 'react';
import { VARIANTS, getVariant, setVariant } from './variants';

// Floating picker for the layout mockups. Shown on the dev server, or on any
// build when ?variant= is in the URL. Keys: [ and ] step through variants.
const VariantSwitcher = () => {
    const current = getVariant();
    const [open, setOpen] = React.useState(true);
    const visible = import.meta.env.DEV || new URLSearchParams(window.location.search).has('variant');

    React.useEffect(() => {
        if (!visible) return undefined;
        const onKey = (e) => {
            const tag = (e.target?.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
            if (e.key !== '[' && e.key !== ']') return;
            const i = VARIANTS.findIndex((v) => v.id === current);
            const next = VARIANTS[(i + (e.key === ']' ? 1 : -1) + VARIANTS.length) % VARIANTS.length];
            setVariant(next.id);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [current, visible]);

    if (!visible) return null;
    const active = VARIANTS.find((v) => v.id === current);

    return (
        <div className="mk-switcher" role="region" aria-label="Layout mockups">
            <button type="button" className="mk-switcher-toggle" onClick={() => setOpen((o) => !o)}>
                Mockup: <b>{active.label}</b> {open ? '▾' : '▸'}
            </button>
            {open && (
                <>
                    <div className="mk-switcher-list">
                        {VARIANTS.map((v) => (
                            <button
                                key={v.id}
                                type="button"
                                className={`mk-switcher-btn ${v.id === current ? 'active' : ''}`}
                                onClick={() => setVariant(v.id)}
                                title={v.blurb}
                            >
                                {v.label}
                            </button>
                        ))}
                    </div>
                    <div className="mk-switcher-blurb">{active.blurb} <span className="mk-switcher-keys">[ ] to step</span></div>
                </>
            )}
        </div>
    );
};

export default VariantSwitcher;
