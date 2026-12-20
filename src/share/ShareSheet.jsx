import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link as LinkIcon, Check, Download, Mail, Linkedin, Facebook, MessageCircle, Pencil, X as Close, MoreHorizontal } from 'lucide-react';
import CardPreview from './CardPreview';
import { buildShareMeta } from './cardTemplate';
import { composePost, SHARE_TARGETS } from './shareTargets';
import { buildShareLink, buildShareImageUrl } from '../utils/deepLinks';
import './share.css';
import { useAppContext } from '../context/AppContext';
import { useShareCode, withShareCode } from '../components/impact/spread';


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
// query: extra link parameters, such as { badge: 'finisher' } for a badge card.
const withQuery = (link, query) => {
    const entries = Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
    if (!link || !entries.length) return link;
    try {
        const u = new URL(link, typeof window !== 'undefined' ? window.location.origin : 'https://worldofideas.earth');
        entries.forEach(([k, v]) => u.searchParams.set(k, String(v)));
        return u.toString();
    } catch {
        return link;
    }
};

function useShareActions({ kind, id, data, isOwner, onShared, query }) {
    const { user } = useAppContext();
    // Signed-in people's links carry their Spread code (see components/impact/spread.js).
    const shareCode = useShareCode(user?.id);
    const queryKey = JSON.stringify(query || {});
    const url = useMemo(() => withShareCode(withQuery(buildShareLink(kind, id), query), shareCode), [kind, id, shareCode, queryKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const imageUrl = useMemo(() => withQuery(buildShareImageUrl(kind, id), query), [kind, id, queryKey]); // eslint-disable-line react-hooks/exhaustive-deps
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

const Shell = ({ title, onClose, children }) => {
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
            <div className="ws-sheet" onClick={(e) => e.stopPropagation()}>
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

/**
 * Share sheet for an idea, a profile or a club: the card people will see,
 * Post on X and Copy link, then one row of other apps. The post text stays
 * one quiet line until someone taps Edit post.
 */
export default function ShareSheet(props) {
    const a = useShareActions(props);
    return (
        <Shell title={props.title} onClose={props.onClose}>
            <CardPreview kind={props.kind} data={props.data} origin={window.location.origin} radius={14} />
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
}
