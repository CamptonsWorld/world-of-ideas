import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import CardPreview from './CardPreview';
import { buildShareMeta } from './cardTemplate';
import { composePost, SHARE_TARGETS, X_TARGET } from './shareTargets';
import { buildShareLink } from '../utils/deepLinks';
import { useAppContext } from '../context/AppContext';
import { useShareCode, withShareCode } from '../components/impact/spread';

const X_LIMIT = 280;
const X_LINK_LENGTH = 23; // X counts every link as 23 characters.

const copyText = async (text) => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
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

const XLogo = ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
);

/**
 * Share sheet for an idea, a profile or a club.
 * Shows the exact card people will see, a post they can edit, and one tap to
 * post on X (plus copy link, the phone's own share menu and other networks).
 */
export default function ShareSheet({ kind, id, data, isOwner = false, title, onClose, onShared, extraActions }) {
    const { user } = useAppContext();
    // Signed-in people's links carry their Spread code (see components/impact/spread.js).
    const shareCode = useShareCode(user?.id);
    const url = useMemo(() => withShareCode(buildShareLink(kind, id), shareCode), [kind, id, shareCode]);
    const [text, setText] = useState(() => composePost({ kind, data, isOwner }));
    const [copied, setCopied] = useState(false);
    const meta = buildShareMeta({ kind, data });
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    const xCount = text.length + 1 + X_LINK_LENGTH;

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    useEffect(() => {
        if (!copied) return undefined;
        const t = setTimeout(() => setCopied(false), 1800);
        return () => clearTimeout(t);
    }, [copied]);

    const shared = (target) => {
        try { onShared?.(target); } catch { /* counting a share must never block it */ }
    };

    const openTarget = (target) => {
        shared(target.id);
        const href = target.href({ url, text, title: meta.title });
        if (target.id === 'email') {
            window.location.href = href;
            return;
        }
        window.open(href, '_blank', 'noopener,noreferrer,width=600,height=640');
    };

    const copyLink = async () => {
        if (await copyText(url)) {
            setCopied(true);
            shared('copy');
        } else {
            window.prompt('Copy this link:', url);
        }
    };

    const nativeShare = async () => {
        try {
            await navigator.share({ title: meta.title, text, url });
            shared('native');
        } catch { /* closed the menu */ }
    };

    const button = {
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
        padding: '0.85rem 1rem', borderRadius: '14px', fontWeight: 800, fontSize: '0.95rem',
        cursor: 'pointer', border: '1px solid var(--color-border)', background: 'var(--bg-pill)', fontFamily: 'inherit',
        color: 'var(--color-text-main)',
    };

    const sheet = (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={title || 'Share'}
            onClick={(e) => { e.stopPropagation(); onClose?.(); }}
            style={{
                position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(5,5,10,0.72)',
                backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
                display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: '100%', maxWidth: '560px', maxHeight: '92vh', overflowY: 'auto',
                    background: 'var(--bg-panel)', color: 'var(--color-text-main)',
                    borderRadius: '24px 24px 0 0', padding: '1.1rem 1.25rem 1.5rem',
                    boxShadow: '0 -20px 60px rgba(0,0,0,0.4)', borderTop: '1px solid var(--color-border)',
                }}
            >
                <div style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--color-border)', margin: '0 auto 1rem' }} />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                    <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>{title || 'Share'}</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'var(--bg-pill)', color: 'var(--color-text-main)', fontSize: '1.2rem', cursor: 'pointer' }}
                    >
                        &times;
                    </button>
                </div>

                <CardPreview kind={kind} data={data} origin={origin} />
                <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0.5rem 0 1rem', textAlign: 'center' }}>
                    This card shows up wherever the link is posted.
                </div>

                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}>
                    Your post
                </label>
                <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={4}
                    style={{
                        width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '0.75rem 0.85rem',
                        borderRadius: '14px', border: '1px solid var(--color-border)', background: 'var(--bg-surface, transparent)',
                        color: 'var(--color-text-main)', font: 'inherit', fontSize: '0.95rem', lineHeight: 1.45,
                    }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: '0.75rem', fontWeight: 700, margin: '0.25rem 0 0.9rem', color: xCount > X_LIMIT ? 'var(--accent-red, #e5484d)' : 'var(--color-text-muted)' }}>
                    {X_LIMIT - xCount} characters left on X
                </div>

                <button
                    type="button"
                    onClick={() => openTarget(X_TARGET)}
                    style={{ ...button, width: '100%', background: '#000', color: '#fff', border: '1px solid #000', fontSize: '1rem', padding: '0.95rem 1rem', marginBottom: '0.7rem' }}
                >
                    <XLogo /> Post on X
                </button>

                <div style={{ display: 'grid', gridTemplateColumns: canNativeShare ? '1fr 1fr' : '1fr', gap: '0.6rem', marginBottom: '1rem' }}>
                    <button type="button" onClick={copyLink} style={button}>
                        {copied ? 'Link copied' : 'Copy link'}
                    </button>
                    {canNativeShare && (
                        <button type="button" onClick={nativeShare} style={button}>
                            More apps
                        </button>
                    )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'center' }}>
                    {SHARE_TARGETS.filter((t) => t.id !== 'x').map((target) => (
                        <button
                            key={target.id}
                            type="button"
                            onClick={() => openTarget(target)}
                            style={{
                                padding: '0.5rem 0.9rem', borderRadius: '999px', border: 'none', cursor: 'pointer',
                                background: target.color, color: '#fff', fontWeight: 800, fontSize: '0.82rem', fontFamily: 'inherit',
                            }}
                        >
                            {target.label}
                        </button>
                    ))}
                </div>

                {shareCode && kind !== 'profile' && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '0.9rem', textAlign: 'center' }}>
                        Your link is yours: when someone it brings votes, comments or joins, you earn Spread points.
                    </div>
                )}

                {extraActions && <div style={{ marginTop: '1rem' }}>{extraActions}</div>}
            </div>
        </div>
    );

    // Rendered on <body> so a parent with a transform or overflow cannot clip it.
    return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
}
