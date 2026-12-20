// Small building blocks for the profile showcase: medals, proof chips, link
// rows, work cards and badge tiles.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleDashed, XCircle, ExternalLink, Pin, Share2, Star, Pencil, Trash2, ShieldCheck, UserPlus, Lightbulb, Users } from 'lucide-react';
import { Avatar, Chip, toneFor } from '../redesign/ui';
import { iconFor } from './icons';
import { TIER_COLORS, badgeInfo, describeBadge, nextTier } from './badges';
import { kindInfo, prettyUrl, PROOF_TEXT, WORK_KINDS } from './linkKinds';
import './profile.css';

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------
export const useToast = () => {
    const [toast, setToast] = useState(null);
    const timer = useRef(null);
    const show = useCallback((message, isError = false) => {
        clearTimeout(timer.current);
        setToast({ message: String(message || ''), isError });
        timer.current = setTimeout(() => setToast(null), isError ? 6000 : 3500);
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);
    const node = toast ? <div className={`pf-toast${toast.isError ? ' is-error' : ''}`} role="status">{toast.message}</div> : null;
    return [show, node];
};

export const useAction = (toast) => {
    const [busy, setBusy] = useState(false);
    const run = useCallback(async (fn, okMessage) => {
        setBusy(true);
        try {
            const out = await fn();
            if (okMessage) toast(okMessage);
            return out ?? true;
        } catch (e) {
            toast(e?.message || 'Something went wrong', true);
            return false;
        } finally { setBusy(false); }
    }, [toast]);
    return [run, busy];
};

const monthYear = (d) => {
    const t = new Date(d || '');
    return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
};
export const dateRange = (a, b) => {
    const from = monthYear(a);
    const to = monthYear(b);
    if (from && to) return from === to ? from : `${from} to ${to}`;
    if (from) return `Since ${from}`;
    return to;
};

// ---------------------------------------------------------------------------
// Medals and proof
// ---------------------------------------------------------------------------
export const Medal = ({ badge, size = 44, locked = false }) => {
    const info = badgeInfo(badge?.key);
    const Icon = iconFor(badge?.icon || info.icon);
    const tier = !locked && TIER_COLORS[badge?.tier_label];
    const style = { width: size, height: size };
    if (tier) Object.assign(style, { '--m-ring': tier.ring, '--m-fill': tier.fill, '--m-ink': tier.ink });
    return (
        <span className={`pf-medal${locked ? ' is-locked' : ''}`} data-tone={tier || locked ? undefined : (badge?.tone || info.tone)} style={style} aria-hidden="true">
            <Icon size={Math.round(size * 0.46)} strokeWidth={2.2} />
        </span>
    );
};

export const ProofChip = ({ item, compact = false }) => {
    const status = item?.proof_status || 'listed';
    const text = status === 'proven'
        ? (PROOF_TEXT[item.proof_method] || 'Proven')
        : status === 'failed' ? 'Check didn\u2019t pass' : 'Not proven yet';
    const Icon = status === 'proven' ? CheckCircle2 : status === 'failed' ? XCircle : CircleDashed;
    return (
        <span className={`pf-proof is-${status}`} title={[text, item?.proof_detail].filter(Boolean).join(': ')}>
            <Icon size={12} />{compact ? (status === 'proven' ? 'Proven' : status === 'failed' ? 'Not proven' : 'Listed') : text}
        </span>
    );
};

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------
export const LinkIcon = ({ kind, size = 30 }) => {
    const k = kindInfo(kind);
    const Icon = k.icon;
    return <span className="pf-link-icon" style={{ '--k': k.color, width: size, height: size }} aria-hidden="true"><Icon size={Math.round(size * 0.53)} /></span>;
};

export const LinkRow = ({ link }) => {
    const k = kindInfo(link.kind);
    const proven = link.proof_status === 'proven';
    return (
        <a className="pf-link" href={link.url} target="_blank" rel="noopener noreferrer nofollow ugc"
            title={proven ? PROOF_TEXT[link.proof_method] : 'Listed by them, not proven yet'}>
            <LinkIcon kind={link.kind} />
            <span className="pf-link-text">
                <strong>{link.label || k.label}</strong>
                <span>{prettyUrl(link.url)}</span>
            </span>
            {proven
                ? <CheckCircle2 size={16} className="pf-proven-dot" aria-label="Proven" />
                : <ExternalLink size={14} color="var(--ink-3)" aria-hidden="true" />}
        </a>
    );
};

// ---------------------------------------------------------------------------
// Work
// ---------------------------------------------------------------------------
export const WorkCard = ({ item, isSelf, layout = 'grid', canStaff, onEdit, onProve, onAsk, onFeature, onDelete, onAnswer, onOpenIdea, onOpenPerson, onStaff, busy }) => {
    const kind = WORK_KINDS[item.kind] || WORK_KINDS.other;
    const Icon = iconFor(kind.icon);
    const when = dateRange(item.started_on, item.ended_on);
    const confirmed = Array.isArray(item.confirmed) ? item.confirmed : [];
    const asked = Array.isArray(item.asked) ? item.asked.filter((a) => a.status === 'asked') : [];
    return (
        <article className={`pf-work${item.featured ? ' is-featured' : ''}`} data-tone={kind.tone}>
            {item.image_url && <img className="pf-work-img" src={item.image_url} alt="" loading="lazy" />}
            <div className="pf-work-body">
                <div className="pf-work-top">
                    <Chip hue={kind.tone}><Icon size={12} />{kind.label}</Chip>
                    {item.featured && <Chip tone="gold"><Star size={11} />Featured</Chip>}
                    <ProofChip item={item} compact={layout === 'grid'} />
                </div>
                <h4 className="pf-work-title">
                    {item.url
                        ? <a href={item.url} target="_blank" rel="noopener noreferrer nofollow ugc">{item.title} <ExternalLink size={13} style={{ verticalAlign: '-1px' }} /></a>
                        : item.title}
                </h4>
                {(item.role || when) && <div className="pf-work-meta">{[item.role, when].filter(Boolean).join(' \u00B7 ')}</div>}
                {item.summary && <p className="pf-work-summary">{layout === 'grid' && item.summary.length > 180 ? `${item.summary.slice(0, 177).trim()}\u2026` : item.summary}</p>}
                {Array.isArray(item.skills) && item.skills.length > 0 && (
                    <div className="pf-work-skills">{item.skills.map((s) => <Chip key={s} hue={toneFor(s)}>{s}</Chip>)}</div>
                )}
                <div className="pf-work-foot">
                    {item.idea_id && (
                        <button type="button" className="pf-linkbtn ds-small" onClick={() => onOpenIdea?.(item.idea_id)}>
                            <Lightbulb size={12} style={{ verticalAlign: '-2px' }} /> {item.idea_title || 'Linked idea'}
                        </button>
                    )}
                    {item.group_name && <span className="ds-small"><Users size={12} style={{ verticalAlign: '-2px' }} /> {item.group_name}</span>}
                    {confirmed.length > 0 && (
                        <span className="pf-confirmers">
                            <span className="pf-faces">{confirmed.slice(0, 4).map((c) => (
                                <button key={c.id} type="button" onClick={() => onOpenPerson?.(c.id)} title={c.note ? `${c.name}: \u201C${c.note}\u201D` : c.name}
                                    style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
                                    <Avatar src={c.avatar} name={c.name} size={22} />
                                </button>
                            ))}</span>
                            Confirmed by {confirmed.length === 1 ? confirmed[0].name : `${confirmed[0].name} and ${confirmed.length - 1} more`}
                        </span>
                    )}
                </div>
                {!isSelf && item.my_answer === 'asked' && onAnswer && (
                    <div className="pf-answer">
                        <span style={{ flex: 1, minWidth: 160 }}>They asked you to confirm you worked on this together.</span>
                        <button type="button" className="ds-btn ds-btn-go is-sm" disabled={busy} onClick={() => onAnswer(item, true)}>Yes, confirm</button>
                        <button type="button" className="ds-btn ds-btn-ghost is-sm" disabled={busy} onClick={() => onAnswer(item, false)}>Not me</button>
                    </div>
                )}
                {isSelf && (
                    <div className="pf-work-actions">
                        {item.proof_status !== 'proven' && <button type="button" className="pf-mini" onClick={() => onProve?.(item)}><ShieldCheck size={12} />Prove it</button>}
                        <button type="button" className="pf-mini" onClick={() => onAsk?.(item)}><UserPlus size={12} />Ask a teammate{asked.length ? ` (${asked.length} asked)` : ''}</button>
                        <button type="button" className="pf-mini" aria-pressed={!!item.featured} disabled={busy} onClick={() => onFeature?.(item)}><Star size={12} />{item.featured ? 'Featured' : 'Feature'}</button>
                        <button type="button" className="pf-mini" onClick={() => onEdit?.(item)}><Pencil size={12} />Edit</button>
                        <button type="button" className="pf-mini" disabled={busy} onClick={() => onDelete?.(item)} aria-label={`Remove ${item.title}`}><Trash2 size={12} /></button>
                    </div>
                )}
                {!isSelf && canStaff && onStaff && (
                    <div className="pf-work-actions">
                        <button type="button" className="pf-mini" disabled={busy} onClick={() => onStaff(item)}>
                            <ShieldCheck size={12} />{item.proof_status === 'proven' ? 'Staff: mark not proven' : 'Staff: mark proven'}
                        </button>
                    </div>
                )}
            </div>
        </article>
    );
};

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------
const tierStyle = (label) => {
    const t = TIER_COLORS[label];
    return t ? { '--t-fill': t.fill, '--t-ink': t.ink } : undefined;
};

export const BadgeTile = ({ badge, value, locked = false, isSelf, pinnedCount = 0, onPin, onShare, onRemove, busy }) => {
    const b = describeBadge(badge);
    const next = locked ? nextTier(b.key, value) : (b.next_at ? { at: b.next_at, label: b.next_label, value: b.progress } : null);
    const pct = next && next.at ? Math.min(100, Math.round((Number(next.value) / next.at) * 100)) : 0;
    return (
        <div id={locked ? undefined : `pf-badge-${b.key}`} className={`pf-badge${b.pinned ? ' is-pinned' : ''}${locked ? ' is-locked' : ''}`} data-tone={b.tone}>
            <Medal badge={b} size={48} locked={locked} />
            <div className="pf-badge-body">
                <div className="pf-badge-name">
                    {b.name}
                    {!locked && b.tier_label && <span className="pf-badge-tier" style={tierStyle(b.tier_label)}>{b.tier_label}</span>}
                    {!locked && b.detail && <span className="pf-badge-tier">{b.detail}</span>}
                    {b.staff && !locked && <span className="pf-badge-tier">Team</span>}
                </div>
                <div className="pf-badge-desc">{locked ? b.how : (b.note || b.description)}</div>
                {next && next.at > 1 && (b.tiers || b.tier_count > 1) && (
                    <>
                        <div className="pf-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
                        <div className="ds-small">{Number(next.value) || 0} of {next.at} {b.unit || ''}{next.label ? ` for ${next.label}` : ''}</div>
                    </>
                )}
                {!locked && (isSelf || onRemove) && (
                    <div className="pf-badge-actions">
                        {isSelf && (
                            <button type="button" className="pf-mini" aria-pressed={!!b.pinned} disabled={busy || (!b.pinned && pinnedCount >= 3)}
                                title={!b.pinned && pinnedCount >= 3 ? 'You can pin 3. Unpin one first.' : 'Pinned badges show at the top of your profile and on your share card'}
                                onClick={() => onPin?.(b)}>
                                <Pin size={12} />{b.pinned ? 'Pinned' : 'Pin'}
                            </button>
                        )}
                        {isSelf && <button type="button" className="pf-mini" onClick={() => onShare?.(b)}><Share2 size={12} />Share</button>}
                        {onRemove && b.staff && <button type="button" className="pf-mini" disabled={busy} onClick={() => onRemove(b)}><Trash2 size={12} />Take back</button>}
                    </div>
                )}
            </div>
        </div>
    );
};
