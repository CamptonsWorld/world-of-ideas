// Small building blocks for the redesigned screens. Styling lives in ds.css.
import React from 'react';
import { Search } from 'lucide-react';
import { getLocale, useT } from '../i18n/index.jsx';
import { flow } from './motion';

const cx = (...parts) => parts.filter(Boolean).join(' ');

export const Page = ({ children, className, style }) => (
    <div className={cx('ds-page', className)} style={style}>{children}</div>
);

// Section colours, in the order hashed names cycle through them.
export const TONES = ['ideas', 'clubs', 'people', 'needs', 'you', 'guide', 'ranks', 'inbox', 'staff', 'coins', 'volunteer'];
const hashOf = (text) => {
    const s = String(text || '');
    let h = 0;
    for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
};
export const toneFor = (text) => TONES[hashOf(text) % TONES.length];
// Two neighbouring colours for gradients (avatars without a photo, profile covers).
const PAIRS = [['ideas', 'you'], ['clubs', 'people'], ['people', 'guide'], ['needs', 'guide'], ['you', 'clubs'], ['ranks', 'ideas'], ['inbox', 'staff'], ['staff', 'you'], ['guide', 'needs'], ['coins', 'ranks']];
export const pairFor = (text) => PAIRS[hashOf(text) % PAIRS.length];

// Accepts a lucide icon component, a ready element, or an emoji string.
const asIcon = (Icon, size) => {
    if (!Icon || typeof Icon === 'string' || React.isValidElement(Icon)) return Icon;
    return <Icon size={size} aria-hidden="true" />;
};

export const PageHeader = ({ eyebrow, title, subtitle, actions, icon }) => (
    <header className="ds-page-header">
        <div className="ds-page-title">
            {icon && <span className="ds-page-icon" aria-hidden="true">{asIcon(icon, 26)}</span>}
            <div style={{ minWidth: 0 }}>
                {eyebrow && <p className="ds-eyebrow">{eyebrow}</p>}
                <h1 className="ds-h1">{title}</h1>
                {subtitle && <p className="ds-sub">{subtitle}</p>}
            </div>
        </div>
        {actions && <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>{actions}</div>}
    </header>
);

export const Section = ({ title, action, onAction, children, style, tone, className }) => (
    <section className={cx('ds-section', className)} style={style} data-tone={tone}>
        {(title || action) && (
            <div className="ds-section-head">
                {title && <h2 className="ds-h2"><span className="ds-section-dot" aria-hidden="true" />{title}</h2>}
                {action && <button type="button" className="ds-link" onClick={onAction}>{action}</button>}
            </div>
        )}
        {children}
    </section>
);

export const Card = ({ children, quiet, flush, tone, className, style, onClick, ...rest }) => (
    <div className={cx('ds-card', quiet && 'is-quiet', flush && 'is-flush', tone && 'is-toned', className)} data-tone={tone} style={style} onClick={onClick} {...rest}>{children}</div>
);

export const Button = ({ kind = 'secondary', size, block, className, children, ...rest }) => (
    <button type="button" className={cx('ds-btn', `ds-btn-${kind}`, size === 'sm' && 'is-sm', block && 'is-block', className)} {...rest}>
        {children}
    </button>
);

// tone: go | brand | gold (fixed meanings). hue: a section tone name. color: any colour.
export const Chip = ({ tone, hue, color, children, style }) => (
    <span className={cx('ds-chip', tone && `is-${tone}`)} data-tone={color ? 'custom' : hue}
        style={color ? { '--hue': color, ...style } : style}>{children}</span>
);

export const Stat = ({ label, value, hint, icon, tone, onClick }) => {
    const body = (
        <>
            <span className="ds-stat-label">{icon && <span className="ds-stat-icon" aria-hidden="true">{asIcon(icon, 14)}</span>}{label}</span>
            <span className="ds-stat-value">{value}</span>
            {hint && <span className="ds-stat-hint">{hint}</span>}
        </>
    );
    return onClick
        ? <button type="button" className="ds-stat" data-tone={tone} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={onClick}>{body}</button>
        : <div className="ds-stat" data-tone={tone}>{body}</div>;
};

// A coloured square for list rows: an icon (component or emoji) on a tinted fill.
export const Lead = ({ tone, icon, solid, color }) => (
    <span className={cx('ds-item-lead', solid && 'is-solid')} data-tone={color ? 'custom' : tone} style={color ? { '--hue': color } : undefined} aria-hidden="true">
        {asIcon(icon, 18)}
    </span>
);

// Arrow keys move between tabs (and Home/End jump to the ends), as screen
// reader users expect from a tab list; only the chosen tab is a Tab stop.
const onTabKey = (e) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    const list = [...e.currentTarget.querySelectorAll('[role="tab"]:not(:disabled)')];
    const at = list.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const step = (e.key === 'ArrowRight') !== rtl ? 1 : -1;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (at + step + list.length) % list.length;
    list[next].focus();
    list[next].click();
};

export const Tabs = ({ tabs, value, onChange, style }) => (
    <div className="ds-tabs" role="tablist" style={style} onKeyDown={onTabKey}>
        {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={value === t.id} tabIndex={value === t.id || !tabs.some((x) => x.id === value) ? 0 : -1} onClick={() => onChange(t.id)}>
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
    const [a, b] = pairFor(name);
    const style = {
        width: size, height: size, fontSize: Math.round(size * 0.42),
        background: `linear-gradient(135deg, var(--c-${a}), var(--c-${b}))`,
        boxShadow: ring ? `0 0 0 2px var(--surface), 0 0 0 4px ${ring}` : undefined,
    };
    const useImg = src && !broken && !/ui-avatars\.com/.test(src);
    return useImg
        ? <img className="ds-avatar" src={src} alt="" style={style} onError={() => setBroken(true)} />
        : <span className="ds-avatar" style={style} aria-hidden="true">{initialOf(name)}</span>;
};

export const List = ({ children, style }) => <div className="ds-list" style={style}>{children}</div>;

export const Item = ({ lead, title, meta, trailing, onClick }) => (
    <div className={cx('ds-item', onClick && 'is-button')} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
        onKeyDown={onClick ? (e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } } : undefined}>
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

export const Tile = ({ icon, label, hint, tone, onClick }) => (
    <button type="button" className="ds-tile" data-tone={tone} onClick={onClick}>
        {tone
            ? <span className="ds-tile-chip" aria-hidden="true">{asIcon(icon, 19)}</span>
            : <span className="ds-tile-icon" aria-hidden="true">{icon}</span>}
        <span className="ds-tile-label">{label}</span>
        {hint && <span className="ds-tile-hint">{hint}</span>}
    </button>
);

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

// A panel over the page (bottom sheet on phones, a card on desktop). It acts as
// a dialog: focus moves into it, Tab stays inside, Escape closes it, and focus
// goes back to whatever opened it.
export const Sheet = ({ title, onClose, children, footer, className }) => {
    const t = useT();
    const ref = React.useRef(null);
    const closeRef = React.useRef(onClose);
    closeRef.current = onClose;
    const titleId = React.useId();

    React.useEffect(() => {
        const opener = document.activeElement;
        const box = ref.current;
        box?.focus({ preventScroll: true });
        const onKey = (e) => {
            if (!box) return;
            if (e.key === 'Escape') { e.stopPropagation(); closeRef.current?.(); return; }
            if (e.key !== 'Tab') return;
            const items = [...box.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
            if (!items.length) { e.preventDefault(); return; }
            const first = items[0];
            const last = items[items.length - 1];
            if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            else if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('keydown', onKey);
            if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus({ preventScroll: true });
        };
    }, []);

    return (
        <>
            <div className="ds-scrim" onClick={onClose} aria-hidden="true" />
            <div className={cx('ds-sheet', className)} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
                <div className="ds-sheet-head">
                    <h2 className="ds-h3" id={titleId}>{title}</h2>
                    <button type="button" className="ds-iconbtn" onClick={onClose} aria-label={t('common.close')}><span aria-hidden="true">✕</span></button>
                </div>
                <div className="ds-sheet-body">{children}</div>
                {footer}
            </div>
        </>
    );
};

const isEnglish = () => getLocale().startsWith('en');

export const compact = (n) => {
    const v = Number(n || 0);
    if (!Number.isFinite(v)) return '0';
    if (!isEnglish()) {
        try { return new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(v); } catch { /* old browsers: English below */ }
    }
    if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (Math.abs(v) >= 1e4) return `${Math.round(v / 1e3)}k`;
    if (Math.abs(v) >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return v.toLocaleString();
};

export const timeAgo = (ts) => {
    const t = new Date(ts || 0).getTime();
    if (!t) return '';
    const s = Math.max(1, Math.round((Date.now() - t) / 1000));
    if (!isEnglish()) {
        try {
            const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto', style: 'short' });
            if (s < 60) return rtf.format(0, 'second');
            if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
            if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
            if (s < 86400 * 30) return rtf.format(-Math.round(s / 86400), 'day');
            return new Date(t).toLocaleDateString(getLocale());
        } catch { /* old browsers: English below */ }
    }
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
    return new Date(t).toLocaleDateString();
};

// Moving to another page: the old page fades out as the new one arrives (motion.js).
export const go = (setCurrentPage, page) => {
    flow(() => {
        setCurrentPage(page);
        window.scrollTo(0, 0);
    });
};

// A small message at the bottom of the screen for things that went wrong
// (a failed join, a payment that couldn't start). Replaces browser alert boxes,
// which block the page and look broken on phones. Goes away after a few seconds.
export const Notice = ({ text, onClose }) => {
    const t = useT();
    React.useEffect(() => {
        if (!text) return undefined;
        const t = setTimeout(() => onClose?.(), 5000);
        return () => clearTimeout(t);
    }, [text, onClose]);
    if (!text) return null;
    return (
        <div className="ds-notice" role="alert">
            <span>{text}</span>
            <button type="button" className="ds-iconbtn" onClick={onClose} aria-label={t('common.dismiss')}><span aria-hidden="true">✕</span></button>
        </div>
    );
};
