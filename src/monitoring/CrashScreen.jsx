import React from 'react';

// Shown instead of a blank page when a screen crashes. The error has already
// been sent to monitoring; reloading almost always gets people going again.
const CrashScreen = ({ resetError }) => (
    <div role="alert" style={{
        minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: '1rem', padding: '2rem', textAlign: 'center', fontFamily: 'inherit', color: 'var(--color-text-main, #222)'
    }}>
        <div style={{ fontSize: '2.5rem' }} aria-hidden="true">🛠️</div>
        <h2 style={{ margin: 0 }}>Something went wrong on this page</h2>
        <p style={{ margin: 0, color: 'var(--color-text-muted, #666)', maxWidth: 420 }}>
            We&apos;ve been told about it. Reload to carry on; your ideas and votes are saved.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button onClick={() => window.location.reload()} style={{ padding: '0.7rem 1.2rem', borderRadius: 12, border: 'none', background: 'var(--color-primary, #C9644A)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                Reload
            </button>
            {resetError && (
                <button onClick={() => { resetError(); window.location.assign('/'); }} style={{ padding: '0.7rem 1.2rem', borderRadius: 12, border: '1px solid var(--color-border, #ddd)', background: 'transparent', color: 'inherit', fontWeight: 700, cursor: 'pointer' }}>
                    Go home
                </button>
            )}
        </div>
    </div>
);

export default CrashScreen;
