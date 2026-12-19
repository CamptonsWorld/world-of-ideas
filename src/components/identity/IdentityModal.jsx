import React, { useEffect } from 'react';

// Small modal shell shared by the identity dialogs.
const IdentityModal = ({ title, onClose, children, width = 520 }) => {
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
            style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
            <div style={{ width: '100%', maxWidth: width, maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-panel, white)', color: 'var(--color-text-main)', borderRadius: '18px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '1rem' }}>
                    <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800 }}>{title}</h2>
                    <button type="button" onClick={onClose} aria-label="Close" style={{ border: 'none', background: 'transparent', fontSize: '1.6rem', cursor: 'pointer', color: 'var(--color-text-muted)', lineHeight: 1 }}>&times;</button>
                </div>
                {children}
            </div>
        </div>
    );
};

export const fieldStyle = {
    width: '100%', boxSizing: 'border-box', padding: '0.6rem 0.75rem', borderRadius: '10px',
    border: '1px solid var(--color-border)', background: 'var(--bg-surface, white)', color: 'var(--color-text-main)',
    fontSize: '0.95rem', fontFamily: 'inherit'
};
export const labelStyle = { display: 'block', fontWeight: 700, fontSize: '0.85rem', margin: '0.9rem 0 0.35rem' };
export const hintStyle = { fontSize: '0.8rem', color: 'var(--color-text-muted)', lineHeight: 1.45 };
export const primaryButton = {
    padding: '0.65rem 1.2rem', borderRadius: '12px', border: 'none', background: 'var(--color-secondary, #7d5fff)',
    color: 'white', fontWeight: 800, cursor: 'pointer', fontSize: '0.95rem'
};
export const secondaryButton = {
    padding: '0.6rem 1rem', borderRadius: '12px', border: '1px solid var(--color-border)', background: 'var(--bg-panel, white)',
    color: 'var(--color-text-main)', fontWeight: 700, cursor: 'pointer', fontSize: '0.9rem'
};
export const errorBox = { marginTop: '0.9rem', padding: '0.65rem 0.8rem', borderRadius: '10px', background: 'rgba(231,76,60,0.1)', color: '#c0392b', fontSize: '0.88rem' };
export const okBox = { marginTop: '0.9rem', padding: '0.65rem 0.8rem', borderRadius: '10px', background: 'rgba(39,174,96,0.12)', color: '#1e8449', fontSize: '0.88rem' };

export default IdentityModal;
