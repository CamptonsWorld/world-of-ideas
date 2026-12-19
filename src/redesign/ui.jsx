// Small building blocks for the redesigned screens. Styling lives in ds.css.
import React from 'react';
import { Search } from 'lucide-react';

const cx = (...parts) => parts.filter(Boolean).join(' ');

export const Page = ({ children, className, style }) => (
    <div className={cx('ds-page', className)} style={style}>{children}</div>
);

export const PageHeader = ({ eyebrow, title, subtitle, actions }) => (
    <header className="ds-page-header">
        <div style={{ minWidth: 0 }}>
            {eyebrow && <p className="ds-eyebrow">{eyebrow}</p>}
            <h1 className="ds-h1">{title}</h1>
            {subtitle && <p className="ds-sub">{subtitle}</p>}
        </div>
        {actions && <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>{actions}</div>}
    </header>
);

export const Section = ({ title, action, onAction, children, style }) => (
    <section className="ds-section" style={style}>
        {(title || action) && (
            <div className="ds-section-head">
                {title && <h2 className="ds-h2">{title}</h2>}
                {action && <button type="button" className="ds-link" onClick={onAction}>{action}</button>}
            </div>
        )}
        {children}
    </section>
);

export const Card = ({ children, quiet, flush, className, style, onClick }) => (
    <div className={cx('ds-card', quiet && 'is-quiet', flush && 'is-flush', className)} style={style} onClick={onClick}>{children}</div>
);

export const Button = ({ kind = 'secondary', size, block, className, children, ...rest }) => (
    <button type="button" className={cx('ds-btn', `ds-btn-${kind}`, size === 'sm' && 'is-sm', block && 'is-block', className)} {...rest}>
        {children}
    </button>
);

export const Chip = ({ tone, children, style }) => (
    <span className={cx('ds-chip', tone && `is-${tone}`)} style={style}>{children}</span>
);

export const Stat = ({ label, value, hint, icon, onClick }) => {
    const body = (
        <>
            <span className="ds-stat-label">{icon}{label}</span>
            <span className="ds-stat-value">{value}</span>
            {hint && <span className="ds-stat-hint">{hint}</span>}
        </>
    );
    return onClick
        ? <button type="button" className="ds-stat" style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={onClick}>{body}</button>
        : <div className="ds-stat">{body}</div>;
};

export const Tabs = ({ tabs, value, onChange, style }) => (
    <div className="ds-tabs" role="tablist" style={style}>
        {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>
                {t.label}
                {t.count !== undefined && t.count !== null && <span className="ds-count">{t.count}</span>}
            </button>
        ))}
    </div>
);

export const Filters = ({ options, value, onChange }) => (
    <div className="ds-filters">
        {options.map((o) => {
            const id = typeof o === 'string' ? o : o.id;
            const label = typeof o === 'string' ? o : o.label;
            return <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>;
        })}
    </div>
);

export const SearchField = ({ value, onChange, placeholder }) => (
    <label className="ds-search">
        <Search size={16} aria-hidden="true" />
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
);

const initialOf = (name) => String(name || '?').trim().charAt(0).toUpperCase() || '?';

export const Avatar = ({ src, name, size = 40, ring }) => {
    const [broken, setBroken] = React.useState(false);
    const style = { width: size, height: size, fontSize: Math.round(size * 0.42), boxShadow: ring ? `0 0 0 2px var(--surface), 0 0 0 4px ${ring}` : undefined };
    const useImg = src && !broken && !/ui-avatars\.com/.test(src);
    return useImg
        ? <img className="ds-avatar" src={src} alt="" style={style} onError={() => setBroken(true)} />
        : <span className="ds-avatar" style={style} aria-hidden="true">{initialOf(name)}</span>;
};

export const List = ({ children, style }) => <div className="ds-list" style={style}>{children}</div>;

export const Item = ({ lead, title, meta, trailing, onClick }) => (
    <div className={cx('ds-item', onClick && 'is-button')} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
        onKeyDown={onClick ? (e) => { if (e.key === 'Enter') onClick(e); } : undefined}>
        {lead}
        <div className="ds-item-main">
            <div className="ds-item-title">{title}</div>
            {meta && <div className="ds-item-meta">{meta}</div>}
        </div>
        {trailing}
    </div>
);

export const Empty = ({ icon = '✨', title, children, action }) => (
    <div className="ds-empty">
        <div className="ds-empty-icon" aria-hidden="true">{icon}</div>
        {title && <p className="ds-empty-title">{title}</p>}
        {children && <p>{children}</p>}
        {action}
    </div>
);

export const Tile = ({ icon, label, hint, onClick }) => (
    <button type="button" className="ds-tile" onClick={onClick}>
        <span className="ds-tile-icon" aria-hidden="true">{icon}</span>
        <span className="ds-tile-label">{label}</span>
        {hint && <span className="ds-tile-hint">{hint}</span>}
    </button>
);

export const Sheet = ({ title, onClose, children, footer }) => (
    <>
        <div className="ds-scrim" onClick={onClose} />
        <div className="ds-sheet" role="dialog" aria-label={title}>
            <div className="ds-sheet-head">
                <h2 className="ds-h3">{title}</h2>
                <button type="button" className="ds-iconbtn" onClick={onClose} aria-label="Close">✕</button>
            </div>
            <div className="ds-sheet-body">{children}</div>
            {footer}
        </div>
    </>
);

export const compact = (n) => {
    const v = Number(n || 0);
    if (!Number.isFinite(v)) return '0';
    if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (Math.abs(v) >= 1e4) return `${Math.round(v / 1e3)}k`;
    if (Math.abs(v) >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return v.toLocaleString();
};

export const timeAgo = (ts) => {
    const t = new Date(ts || 0).getTime();
    if (!t) return '';
    const s = Math.max(1, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
    return new Date(t).toLocaleDateString();
};

export const go = (setCurrentPage, page) => {
    setCurrentPage(page);
    window.scrollTo(0, 0);
};
