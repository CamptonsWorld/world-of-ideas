import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link as LinkIcon, Check, Download, Share2, Mail, Linkedin, Facebook, MessageCircle, Pencil, X as Close, MoreHorizontal } from 'lucide-react';
import CardPreview from './CardPreview';
import { buildShareMeta } from './cardTemplate';
import { composePost, SHARE_TARGETS } from './shareTargets';
import { buildShareLink, buildShareImageUrl } from '../utils/deepLinks';
import { getCardLook } from './shareVariants';
import './share.css';

// Share sheet mockups A, B and C (see shareVariants.js). Same behavior as the
// live sheet; only the layout and the card theme change.

const X_LIMIT = 280;
const X_LINK_LENGTH = 23;
const target = (id) => SHARE_TARGETS.find((t) => t.id === id);

const XLogo = ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
);

const RedditGlyph = ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <ellipse cx="12" cy="14" rx="8" ry="5.5" />
        <circle cx="9" cy="13.5" r="0.8" fill="currentColor" />
        <circle cx="15" cy="13.5" r="0.8" fill="currentColor" />
        <path d="M9.5 16.5c1.5 1 3.5 1 5 0M12 8.5l1.2-4.5 3.8 1" />
        <circle cx="18" cy="5" r="1.2" />
    </svg>
);

const copyText = async (text) => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(area);
            return ok;
        } catch {
            return false;
        }
    }
};

// All the actions a sheet can offer, shared by the three layouts.
function useShareActions({ kind, id, data, isOwner, onShared }, theme) {
    const url = useMemo(() => buildShareLink(kind, id), [kind, id]);
    const imageUrl = useMemo(() => {
        const base = buildShareImageUrl(kind, id);
        if (theme && theme !== 'midnight') return `${base}?theme=${theme}`;
        const look = getCardLook();
        return `${base}?colorway=${look.colorway}&type=${look.type}`;
    }, [kind, id, theme]);
    const [text, setText] = useState(() => composePost({ kind, data, isOwner }));
    const [copied, setCopied] = useState(false);
    const [saving, setSaving] = useState(false);
    const meta = buildShareMeta({ kind, data });
    const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    useEffect(() => {
        if (!copied) return undefined;
        const t = setTimeout(() => setCopied(false), 1800);
        return () => clearTimeout(t);
    }, [copied]);

    const shared = (via) => {
        try { onShared?.(via); } catch { /* counting a share must never block it */ }
    };

    const open = (targetId) => {
        const t = target(targetId);
        if (!t) return;
        shared(t.id);
        const href = t.href({ url, text, title: meta.title });
        if (t.id === 'email') {
            window.location.href = href;
            return;
        }
        window.open(href, '_blank', 'noopener,noreferrer,width=600,height=640');
    };

    const copy = async () => {
        if (await copyText(url)) {
            setCopied(true);
            shared('copy');
        } else {
            window.prompt('Copy this link:', url);
        }
    };

    const fetchImage = async () => {
        const res = await fetch(imageUrl);
        const type = res.headers.get('content-type') || '';
        if (!res.ok || !type.startsWith('image/')) throw new Error('no image');
        return res.blob();
    };

    const saveImage = async () => {
        setSaving(true);
        try {
            const blob = await fetchImage();
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `world-of-ideas-${kind}-${id}.png`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            shared('image');
        } catch {
            window.open(imageUrl, '_blank', 'noopener');
        } finally {
            setSaving(false);
        }
    };

    // The phone's own share menu, with the card image attached when it can be.
    const nativeShare = async () => {
        try {
            let files;
            try {
                const blob = await fetchImage();
                const file = new File([blob], 'world-of-ideas.png', { type: 'image/png' });
                if (navigator.canShare?.({ files: [file] })) files = [file];
            } catch { /* share the link alone */ }
            await navigator.share({ title: meta.title, text, url, ...(files ? { files } : {}) });
            shared('native');
        } catch { /* closed the menu */ }
    };

    return { url, text, setText, copied, saving, canNativeShare, open, copy, saveImage, nativeShare, xLeft: X_LIMIT - (text.length + 1 + X_LINK_LENGTH) };
}

const Shell = ({ title, onClose, className, children }) => {
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        const { overflow } = document.body.style;
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = overflow;
        };
    }, [onClose]);

    const sheet = (
        <div className="ws-backdrop" role="dialog" aria-modal="true" aria-label={title || 'Share'} onClick={(e) => { e.stopPropagation(); onClose?.(); }}>
            <div className={`ws-sheet ${className || ''}`} onClick={(e) => e.stopPropagation()}>
                <div className="ws-grabber" />
                <div className="ws-head">
                    <h2>{title || 'Share'}</h2>
                    <button type="button" className="ws-close" onClick={onClose} aria-label="Close"><Close size={18} /></button>
                </div>
                {children}
            </div>
        </div>
    );
    return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
};

const Round = ({ label, color, onClick, children, disabled }) => (
    <button type="button" className="ws-round" onClick={onClick} disabled={disabled}>
        <span className="ws-round-icon" style={{ background: color }}>{children}</span>
        <span className="ws-round-label">{label}</span>
    </button>
);

const PostEditor = ({ a, startOpen = false }) => {
    const [editing, setEditing] = useState(startOpen);
    if (!editing) {
        return (
            <button type="button" className="ws-post-peek" onClick={() => setEditing(true)}>
                <span className="ws-post-peek-text">{a.text}</span>
                <span className="ws-post-peek-edit"><Pencil size={14} /> Edit post</span>
            </button>
        );
    }
    return (
        <div className="ws-post">
            <textarea value={a.text} onChange={(e) => a.setText(e.target.value)} rows={3} autoFocus />
            <div className={`ws-count ${a.xLeft < 0 ? 'over' : ''}`}>{a.xLeft} left on X</div>
        </div>
    );
};

// A: same dark card, two clear buttons, one row of small icons.
const Calm = ({ props, a, theme }) => (
    <Shell title={props.title} onClose={props.onClose} className="ws-calm">
        <CardPreview kind={props.kind} data={props.data} origin={window.location.origin} theme={theme} {...getCardLook()} radius={14} />
        <PostEditor a={a} />
        <div className="ws-primary">
            <button type="button" className="ws-btn ws-btn-x" onClick={() => a.open('x')}><XLogo size={16} /> Post on X</button>
            <button type="button" className="ws-btn" onClick={a.copy}>
                {a.copied ? <><Check size={16} /> Copied</> : <><LinkIcon size={16} /> Copy link</>}
            </button>
        </div>
        <div className="ws-icons">
            <Round label="WhatsApp" color="#25D366" onClick={() => a.open('whatsapp')}><MessageCircle size={20} /></Round>
            <Round label="LinkedIn" color="#0A66C2" onClick={() => a.open('linkedin')}><Linkedin size={20} /></Round>
            <Round label="Facebook" color="#1877F2" onClick={() => a.open('facebook')}><Facebook size={20} /></Round>
            <Round label="Reddit" color="#FF4500" onClick={() => a.open('reddit')}><RedditGlyph size={20} /></Round>
            <Round label="Email" color="#52525B" onClick={() => a.open('email')}><Mail size={20} /></Round>
            <Round label={a.saving ? 'Saving' : 'Image'} color="#27272A" onClick={a.saveImage} disabled={a.saving}><Download size={20} /></Round>
            {a.canNativeShare && <Round label="More" color="#27272A" onClick={a.nativeShare}><MoreHorizontal size={20} /></Round>}
        </div>
        {props.extraActions && <div className="ws-extra">{props.extraActions}</div>}
    </Shell>
);

// B: like a phone's share menu. Small preview row, one grid of big icons.
const QuickRow = ({ props, a, theme }) => {
    const [showCard, setShowCard] = useState(false);
    const meta = buildShareMeta({ kind: props.kind, data: props.data });
    return (
        <Shell title={props.title} onClose={props.onClose} className="ws-row">
            <button type="button" className="ws-mini" onClick={() => setShowCard((v) => !v)} aria-expanded={showCard}>
                <div className="ws-mini-card"><CardPreview kind={props.kind} data={props.data} origin={window.location.origin} theme={theme} radius={8} flat /></div>
                <div className="ws-mini-text">
                    <div className="ws-mini-title">{meta.title}</div>
                    <div className="ws-mini-url">{a.url.replace(/^https?:\/\//, '')}</div>
                    <div className="ws-mini-hint">{showCard ? 'Hide preview' : 'Preview card'}</div>
                </div>
            </button>
            {showCard && (
                <div className="ws-row-preview">
                    <CardPreview kind={props.kind} data={props.data} origin={window.location.origin} theme={theme} radius={12} />
                </div>
            )}
            <div className="ws-grid">
                <Round label="X" color="#000" onClick={() => a.open('x')}><XLogo size={20} /></Round>
                <Round label={a.copied ? 'Copied' : 'Copy link'} color={a.copied ? '#16A34A' : '#3F3F46'} onClick={a.copy}>{a.copied ? <Check size={20} /> : <LinkIcon size={20} />}</Round>
                <Round label="WhatsApp" color="#25D366" onClick={() => a.open('whatsapp')}><MessageCircle size={20} /></Round>
                {a.canNativeShare
                    ? <Round label="More apps" color="#3F3F46" onClick={a.nativeShare}><Share2 size={20} /></Round>
                    : <Round label="Email" color="#52525B" onClick={() => a.open('email')}><Mail size={20} /></Round>}
                <Round label="LinkedIn" color="#0A66C2" onClick={() => a.open('linkedin')}><Linkedin size={20} /></Round>
                <Round label="Facebook" color="#1877F2" onClick={() => a.open('facebook')}><Facebook size={20} /></Round>
                <Round label="Reddit" color="#FF4500" onClick={() => a.open('reddit')}><RedditGlyph size={20} /></Round>
                <Round label={a.saving ? 'Saving' : 'Save image'} color="#3F3F46" onClick={a.saveImage} disabled={a.saving}><Download size={20} /></Round>
            </div>
            {props.extraActions && <div className="ws-extra">{props.extraActions}</div>}
        </Shell>
    );
};

// C: the card is the hero; three actions under it.
const CardFirst = ({ props, a, theme }) => {
    const [more, setMore] = useState(false);
    const share = () => (a.canNativeShare ? a.nativeShare() : setMore((v) => !v));
    return (
        <Shell title={props.title} onClose={props.onClose} className="ws-cardfirst">
            <CardPreview kind={props.kind} data={props.data} origin={window.location.origin} theme={theme} radius={18} />
            <div className="ws-cf-actions">
                <button type="button" className="ws-btn ws-btn-x ws-grow" onClick={() => a.open('x')}><XLogo size={16} /> Post on X</button>
                <button type="button" className="ws-btn ws-grow" onClick={share}><Share2 size={16} /> Share</button>
                <button type="button" className="ws-btn ws-square" onClick={a.copy} aria-label="Copy link">{a.copied ? <Check size={18} /> : <LinkIcon size={18} />}</button>
            </div>
            {a.copied && <div className="ws-toast">Link copied</div>}
            {more && (
                <div className="ws-pills">
                    {['linkedin', 'facebook', 'reddit', 'whatsapp', 'email'].map((tid) => (
                        <button key={tid} type="button" className="ws-pill" onClick={() => a.open(tid)}>{target(tid).label}</button>
                    ))}
                    <button type="button" className="ws-pill" onClick={a.saveImage}>{a.saving ? 'Saving' : 'Save image'}</button>
                </div>
            )}
            <PostEditor a={a} />
            {props.extraActions && <div className="ws-extra">{props.extraActions}</div>}
        </Shell>
    );
};

export default function ShareSheetV2({ variant, ...props }) {
    const a = useShareActions(props, variant.card);
    if (variant.id === 'share-row') return <QuickRow props={props} a={a} theme={variant.card} />;
    if (variant.id === 'share-card') return <CardFirst props={props} a={a} theme={variant.card} />;
    return <Calm props={props} a={a} theme={variant.card} />;
}

