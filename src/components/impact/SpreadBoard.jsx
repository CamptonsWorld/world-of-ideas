// The "Spreading ideas" board: Spread points for bringing people to ideas and
// for comments other members upvote. Separate from impact points and Trust.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { buildShareLink } from '../../utils/deepLinks';
import { ui } from '../plan/ui';
import { Avatar, Segmented } from './Scoreboard';
import { SPREAD_KIND_LABELS, SPREAD_RULES, getMySpread, getSpreadBoard, useShareCode, withShareCode } from './spread';

const PERIODS = [
    { id: 'week', label: 'This week' },
    { id: 'month', label: 'This month' },
    { id: 'all', label: 'All time' },
];

const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { window.prompt('Copy this link:', text); return false; }
};

export default function SpreadBoard() {
    const { user, viewProfile } = useAppContext();
    const [period, setPeriod] = useState('week');
    const [rows, setRows] = useState(null);
    const [me, setMe] = useState(null);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);
    const code = useShareCode(user?.id);
    const inviteLink = user?.id && code ? withShareCode(buildShareLink('profile', user.id), code) : null;

    useEffect(() => {
        let active = true;
        setRows(null); setError('');
        getSpreadBoard({ period, limit: 50 })
            .then((r) => { if (active) setRows(r); })
            .catch((e) => { if (active) { setRows([]); setError(e.message); } });
        return () => { active = false; };
    }, [period]);

    useEffect(() => {
        let active = true;
        if (!user?.id) { setMe(null); return undefined; }
        getMySpread(period).then((m) => { if (active) setMe(m); }).catch(() => {});
        return () => { active = false; };
    }, [user?.id, period]);

    useEffect(() => {
        if (!copied) return undefined;
        const t = setTimeout(() => setCopied(false), 1800);
        return () => clearTimeout(t);
    }, [copied]);

    const periodLabel = PERIODS.find((p) => p.id === period).label.toLowerCase();

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ ...ui.card, display: 'grid', gap: '0.5rem' }}>
                <div style={{ fontWeight: 800, color: 'var(--color-text-main)', fontSize: '1.05rem' }}>Spread good ideas</div>
                <div style={ui.muted}>
                    Share an idea with people who will care. You earn Spread points when they take part, never for clicks or views.
                    Spread can&rsquo;t be bought and doesn&rsquo;t change your Trust, which only confirmed work builds.
                </div>
                <ul style={{ margin: '0.2rem 0 0', paddingLeft: 0, listStyle: 'none', display: 'grid', gap: '0.3rem' }}>
                    {SPREAD_RULES.map((r) => (
                        <li key={r.text} style={{ display: 'flex', gap: '0.6rem', alignItems: 'baseline', fontSize: '0.86rem', color: 'var(--color-text-main)' }}>
                            <span style={{ ...ui.chip, background: 'rgba(0,184,148,0.12)', color: 'var(--color-secondary)', fontWeight: 800 }}>+{r.points}</span>
                            <span>{r.text}</span>
                        </li>
                    ))}
                </ul>
                <div style={{ ...ui.muted, fontSize: '0.78rem' }}>
                    To keep it fair: up to 30 a day from shares and 30 from upvotes, one person can only count a few times a month,
                    and accounts less than a week old count only once they finish confirmed work.
                </div>
                {me && (
                    <div style={{ marginTop: '0.3rem', fontWeight: 700, color: 'var(--color-text-main)' }}>
                        You: {me.points} Spread {periodLabel}
                        {me.points > 0 && me.rank ? `, #${me.rank} of ${me.ranked}` : '. Share an idea you believe in to get on the board.'}
                        {me.on_their_way > 0 && (
                            <span style={{ ...ui.muted, display: 'block', fontWeight: 600 }}>
                                {me.on_their_way} {me.on_their_way === 1 ? 'person' : 'people'} joined through your links and {me.on_their_way === 1 ? 'hasn\u2019t' : 'haven\u2019t'} finished a task yet. Help them find one.
                            </span>
                        )}
                    </div>
                )}
                {inviteLink && (
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                        <button type="button" style={ui.btnPrimary} onClick={async () => { if (await copy(inviteLink)) setCopied(true); }}>
                            {copied ? 'Invite link copied' : 'Copy your invite link'}
                        </button>
                        <span style={{ ...ui.muted, fontSize: '0.78rem' }}>Links you share from any idea or club carry your code too.</span>
                    </div>
                )}
            </div>

            <div>
                <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
            </div>

            {rows === null ? (
                <div style={ui.muted}>Loading{'\u2026'}</div>
            ) : rows.length === 0 ? (
                <div style={{ ...ui.card, ...ui.muted }}>{error || `Nobody has earned Spread ${periodLabel} yet. Be the first.`}</div>
            ) : (
                <ol aria-label="Spreading ideas board" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.5rem' }}>
                    {rows.map((r) => {
                        const isMe = r.id === user?.id;
                        return (
                            <li key={r.id}>
                                <button type="button" onClick={() => viewProfile?.(r.id)}
                                    style={{
                                        ...ui.card, width: '100%', display: 'flex', alignItems: 'center', gap: '0.8rem', textAlign: 'left',
                                        cursor: 'pointer', fontFamily: 'inherit', color: 'inherit', padding: '0.7rem 1rem',
                                        borderColor: isMe ? 'var(--color-secondary)' : 'var(--color-border)',
                                    }}>
                                    <span style={{ width: '2rem', textAlign: 'right', fontWeight: 800, flexShrink: 0, color: r.rank <= 3 ? 'var(--color-secondary)' : 'var(--color-text-muted)' }}>{r.rank}</span>
                                    <Avatar src={r.avatar} name={r.name} />
                                    <span style={{ flex: 1, minWidth: 0 }}>
                                        <span style={{ display: 'block', fontWeight: 700, color: 'var(--color-text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {r.name || 'Someone'}{isMe ? ' (you)' : ''}
                                        </span>
                                        <span style={{ ...ui.muted, fontSize: '0.78rem' }}>
                                            {r.brought} {r.brought === 1 ? 'person' : 'people'} brought in · {r.upvotes} comment {r.upvotes === 1 ? 'upvote' : 'upvotes'}
                                        </span>
                                    </span>
                                    <span style={{ textAlign: 'right', flexShrink: 0 }}>
                                        <span style={{ display: 'block', fontWeight: 800, fontSize: '1.15rem', color: 'var(--color-text-main)' }}>{r.points}</span>
                                        <span style={{ ...ui.muted, fontSize: '0.72rem' }}>Spread</span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
            )}

            {me?.recent?.length > 0 && (
                <div style={ui.card}>
                    <h3 style={ui.sectionTitle}>Your latest Spread</h3>
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.25rem' }}>
                        {me.recent.map((e, i) => (
                            <li key={`${e.created_at}-${i}`} style={{ fontSize: '0.86rem', color: 'var(--color-text-main)' }}>
                                +{e.points} · {SPREAD_KIND_LABELS[e.kind] || e.kind}{e.idea_title ? ` on "${e.idea_title}"` : ''}
                                <span style={ui.muted}> · {new Date(e.created_at).toLocaleDateString()}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
