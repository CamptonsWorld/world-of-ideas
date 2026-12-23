import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppContext } from '../context/AppContext';
import { REASON_NOTES, REPORT_REASONS, REPORT_DETAILS_MAX, isReportableId, submitContentReport } from './moderationApi';
import { askToJoin } from '../auth/joinPrompt';

const NOUNS = {
    idea: 'idea',
    idea_comment: 'comment',
    discussion: 'discussion',
    discussion_comment: 'comment',
    guide: 'guide',
    guide_comment: 'comment',
    group: 'club',
    group_post: 'club post',
    group_chat_message: 'message',
    chat_message: 'message',
    message: 'message',
    wiki_page: 'wiki page',
    wiki_revision: 'wiki page',
    poll: 'poll',
    agenda_item: 'nomination',
    policy_draft: 'policy draft',
    mission: 'mission',
    spot: 'spot',
    deed: 'good deed',
    role: 'role',
    agent: 'agent',
    agent_post: 'agent post',
    agent_signal: 'agent signal',
    agent_suggestion: 'agent suggestion',
    agent_message: 'agent message',
};

const FlagIcon = ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 22V4" />
        <path d="M4 4h12l-2 4 2 4H4" />
    </svg>
);

// A small "Report" control. Opens a short form: pick a reason, optionally add
// details, send. Reporting the same thing twice is harmless.
const ReportButton = ({ targetType, targetId, authorId = null, compact = false, style = {} }) => {
    const { user } = useAppContext();
    const [open, setOpen] = useState(false);

    if (!targetType || !isReportableId(targetId)) return null;
    if (user && authorId && user.id === authorId) return null;

    const noun = NOUNS[targetType] || 'post';

    return (
        <>
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setOpen(true); }}
                title={`Report this ${noun}`}
                aria-label={`Report this ${noun}`}
                style={{
                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                    background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                    color: 'var(--color-text-muted)', font: 'inherit', fontWeight: 'inherit',
                    ...style,
                }}
            >
                <FlagIcon size={compact ? 13 : 15} />
                {!compact && <span>Report</span>}
            </button>
            {open && <ReportDialog targetType={targetType} targetId={targetId} noun={noun} signedIn={!!user} onClose={() => setOpen(false)} />}
        </>
    );
};

const ReportDialog = ({ targetType, targetId, noun, signedIn, onClose }) => {
    const [reason, setReason] = useState('');
    const [details, setDetails] = useState('');
    const [state, setState] = useState({ status: 'idle', message: '' });
    const firstRef = useRef(null);

    useEffect(() => {
        firstRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const send = async (e) => {
        e.preventDefault();
        if (!reason || state.status === 'sending') return;
        setState({ status: 'sending', message: '' });
        const res = await submitContentReport({ targetType, targetId, reason, details });
        if (res.success) {
            setState({
                status: 'done',
                message: res.duplicate
                    ? `You've already reported this ${noun}. A moderator will look at it soon.`
                    : `Thanks. A moderator will look at this ${noun} soon.`,
            });
        } else {
            setState({ status: 'error', message: res.reason });
        }
    };

    const done = state.status === 'done';

    return createPortal(
        <div
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            style={{
                position: 'fixed', inset: 0, zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(20, 20, 30, 0.45)', backdropFilter: 'blur(4px)', padding: '1rem',
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="woi-report-title"
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: '100%', maxWidth: '420px', background: 'var(--bg-panel)', color: 'var(--color-text-main)',
                    borderRadius: '18px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', overflow: 'hidden', animation: 'fadeIn 0.2s ease',
                    fontWeight: 'normal', fontSize: '0.95rem', textAlign: 'left',
                }}
            >
                <div style={{ padding: '1.1rem 1.4rem', borderBottom: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <h2 id="woi-report-title" style={{ margin: 0, fontSize: '1.1rem' }}>Report this {noun}</h2>
                    <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: '1.4rem', lineHeight: 1, cursor: 'pointer', color: 'var(--color-text-muted)' }}>&times;</button>
                </div>

                {!signedIn ? (
                    <div style={{ padding: '1.4rem' }}>
                        <p style={{ marginTop: 0 }}>Join or log in to report this {noun}. Reports are private: the author never sees who sent them.</p>
                        <button ref={firstRef} type="button" onClick={() => { onClose(); askToJoin(`Join to report this ${noun}. Reports are private.`); }} style={buttonStyle(true)}>Join or log in</button>
                    </div>
                ) : done ? (
                    <div style={{ padding: '1.4rem' }}>
                        <p style={{ marginTop: 0 }}>{state.message}</p>
                        <button ref={firstRef} type="button" onClick={onClose} style={buttonStyle(true)}>Done</button>
                    </div>
                ) : (
                    <form onSubmit={send} style={{ padding: '1.1rem 1.4rem 1.4rem' }}>
                        <p style={{ margin: '0 0 0.8rem', color: 'var(--color-text-muted)', fontSize: '0.88rem' }}>
                            What's wrong with it? Reports are private: the author never sees who sent them.
                        </p>
                        <div role="radiogroup" aria-label="Reason" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.9rem' }}>
                            {REPORT_REASONS.map((r, i) => {
                                const on = reason === r;
                                return (
                                    <button
                                        key={r}
                                        ref={i === 0 ? firstRef : undefined}
                                        type="button"
                                        role="radio"
                                        aria-checked={on}
                                        onClick={() => setReason(r)}
                                        style={{
                                            padding: '0.4rem 0.75rem', borderRadius: '999px', cursor: 'pointer', fontSize: '0.85rem',
                                            border: `1px solid ${on ? 'var(--color-primary)' : 'var(--color-border)'}`,
                                            background: on ? 'var(--color-primary)' : 'transparent',
                                            color: on ? '#fff' : 'var(--color-text-main)', fontWeight: on ? 700 : 500,
                                        }}
                                    >
                                        {r}
                                    </button>
                                );
                            })}
                        </div>
                        {REASON_NOTES[reason] && (
                            <p style={{ margin: '-0.3rem 0 0.8rem', fontSize: '0.85rem', padding: '0.5rem 0.7rem', borderRadius: '10px', background: 'rgba(253,203,110,0.2)' }}>{REASON_NOTES[reason]}</p>
                        )}
                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem', color: 'var(--color-text-muted)' }} htmlFor="woi-report-details">
                            Anything a moderator should know? (optional)
                        </label>
                        <textarea
                            id="woi-report-details"
                            value={details}
                            maxLength={REPORT_DETAILS_MAX}
                            onChange={(e) => setDetails(e.target.value)}
                            rows={3}
                            style={{
                                width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '0.6rem 0.7rem', borderRadius: '10px',
                                border: '1px solid var(--color-border)', background: 'transparent', color: 'inherit', font: 'inherit', fontSize: '0.9rem',
                            }}
                        />
                        {state.status === 'error' && (
                            <div role="alert" style={{ marginTop: '0.6rem', color: '#d63031', fontSize: '0.85rem' }}>{state.message}</div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                            <button type="button" onClick={onClose} style={buttonStyle(false)}>Cancel</button>
                            <button type="submit" disabled={!reason || state.status === 'sending'} style={{ ...buttonStyle(true), opacity: !reason ? 0.5 : 1 }}>
                                {state.status === 'sending' ? 'Sending…' : 'Send report'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>,
        document.body
    );
};

const buttonStyle = (primary) => ({
    padding: '0.55rem 1.1rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem',
    border: primary ? 'none' : '1px solid var(--color-border)',
    background: primary ? 'var(--color-primary)' : 'transparent',
    color: primary ? '#fff' : 'var(--color-text-main)',
});

export default ReportButton;
