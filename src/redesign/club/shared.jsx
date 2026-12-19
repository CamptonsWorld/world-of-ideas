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

const LOG_TEXT = {
    member_joined: 'joined', member_left: 'left', member_removed: 'removed a member',
    role_changed: 'changed a role', leader_changed: 'changed the leader',
    rule_added: 'added a rule', rule_changed: 'changed a rule', rule_removed: 'removed a rule',
    thread_pin: 'pinned a thread', thread_unpin: 'unpinned a thread', thread_lock: 'locked a thread', thread_unlock: 'unlocked a thread',
    member_muted: 'muted a member', member_unmuted: 'unmuted a member', content_removed: 'removed a post',
    proposal_created: 'proposed', proposal_opened: 'Voting opened on', proposal_passed: 'Passed:', proposal_failed: 'Did not pass:',
    proposal_applied: 'Applied:', proposal_cancelled: 'Withdrawn:',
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
    if (who) return `${who} ${verb} ${title || (target ? target : '')}`.trim();
    return `${verb} ${title}`.trim();
};
