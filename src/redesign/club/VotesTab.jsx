// Club votes: open proposals, ones waiting for a second, results, and the
// governance log. One member, one vote.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, History } from 'lucide-react';
import { Card, Button, Chip, Empty, Section, Tabs, timeAgo } from '../ui';
import * as api from '../../team/teamApi';
import { nameOf, Field, describeLog, Person, Sheet } from './shared';
import LogCheck from './LogCheck';

const STATUS = {
    sponsoring: { label: 'Needs a second', tone: 'gold' },
    open: { label: 'Voting', tone: 'brand' },
    passed: { label: 'Passed', tone: 'go' },
    failed: { label: 'Did not pass' },
    cancelled: { label: 'Withdrawn' },
};

const Tally = ({ p }) => {
    const total = Math.max(p.eligible_count, 1);
    const pct = (n) => `${(n / total) * 100}%`;
    const needed = Math.min(p.eligible_count, Math.max(3, Math.ceil((p.eligible_count * p.quorum_pct) / 100)));
    const turnout = p.yes_count + p.no_count + p.abstain_count;
    return (
        <div>
            <div className="ts-tally" aria-label={`${p.yes_count} yes, ${p.no_count} no, ${p.abstain_count} abstain of ${p.eligible_count}`}>
                <span className="yes" style={{ width: pct(p.yes_count) }} />
                <span className="no" style={{ width: pct(p.no_count) }} />
                <span className="abstain" style={{ width: pct(p.abstain_count) }} />
            </div>
            <div className="ts-tally-legend">
                <span>{p.yes_count} yes</span><span>{p.no_count} no</span><span>{p.abstain_count} abstain</span>
                <span>{turnout} of {p.eligible_count} voted · {needed} needed</span>
                <span>{api.PROPOSAL_KINDS[p.kind]?.needs}</span>
            </div>
        </div>
    );
};

const describePayload = (p, members, rules) => {
    const who = (id) => nameOf(members.find((m) => m.user_id === id)?.profile);
    const pl = p.payload || {};
    switch (p.kind) {
        case 'rule_add': return `New rule: ${pl.title}${pl.body ? ` — ${pl.body}` : ''}`;
        case 'rule_change': return `Rule "${rules.find((r) => r.id === pl.rule_id)?.title || 'a rule'}" becomes: ${pl.title}${pl.body ? ` — ${pl.body}` : ''}`;
        case 'rule_remove': return `Remove the rule "${rules.find((r) => r.id === pl.rule_id)?.title || 'a rule'}"`;
        case 'charter': return 'Replace the charter with the text above.';
        case 'governance': return `Switch to ${api.GOVERNANCE[pl.mode]?.label}: ${api.GOVERNANCE[pl.mode]?.says}`;
        case 'settings': return Object.entries(pl).map(([k, v]) => (k === 'posting'
            ? `who can post: ${api.POSTING[v]?.label || v}` : `${k.replace(/_/g, ' ')}: ${v}`)).join(', ');
        case 'role': return `Make ${who(pl.user_id)} ${api.ROLE_LABEL[pl.role]?.toLowerCase()}`;
        case 'remove_member': return `Remove ${who(pl.user_id)} from the club`;
        case 'fund_request': return `Ask the Idea Fund for $${Number(pl.amount_usd).toLocaleString()} for ${pl.purpose}. The fund council makes the final call.`;
        default: return null;
    }
};

const ProposeSheet = ({ ctx, onClose, onDone }) => {
    const { club, members, rules, run, busy } = ctx;
    // A read-only club can only vote to reopen (Change settings, who can post).
    const [kind, setKind] = useState(club.posting === 'closed' ? 'settings' : 'general');
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [pl, setPl] = useState({});
    const set = (k, v) => setPl((x) => ({ ...x, [k]: v }));
    const kinds = Object.entries(api.PROPOSAL_KINDS);

    const payload = () => {
        switch (kind) {
            case 'rule_add': return { title: pl.title, body: pl.body || '' };
            case 'rule_change': return { rule_id: pl.rule_id, title: pl.title, body: pl.body || '' };
            case 'rule_remove': return { rule_id: pl.rule_id };
            case 'charter': return { charter: body };
            case 'governance': return { mode: pl.mode };
            case 'settings': {
                const out = {};
                for (const k of ['join_policy', 'vote_days', 'quorum_pct', 'min_member_days', 'posting']) if (pl[k] !== undefined && pl[k] !== '') out[k] = (k === 'join_policy' || k === 'posting') ? pl[k] : Number(pl[k]);
                return out;
            }
            case 'role': return { user_id: pl.user_id, role: pl.role };
            case 'remove_member': return { user_id: pl.user_id };
            case 'fund_request': return { amount_usd: Number(pl.amount_usd), purpose: pl.purpose, idea_id: pl.idea_id || undefined };
            default: return {};
        }
    };
    const submit = async () => {
        const id = await run(() => api.propose(club.id, kind, title.trim(), body.trim(), payload()), 'Proposal posted. It opens for voting once someone seconds it.');
        if (id) onDone(id);
    };
    const memberOptions = members.map((m) => <option key={m.user_id} value={m.user_id}>{nameOf(m.profile)} ({api.ROLE_LABEL[m.role]})</option>);
    const ruleOptions = rules.map((r, i) => <option key={r.id} value={r.id}>{i + 1}. {r.title}</option>);

    return (
        <Sheet title="New proposal" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || title.trim().length < 4} onClick={submit}>Propose</Button>
            </div>}>
            <Field label="What kind of decision?">
                <select className="ts-select" value={kind} onChange={(e) => { setKind(e.target.value); setPl({}); }}>
                    {kinds.map(([id, k]) => <option key={id} value={id}>{k.label} · {k.needs}</option>)}
                </select>
            </Field>
            <Field label="Title"><input className="ts-input" value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} placeholder="Short and clear, like: Hold cleanups monthly" /></Field>
            {(kind === 'rule_change' || kind === 'rule_remove') && (
                <Field label="Which rule?"><select className="ts-select" value={pl.rule_id || ''} onChange={(e) => set('rule_id', e.target.value)}><option value="">Pick a rule</option>{ruleOptions}</select></Field>
            )}
            {(kind === 'rule_add' || kind === 'rule_change') && (<>
                <Field label="Rule"><input className="ts-input" value={pl.title || ''} maxLength={120} onChange={(e) => set('title', e.target.value)} /></Field>
                <Field label="What it means (optional)"><input className="ts-input" value={pl.body || ''} maxLength={2000} onChange={(e) => set('body', e.target.value)} /></Field>
            </>)}
            {kind === 'governance' && (
                <div className="ts-options" style={{ marginBottom: 'var(--s3)' }}>
                    {Object.entries(api.GOVERNANCE).filter(([id]) => id !== club.governance).map(([id, g]) => (
                        <button key={id} type="button" className="ts-option" aria-pressed={pl.mode === id} onClick={() => set('mode', id)}>{g.label}<small>{g.says}</small></button>
                    ))}
                </div>
            )}
            {kind === 'settings' && (<>
                <Field label="Who can post"><select className="ts-select" value={pl.posting || ''} onChange={(e) => set('posting', e.target.value)}>
                    <option value="">No change ({api.POSTING[club.posting]?.label})</option>
                    {Object.entries(api.POSTING).filter(([id]) => id !== club.posting).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
                </select></Field>
                <Field label="Joining"><select className="ts-select" value={pl.join_policy || ''} onChange={(e) => set('join_policy', e.target.value)}>
                    <option value="">No change ({api.JOIN_POLICY[club.join_policy]?.label})</option>
                    {Object.entries(api.JOIN_POLICY).map(([id, j]) => <option key={id} value={id}>{j.label}</option>)}
                </select></Field>
                <Field label={`Days a vote lasts (now ${club.vote_days})`}><input className="ts-input" type="number" min={1} max={14} value={pl.vote_days ?? ''} onChange={(e) => set('vote_days', e.target.value)} /></Field>
                <Field label={`Quorum % (now ${club.quorum_pct})`}><input className="ts-input" type="number" min={1} max={100} value={pl.quorum_pct ?? ''} onChange={(e) => set('quorum_pct', e.target.value)} /></Field>
                <Field label={`Days in the club before voting (now ${club.min_member_days})`}><input className="ts-input" type="number" min={0} max={90} value={pl.min_member_days ?? ''} onChange={(e) => set('min_member_days', e.target.value)} /></Field>
            </>)}
            {(kind === 'role' || kind === 'remove_member') && (
                <Field label="Who?"><select className="ts-select" value={pl.user_id || ''} onChange={(e) => set('user_id', e.target.value)}><option value="">Pick a member</option>{memberOptions}</select></Field>
            )}
            {kind === 'role' && (
                <Field label="New role"><select className="ts-select" value={pl.role || ''} onChange={(e) => set('role', e.target.value)}>
                    <option value="">Pick a role</option>
                    {['leader', 'co_lead', 'moderator', 'member'].map((r) => <option key={r} value={r}>{api.ROLE_LABEL[r]}</option>)}
                </select></Field>
            )}
            {kind === 'fund_request' && (<>
                <Field label="Amount (US dollars)"><input className="ts-input" type="number" min={1} value={pl.amount_usd || ''} onChange={(e) => set('amount_usd', e.target.value)} /></Field>
                <Field label="What it pays for"><input className="ts-input" value={pl.purpose || ''} maxLength={300} onChange={(e) => set('purpose', e.target.value)} /></Field>
                <p className="ds-small">This vote shows the Idea Fund council what members want. The council decides and pays out.</p>
            </>)}
            <Field label={kind === 'charter' ? 'New charter' : 'Why (optional)'}>
                <textarea className="ts-textarea" value={body} maxLength={kind === 'charter' ? 20000 : 10000} onChange={(e) => setBody(e.target.value)}
                    placeholder={kind === 'charter' ? club.charter : 'Explain the reason and what changes'} />
            </Field>
        </Sheet>
    );
};

const ProposalSheet = ({ ctx, proposal, onClose, onChanged }) => {
    const { user, members, rules, run, busy } = ctx;
    const [detail, setDetail] = useState(null);
    const [reason, setReason] = useState('');
    const load = useCallback(async () => setDetail(await api.getProposalDetail(proposal.id).catch(() => null)), [proposal.id]);
    useEffect(() => { void load(); }, [load]);
    const p = proposal;
    const mine = detail?.votes.find((v) => v.user_id === user?.id);
    const canVote = p.status === 'open' && detail?.voters.has(user?.id);
    const canSecond = p.status === 'sponsoring' && p.author_id !== user?.id && !detail?.sponsors.includes(user?.id);
    const after = async () => { await load(); await onChanged(); };
    const what = describePayload(p, members, rules);

    return (
        <Sheet title={p.title} onClose={onClose}>
            <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginBottom: 'var(--s3)' }}>
                <Chip tone={STATUS[p.status]?.tone}>{STATUS[p.status]?.label}</Chip>
                <Chip>{api.PROPOSAL_KINDS[p.kind]?.label}</Chip>
                {p.status !== 'sponsoring' && <Chip tone={p.binding ? 'brand' : undefined}>{p.binding ? 'Binding' : 'Advisory'}</Chip>}
            </div>
            <p className="ds-small">Proposed by {nameOf(p.author)} · {timeAgo(p.created_at)}{p.closes_at && p.status === 'open' ? ` · closes ${new Date(p.closes_at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</p>
            {p.body && <p className="ts-prose">{p.body}</p>}
            {what && <Card quiet><b>If it passes:</b> {what}</Card>}
            {p.outcome_note && <p><b>{p.outcome_note}</b>{p.applied_at ? ' The change has been made.' : ''}</p>}
            {p.status !== 'sponsoring' && p.status !== 'cancelled' && <div style={{ margin: 'var(--s4) 0' }}><Tally p={p} /></div>}

            {p.status === 'sponsoring' && (
                <p className="ds-small">Needs {p.sponsors_needed} {p.sponsors_needed === 1 ? 'member' : 'members'} to second it before voting opens ({detail?.sponsors.length || 0} so far).</p>
            )}
            {canSecond && <Button kind="go" disabled={busy} onClick={() => run(() => api.sponsor(p.id), 'Seconded.').then(after)}>Second this proposal</Button>}
            {p.status === 'sponsoring' && p.author_id === user?.id && (
                <Button kind="ghost" disabled={busy} onClick={() => run(() => api.cancelProposal(p.id), 'Withdrawn.').then(after)}>Withdraw</Button>
            )}

            {canVote && (
                <Card style={{ marginTop: 'var(--s3)' }}>
                    <b>{mine ? `You voted ${mine.choice}. You can change it until it closes.` : 'Your vote'}</b>
                    <Field label="Reason (optional, shown with your vote)"><input className="ts-input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
                    <div className="ts-choice">
                        {[['yes', 'go', 'Yes'], ['no', 'danger', 'No'], ['abstain', 'secondary', 'Abstain']].map(([c, k, label]) => (
                            <Button key={c} kind={k} aria-pressed={mine?.choice === c} disabled={busy} onClick={() => run(() => api.vote(p.id, c, reason), 'Vote saved.').then(after)}>{label}</Button>
                        ))}
                    </div>
                </Card>
            )}
            {p.status === 'open' && user && detail && !detail.voters.has(user.id) && (
                <p className="ds-small">Only members who had been in the club for {ctx.club.min_member_days} days when voting opened can vote on this one.</p>
            )}

            {detail?.votes.length > 0 && (
                <Section title="Votes">
                    <div className="ds-stack" style={{ '--gap': '8px' }}>
                        {detail.votes.map((v) => (
                            <div key={v.user_id} className="ds-row" style={{ '--gap': '8px', justifyContent: 'space-between' }}>
                                <Person profile={v.voter} size={24} />
                                <span className="ds-small" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.reason}</span>
                                <Chip tone={v.choice === 'yes' ? 'go' : v.choice === 'no' ? 'brand' : undefined}>{v.choice}</Chip>
                            </div>
                        ))}
                    </div>
                </Section>
            )}
        </Sheet>
    );
};

const VotesTab = ({ ctx, initialProposal }) => {
    const { club, isMember, members } = ctx;
    const [list, setList] = useState(null);
    const [view, setView] = useState('open');
    const [proposing, setProposing] = useState(false);
    const [openId, setOpenId] = useState(initialProposal || null);
    const [log, setLog] = useState(null);

    const load = useCallback(async () => {
        const rows = await api.getProposals(club.id).catch(() => []);
        setList(rows);
        return rows;
    }, [club.id]);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => { if (view === 'history') api.getLog(club.id).then(setLog).catch(() => setLog([])); }, [view, club.id]);

    const nameById = useMemo(() => new Map(members.map((m) => [m.user_id, nameOf(m.profile)])), [members]);
    if (!list) return <div className="ds-muted">Loading…</div>;
    const groups = {
        open: list.filter((p) => p.status === 'open'),
        sponsoring: list.filter((p) => p.status === 'sponsoring'),
        closed: list.filter((p) => ['passed', 'failed', 'cancelled'].includes(p.status)),
    };
    const shown = groups[view] || [];
    const current = list.find((p) => p.id === openId);

    return (
        <div>
            <Card quiet style={{ marginBottom: 'var(--s4)' }}>
                <b>{api.GOVERNANCE[club.governance]?.label} club.</b> {api.GOVERNANCE[club.governance]?.says} One member, one vote.
                {' '}Members of {club.min_member_days}+ days can propose and vote; votes last {club.vote_days} days and need {club.quorum_pct}% turnout.
            </Card>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px', justifyContent: 'space-between', marginBottom: 'var(--s4)' }}>
                <Tabs value={view} onChange={setView} tabs={[
                    { id: 'open', label: 'Voting', count: groups.open.length },
                    { id: 'sponsoring', label: 'Needs a second', count: groups.sponsoring.length },
                    { id: 'closed', label: 'Results' },
                    { id: 'history', label: 'Log' },
                ]} />
                {isMember && <Button kind="primary" onClick={() => setProposing(true)}><Plus size={16} /> Propose</Button>}
            </div>

            {view === 'history' ? (
                <Card>
                    <h3 className="ds-h3" style={{ marginTop: 0 }}><History size={16} style={{ verticalAlign: '-2px' }} /> Governance log</h3>
                    <p className="ds-small">Every role change, rule change, settings change, removal and vote, as it happened. It can't be edited.</p>
                    <LogCheck club={club} toast={ctx.toast} />
                    {!log ? <span className="ds-muted">Loading…</span> : (
                        <div className="ts-log"><ul>
                            {log.map((row) => <li key={row.id}>{describeLog(row, nameById)} <span className="ds-muted">· {timeAgo(row.created_at)}</span></li>)}
                        </ul></div>
                    )}
                </Card>
            ) : shown.length === 0 ? (
                <Empty icon="🗳️" title={view === 'open' ? 'No votes open' : view === 'sponsoring' ? 'Nothing waiting for a second' : 'No results yet'}>
                    {isMember ? 'Propose a rule, a role, a decision or a funding request.' : 'Members propose and vote on club decisions here.'}
                </Empty>
            ) : (
                <div className="ds-stack" style={{ '--gap': '10px' }}>
                    {shown.map((p) => (
                        <Card key={p.id} onClick={() => setOpenId(p.id)} style={{ cursor: 'pointer' }}>
                            <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginBottom: 6 }}>
                                <Chip tone={STATUS[p.status]?.tone}>{STATUS[p.status]?.label}</Chip>
                                <Chip>{api.PROPOSAL_KINDS[p.kind]?.label}</Chip>
                                {p.status === 'open' && <span className="ds-small">closes {new Date(p.closes_at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</span>}
                            </div>
                            <h3 className="ds-h3" style={{ margin: '0 0 8px' }}>{p.title}</h3>
                            {p.status !== 'sponsoring' && p.status !== 'cancelled' ? <Tally p={p} /> : <span className="ds-small">By {nameOf(p.author)} · needs {p.sponsors_needed} to second</span>}
                            {p.outcome_note && <p className="ds-small" style={{ marginBottom: 0 }}>{p.outcome_note}</p>}
                        </Card>
                    ))}
                </div>
            )}

            {proposing && <ProposeSheet ctx={ctx} onClose={() => setProposing(false)} onDone={async (id) => { setProposing(false); const rows = await load(); setView(rows.find((p) => p.id === id)?.status === 'open' ? 'open' : 'sponsoring'); setOpenId(id); }} />}
            {current && <ProposalSheet ctx={ctx} proposal={current} onClose={() => setOpenId(null)} onChanged={async () => { await load(); await ctx.reload(); }} />}
        </div>
    );
};

export default VotesTab;
