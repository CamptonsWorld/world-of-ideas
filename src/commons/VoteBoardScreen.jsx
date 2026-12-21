// Vote board: members vote on features, community rules and priorities.
// Anyone eligible can propose a vote; moderators open it, and answer it when
// it closes. Ballots are secret: people see totals, never who voted for what.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Vote, Plus, Check, Clock, Users, ShieldCheck, MessageSquareReply, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Tabs, timeAgo, compact } from '../redesign/ui';
import { useToast, useAction, Sheet, Field, nameOf } from '../redesign/club/shared';
import Markdown from './Markdown';
import * as api from './commonsApi';
import ReportButton from '../moderation/ReportButton';
import '../redesign/club/team.css';
import './commons.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import JoinLink from '../auth/JoinLink';

const timeLeft = (ts) => {
    const ms = new Date(ts || 0).getTime() - Date.now();
    if (!ts || ms <= 0) return 'closing now';
    const h = Math.round(ms / 3600e3);
    if (h < 1) return 'closes within the hour';
    if (h < 48) return `closes in ${h} ${h === 1 ? 'hour' : 'hours'}`;
    return `closes in ${Math.round(h / 24)} days`;
};
const SEE_LABEL = { live: 'Results show as votes come in', after_vote: 'Results show after you vote', after_close: 'Results show when it closes' };

const ProposeSheet = ({ canStaff, busy, onClose, onSubmit }) => {
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [options, setOptions] = useState(['', '']);
    const [kind, setKind] = useState('feature');
    const [method, setMethod] = useState('single');
    const [max, setMax] = useState(2);
    const [days, setDays] = useState(7);
    const [results, setResults] = useState('after_vote');
    const [openNow, setOpenNow] = useState(false);
    const clean = options.map((o) => o.trim()).filter(Boolean);
    const ok = title.trim().length >= 5 && new Set(clean.map((o) => o.toLowerCase())).size >= 2;
    const setOpt = (i, v) => setOptions((o) => o.map((x, j) => (j === i ? v : x)));
    return (
        <Sheet title="Propose a vote" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || !ok} onClick={() => onSubmit({
                    title: title.trim(), body: body.trim(), options: clean, kind, method, maxChoices: method === 'multi' ? Math.min(max, clean.length) : 1, days, results, open: canStaff && openNow,
                })}>{canStaff && openNow ? 'Open the vote' : 'Send to moderators'}</Button>
            </div>}>
            {!canStaff && <div className="cm-note" data-tone="votes" style={{ marginBottom: 'var(--s3)' }}><ShieldCheck size={16} /><span>Moderators check each proposal before it opens, so the board stays clear and fair. You&rsquo;ll get a notification either way.</span></div>}
            <Field label="Question"><input className="ts-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Should idea pages show a builders wanted badge?" /></Field>
            <Field label="Why it matters (optional)" hint="Markdown works."><textarea className="ts-textarea" value={body} maxLength={8000} onChange={(e) => setBody(e.target.value)} /></Field>
            <Field label="Choices" hint="Between 2 and 12.">
                <div className="ds-stack" style={{ '--gap': '6px' }}>
                    {options.map((o, i) => (
                        <div key={i} className="ds-row" style={{ '--gap': '6px' }}>
                            <input className="ts-input" value={o} maxLength={160} onChange={(e) => setOpt(i, e.target.value)} placeholder={`Choice ${i + 1}`} aria-label={`Choice ${i + 1}`} />
                            {options.length > 2 && <button type="button" className="ds-iconbtn" aria-label={`Remove choice ${i + 1}`} onClick={() => setOptions((x) => x.filter((_, j) => j !== i))}><X size={14} /></button>}
                        </div>
                    ))}
                    {options.length < 12 && <Button size="sm" kind="ghost" onClick={() => setOptions((x) => [...x, ''])}><Plus size={14} /> Add a choice</Button>}
                </div>
            </Field>
            <div className="ds-row ds-wrap" style={{ '--gap': 'var(--s3)', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 160px' }}><Field label="Type">
                    <select className="ts-select" value={kind} onChange={(e) => setKind(e.target.value)}>
                        {Object.entries(api.POLL_KINDS).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
                    </select>
                </Field></div>
                <div style={{ flex: '1 1 160px' }}><Field label="Voters pick">
                    <select className="ts-select" value={method} onChange={(e) => setMethod(e.target.value)}>
                        <option value="single">One choice</option>
                        <option value="multi">Several choices</option>
                    </select>
                </Field></div>
                {method === 'multi' && <div style={{ flex: '0 1 120px' }}><Field label="Up to">
                    <input className="ts-input" type="number" min={2} max={10} value={max} onChange={(e) => setMax(Math.max(2, Math.min(10, Number(e.target.value) || 2)))} />
                </Field></div>}
            </div>
            <div className="ds-row ds-wrap" style={{ '--gap': 'var(--s3)', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 160px' }}><Field label="Open for">
                    <select className="ts-select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                        {[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} days</option>)}
                    </select>
                </Field></div>
                <div style={{ flex: '1 1 220px' }}><Field label="Results">
                    <select className="ts-select" value={results} onChange={(e) => setResults(e.target.value)}>
                        {Object.entries(SEE_LABEL).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                    </select>
                </Field></div>
            </div>
            {canStaff && <label className="ds-row" style={{ '--gap': '8px', marginTop: 'var(--s2)' }}><input type="checkbox" checked={openNow} onChange={(e) => setOpenNow(e.target.checked)} /> Open it now (moderator)</label>}
        </Sheet>
    );
};

const PollCard = ({ poll, ctx, onChanged }) => {
    const { user, canModerate, run, busy } = ctx;
    const [res, setRes] = useState(null);
    const [picked, setPicked] = useState([]);
    const [reply, setReply] = useState('');
    const [declining, setDeclining] = useState(false);
    const demo = api.isDemo(poll);
    const load = useCallback(async () => {
        if (poll.status === 'proposed' || poll.status === 'declined') { setRes(null); return; }
        const r = await api.pollResults(poll.id).catch(() => null);
        setRes(r);
        setPicked(r?.my_votes || []);
    }, [poll.id, poll.status]);
    useEffect(() => { void load(); }, [load]);

    const options = res?.options || poll.options || [];
    const voters = res?.voters ?? poll.voter_count ?? 0;
    const see = !!res?.can_see;
    const mine = res?.my_votes || [];
    const open = poll.status === 'open';
    const multi = poll.method === 'multi';
    const top = see ? Math.max(0, ...options.map((o) => Number(o.votes || 0))) : 0;
    const toggle = (id) => {
        if (!open || demo) return;
        if (!user) { window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' })); return; }
        setPicked((p) => {
            if (!multi) return p[0] === id ? [] : [id];
            if (p.includes(id)) return p.filter((x) => x !== id);
            return p.length >= poll.max_choices ? p : [...p, id];
        });
    };
    const changed = picked.length !== mine.length || picked.some((x) => !mine.includes(x));
    const cast = async (list) => {
        const r = await run(() => api.votePoll(poll.id, list), list.length ? 'Vote counted. Thanks!' : 'Your vote was taken back.');
        if (r && typeof r === 'object') { setRes(r); setPicked(r.my_votes || []); }
    };
    const staff = (fn, ok) => run(fn, ok).then((r) => { if (r) onChanged(); });

    return (
        <Card data-tone="votes">
            <div className="cm-meta">
                <Chip hue={api.POLL_KINDS[poll.kind]?.tone || 'votes'}>{api.POLL_KINDS[poll.kind]?.label || 'Poll'}</Chip>
                {open && <span><Clock size={12} style={{ verticalAlign: -2 }} /> {timeLeft(poll.closes_at)}</span>}
                {poll.status === 'closed' && <span>Closed {timeAgo(poll.closes_at)}</span>}
                {poll.status === 'proposed' && <Chip tone="gold">Waiting for a moderator</Chip>}
                {poll.status === 'declined' && <Chip tone="stop">Not opened</Chip>}
                {(open || poll.status === 'closed') && <span><Users size={12} style={{ verticalAlign: -2 }} /> {compact(voters)} {voters === 1 ? 'voter' : 'voters'}</span>}
                {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
            </div>
            <h3 className="cm-title" style={{ fontSize: 'var(--t-lg)' }}>{poll.title}</h3>
            {poll.body && <Markdown text={poll.body} />}
            {open && <p className="ds-muted ds-small" style={{ margin: '8px 0 0' }}>{multi ? `Pick up to ${poll.max_choices}.` : 'Pick one.'} {SEE_LABEL[poll.results_visibility]}.</p>}

            <div className="cm-poll-options" role="group" aria-label="Choices">
                {options.map((o) => {
                    const v = Number(o.votes || 0);
                    const pct = see && voters ? Math.round((v / voters) * 100) : 0;
                    const on = picked.includes(o.id);
                    const lead = see && poll.status === 'closed' && v === top && top > 0;
                    return (
                        <button key={o.id} type="button" className="cm-poll-option" aria-pressed={on} disabled={!open || demo || (res && !res.can_vote && !!user)} onClick={() => toggle(o.id)}>
                            {see && <span className="cm-fill" style={{ width: `${pct}%` }} />}
                            {open && <span className={`cm-check${multi ? ' is-box' : ''}`}>{on && <Check size={12} />}</span>}
                            <span style={{ fontWeight: lead ? 700 : 500 }}>{o.label}{lead && ' 🏆'}{mine.includes(o.id) && <span className="ds-muted ds-small"> · your vote</span>}</span>
                            {see && <span className="cm-pct">{pct}%</span>}
                        </button>
                    );
                })}
            </div>

            {open && !demo && user && res && !res.can_vote && res.why_not && <p className="ds-muted ds-small" style={{ marginBottom: 0 }}>{res.why_not}</p>}
            {open && !demo && user && res?.can_vote && (
                <div className="cm-actions">
                    <Button kind="primary" disabled={busy || !picked.length || !changed} onClick={() => cast(picked)}>{mine.length ? 'Change my vote' : 'Vote'}</Button>
                    {mine.length > 0 && <Button kind="ghost" disabled={busy} onClick={() => cast([])}>Take my vote back</Button>}
                </div>
            )}
            {open && !user && !demo && <p className="ds-small" style={{ marginBottom: 0 }}><JoinLink>Join to vote. It&rsquo;s free.</JoinLink></p>}

            {poll.status === 'closed' && (poll.response ? (
                <div className="cm-response"><b style={{ display: 'block', marginBottom: 4 }}><MessageSquareReply size={14} style={{ verticalAlign: -2 }} /> The team&rsquo;s answer</b>{poll.response}</div>
            ) : <p className="ds-muted ds-small" style={{ marginBottom: 0 }}>The team will answer here soon.</p>)}
            {poll.status === 'declined' && poll.decline_reason && <div className="cm-response"><b>Why it wasn&rsquo;t opened:</b> {poll.decline_reason}</div>}

            {canModerate && !demo && (
                <div className="cm-actions" style={{ borderTop: '1px dashed var(--line)', paddingTop: 'var(--s3)' }}>
                    {(poll.status === 'proposed' || poll.status === 'declined') && <Button size="sm" kind="primary" disabled={busy} onClick={() => staff(() => api.openPoll(poll.id), 'Opened.')}>Open for {poll.days} days</Button>}
                    {poll.status === 'proposed' && !declining && <Button size="sm" onClick={() => setDeclining(true)}>Decline</Button>}
                    {open && <Button size="sm" disabled={busy} onClick={() => staff(() => api.respondPoll(poll.id, '', true), 'Closed.')}>Close early</Button>}
                    {(declining || (poll.status === 'closed' && !poll.response)) && (
                        <div className="ds-row ds-wrap" style={{ '--gap': '6px', width: '100%' }}>
                            <input className="ts-input" style={{ flex: '1 1 260px' }} value={reply} maxLength={4000} onChange={(e) => setReply(e.target.value)}
                                placeholder={declining ? 'Why it won’t open (the proposer sees this)' : 'Answer the community: what happens next'} />
                            <Button size="sm" kind="primary" disabled={busy || reply.trim().length < 3} onClick={() => staff(
                                () => (declining ? api.declinePoll(poll.id, reply.trim()) : api.respondPoll(poll.id, reply.trim(), false)), declining ? 'Declined.' : 'Answer posted.',
                            )}>{declining ? 'Decline' : 'Post answer'}</Button>
                        </div>
                    )}
                </div>
            )}
            {(poll.status === 'proposed' || poll.status === 'declined') && poll.creator && <p className="ds-muted ds-small" style={{ marginBottom: 0 }}>Proposed by {nameOf(poll.creator)} {timeAgo(poll.created_at)}</p>}
            {!demo && <div style={{ display: 'flex', justifyContent: 'flex-end' }}><ReportButton targetType="poll" targetId={poll.id} authorId={poll.created_by} style={{ fontSize: 'var(--t-sm)' }} /></div>}
        </Card>
    );
};

const VoteBoardScreen = () => {
    const { user, canModerate } = useAppContext();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [polls, setPolls] = useState(null);
    const [tab, setTab] = useState('open');
    const [proposing, setProposing] = useState(false);
    const load = useCallback(async () => setPolls(await api.listPolls().catch((e) => { toast(e.message, true); return []; })), [toast]);
    useEffect(() => { void load(); }, [load]);

    const groups = useMemo(() => {
        const g = { open: [], closed: [], proposed: [] };
        (polls || []).forEach((p) => {
            if (p.status === 'open' && new Date(p.closes_at) <= new Date()) g.closed.push({ ...p, status: 'closed' });
            else if (p.status === 'open') g.open.push(p);
            else if (p.status === 'closed') g.closed.push(p);
            else g.proposed.push(p);
        });
        g.open.sort((a, b) => new Date(a.closes_at) - new Date(b.closes_at));
        g.closed.sort((a, b) => new Date(b.closes_at) - new Date(a.closes_at));
        return g;
    }, [polls]);
    const propose = () => {
        if (!user) { window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' })); return; }
        setProposing(true);
    };
    const submit = async (p) => {
        const r = await run(() => api.proposePoll(p), p.open ? 'The vote is open.' : 'Sent. A moderator will look at it soon.');
        if (r) { setProposing(false); setTab(p.open ? 'open' : 'proposed'); void load(); }
    };
    const ctx = { user, canModerate, run, busy };
    const list = groups[tab] || [];
    const tabs = [
        { id: 'open', label: 'Open', count: groups.open.length },
        { id: 'closed', label: 'Results', count: groups.closed.length },
        ...(groups.proposed.length || canModerate ? [{ id: 'proposed', label: canModerate ? 'Proposals' : 'My proposals', count: groups.proposed.length }] : []),
    ];

    return (
        <Page>
            <PageHeader icon={Vote} eyebrow="Commons" title="Vote board"
                subtitle="Vote on what World of Ideas builds next, community rules and shared priorities. The team answers every vote when it closes."
                actions={<Button kind="primary" onClick={propose}><Plus size={16} /> Propose a vote</Button>} />
            <div className="ds-split cm-side-last">
                <div className="ds-split-main">
                    <Tabs tabs={tabs} value={tab} onChange={setTab} style={{ marginBottom: 'var(--s4)' }} />
                    {!polls ? <div className="ds-muted">Loading…</div> : list.length === 0 ? (
                        <Empty icon="🗳️" title={tab === 'open' ? 'No open votes right now' : tab === 'closed' ? 'No results yet' : 'No proposals waiting'}
                            action={<Button kind="primary" onClick={propose}>Propose a vote</Button>}>
                            Have a question the whole community should answer? Propose it.
                        </Empty>
                    ) : (
                        <div className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
                            {list.map((p) => <PollCard key={p.id} poll={p} ctx={ctx} onChanged={load} />)}
                        </div>
                    )}
                </div>
                <aside className="ds-split-side">
                    <Card quiet data-tone="votes">
                        <h2 className="ds-h3" style={{ marginTop: 0 }}>How voting works</h2>
                        <div className="ds-stack ds-small" style={{ '--gap': '10px', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                            <span><b>Secret ballot.</b> Everyone sees the totals. No one, staff included, can see how you voted from the site.</span>
                            <span><b>One person, one vote.</b> You can vote once your email is confirmed and your account is at least a week old when the vote opens. This keeps fresh accounts from swinging results.</span>
                            <span><b>Change your mind.</b> You can change or take back your vote until it closes.</span>
                            <span><b>Every vote gets an answer.</b> When a vote closes, the team posts what happens next.</span>
                        </div>
                    </Card>
                </aside>
            </div>
            {proposing && <ProposeSheet canStaff={!!canModerate} busy={busy} onClose={() => setProposing(false)} onSubmit={submit} />}
            {toastNode}
        </Page>
    );
};

export default VoteBoardScreen;
