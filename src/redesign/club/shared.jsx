// Small pieces shared by the club team-space tabs.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sheet as UISheet, Button, Chip, Avatar } from '../ui';
import { ROLE_LABEL } from '../../team/teamApi';

// The kit's sheet with room around the content, a little wider for forms, and Escape to close.
export const Sheet = ({ children, onClose, ...rest }) => {
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    return <UISheet onClose={onClose} {...rest}><div className="ts-sheet">{children}</div></UISheet>;
};

export const nameOf = (p) => p?.display_name || p?.username || 'Someone';

export const Person = ({ profile, size = 28, onClick }) => (
    <button type="button" onClick={onClick} className="ds-row" style={{ '--gap': '8px', background: 'none', border: 0, padding: 0, cursor: onClick ? 'pointer' : 'default', font: 'inherit', color: 'inherit', minWidth: 0 }}>
        <Avatar src={profile?.avatar_url} name={nameOf(profile)} size={size} />
        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(profile)}</span>
    </button>
);

export const RoleChip = ({ role, title }) => (
    <>
        {role && role !== 'member' && <Chip tone={role === 'leader' ? 'brand' : role === 'co_lead' ? 'gold' : 'go'}>{ROLE_LABEL[role]}</Chip>}
        {title && <Chip>{title}</Chip>}
    </>
);

export const Field = ({ label, hint, children }) => (
    <label className="ts-field">
        <span>{label}</span>
        {children}
        {hint && <em className="ts-hint" style={{ fontStyle: 'normal' }}>{hint}</em>}
    </label>
);

// One message at a time at the bottom of the screen.
export const useToast = () => {
    const [toast, setToast] = useState(null);
    const timer = useRef(null);
    const show = useCallback((message, isError = false) => {
        clearTimeout(timer.current);
        setToast({ message: String(message || ''), isError });
        timer.current = setTimeout(() => setToast(null), isError ? 6000 : 3500);
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);
    const node = toast ? <div className={`ts-toast${toast.isError ? ' is-error' : ''}`} role="status">{toast.message}</div> : null;
    return [show, node];
};

// Runs an action, shows its error, and reports whether it worked.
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

// Moderators pick the club rule that a post breaks before removing it.
export const RemoveSheet = ({ rules, what, onCancel, onRemove, busy }) => {
    const [ruleId, setRuleId] = useState(rules[0]?.id || '');
    const [note, setNote] = useState('');
    return (
        <Sheet title={`Remove this ${what}`} onClose={onCancel}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onCancel}>Cancel</Button>
                <Button kind="danger" disabled={busy || !ruleId} onClick={() => onRemove(ruleId, note)}>Remove</Button>
            </div>}>
            {rules.length === 0 ? (
                <p className="ds-muted">This club has no rules yet. Add rules on the Rules tab first, so people know why their posts were removed.</p>
            ) : (
                <>
                    <p className="ds-small" style={{ marginTop: 0 }}>The author is told which rule, and site moderators can review it on appeal.</p>
                    <div className="ts-options" role="radiogroup" aria-label="Rule broken">
                        {rules.map((r, i) => (
                            <button key={r.id} type="button" className="ts-option" aria-pressed={ruleId === r.id} onClick={() => setRuleId(r.id)}>
                                {i + 1}. {r.title}{r.body && <small>{r.body}</small>}
                            </button>
                        ))}
                    </div>
                    <Field label="Note to the author (optional)">
                        <input className="ts-input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
                    </Field>
                </>
            )}
        </Sheet>
    );
};

// ------------------------------------------------------------ links out ----
// Links people add to a club open through a short "you're leaving" step that
// shows where they really go. Only http(s) links open at all.
const SITE_HOSTS = ['worldofideas.earth', 'www.worldofideas.earth', 'world-of-ideas.vercel.app'];
const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rb.gy', 'shorturl.at', 'tiny.cc', 'rebrand.ly', 't.ly', 'v.gd', 'lnkd.in', 's.id'];
const parseLink = (raw) => {
    try {
        const u = new URL(String(raw || '').trim(), window.location.origin);
        return /^https?:$/.test(u.protocol) ? u : null;
    } catch { return null; }
};
export const linkHost = (raw) => parseLink(raw)?.hostname.replace(/^www\./, '') || 'link';

const LeaveSheet = ({ url, onClose }) => {
    const host = url.hostname.replace(/^www\./, '');
    const warnings = [
        url.protocol !== 'https:' && 'This link isn\u2019t secure (it doesn\u2019t use https).',
        /(^|\.)xn--/.test(url.hostname) && 'This address uses lookalike letters. It may not be the site it seems.',
        SHORTENERS.includes(host) && 'This is a short link, so you can\u2019t see where it really goes.',
        (url.username || url.password) && 'This link carries a username or password.',
    ].filter(Boolean);
    return (
        <Sheet title="You're leaving World of Ideas" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Stay here</Button>
                <Button kind={warnings.length ? 'danger' : 'primary'} onClick={() => { window.open(url.href, '_blank', 'noopener,noreferrer'); onClose(); }}>Open {host}</Button>
            </div>}>
            <p style={{ marginTop: 0 }}>This link goes to <b>{host}</b>:</p>
            <p className="ts-url">{url.href}</p>
            {warnings.length > 0 && <ul className="ts-warn">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
            <p className="ds-small" style={{ marginBottom: 0 }}>Members add these links; World of Ideas doesn’t check the sites they lead to. Never type your World of Ideas password on another site.</p>
        </Sheet>
    );
};

// const [openLink, leaveNode] = useSafeOpen(); openLink(url); render {leaveNode}.
export const useSafeOpen = () => {
    const [pending, setPending] = useState(null);
    const open = useCallback((raw) => {
        const url = parseLink(raw);
        if (!url) return;
        if (url.origin === window.location.origin || SITE_HOSTS.includes(url.hostname)) {
            window.location.assign(url.href);
            return;
        }
        setPending(url);
    }, []);
    const node = pending ? <LeaveSheet url={pending} onClose={() => setPending(null)} /> : null;
    return [open, node];
};

// Plain text with web addresses turned into safe links.
const URL_RE = /(https?:\/\/[^\s<>"']+)/g;
export const Linkify = ({ text, onOpen }) => {
    const parts = String(text || '').split(URL_RE);
    return parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const trimmed = part.replace(/[.,!?;:)\]]+$/, '');
        const rest = part.slice(trimmed.length);
        return (
            <React.Fragment key={i}>
                <button type="button" className="ts-inline-link" onClick={() => onOpen(trimmed)}>{trimmed}</button>{rest}
            </React.Fragment>
        );
    });
};

// Under every composer: clubs are public.
export const PublicNote = () => (
    <div className="ts-public-note">Public: anyone can read this club. Don&apos;t share phone numbers, home addresses or passwords.</div>
);

const LOG_TEXT = {
    member_joined: 'joined', member_left: 'left', member_removed: 'removed a member',
    role_changed: 'changed a role', leader_changed: 'changed the leader',
    rule_added: 'added a rule', rule_changed: 'changed a rule', rule_removed: 'removed a rule',
    thread_pin: 'pinned a thread', thread_unpin: 'unpinned a thread', thread_lock: 'locked a thread', thread_unlock: 'unlocked a thread',
    member_muted: 'muted a member', member_unmuted: 'unmuted a member', content_removed: 'removed a post',
    proposal_created: 'proposed', proposal_opened: 'Voting opened on', proposal_passed: 'Passed:', proposal_failed: 'Did not pass:',
    proposal_applied: 'Applied:', proposal_cancelled: 'Withdrawn:',
    club_created: 'started the club', settings_changed: 'changed settings',
};
const SETTING_TEXT = {
    name: (v) => `renamed the club to "${v}"`,
    kind: (v) => `made it ${({ idea_team: 'an idea team', cause: 'a cause club', local: 'a local club', org: 'an organization club', official: 'an official club' })[v] || v}`,
    governance: (v) => `switched to ${({ led: 'led', council: 'council', member_run: 'member-run' })[v] || v}`,
    join_policy: (v) => `set joining to ${({ open: 'open', request: 'request to join', invite: 'invite only' })[v] || v}`,
    posting: (v) => ({ members: 'let members post', leads: 'made it leads-only posting', closed: 'made the club read-only' })[v] || `set posting to ${v}`,
    vote_days: (v) => `set votes to last ${v} days`,
    quorum_pct: (v) => `set quorum to ${v}%`,
    min_member_days: (v) => `let members vote after ${v} days`,
    charter: () => 'edited the charter',
    place: (v) => `set the place to ${v || 'none'}`,
};
export const describeLog = (row, nameById) => {
    const who = row.actor ? nameOf(row.actor) : null;
    const target = row.target_id && nameById.get(row.target_id);
    const title = row.detail?.title ? `"${row.detail.title}"` : '';
    const verb = LOG_TEXT[row.action] || row.action.replace(/_/g, ' ');
    if (row.action === 'member_joined') return `${target || who || 'Someone'} joined`;
    if (row.action === 'member_left') return `${target || who || 'Someone'} left`;
    if (row.action === 'role_changed') return `${who || 'The club'} made ${target || 'a member'} ${String(row.detail?.to || '').replace('_', '-')}${row.detail?.title ? ` (${row.detail.title})` : ''}`;
    if (row.action === 'leader_changed') return `${target || 'Someone'} became leader`;
    if (row.action === 'content_removed') return `${who || 'A moderator'} removed a ${row.detail?.type || 'post'}${row.detail?.rule ? ` for "${row.detail.rule}"` : ''}`;
    if (row.action.startsWith('proposal_') && row.action !== 'proposal_created') return `${verb} ${title}`;
    if (row.action === 'club_created') return `${who || 'Someone'} started the club`;
    if (row.action === 'settings_changed') {
        const parts = Object.entries(row.detail || {}).map(([k, v]) => SETTING_TEXT[k]?.(v)).filter(Boolean);
        return `${who || 'A vote'} ${parts.length ? parts.join(', ') : 'changed settings'}`;
    }
    if (who) return `${who} ${verb} ${title || (target ? target : '')}`.trim();
    return `${verb} ${title}`.trim();
};
