// Shared inline styles for the plan and join components, using the app's CSS variables.
const base = {
    borderRadius: '999px', fontFamily: 'inherit', fontWeight: 700, fontSize: '0.85rem',
    padding: '0.45rem 0.95rem', cursor: 'pointer', lineHeight: 1.2,
};

export const ui = {
    btnPrimary: { ...base, background: 'var(--color-secondary)', color: 'white', border: '1px solid var(--color-secondary)' },
    btnGhost: { ...base, background: 'transparent', color: 'var(--color-text-main)', border: '1px solid var(--color-border)' },
    btnDanger: { ...base, background: 'transparent', color: 'var(--color-primary)', border: '1px solid var(--color-primary)' },
    btnLink: {
        background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit',
        fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-muted)', textDecoration: 'underline',
    },
    chip: {
        display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '2px 8px', borderRadius: '999px',
        fontSize: '0.72rem', fontWeight: 600, background: 'var(--bg-pill)', color: 'var(--color-text-muted)', whiteSpace: 'nowrap',
    },
    input: {
        width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.75rem', borderRadius: '10px',
        border: '1px solid var(--color-border)', background: 'var(--bg-app)', color: 'var(--color-text-main)',
        fontFamily: 'inherit', fontSize: '0.9rem',
    },
    card: {
        background: 'var(--bg-surface)', border: '1px solid var(--color-border)', borderRadius: '16px', padding: '1rem 1.1rem',
    },
    sectionTitle: { margin: '0 0 0.6rem 0', fontSize: '1.05rem', fontWeight: 800, color: 'var(--color-text-main)' },
    muted: { color: 'var(--color-text-muted)', fontSize: '0.85rem' },
    error: { color: 'var(--color-primary)', fontSize: '0.82rem', fontWeight: 600 },
};

export const SIZE_LABELS = { hour: 'About an hour', day: 'About a day', week: 'About a week' };
