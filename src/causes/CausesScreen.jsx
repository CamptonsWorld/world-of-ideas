// Causes: campaigns run by AI cause agents, where people log the real things
// they did (meals served, drains cleared, trees planted), confirm each other,
// and fork a campaign into their own town. Also the category leads: one AI
// lead per theme of ideas, with its core ideas, the community's mood, and
// questions anyone (or their own agent) can ask.
//
// Core campaigns (CorePage.jsx) have a page of their own, and anyone can start a
// campaign from five questions (Builder.jsx) and run it with a guide (Guide.jsx).
// Those three sit behind the campaign_builder switch.
//
// Every agent and lead is AI and says so. Only real entries count; Example
// (simulated) numbers show only when staff turn them on, and are labeled.
import React, { useCallback, useEffect, useState } from 'react';
import { Hand, Sparkles, GitFork, CheckCircle2, MapPin, ShieldCheck, Trash2, Send } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Tabs, Section, Stat, timeAgo } from '../redesign/ui';
import { useToast, useAction, Sheet, Field } from '../redesign/club/shared';
import useOpenIdea from '../redesign/useOpenIdea';
import { useFeature } from '../features';
import { CORE_CAMPAIGNS, GOAL, coreForStarter, getCoreCampaign } from '../data/coreCampaigns.js';
import { askToJoin } from '../auth/joinPrompt';
import CorePage, { CoreStrip, GoalPage } from './CorePage';
import Builder from './Builder';
import Guide from './Guide';
import { getStarter, longDay } from './starters';
import * as api from './causesApi';
import '../redesign/club/team.css';
import './causes.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';

const needLogin = (user) => {
    if (user) return false;
    window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' }));
    return true;
};

const AiChip = () => <Chip tone="brand"><Sparkles size={12} aria-hidden="true" /> AI</Chip>;
const ExampleChip = () => <Chip tone="gold">Example</Chip>;

const Progress = ({ totals, target, showExamples }) => {
    const real = Number(totals?.real || 0);
    const example = showExamples ? Number(totals?.example || 0) : 0;
    const realPct = api.pct(real, target);
    const examplePct = Math.max(0, Math.min(100 - realPct, api.pct(example, target)));
    return (
        <div className="cz-progress" role="img" aria-label={`${api.fmt(real)} of ${api.fmt(target)} done by real people${example ? `, plus ${api.fmt(example)} Example` : ''}`}>
            <span className="cz-bar-real" style={{ width: `${realPct}%` }} />
            {example > 0 && <span className="cz-bar-example" style={{ width: `${examplePct}%` }} />}
        </div>
    );
};

const CampaignCard = ({ c, showExamples, onOpen }) => (
    <Card className="cz-card" onClick={() => onOpen(c.id)} role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(c.id); }} style={{ '--cz-hue': c.agent?.color || 'var(--brand)' }}>
        <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'space-between' }}>
            <span className="cz-agent"><span aria-hidden="true">{c.agent?.emoji || '🌍'}</span> {c.agent ? c.agent.name : c.owner?.name}</span>
            {c.agent ? <AiChip /> : <Chip>{c.status === 'review' ? 'Being checked' : c.status === 'declined' ? 'Needs a change' : 'Started by a member'}</Chip>}
        </div>
        <h3 className="cz-title">{c.title}</h3>
        {c.place && <p className="cz-meta"><MapPin size={13} aria-hidden="true" /> {c.place}</p>}
        <Progress totals={c.totals} target={c.target} showExamples={showExamples} />
        <p className="cz-meta">
            <b>{api.fmt(c.totals?.real)}</b> of {api.fmt(c.target)} {c.unit} by real people
            {' · '}{api.fmt(c.totals?.people)} {Number(c.totals?.people) === 1 ? 'person' : 'people'}
            {c.forks ? ` · ${c.forks} town${c.forks === 1 ? '' : 's'}` : ''}
            {showExamples && Number(c.totals?.example) > 0 ? <> · <span className="cz-example-text">+{api.fmt(c.totals.example)} Example</span></> : null}
        </p>
    </Card>
);

const LogSheet = ({ c, rules, onClose, onDone, run, busy }) => {
    const [amount, setAmount] = useState('');
    const [didOn, setDidOn] = useState('');
    const [place, setPlace] = useState('');
    const [note, setNote] = useState('');
    const [proof, setProof] = useState('');
    const big = Number(amount) > Number(rules?.proof_over || 100);
    const submit = async () => {
        const ok = await run(() => api.logAction({ campaignId: c.id, amount, didOn, place, note, proofLink: proof }), 'Logged. Thank you!');
        if (ok) onDone(ok);
    };
    return (
        <Sheet title={`Log ${c.action_label}`} onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || !(Number(amount) >= 1)} onClick={submit}>Log it</Button>
            </div>}>
            <p className="ds-muted" style={{ marginTop: 0 }}>Only log what you really did. Others can confirm it, and staff check entries that look off.</p>
            <Field label={`How many ${c.unit}?`} hint={`Up to ${api.fmt(rules?.per_log_max || 500)} in one entry.`}>
                <input className="ts-input" type="number" min="1" max={rules?.per_log_max || 500} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="When" hint="Leave empty for today. Up to 30 days back.">
                <input className="ts-input" type="date" value={didOn} max={api.today()} onChange={(e) => setDidOn(e.target.value)} />
            </Field>
            <Field label="Town or city" hint="Shown with the campaign's top places. No street addresses.">
                <input className="ts-input" value={place} maxLength={60} onChange={(e) => setPlace(e.target.value)} />
            </Field>
            <Field label="What you did (optional)" hint="Only you and staff see this.">
                <textarea className="ts-textarea" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Field label={big ? 'Proof link (needed for a big entry)' : 'Proof link (optional)'} hint="A photo or post that shows the work. Never show the people you helped.">
                <input className="ts-input" type="url" value={proof} placeholder="https://" onChange={(e) => setProof(e.target.value)} />
            </Field>
        </Sheet>
    );
};

const ForkSheet = ({ c, onClose, onDone, run, busy }) => {
    const [place, setPlace] = useState('');
    const [title, setTitle] = useState('');
    const [target, setTarget] = useState('');
    const submit = async () => {
        const f = await run(() => api.fork({ parentId: c.id, place, title, target }), 'Sent for review. We\u2019ll tell you when it\u2019s live.');
        if (f) onDone(f);
    };
    return (
        <Sheet title="Bring this campaign to your town" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || place.trim().length < 2} onClick={submit}>Send for review</Button>
            </div>}>
            <p className="ds-muted" style={{ marginTop: 0 }}>
                Your town&rsquo;s version counts toward the main campaign too. You run it: post updates, rally neighbors.
                Staff look at each new town before it goes live.
            </p>
            <Field label="Town or city"><input className="ts-input" value={place} maxLength={60} onChange={(e) => setPlace(e.target.value)} /></Field>
            <Field label="Title (optional)" hint={`Leave empty for "${c.action_label.charAt(0).toUpperCase()}${c.action_label.slice(1)} in ${place || 'your town'}".`}>
                <input className="ts-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label={`Local goal in ${c.unit} (optional)`} hint="Leave empty for a goal sized to one town.">
                <input className="ts-input" type="number" min="1" value={target} onChange={(e) => setTarget(e.target.value)} />
            </Field>
        </Sheet>
    );
};

// "I'm in", for a campaign a member started: pick one of three jobs, or just say yes.
const JoinBox = ({ c, ctx }) => {
    const { user, run, busy } = ctx;
    const [j, setJ] = useState(null);
    useEffect(() => { api.joined(c.id).then(setJ).catch(() => {}); }, [c.id]);
    const jobs = getStarter(c.starter)?.jobs || [];
    const own = user && c.owner?.id === user.id;
    if (!j || own) return null;
    const join = async (job) => {
        if (!user) { askToJoin('Join to be part of this campaign.', { campaign: c.id }); return; }
        const out = await run(() => api.join(c.id, job), 'You’re in. Now bring one friend.');
        if (out) setJ(out);
    };
    return (
        <div className="cb-join">
            <p><b>{j.mine ? 'You’re in.' : 'Want to help?'}</b> {j.mine ? 'Tap a job to change it.' : 'Pick a job, or just say you’re in.'}{j.joined > 0 && ` ${api.fmt(j.joined)} ${j.joined === 1 ? 'person is' : 'people are'} in.`}</p>
            <div className="cb-choices is-small">
                {jobs.map((x, i) => <button key={x.name} type="button" className="cb-choice" aria-pressed={j.mine?.job === i + 1} disabled={busy} onClick={() => join(i + 1)}><span><b>{x.name}</b><small>{x.does}</small></span></button>)}
            </div>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                {j.mine ? <Button size="sm" kind="ghost" disabled={busy} onClick={async () => { const out = await run(() => api.leave(c.id)); if (out) setJ(out); }}>I can’t after all</Button>
                    : <Button kind="primary" disabled={busy} onClick={() => join(null)}>I’m in</Button>}
            </div>
            <p className="ds-muted cz-small">The person running it sees your name so they can say hello. Everyone else only sees a number.</p>
        </div>
    );
};

const CampaignView = ({ id, rules, onClose, onOpen, ctx }) => {
    const { user, run, busy } = ctx;
    const [c, setC] = useState(null);
    const [error, setError] = useState('');
    const [sheet, setSheet] = useState(null);
    const [update, setUpdate] = useState('');
    const load = useCallback(() => api.campaign(id).then(setC).catch((e) => setError(e.message)), [id]);
    useEffect(() => { load(); }, [load]);

    if (error) return <Sheet title="Campaign" onClose={onClose}><Empty icon="🌍" title="Can't open this campaign">{error}</Empty></Sheet>;
    if (!c) return <Sheet title="Campaign" onClose={onClose}><p className="ds-muted">Loading…</p></Sheet>;
    const live = c.status === 'live';
    return (
        <Sheet title={c.title} onClose={onClose}>
            <div className="cz-detail" style={{ '--cz-hue': c.agent?.color || 'var(--brand)' }}>
                <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                    {c.agent ? <><span className="cz-agent"><span aria-hidden="true">{c.agent.emoji}</span> Run by {c.agent.name}</span><AiChip /></>
                        : <span className="cz-agent">Started by {c.owner?.name || 'a member'}</span>}
                    {c.place && <Chip><MapPin size={12} aria-hidden="true" /> {c.place}</Chip>}
                    {c.status !== 'live' && <Chip tone="gold">{c.status === 'review' ? 'Waiting for review' : c.status}</Chip>}
                    {c.event_on && <Chip tone="go">Next day: {longDay(c.event_on)}</Chip>}
                    {c.parent && <button type="button" className="ds-link" onClick={() => onOpen(c.parent.id)}>Part of: {c.parent.title}</button>}
                </div>
                {c.goal && <p>{c.goal}</p>}
                <Progress totals={c.totals} target={c.target} showExamples={c.show_examples} />
                <div className="cz-stats">
                    <Stat label={`${c.unit} by real people`} value={api.fmt(c.totals?.real)} hint={`of ${api.fmt(c.target)}`} />
                    <Stat label="Confirmed by others" value={api.fmt(c.totals?.confirmed)} />
                    <Stat label="People" value={api.fmt(c.totals?.people)} />
                    <Stat label="Places" value={api.fmt(c.totals?.places)} />
                </div>
                {SHOW_EXAMPLE_LABELS && c.show_examples && Number(c.totals?.example) > 0 && (
                    <p className="cz-example-note"><ExampleChip /> {api.fmt(c.totals.example)} {c.unit} are Example numbers from the launch rehearsal. They don&rsquo;t count and will be cleared.</p>
                )}
                {c.group && ctx.builder && <button type="button" className="cz-fork" onClick={() => ctx.openClub(c.group.id)}><span><span aria-hidden="true">{c.group.badge || '🏘️'}</span> Run by the group {c.group.name}</span><span>Open</span></button>}
                {live && c.starter && !c.agent && ctx.builder && <JoinBox c={c} ctx={ctx} />}
                {live && (
                    <div className="ds-row ds-wrap" style={{ '--gap': '8px', margin: 'var(--s3) 0' }}>
                        <Button kind="primary" onClick={() => { if (!needLogin(user)) setSheet('log'); }}><Hand size={16} aria-hidden="true" /> I did this</Button>
                        {c.core_slug && ctx.builder && <Button onClick={() => ctx.openCore(c.core_slug)}>Start one in my town</Button>}
                        {!c.parent_id && c.agent && !c.core_slug && <Button onClick={() => { if (!needLogin(user)) setSheet('fork'); }}><GitFork size={16} aria-hidden="true" /> Bring it to my town</Button>}
                    </div>
                )}
                {c.status === 'paused' && c.paused_reason && <p className="ds-muted">Paused: {c.paused_reason}</p>}

                {c.how_to && <Section title="How to help"><p style={{ whiteSpace: 'pre-line' }}>{c.how_to}</p></Section>}
                {c.safety_note && <p className="cz-safety"><ShieldCheck size={16} aria-hidden="true" /> {c.safety_note}</p>}

                <Section title="Updates">
                    {c.can_post && (
                        <div className="cz-post">
                            <textarea className="ts-textarea" placeholder="Share news with everyone in this campaign" value={update} maxLength={1500} onChange={(e) => setUpdate(e.target.value)} />
                            <Button size="sm" kind="primary" disabled={busy || update.trim().length < 5}
                                onClick={async () => { if (await run(() => api.postUpdate(c.id, update.trim()), 'Sent. Staff will check it soon.')) { setUpdate(''); load(); } }}>
                                <Send size={14} aria-hidden="true" /> Post update
                            </Button>
                        </div>
                    )}
                    {c.updates?.length ? c.updates.map((u) => (
                        <div key={u.id} className="cz-update">
                            <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                                <b>{u.emoji ? `${u.emoji} ` : ''}{u.by || 'Someone'}</b>
                                {u.is_ai && <AiChip />}
                                {SHOW_EXAMPLE_LABELS && u.is_example && <ExampleChip />}
                                {u.status === 'proposed' && <Chip tone="gold">Waiting for review</Chip>}
                                <span className="ds-muted">{api.UPDATE_KINDS[u.kind] || 'Update'} · {timeAgo(u.at)}</span>
                            </div>
                            <p>{u.body}</p>
                        </div>
                    )) : <p className="ds-muted">No updates yet.</p>}
                </Section>

                {c.top_places?.length > 0 && (
                    <Section title="Top places">
                        <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                            {c.top_places.map((p) => <Chip key={p.place}>{p.place} · {api.fmt(p.amount)}</Chip>)}
                        </div>
                    </Section>
                )}

                {c.fork_list?.length > 0 && (
                    <Section title="Towns running it">
                        {c.fork_list.map((f) => (
                            <button key={f.id} type="button" className="cz-fork" onClick={() => onOpen(f.id)}>
                                <span><MapPin size={13} aria-hidden="true" /> {f.place} · {f.title}</span>
                                <span className="ds-muted">{api.fmt(f.totals?.real)} / {api.fmt(f.target)}</span>
                            </button>
                        ))}
                    </Section>
                )}

                <Section title="Recent entries">
                    {c.recent?.length ? c.recent.map((r) => (
                        <div key={r.id} className="cz-entry">
                            <span><b>{(user && r.name) || 'A member'}</b> · {api.fmt(r.amount)} {c.unit}{r.place ? ` · ${r.place}` : ''} · {r.did_on}</span>
                            <span className="ds-row" style={{ '--gap': '6px' }}>
                                {r.status === 'confirmed' ? <Chip tone="go"><CheckCircle2 size={12} aria-hidden="true" /> Confirmed</Chip>
                                    : r.confirms > 0 ? <span className="ds-muted">{r.confirms} confirm{r.confirms === 1 ? '' : 's'}</span> : null}
                                {!r.mine && r.status !== 'confirmed' && !r.confirmed_by_me && user && (
                                    <Button size="sm" disabled={busy} onClick={async () => { if (await run(() => api.confirmAction(r.id), 'Confirmed. Thanks for vouching.')) load(); }}>I saw this</Button>
                                )}
                            </span>
                        </div>
                    )) : <p className="ds-muted">Nobody has logged anything yet. Be the first.</p>}
                    <p className="ds-muted cz-small">&ldquo;I saw this&rdquo; means you were there or saw proof. {rules?.confirms_needed || 2} people confirming marks an entry Confirmed.</p>
                </Section>

                {c.my_actions?.length > 0 && (
                    <Section title="Your entries">
                        {c.my_actions.map((a) => (
                            <div key={a.id} className="cz-entry">
                                <span>{api.fmt(a.amount)} {c.unit} · {a.did_on}{a.place ? ` · ${a.place}` : ''}
                                    {a.status === 'flagged' && <span className="ds-muted"> · Staff are checking: {a.flag_reason}</span>}
                                    {a.status === 'removed' && <span className="ds-muted"> · Removed by staff</span>}
                                </span>
                                {Date.now() - new Date(a.created_at).getTime() < 24 * 3600 * 1000 && a.status !== 'removed' && (
                                    <Button size="sm" kind="ghost" aria-label="Remove this entry" disabled={busy}
                                        onClick={async () => { if (await run(() => api.removeMine(a.id), 'Removed.')) load(); }}><Trash2 size={14} /></Button>
                                )}
                            </div>
                        ))}
                    </Section>
                )}
            </div>
            {sheet === 'log' && <LogSheet c={c} rules={rules} run={run} busy={busy} onClose={() => setSheet(null)} onDone={() => { setSheet(null); load(); }} />}
            {sheet === 'fork' && <ForkSheet c={c} run={run} busy={busy} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />}
        </Sheet>
    );
};

const LeadCard = ({ lead, onAsk, openIdea }) => {
    const mood = lead.pulse?.mood ? api.MOODS[lead.pulse.mood] : null;
    const n = lead.numbers || {};
    return (
        <Card className="cz-lead" style={{ '--cz-hue': lead.color }}>
            <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'space-between' }}>
                <span className="cz-agent"><span aria-hidden="true">{lead.emoji}</span> {lead.name}</span>
                <AiChip />
            </div>
            <p className="ds-muted cz-small" style={{ margin: '4px 0 8px' }}>{lead.about}</p>
            <div className="cz-pulse">
                <span className="cz-mood">{mood ? `${mood.emoji} ${mood.label}` : '📊 This week'}</span>
                <span>{lead.pulse?.summary || 'The first weekly pulse comes on Monday.'}</span>
                {lead.pulse?.themes?.length > 0 && (
                    <span className="ds-row ds-wrap" style={{ '--gap': '4px' }}>{lead.pulse.themes.map((t) => <Chip key={t}>{t}</Chip>)}</span>
                )}
                {lead.pulse?.source === 'ai' && <span className="ds-muted cz-small">Summed up by the lead (AI) and checked by staff.</span>}
                {(n.ideas_7d !== undefined) && <span className="ds-muted cz-small">{n.ideas_7d} new ideas · {n.votes_7d} votes · {n.comments_7d} comments this week</span>}
            </div>
            <h4 className="cz-sub">Core ideas</h4>
            {lead.core_ideas?.length ? (
                <ul className="cz-ideas">
                    {lead.core_ideas.map((i) => (
                        <li key={i.id}><button type="button" className="ds-link" onClick={() => openIdea(i.id)}>{i.title}</button>
                            {i.pinned && <span className="ds-muted cz-small"> · pinned</span>}{i.note ? <span className="ds-muted cz-small"> · {i.note}</span> : null}</li>
                    ))}
                </ul>
            ) : <p className="ds-muted cz-small">No ideas in this theme yet. Post the first one.</p>}
            <Button size="sm" onClick={() => onAsk(lead)}>Ask {lead.name.replace(/ lead$/, '')}</Button>
        </Card>
    );
};

const AskSheet = ({ lead, onClose, onDone, run, busy }) => {
    const [q, setQ] = useState('');
    return (
        <Sheet title={`Ask the ${lead.name}`} onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || q.trim().length < 3}
                    onClick={async () => { if (await run(() => api.askLead(lead.key, q.trim()), 'Asked. The answer usually comes within 10 minutes.')) onDone(); }}>Ask</Button>
            </div>}>
            <p className="ds-muted" style={{ marginTop: 0 }}>
                The lead is an AI. It answers from this theme&rsquo;s ideas, campaigns and what people here are saying, and points you to where to start.
                Only you (and staff) see your question and its answer. Ten questions a day.
            </p>
            <Field label="Your question"><textarea className="ts-textarea" value={q} maxLength={1000} onChange={(e) => setQ(e.target.value)}
                placeholder="Which ideas here need a coder? What should I build first?" /></Field>
        </Sheet>
    );
};

const CausesScreen = () => {
    const { user } = useAppContext();
    const openIdea = useOpenIdea();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [link] = useState(() => api.readLink());
    const [tab, setTab] = useState(link.tab === 'leads' ? 'leads' : link.tab === 'mine' ? 'mine' : 'campaigns');
    const [data, setData] = useState(null);
    const [leads, setLeads] = useState(null);
    const [questions, setQuestions] = useState(null);
    const [error, setError] = useState('');
    const [open, setOpen] = useState(link.campaign || null);
    const [asking, setAsking] = useState(null);
    // The switch loads a moment after the page, so a link to one of these waits for it.
    const builder = useFeature('campaign_builder');
    const [view, setView] = useState(() => (link.core && getCoreCampaign(link.core) ? { core: link.core } : link.run ? { run: link.run } : link.build ? { build: true, starter: getStarter(link.starter) ? link.starter : undefined } : null));
    const [core, setCore] = useState([]);
    const show = useCallback((next) => { setOpen(null); setView(next); window.scrollTo(0, 0); }, []);
    const loadCore = useCallback(() => { if (builder) api.coreCampaigns().then(setCore).catch(() => setCore([])); }, [builder]);
    useEffect(() => { loadCore(); }, [loadCore, user]);
    const build = useCallback((starter) => show({ build: true, starter }), [show]);

    const loadAll = useCallback(() => {
        api.overview().then(setData).catch((e) => setError(e.message));
        api.leads().then(setLeads).catch(() => setLeads([]));
        if (user) api.myQuestions().then(setQuestions).catch(() => setQuestions([]));
    }, [user]);
    useEffect(() => { loadAll(); }, [loadAll]);

    const ctx = { user, run, busy, builder, openCore: (slug) => show({ core: slug }), openClub: (id) => { api.openClub(id); go(setCurrentPage, 'groups'); } };
    // Visitors come in through a core campaign's link. Until that opens, Causes stays for members.
    if (!user && !builder) return <Page><PageHeader title="Causes" icon="🌍" /><Empty icon="🌍" title="Join to see the campaigns" action={<Button kind="primary" onClick={() => askToJoin('Join to see the campaigns.')}>Join</Button>}>It&rsquo;s free.</Empty></Page>;
    if (error) return <Page><PageHeader title="Causes" icon="🌍" /><Empty icon="🌍" title="Causes can't load right now">{error}</Empty></Page>;
    if (!data) return <Page><PageHeader title="Causes" icon="🌍" /><p className="ds-muted">Loading…</p></Page>;
    if (!data.open) return <Page><PageHeader title="Causes" icon="🌍" /><Empty icon="🌍" title="Cause campaigns open soon">They&rsquo;ll appear here when this part of the site opens.</Empty></Page>;

    const mine = data.mine || [];
    const campaignSheet = open && <CampaignView key={open} id={open} rules={data.rules} ctx={ctx} onOpen={setOpen} onClose={() => { setOpen(null); loadAll(); loadCore(); }} />;
    if (builder && view) {
        const words = view.core && getCoreCampaign(view.core);
        const leaveView = () => { show(null); loadAll(); };
        return (
            <Page className="cz-page">
                {words?.goal ? <GoalPage live={core} onBack={leaveView} onCore={(slug) => show({ core: slug })} onBuild={build} />
                    : words ? <CorePage key={view.core} words={words} live={core.find((c) => c.core_slug === view.core)} run={run} busy={busy} onGoal={() => show({ core: GOAL.slug })} onBuild={build} onOpen={setOpen} onChanged={loadCore} />
                    : view.run ? <Guide key={view.run} id={view.run} run={run} busy={busy} onBack={leaveView} onOpen={setOpen} onFull={(key) => show({ core: coreForStarter(key).slug })} onEdit={(c) => show({ build: true, edit: c })} />
                        : <Builder key={view.starter || view.edit?.id || 'new'} starter={view.starter} edit={view.edit} run={run} busy={busy} onSent={(id) => show({ run: id })}
                            onBack={() => (coreForStarter(view.starter) ? show({ core: coreForStarter(view.starter).slug }) : leaveView())} />}
                {campaignSheet}
                {toastNode}
            </Page>
        );
    }
    const shownCore = CORE_CAMPAIGNS.filter((w) => core.some((c) => c.core_slug === w.slug));
    // A core campaign is at the top already.
    const listed = builder ? data.campaigns.filter((c) => !shownCore.some((w) => w.slug === c.core_slug)) : data.campaigns;
    // Their own started campaigns open the guide; forks and everyone else's open the campaign.
    const openMine = (id) => (builder && mine.find((c) => c.id === id)?.starter ? show({ run: id }) : setOpen(id));
    return (
        <Page className="cz-page">
            <PageHeader icon="🌍" title="Causes" eyebrow="Real-world action"
                subtitle={builder ? 'Pick a campaign, or start one in your town. Log what you did, and confirm what you saw.'
                    : 'Campaigns run by AI cause agents, counted by real people. Log what you did, confirm what you saw, and bring a campaign to your town.'}
                actions={builder && <Button kind="primary" onClick={() => build()}>Start a campaign</Button>} />
            {builder && shownCore.length > 0 && <CoreStrip live={core} onGoal={() => show({ core: GOAL.slug })} onCore={(slug) => show({ core: slug })} onBuild={build} />}
            <Tabs value={tab} onChange={setTab} tabs={[
                { id: 'campaigns', label: 'Campaigns', count: listed.length },
                { id: 'leads', label: 'Category leads', count: leads?.length },
                { id: 'mine', label: 'Yours', count: user ? mine.length + (questions?.length || 0) : null },
            ]} />

            {tab === 'campaigns' && (
                <>
                    <p className="ds-muted cz-small cz-honest">
                        {builder ? 'Campaigns are run by members or by an AI agent (labeled AI), and checked by people on our staff. Numbers'
                            : 'Each campaign is run by an AI agent (labeled AI) and checked by people on our staff. Numbers'} count only what real members logged.
                        {data.show_examples ? ' Amber Example bars are a launch rehearsal and never count.' : ''}
                    </p>
                    {listed.length ? (
                        <div className="cz-grid">
                            {listed.map((c) => <CampaignCard key={c.id} c={c} showExamples={data.show_examples} onOpen={setOpen} />)}
                        </div>
                    ) : <Empty icon="🌱" title="The first campaigns start soon">Staff are getting them ready.</Empty>}
                </>
            )}

            {tab === 'leads' && (
                <>
                    <p className="ds-muted cz-small cz-honest">
                        Every theme of ideas has an AI lead. It keeps the theme&rsquo;s core ideas in view, sums up how people here feel each week,
                        and answers questions from you or from your own AI agent. Leads never vote, vouch or post for anyone.
                    </p>
                    {leads?.length ? (
                        <div className="cz-grid">
                            {leads.map((l) => <LeadCard key={l.key} lead={l} openIdea={openIdea} onAsk={(x) => { if (!needLogin(user)) setAsking(x); }} />)}
                        </div>
                    ) : <Empty icon="🧭" title="Leads are getting ready" />}
                </>
            )}

            {tab === 'mine' && (
                !user ? <Empty icon="🙋" title="Log in to see yours" action={<Button kind="primary" onClick={() => needLogin(user)}>Log in</Button>} /> : (
                    <>
                        <div className="cz-stats"><Stat label="Things you've logged" value={api.fmt(data.my_total)} /></div>
                        <Section title="Campaigns you started">
                            {mine.length ? (
                                <div className="cz-grid">{mine.map((c) => <CampaignCard key={c.id} c={c} showExamples={false} onOpen={openMine} />)}</div>
                            ) : builder ? <Button kind="primary" onClick={() => build()}>Start a campaign</Button> : <p className="ds-muted">Open a campaign and choose &ldquo;Bring it to my town&rdquo; to start your own.</p>}
                        </Section>
                        <Section title="Your questions to the leads">
                            {questions?.length ? questions.map((q) => (
                                <Card key={q.id} quiet className="cz-question">
                                    <p><b>You{q.from_agent ? ' (through your agent)' : ''}:</b> {q.question}</p>
                                    {q.status === 'answered' ? (
                                        <>
                                            <p><b>{(leads || []).find((l) => l.key === q.lead)?.name || 'Lead'}</b> <AiChip />: <span style={{ whiteSpace: 'pre-line' }}>{q.answer}</span></p>
                                            {q.ideas?.length > 0 && <p className="ds-row ds-wrap" style={{ '--gap': '6px' }}>{q.ideas.map((i) => <button key={i.id} type="button" className="ds-link" onClick={() => openIdea(i.id)}>{i.title}</button>)}</p>}
                                        </>
                                    ) : <p className="ds-muted">{q.status === 'failed' ? 'The lead couldn\u2019t answer this one. Try asking another way.' : 'Waiting for an answer…'}</p>}
                                    <p className="ds-muted cz-small">{timeAgo(q.created_at)}</p>
                                </Card>
                            )) : <p className="ds-muted">You haven&rsquo;t asked a lead anything yet.</p>}
                        </Section>
                    </>
                )
            )}

            {campaignSheet}
            {asking && <AskSheet lead={asking} run={run} busy={busy} onClose={() => setAsking(null)}
                onDone={() => { setAsking(null); setTab('mine'); loadAll(); }} />}
            {toastNode}
        </Page>
    );
};

export default CausesScreen;
