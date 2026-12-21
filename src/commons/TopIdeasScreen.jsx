// Top ideas, the People's Agenda and the policy desk.
//  - Top ideas: what the community is rallying behind this week, month or ever.
//  - People's Agenda: ideas the community wants turned into real rules. Members
//    nominate and endorse; at 25 endorsements an idea is shortlisted.
//  - Policy desk: model bills, ordinances, petitions and open letters written
//    together, checked by moderators, signed by members and sent.
// Nonpartisan by rule: policies, never candidates or parties.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trophy, Landmark, Flag, ArrowLeft, Plus, Pencil, Sparkles, PenLine, UserPlus, Send, CheckCircle2, Archive, MessagesSquare, Scale, Lightbulb } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Tabs, Filters, timeAgo, compact, go } from '../redesign/ui';
import { useToast, useAction, Sheet, Field, Person, nameOf } from '../redesign/club/shared';
import useOpenIdea from '../redesign/useOpenIdea';
import Markdown from './Markdown';
import * as api from './commonsApi';
import ReportButton from '../moderation/ReportButton';
import '../redesign/club/team.css';
import './commons.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import { askToJoin } from '../auth/joinPrompt';

const login = () => askToJoin('Join to back ideas and help set the People’s Agenda.');
const PIPE = api.AGENDA_STAGES.filter((s) => s.id !== 'closed');
const NONPARTISAN = 'Nonpartisan: argue for policies, never for or against candidates or parties.';

const StageSteps = ({ stage }) => {
    const at = PIPE.findIndex((s) => s.id === stage);
    return <span className="cm-steps" aria-label={`Stage: ${api.stageOf(stage).label}`}>{PIPE.map((s, i) => <i key={s.id} className={i <= at ? 'is-on' : undefined} />)}</span>;
};

// ---------------------------------------------------------------------------
// Top ideas
// ---------------------------------------------------------------------------
const TopList = ({ ctx, onNominate }) => {
    const { user, openIdea } = ctx;
    const [period, setPeriod] = useState('week');
    const [rows, setRows] = useState(null);
    useEffect(() => {
        let live = true;
        setRows(null);
        api.topIdeas(period).then((r) => live && setRows(r || [])).catch(() => live && setRows([]));
        return () => { live = false; };
    }, [period]);
    const label = period === 'week' ? 'this week' : period === 'month' ? 'this month' : 'all time';
    return (
        <>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px', justifyContent: 'space-between', marginBottom: 'var(--s4)' }}>
                <Filters value={period} onChange={setPeriod} options={[{ id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }, { id: 'all', label: 'All time' }]} />
                <span className="ds-muted ds-small">Score: votes + ½ per comment + 3 per builder + 2 per Agenda endorsement</span>
            </div>
            {!rows ? <div className="ds-muted">Loading…</div> : rows.length === 0 ? (
                <Empty icon="🏆" title={`Nothing has moved ${label} yet`}>Vote, comment and join ideas to lift them here.</Empty>
            ) : (
                <div className="ds-stack" style={{ '--gap': '10px' }} data-tone="civic">
                    {rows.map((r, i) => {
                        const demo = api.isDemo(r) || String(r.idea_id).startsWith('demo-');
                        return (
                            <Card key={r.idea_id}>
                                <div className="cm-rank">
                                    <span className={`cm-rank-n${i < 3 ? ' is-top' : ''}`}>{i + 1}</span>
                                    <div style={{ minWidth: 0 }}>
                                        <div className="cm-meta">
                                            <Chip>{r.category}</Chip>
                                            {r.agenda_stage && <Chip hue="civic"><Flag size={12} /> Agenda: {api.stageOf(r.agenda_stage).label}</Chip>}
                                            {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                                        </div>
                                        <button type="button" className="cm-title" style={{ background: 'none', border: 0, padding: 0, cursor: demo ? 'default' : 'pointer', textAlign: 'left' }}
                                            onClick={() => !demo && openIdea(r.idea_id)}>{r.title}</button>
                                        <div className="cm-meta">
                                            <span>by {r.author_name || 'someone'}</span>
                                            <span>· {period === 'all' ? `${compact(r.votes)} votes` : `+${compact(r.recent_votes)} votes`}</span>
                                            {r.recent_comments > 0 && <span>· {compact(r.recent_comments)} comments</span>}
                                            {r.builders > 0 && <span>· {r.builders} building</span>}
                                            {r.endorsements > 0 && <span>· {r.endorsements} endorsements</span>}
                                        </div>
                                        {!r.agenda_stage && !demo && user && (
                                            <div className="cm-actions" style={{ marginTop: 8 }}>
                                                <Button size="sm" kind="ghost" onClick={() => onNominate({ id: r.idea_id, title: r.title })}><Flag size={14} /> Nominate for the Agenda</Button>
                                            </div>
                                        )}
                                    </div>
                                    <div className="cm-score"><b>{compact(r.score)}</b><small>score</small></div>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}
        </>
    );
};

// ---------------------------------------------------------------------------
// People's Agenda
// ---------------------------------------------------------------------------
const NominateSheet = ({ initialIdea, busy, onClose, onSubmit }) => {
    const [idea, setIdea] = useState(initialIdea || null);
    const [q, setQ] = useState('');
    const [found, setFound] = useState([]);
    const [why, setWhy] = useState('');
    const [scope, setScope] = useState('local');
    const [place, setPlace] = useState('');
    useEffect(() => {
        if (idea || q.trim().length < 2) { setFound([]); return undefined; }
        const t = setTimeout(() => api.searchIdeas(q).then(setFound).catch(() => setFound([])), 250);
        return () => clearTimeout(t);
    }, [q, idea]);
    return (
        <Sheet title="Nominate an idea for the People's Agenda" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || !idea || why.trim().length < 10} onClick={() => onSubmit({ ideaId: idea.id, why: why.trim(), scope, place: place.trim() })}>Nominate</Button>
            </div>}>
            <div className="cm-note" data-tone="civic" style={{ marginBottom: 'var(--s3)' }}><Scale size={16} /><span>Nominate ideas that could become a real rule, law or policy. {NONPARTISAN}</span></div>
            <Field label="Idea">
                {idea ? (
                    <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'space-between' }}>
                        <b>{idea.title}</b><Button size="sm" kind="ghost" onClick={() => setIdea(null)}>Change</Button>
                    </div>
                ) : (
                    <>
                        <input className="ts-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ideas by title" />
                        {found.length > 0 && (
                            <div className="ds-stack" style={{ '--gap': '4px', marginTop: 6 }}>
                                {found.map((i) => <Button key={i.id} size="sm" kind="ghost" style={{ justifyContent: 'flex-start' }} onClick={() => setIdea(i)}>{i.title}</Button>)}
                            </div>
                        )}
                    </>
                )}
            </Field>
            <Field label="Why should this become policy?" hint="Two or three sentences: the problem, and why a rule would help.">
                <textarea className="ts-textarea" value={why} maxLength={2000} onChange={(e) => setWhy(e.target.value)} />
            </Field>
            <div className="ds-row ds-wrap" style={{ '--gap': 'var(--s3)', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 180px' }}><Field label="Level">
                    <select className="ts-select" value={scope} onChange={(e) => setScope(e.target.value)}>
                        {Object.entries(api.SCOPES).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                    </select>
                </Field></div>
                <div style={{ flex: '1 1 220px' }}><Field label="Where (optional)"><input className="ts-input" value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} placeholder="Tucson, AZ" /></Field></div>
            </div>
        </Sheet>
    );
};

const AgendaList = ({ ctx, onDraft, onNominate, reload }) => {
    const { user, canModerate, run, busy, openIdea } = ctx;
    const [items, setItems] = useState(null);
    const [mine, setMine] = useState(new Set());
    const [stage, setStage] = useState('all');
    const load = useCallback(async () => {
        const [a, m] = await Promise.all([api.listAgenda().catch(() => []), api.myEndorsements(user?.id).catch(() => new Set())]);
        setItems(a || []); setMine(m);
    }, [user?.id]);
    useEffect(() => { void load(); }, [load, reload]);
    const counts = useMemo(() => {
        const c = {};
        (items || []).forEach((i) => { c[i.stage] = (c[i.stage] || 0) + 1; });
        return c;
    }, [items]);
    const shown = (items || []).filter((i) => (stage === 'all' ? i.stage !== 'closed' : i.stage === stage));
    const toggle = async (item) => {
        if (!user) { login(); return; }
        const on = !mine.has(item.id);
        const r = await run(() => api.endorse(item.id, on), on ? 'Endorsed.' : 'Endorsement removed.');
        if (r) {
            setMine((s) => { const n = new Set(s); if (on) n.add(item.id); else n.delete(item.id); return n; });
            setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, endorsements: r.endorsements, stage: r.stage } : x)));
        }
    };
    const setItemStage = (item, s) => run(() => api.setAgendaStage(item.id, s), 'Stage updated.').then(load);

    return (
        <>
            <Card quiet data-tone="civic" style={{ marginBottom: 'var(--s4)' }}>
                <div className="cm-note" style={{ background: 'none', padding: 0 }}>
                    <Landmark size={16} />
                    <span>The People&rsquo;s Agenda is the community&rsquo;s shortlist of ideas to turn into real rules. <b>Nominate</b> an idea, <b>endorse</b> the ones you back, and at 25 endorsements it&rsquo;s shortlisted for the policy desk, where members draft it, sign it and send it to the people who decide. {NONPARTISAN}</span>
                </div>
            </Card>
            <div className="cm-pipeline" data-tone="civic" style={{ marginBottom: 'var(--s4)' }}>
                {PIPE.map((s) => (
                    <button key={s.id} type="button" className="cm-stage" aria-pressed={stage === s.id} onClick={() => setStage(stage === s.id ? 'all' : s.id)}>
                        <b>{counts[s.id] || 0}</b><span>{s.label}</span>
                    </button>
                ))}
            </div>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px', justifyContent: 'space-between', marginBottom: 'var(--s3)' }}>
                <span className="ds-muted ds-small">{stage === 'all' ? 'All active items' : api.stageOf(stage).says}</span>
                <Button kind="primary" size="sm" onClick={() => (user ? onNominate(null) : login())}><Flag size={14} /> Nominate an idea</Button>
            </div>
            {!items ? <div className="ds-muted">Loading…</div> : shown.length === 0 ? (
                <Empty icon="🏛️" title="Nothing at this stage yet">Nominate an idea that could become a real rule.</Empty>
            ) : (
                <div className="cm-grid-2" data-tone="civic">
                    {shown.map((it) => {
                        const demo = api.isDemo(it);
                        const st = api.stageOf(it.stage);
                        const on = mine.has(it.id);
                        const canDraft = ['shortlisted', 'drafting'].includes(it.stage) || canModerate;
                        return (
                            <Card key={it.id}>
                                <div className="cm-meta" style={{ justifyContent: 'space-between' }}>
                                    <span className="ds-row" style={{ '--gap': '6px' }}><Chip hue="civic">{st.label}</Chip><StageSteps stage={it.stage} /></span>
                                    {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                                </div>
                                <button type="button" className="cm-title" style={{ background: 'none', border: 0, padding: 0, cursor: demo ? 'default' : 'pointer', textAlign: 'left' }}
                                    onClick={() => !demo && openIdea(it.idea_id)}>{it.idea?.title || 'An idea'}</button>
                                <p className="ds-small" style={{ margin: '0 0 8px', color: 'var(--ink-2)', lineHeight: 1.5 }}>{it.why}</p>
                                <div className="cm-meta">
                                    <span>{api.SCOPES[it.scope]}{it.place ? ` · ${it.place}` : ''}</span>
                                    {it.stage_note && <span>· {it.stage_note}</span>}
                                    {it.outcome_url && <a href={it.outcome_url} target="_blank" rel="noopener noreferrer nofollow">· Outcome</a>}
                                    {!demo && <ReportButton compact targetType="agenda_item" targetId={it.id} authorId={it.nominated_by} style={{ marginLeft: 'auto' }} />}
                                </div>
                                <div className="cm-actions" style={{ alignItems: 'center' }}>
                                    <Button size="sm" kind={on ? 'primary' : 'secondary'} disabled={busy || demo || it.stage === 'closed'} onClick={() => toggle(it)} aria-pressed={on}>
                                        <CheckCircle2 size={14} /> {on ? 'Endorsed' : 'Endorse'} · {compact(it.endorsements)}
                                    </Button>
                                    {!demo && user && canDraft && <Button size="sm" onClick={() => onDraft(it)}><PenLine size={14} /> Start a policy draft</Button>}
                                    {canModerate && !demo && (
                                        <select className="ts-select" style={{ width: 'auto', height: 32 }} value={it.stage} aria-label="Stage" onChange={(e) => setItemStage(it, e.target.value)}>
                                            {api.AGENDA_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                                        </select>
                                    )}
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}
        </>
    );
};

// ---------------------------------------------------------------------------
// Policy desk
// ---------------------------------------------------------------------------
const PolicyEditor = ({ draft, agendaItem, helperDraft, busy, run, onCancel, onSaved }) => {
    const [title, setTitle] = useState(draft?.title || helperDraft?.title || (agendaItem ? agendaItem.idea?.title || '' : ''));
    const [kind, setKind] = useState(draft?.kind || 'bill');
    const [scope, setScope] = useState(draft?.scope || agendaItem?.scope || 'local');
    const [place, setPlace] = useState(draft?.place || agendaItem?.place || '');
    const [summary, setSummary] = useState(draft?.summary || '');
    const [body, setBody] = useState(draft?.body || helperDraft?.body || '');
    const [tab, setTab] = useState('write');
    const save = async () => {
        const id = await run(() => api.savePolicy({
            id: draft?.id || null, title: title.trim(), summary: summary.trim(), body, kind, scope, place: place.trim(),
            agendaItemId: draft ? null : agendaItem?.id || null, ideaId: draft ? null : helperDraft?.ideaId || null, ai: !!helperDraft,
        }), draft ? 'Saved a new version.' : 'Draft started.');
        if (id) onSaved(typeof id === 'string' ? id : draft?.id);
    };
    return (
        <div className="cm-doc" style={{ maxWidth: 900 }}>
            <button type="button" className="ts-back" onClick={onCancel}><ArrowLeft size={16} /> Policy desk</button>
            <h1 className="ds-h2" style={{ margin: '0 0 var(--s3)' }}>{draft ? 'Edit draft' : 'New policy draft'}</h1>
            {helperDraft && <div className="cm-note" data-tone="ai" style={{ marginBottom: 'var(--s3)' }}><Sparkles size={16} /><span>Drafted {api.draftSource(helperDraft)}. It isn&rsquo;t legal advice: check every claim and, before sending, ask someone who knows the law where you live.</span></div>}
            {agendaItem && <div className="cm-note" data-tone="civic" style={{ marginBottom: 'var(--s3)' }}><Flag size={16} /><span>For the Agenda item <b>{agendaItem.idea?.title}</b>. Starting a draft moves it to Drafting.</span></div>}
            <Card>
                <div className="ds-stack" style={{ '--gap': 'var(--s3)' }}>
                    <Field label="Title"><input className="ts-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Right to Disconnect Act (model bill)" /></Field>
                    <div className="ds-row ds-wrap" style={{ '--gap': 'var(--s3)', alignItems: 'flex-start' }}>
                        <div style={{ flex: '1 1 180px' }}><Field label="Type">
                            <select className="ts-select" value={kind} onChange={(e) => setKind(e.target.value)}>
                                {Object.entries(api.POLICY_KINDS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                            </select>
                        </Field></div>
                        <div style={{ flex: '1 1 160px' }}><Field label="Level">
                            <select className="ts-select" value={scope} onChange={(e) => setScope(e.target.value)}>
                                {Object.entries(api.SCOPES).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                            </select>
                        </Field></div>
                        <div style={{ flex: '1 1 200px' }}><Field label="Where"><input className="ts-input" value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} /></Field></div>
                    </div>
                    <Field label="Plain-language summary" hint="What would change, for whom, in two or three sentences."><textarea className="ts-textarea" value={summary} maxLength={2000} onChange={(e) => setSummary(e.target.value)} /></Field>
                    <div>
                        <div className="cm-editor-tabs"><Filters value={tab} onChange={setTab} options={[{ id: 'write', label: 'Write' }, { id: 'preview', label: 'Preview' }]} /></div>
                        {tab === 'write' ? (
                            <textarea className="ts-textarea cm-editor-body" value={body} maxLength={100000} onChange={(e) => setBody(e.target.value)} aria-label="Draft text"
                                placeholder={'## Section 1. Short title\n\n## Section 2. Findings\n1. …\n\n## Section 3. Definitions\n\n## Section 4. What changes\n\n## Plain-language summary'} />
                        ) : <div className="cm-preview cm-doc-paper"><Markdown text={body || '_Nothing to preview yet._'} /></div>}
                    </div>
                    <p className="ds-muted ds-small" style={{ margin: 0 }}>{NONPARTISAN} Every save keeps the old version.</p>
                </div>
                <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'flex-end', marginTop: 'var(--s4)' }}>
                    <Button onClick={onCancel}>Cancel</Button>
                    <Button kind="primary" disabled={busy || title.trim().length < 5} onClick={save}>{draft ? 'Save' : 'Start draft'}</Button>
                </div>
            </Card>
        </div>
    );
};

const PolicyView = ({ id, ctx, onBack, onEdit }) => {
    const { user, canModerate, run, busy, setCurrentPage, openIdea } = ctx;
    const [data, setData] = useState(null);
    const [showName, setShowName] = useState(false);
    const [comment, setComment] = useState('');
    const [editorName, setEditorName] = useState('');
    const [sentTo, setSentTo] = useState('');
    const [note, setNote] = useState('');
    const load = useCallback(() => api.getPolicy(id, user?.id).then(setData).catch(() => setData({ draft: null })), [id, user?.id]);
    useEffect(() => { void load(); }, [load]);
    if (!data) return <div className="ds-muted">Loading…</div>;
    const d = data.draft;
    if (!d) return <Empty icon="🏛️" title="That draft isn’t here" action={<Button onClick={onBack}>Back to the policy desk</Button>} />;
    const demo = api.isDemo(d);
    const isAuthor = user?.id && d.author_id === user.id;
    const canEdit = !demo && user && (isAuthor || canModerate || data.editors.some((e) => e.user_id === user.id))
        && (['draft', 'review'].includes(d.status) || canModerate);
    const signed = !!data.mySignature;
    const st = api.POLICY_STATUS[d.status] || api.POLICY_STATUS.draft;
    const signable = ['review', 'ready', 'sent'].includes(d.status);
    const sign = async (on) => {
        if (!user) { login(); return; }
        if (await run(() => api.signPolicy(d.id, on, showName, comment.trim() || null), on ? 'Signed. Thank you!' : 'Signature removed.')) void load();
    };
    const status = (s, extra = {}) => run(() => api.setPolicyStatus(d.id, s, extra.note || null, extra.sentTo || null), 'Updated.').then(load);
    const discuss = () => {
        api.stashDraft({ target: 'forum', board: 'policy', title: `Feedback on the draft: ${d.title}`, body: `Draft: ${window.location.origin}/?page=top&policy=${d.id}\n\n`, from: null });
        go(setCurrentPage, 'forum');
    };
    const addEditor = async () => { if (await run(() => api.addPolicyEditor(d.id, editorName), 'Editor added.')) { setEditorName(''); void load(); } };

    return (
        <div>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> Policy desk</button>
            <div className="cm-wiki-layout" data-tone="civic">
                <article className="cm-doc" style={{ maxWidth: 'none' }}>
                    <div className="cm-meta" style={{ marginBottom: 'var(--s3)' }}>
                        <Chip hue="civic">{api.POLICY_KINDS[d.kind]}</Chip>
                        <Chip tone={d.status === 'sent' ? 'go' : d.status === 'ready' ? 'brand' : d.status === 'archived' ? undefined : 'gold'}>{st.label}</Chip>
                        <span>{api.SCOPES[d.scope]}{d.place ? ` · ${d.place}` : ''}</span>
                        <span>· version {d.version}</span>
                        {d.ai_assisted && <Chip hue="ai"><Sparkles size={12} /> Drafted with a helper</Chip>}
                        {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                    </div>
                    <div className="cm-doc-paper">
                        <h1 className="ds-h1" style={{ marginTop: 0 }}>{d.title}</h1>
                        {d.summary && <p style={{ fontSize: 'var(--t-md)', color: 'var(--ink-2)', lineHeight: 1.6, borderLeft: '3px solid var(--hue)', paddingLeft: 12 }}>{d.summary}</p>}
                        <Markdown text={d.body} />
                    </div>
                    <p className="ds-muted ds-small">Written by {nameOf(d.author)}{data.editors.length ? ` with ${data.editors.map((e) => nameOf(e.profile)).join(', ')}` : ''}. Updated {timeAgo(d.updated_at)}. This is a community draft, not legal advice.</p>
                    {!demo && <ReportButton targetType="policy_draft" targetId={d.id} authorId={d.author_id} style={{ fontSize: 'var(--t-sm)' }} />}
                    {data.versions.length > 0 && (
                        <details style={{ marginTop: 'var(--s3)' }}>
                            <summary className="ds-small" style={{ cursor: 'pointer' }}>Earlier versions ({data.versions.length})</summary>
                            <div className="ds-stack ds-small" style={{ '--gap': '4px', marginTop: 8 }}>
                                {data.versions.map((v) => <span key={v.id}>Version {v.version} · {nameOf(v.editor)} · {timeAgo(v.created_at)}</span>)}
                            </div>
                        </details>
                    )}
                </article>
                <aside className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
                    <div className="cm-sign">
                        <div><b>{compact(d.signatures)}</b><div className="ds-small" style={{ color: 'var(--ink-2)' }}>{d.signatures === 1 ? 'signature' : 'signatures'}</div></div>
                        {!demo && signable && (signed
                            ? <Button disabled={busy} onClick={() => sign(false)}>Remove my signature</Button>
                            : <Button kind="primary" disabled={busy} onClick={() => sign(true)}><PenLine size={14} /> Sign</Button>)}
                    </div>
                    {!demo && signable && !signed && user && (
                        <Card quiet>
                            <label className="ds-row ds-small" style={{ '--gap': '8px' }}><input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} /> Show my name on the list</label>
                            <input className="ts-input" style={{ marginTop: 8 }} value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Why you're signing (optional)" />
                        </Card>
                    )}
                    {!signable && <p className="ds-muted ds-small" style={{ margin: 0 }}>{d.status === 'draft' ? 'Signatures open when the author moves it to review.' : st.says}</p>}
                    {d.staff_note && <div className="cm-response"><b>Moderator note:</b> {d.staff_note}</div>}
                    {d.sent_to && <div className="cm-response"><b>Sent to:</b> {d.sent_to}</div>}
                    {!demo && (
                        <Card>
                            <div className="ds-stack" style={{ '--gap': '8px' }}>
                                {canEdit && <Button block onClick={() => onEdit(d)}><Pencil size={14} /> Edit</Button>}
                                <Button block onClick={discuss}><MessagesSquare size={14} /> Discuss in the forum</Button>
                                {d.idea_id && <Button block onClick={() => openIdea(d.idea_id)}><Lightbulb size={14} /> Open the idea</Button>}
                                {isAuthor && d.status === 'draft' && <Button block kind="primary" disabled={busy} onClick={() => status('review')}><Send size={14} /> Open for signatures</Button>}
                                {isAuthor && d.status === 'review' && <Button block disabled={busy} onClick={() => status('draft')}>Back to drafting</Button>}
                                {(isAuthor || canModerate) && ['draft', 'review'].includes(d.status) && <Button block kind="ghost" disabled={busy} onClick={() => status('archived')}><Archive size={14} /> Archive</Button>}
                            </div>
                        </Card>
                    )}
                    {!demo && isAuthor && ['draft', 'review'].includes(d.status) && (
                        <Card quiet>
                            <b className="ds-small">Co-editors</b>
                            <div className="ds-row" style={{ '--gap': '6px', marginTop: 6 }}>
                                <input className="ts-input" value={editorName} onChange={(e) => setEditorName(e.target.value)} placeholder="@username" aria-label="Username to add" />
                                <Button size="sm" disabled={busy || editorName.trim().length < 2} onClick={addEditor}><UserPlus size={14} /></Button>
                            </div>
                        </Card>
                    )}
                    {canModerate && !demo && (
                        <Card quiet>
                            <b className="ds-small">Moderator check</b>
                            <p className="ds-muted ds-small" style={{ margin: '4px 0 8px' }}>Mark ready when it&rsquo;s accurate, nonpartisan and free of personal attacks.</p>
                            <input className="ts-input" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Note for the author (optional)" />
                            <div className="cm-actions">
                                {d.status !== 'ready' && <Button size="sm" kind="primary" disabled={busy} onClick={() => status('ready', { note })}><CheckCircle2 size={14} /> Mark ready</Button>}
                                {d.status !== 'draft' && <Button size="sm" disabled={busy} onClick={() => status('draft', { note })}>Reopen</Button>}
                            </div>
                            {['ready', 'sent'].includes(d.status) && (
                                <div className="ds-row" style={{ '--gap': '6px', marginTop: 8 }}>
                                    <input className="ts-input" value={sentTo} maxLength={300} onChange={(e) => setSentTo(e.target.value)} placeholder="Sent to (council, office, date)" />
                                    <Button size="sm" disabled={busy || sentTo.trim().length < 3} onClick={() => status('sent', { sentTo, note })}>Mark sent</Button>
                                </div>
                            )}
                        </Card>
                    )}
                    {data.signers.length > 0 && (
                        <Card quiet>
                            <b className="ds-small">Recent signers</b>
                            <div className="ds-stack" style={{ '--gap': '8px', marginTop: 8 }}>
                                {data.signers.map((s) => (
                                    <div key={s.user_id}>
                                        <Person profile={s} size={22} />
                                        {s.comment && <p className="ds-small" style={{ margin: '2px 0 0 30px', color: 'var(--ink-2)' }}>“{s.comment}”</p>}
                                    </div>
                                ))}
                            </div>
                        </Card>
                    )}
                </aside>
            </div>
        </div>
    );
};

const PolicyList = ({ ctx, onOpen, onNew, reload }) => {
    const [rows, setRows] = useState(null);
    const [status, setStatus] = useState('all');
    useEffect(() => { api.listPolicies().then(setRows).catch(() => setRows([])); }, [reload]);
    const shown = (rows || []).filter((d) => (status === 'all' ? d.status !== 'archived' : d.status === status));
    return (
        <>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px', justifyContent: 'space-between', marginBottom: 'var(--s4)' }}>
                <Filters value={status} onChange={setStatus} options={[{ id: 'all', label: 'All' }, ...['draft', 'review', 'ready', 'sent'].map((s) => ({ id: s, label: api.POLICY_STATUS[s].label }))]} />
                <Button kind="primary" size="sm" onClick={() => (ctx.user ? onNew() : login())}><Plus size={14} /> Start a draft</Button>
            </div>
            {!rows ? <div className="ds-muted">Loading…</div> : shown.length === 0 ? (
                <Empty icon="📜" title="No drafts here yet" action={<Button kind="primary" onClick={() => (ctx.user ? onNew() : login())}>Start a draft</Button>}>
                    Write a model bill, a local ordinance, a petition or an open letter. Ask the Policy helper for a first draft.
                </Empty>
            ) : (
                <div className="cm-grid-2" data-tone="civic">
                    {shown.map((d) => (
                        <Card key={d.id} className="cm-card-btn" role="button" tabIndex={0} onClick={() => onOpen(d.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(d.id); }}>
                            <div className="cm-meta">
                                <Chip hue="civic">{api.POLICY_KINDS[d.kind]}</Chip>
                                <Chip tone={d.status === 'sent' ? 'go' : d.status === 'ready' ? 'brand' : d.status === 'archived' ? undefined : 'gold'}>{api.POLICY_STATUS[d.status]?.label}</Chip>
                                {SHOW_EXAMPLE_LABELS && api.isDemo(d) && <span className="cm-example">Example</span>}
                            </div>
                            <h3 className="cm-title">{d.title}</h3>
                            <p className="cm-clamp ds-small" style={{ margin: '0 0 8px', color: 'var(--ink-2)' }}>{d.summary}</p>
                            <div className="cm-meta">
                                <span>{api.SCOPES[d.scope]}{d.place ? ` · ${d.place}` : ''}</span>
                                <span>· {compact(d.signatures)} signatures</span>
                                <span>· v{d.version} · {timeAgo(d.updated_at)}</span>
                            </div>
                        </Card>
                    ))}
                </div>
            )}
        </>
    );
};

// ---------------------------------------------------------------------------
const TopIdeasScreen = () => {
    const { user, canModerate, setCurrentPage } = useAppContext();
    const openIdea = useOpenIdea();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [tab, setTab] = useState('top');
    const [view, setView] = useState({ name: 'list' });
    const [nominating, setNominating] = useState(undefined);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        const d = api.takeDraft('policy');
        if (d) { setTab('policy'); setView({ name: 'edit', helperDraft: d }); return; }
        const policy = api.takeLinkParam('policy');
        const linkedTab = api.takeLinkParam('tab');
        if (policy) { setTab('policy'); setView({ name: 'policy', id: policy }); } else if (['agenda', 'policy'].includes(linkedTab)) setTab(linkedTab);
    }, []);

    const ctx = { user, canModerate, run, busy, setCurrentPage, openIdea };
    const show = (v) => { setView(v); window.scrollTo(0, 0); };
    const nominate = async ({ ideaId, why, scope, place }) => {
        if (await run(() => api.nominate(ideaId, why, scope, place), 'Nominated. Share it so people can endorse it.')) {
            setNominating(undefined); setTab('agenda'); setReload((n) => n + 1);
        }
    };

    let body;
    if (view.name === 'policy') body = <PolicyView id={view.id} ctx={ctx} onBack={() => show({ name: 'list' })} onEdit={(draft) => show({ name: 'edit', draft })} />;
    else if (view.name === 'edit') {
        body = <PolicyEditor draft={view.draft} agendaItem={view.agendaItem} helperDraft={view.helperDraft} run={run} busy={busy}
            onCancel={() => show(view.draft ? { name: 'policy', id: view.draft.id } : { name: 'list' })}
            onSaved={(id) => { setReload((n) => n + 1); show({ name: 'policy', id }); }} />;
    } else {
        body = (
            <>
                <Tabs value={tab} onChange={setTab} style={{ marginBottom: 'var(--s4)' }}
                    tabs={[{ id: 'top', label: '🏆 Top ideas' }, { id: 'agenda', label: '🏛️ People\u2019s Agenda' }, { id: 'policy', label: '📜 Policy desk' }]} />
                {tab === 'top' && <TopList ctx={ctx} onNominate={(idea) => setNominating(idea)} />}
                {tab === 'agenda' && <AgendaList ctx={ctx} reload={reload} onNominate={(idea) => setNominating(idea)} onDraft={(item) => show({ name: 'edit', agendaItem: item })} />}
                {tab === 'policy' && <PolicyList ctx={ctx} reload={reload} onOpen={(id) => show({ name: 'policy', id })} onNew={() => show({ name: 'edit' })} />}
            </>
        );
    }

    return (
        <Page>
            <PageHeader icon={Trophy} eyebrow="Commons" title="Top ideas and the People's Agenda"
                subtitle="The ideas people are rallying behind, the ones the community wants to turn into real rules, and the drafts being written to get there."
                actions={view.name === 'list' && <Button onClick={() => go(setCurrentPage, 'ai-helpers')}><Sparkles size={16} /> Draft with the Policy helper</Button>} />
            {body}
            {nominating !== undefined && <NominateSheet initialIdea={nominating} busy={busy} onClose={() => setNominating(undefined)} onSubmit={nominate} />}
            {toastNode}
        </Page>
    );
};

export default TopIdeasScreen;
