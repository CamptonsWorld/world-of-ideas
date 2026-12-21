// Mini ideas: one or two lines, no essay needed. People Spark the ones they
// like and press "I'd help grow it" on the ones they would work on. When enough
// people want to help, the mini idea is ready to become a full idea, and
// everyone who backed it hears when it does.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Zap, Sprout, MessageCircle, Share2, Flag, Trash2, ArrowRight, Check, Lightbulb } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Tabs, timeAgo, compact } from '../redesign/ui';
import { useToast, useAction, Sheet, Field } from '../redesign/club/shared';
import useOpenIdea from '../redesign/useOpenIdea';
import { takeLinkParam } from '../commons/drafts';
import * as api from './civicApi';
import { scoreMini, MINI_FLOOR, MINI_CHECK_INFO, tipsFor } from '../quality/civicQuality';
import '../redesign/club/team.css';
import '../commons/commons.css';
import './civic.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import { askToJoin } from '../auth/joinPrompt';

const MAX = 280;
const needLogin = () => askToJoin('Join to post and build on mini ideas.');

const Compose = ({ user, onPosted, run, busy }) => {
    const [body, setBody] = useState('');
    const [topic, setTopic] = useState('general');
    const left = MAX - body.length;
    const ok = body.trim().length >= 10 && body.trim().split(/\s+/).length >= 3 && left >= 0;
    // Under the floor it still posts, but shows in New and not in Hot.
    const clarity = useMemo(() => scoreMini({ body, topic }), [body, topic]);
    const tip = tipsFor(clarity.checks, MINI_CHECK_INFO)[0];
    const post = async () => {
        if (!user) { needLogin(); return; }
        const m = await run(() => api.postMini(body.trim(), topic), null);
        if (m) {
            setBody('');
            onPosted(m);
        }
    };
    return (
        <Card data-tone="mini" className="cv-compose">
            <label className="ds-small" htmlFor="mini-body" style={{ fontWeight: 700 }}>Got a quick idea?</label>
            <textarea id="mini-body" className="ts-textarea" value={body} maxLength={MAX + 20} onChange={(e) => setBody(e.target.value)}
                placeholder="One or two lines is enough. Example: Tool library lockers at bus stops, so you can borrow a drill with your transit card." />
            <div className="cv-row" style={{ justifyContent: 'space-between' }}>
                <div className="cv-row">
                    <select className="ts-select" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic" style={{ width: 'auto' }}>
                        {api.TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    <span className={`cv-count${left < 0 ? ' is-over' : ''}`}>{left}</span>
                </div>
                <Button kind="primary" disabled={busy || !ok} onClick={post}><Zap size={15} /> Post mini idea</Button>
            </div>
            {ok && clarity.score < MINI_FLOOR && tip && (
                <p className="ds-small" style={{ margin: 0, color: 'var(--ink-2)' }} aria-live="polite">
                    <Lightbulb size={13} style={{ verticalAlign: -2 }} /> This will show in New, but not in Hot yet. {tip.tip}
                </p>
            )}
        </Card>
    );
};

const GrowBar = ({ grows, goal }) => {
    const pct = Math.min(100, Math.round((grows / Math.max(goal, 1)) * 100));
    return (
        <div className="cv-grow">
            <div className="cm-bar" role="meter" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(grows, goal)}
                aria-label={`${grows} of ${goal} people want to help grow it`}><span style={{ width: `${pct}%` }} /></div>
            <span className="cv-muted">{grows >= goal ? `${grows} people want to help grow it` : `${grows} of ${goal} people to grow it`}</span>
        </div>
    );
};

const MiniCard = ({ mini, ctx, onOpen }) => {
    const { user, react, busy, openIdea } = ctx;
    const demo = api.isDemo(mini);
    const mine = user && mini.author_id === user.id;
    const goal = mini.grow_goal || 5;
    const ready = !!mini.ready_at && !mini.promoted_idea_id;
    return (
        <article className={`cv-mini${ready ? ' is-ready' : ''}`} data-tone="mini">
            <div className="cm-meta">
                <Chip hue="mini">{api.topicLabel(mini.topic)}</Chip>
                {ready && <Chip tone="go">Ready to grow</Chip>}
                {mini.promoted_idea_id && <Chip tone="brand">Grew into an idea</Chip>}
                {mini.held_at && <Chip tone="gold">Waiting for a quick check</Chip>}
                {mine && mini.limited && !mini.held_at && (
                    <span title={`Scored ${mini.quality ?? 0} of 100 on the clarity check. It shows in New and on its link; clearer mini ideas also show in Hot.`}>
                        <Chip tone="gold">Only in New</Chip>
                    </span>
                )}
                {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
            </div>
            <p className="cv-mini-body" role="button" tabIndex={0} onClick={() => onOpen(mini)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(mini); }}>{mini.body}</p>
            <span className="cv-muted">{mini.author_name || 'Member'} · {timeAgo(mini.created_at)}</span>
            {!mini.promoted_idea_id && <GrowBar grows={mini.grows} goal={goal} />}
            <div className="cv-mini-foot">
                <div className="cv-row">
                    <button type="button" className="cv-icon-btn" aria-pressed={!!mini.my_spark} disabled={busy || mine}
                        title={mine ? 'Your own mini idea' : 'Spark: I like this'} onClick={() => react(mini, 'spark', !mini.my_spark)}>
                        <Zap size={14} /> {compact(mini.sparks)}
                    </button>
                    <button type="button" className="cv-icon-btn" aria-pressed={!!mini.my_grow} disabled={busy || mine || !!mini.promoted_idea_id}
                        title={mine ? 'Your own mini idea' : 'I\u2019d help grow it into a full idea'} onClick={() => react(mini, 'grow', !mini.my_grow)}>
                        <Sprout size={14} /> {mini.my_grow ? 'You\u2019d help' : 'I\u2019d help'}
                    </button>
                    <button type="button" className="cv-icon-btn" onClick={() => onOpen(mini)} aria-label={`${mini.replies} replies`}>
                        <MessageCircle size={14} /> {compact(mini.replies)}
                    </button>
                </div>
                {mini.promoted_idea_id
                    ? <button type="button" className="cv-link" onClick={() => openIdea(mini.promoted_idea_id)}>See the idea</button>
                    : ready && mine && <button type="button" className="cv-link" onClick={() => onOpen(mini)}>Grow it</button>}
            </div>
        </article>
    );
};

const MiniSheet = ({ mini, ctx, onClose, onChanged, onGrow }) => {
    const { user, canModerate, run, busy, react, openIdea, toast } = ctx;
    const [replies, setReplies] = useState(null);
    const [text, setText] = useState('');
    const [reporting, setReporting] = useState(false);
    const [reason, setReason] = useState('');
    const demo = api.isDemo(mini);
    const mine = user && mini.author_id === user.id;
    const ready = !!mini.ready_at && !mini.promoted_idea_id;
    const load = useCallback(async () => setReplies(await api.listMiniReplies(mini.id).catch(() => [])), [mini.id]);
    useEffect(() => { void load(); }, [load]);
    const send = async () => {
        if (!user) { needLogin(); return; }
        const r = await run(() => api.replyMini(mini.id, text.trim()), 'Reply posted.');
        if (r) { setText(''); void load(); onChanged(); }
    };
    const share = async () => {
        const url = api.miniLink(mini.id);
        try {
            if (navigator.share) await navigator.share({ text: `${mini.body}\n\nWould you help grow this idea?`, url });
            else { await navigator.clipboard.writeText(url); toast('Link copied.'); }
        } catch { /* closed the share menu */ }
    };
    const remove = async () => {
        if (!window.confirm('Delete this mini idea? This cannot be undone.')) return;
        if (await run(() => api.deleteMini(mini.id), 'Deleted.')) { onClose(); onChanged(); }
    };
    const sendReport = async () => {
        if (await run(() => api.report('mini_idea', mini.id, reason.trim()), 'Thanks. A moderator will look at it.')) { setReporting(false); setReason(''); }
    };
    return (
        <Sheet title="Mini idea" onClose={onClose}>
            <div data-tone="mini" className="ds-stack" style={{ '--gap': 'var(--s3)' }}>
                <div className="cm-meta">
                    <Chip hue="mini">{api.topicLabel(mini.topic)}</Chip>
                    <span>{mini.author_name || 'Member'} · {timeAgo(mini.created_at)}</span>
                    {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                </div>
                <p className="cv-mini-body" style={{ cursor: 'default', fontSize: 'var(--t-xl)' }}>{mini.body}</p>
                {!mini.promoted_idea_id && <GrowBar grows={mini.grows} goal={mini.grow_goal || 5} />}
                <div className="cv-row">
                    <button type="button" className="cv-icon-btn" aria-pressed={!!mini.my_spark} disabled={busy || mine} onClick={() => react(mini, 'spark', !mini.my_spark)}>
                        <Zap size={14} /> Spark · {compact(mini.sparks)}
                    </button>
                    <button type="button" className="cv-icon-btn" aria-pressed={!!mini.my_grow} disabled={busy || mine || !!mini.promoted_idea_id} onClick={() => react(mini, 'grow', !mini.my_grow)}>
                        <Sprout size={14} /> {mini.my_grow ? 'You\u2019d help grow it' : 'I\u2019d help grow it'}
                    </button>
                    <button type="button" className="cv-icon-btn" onClick={share}><Share2 size={14} /> Share</button>
                </div>

                {mini.promoted_idea_id && (
                    <div className="cm-note" data-tone="mini"><Lightbulb size={16} /><span>This grew into a full idea. <button type="button" className="cv-link" onClick={() => openIdea(mini.promoted_idea_id)}>Open it</button></span></div>
                )}
                {ready && mine && (
                    <div className="cm-note" data-tone="mini"><Sprout size={16} /><span>
                        <b>{mini.grows} people want to help.</b> Turn it into a full idea: say the problem, how it would work and a first step. Everyone who backed it gets a notification.
                        <span style={{ display: 'block', marginTop: 8 }}><Button kind="primary" size="sm" onClick={() => onGrow(mini)}>Grow it into a full idea <ArrowRight size={14} /></Button></span>
                    </span></div>
                )}
                {!ready && mine && !mini.promoted_idea_id && (
                    <p className="ds-muted ds-small" style={{ margin: 0 }}>
                        When {mini.grow_goal || 5} people press &ldquo;I&rsquo;d help grow it&rdquo;, you&rsquo;ll get a notification to turn it into a full idea. You can also do it now.
                        {' '}<button type="button" className="cv-link" onClick={() => onGrow(mini)}>Grow it now</button>
                    </p>
                )}

                <div>
                    <h3 className="ds-h3" style={{ margin: '0 0 8px' }}>Build on it</h3>
                    <div className="cv-replies">
                        {replies === null ? <span className="ds-muted ds-small">Loading…</span>
                            : replies.length === 0 ? <span className="ds-muted ds-small">No replies yet. Add a twist, a first step or a question.</span>
                                : replies.map((r) => (
                                    <div key={r.id} className="cv-reply"><b>{r.author_name || 'Member'} · {timeAgo(r.created_at)}{r.held_at ? ' · waiting for a quick check' : ''}</b>{r.body}</div>
                                ))}
                    </div>
                    {!demo && !mini.held_at && (
                        <div className="cv-row" style={{ marginTop: 'var(--s3)' }}>
                            <input className="ts-input" style={{ flex: '1 1 220px' }} value={text} maxLength={280} onChange={(e) => setText(e.target.value)}
                                placeholder={user ? 'Add a twist or a first step' : 'Log in to reply'} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim().length >= 2) void send(); }} />
                            <Button kind="primary" size="sm" disabled={busy || text.trim().length < 2} onClick={send}>Reply</Button>
                        </div>
                    )}
                </div>

                {!demo && (
                    <div className="cv-row" style={{ borderTop: '1px dashed var(--line)', paddingTop: 'var(--s3)' }}>
                        {user && !mine && !reporting && <button type="button" className="cv-link" style={{ color: 'var(--ink-3)' }} onClick={() => setReporting(true)}><Flag size={13} style={{ verticalAlign: -2 }} /> Report</button>}
                        {(mine || canModerate) && <button type="button" className="cv-link" style={{ color: 'var(--ink-3)' }} onClick={remove}><Trash2 size={13} style={{ verticalAlign: -2 }} /> Delete</button>}
                        {reporting && (
                            <div className="cv-row" style={{ width: '100%' }}>
                                <input className="ts-input" style={{ flex: '1 1 220px' }} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="What's wrong with it?" />
                                <Button size="sm" disabled={busy || reason.trim().length < 2} onClick={sendReport}>Send report</Button>
                                <Button size="sm" kind="ghost" onClick={() => setReporting(false)}>Cancel</Button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </Sheet>
    );
};

const MiniIdeasScreen = () => {
    const { user, canModerate, setDraftTitle, setDraftData, setIsFormOpen, setCurrentPage } = useAppContext();
    const openIdea = useOpenIdea();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [tab, setTab] = useState('hot');
    const [topic, setTopic] = useState('');
    const [rows, setRows] = useState(null);
    const [open, setOpen] = useState(null);

    const load = useCallback(async () => {
        const list = await api.listMinis({ sort: tab, topic: topic || null }).catch((e) => { toast(e.message, true); return []; });
        setRows(list);
        return list;
    }, [tab, topic, toast]);
    useEffect(() => { void load(); }, [load]);

    // From a notification (?mini=) or right after posting from the idea form.
    useEffect(() => {
        let id = takeLinkParam('mini');
        try { id = id || sessionStorage.getItem('woi_open_mini'); sessionStorage.removeItem('woi_open_mini'); } catch { /* private mode */ }
        if (!id) return;
        api.getMini(id).then((m) => { if (m) setOpen({ grow_goal: 5, ...m }); }).catch(() => {});
    }, []);

    const patch = (id, changes) => {
        setRows((list) => (list || []).map((m) => (m.id === id ? { ...m, ...changes } : m)));
        setOpen((m) => (m && m.id === id ? { ...m, ...changes } : m));
    };
    const react = async (mini, kind, on) => {
        if (!user) { needLogin(); return; }
        if (api.isDemo(mini)) { toast('This is an example. Real mini ideas open with the next update.'); return; }
        const r = await run(() => api.reactMini(mini.id, kind, on), kind === 'grow' && on ? 'Thanks! You\u2019ll hear when it grows into a full idea.' : null);
        if (r && typeof r === 'object') patch(mini.id, { sparks: r.sparks, grows: r.grows, my_spark: r.my_spark, my_grow: r.my_grow, ready_at: r.ready ? (mini.ready_at || new Date().toISOString()) : mini.ready_at });
    };
    const grow = (mini) => {
        // Opens the idea form with the mini idea's words and topic. Posting
        // links the two and tells everyone who backed it.
        setDraftTitle('');
        const known = mini.topic !== 'general' && api.TOPICS.some((t) => t.id === mini.topic);
        setDraftData({
            formData: { title: '', subtitle: mini.body, body: '', tags: [], fromMini: mini.id },
            ...(known ? { activePaths: [mini.topic] } : {}),
            currentStep: known ? 2 : 1,
        });
        setOpen(null);
        setCurrentPage('home');
        setIsFormOpen(true);
    };
    const posted = (m) => {
        toast(m.held_at ? 'Posted. A moderator will take a quick look before others see it.'
            : m.quality_score != null && m.quality_score < MINI_FLOOR ? 'Posted to New. Clearer mini ideas also show in Hot: say who it helps or why.'
                : 'Posted! People can spark it now.');
        if (tab !== 'new' && tab !== 'mine') setTab('new'); else void load();
    };
    const ctx = { user, canModerate, run, busy, react, openIdea, toast };
    const tabs = useMemo(() => [
        { id: 'hot', label: 'Hot' }, { id: 'new', label: 'New' }, { id: 'ready', label: 'Ready to grow' }, { id: 'grown', label: 'Grew into ideas' },
        ...(user ? [{ id: 'mine', label: 'Mine' }] : []),
    ], [user]);

    return (
        <Page>
            <PageHeader icon={Zap} eyebrow="Commons" title="Mini ideas"
                subtitle="Quick ideas in a line or two. Spark the ones you like. When enough people say they'd help, a mini idea is ready to grow into a full one." />
            <div className="ds-split cm-side-last">
                <div className="ds-split-main">
                    <Compose user={user} run={run} busy={busy} onPosted={posted} />
                    <div className="cv-row" style={{ justifyContent: 'space-between', margin: 'var(--s4) 0' }}>
                        <Tabs tabs={tabs} value={tab} onChange={setTab} />
                        <select className="ts-select" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Filter by topic" style={{ width: 'auto' }}>
                            <option value="">All topics</option>
                            {api.TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                    </div>
                    {!rows ? <div className="ds-muted">Loading…</div> : rows.length === 0 ? (
                        <Empty icon="⚡" title={tab === 'ready' ? 'Nothing ready to grow yet' : tab === 'grown' ? 'None have grown yet' : tab === 'mine' ? 'You haven\u2019t posted a mini idea yet' : 'No mini ideas here yet'}>
                            Post one above. A sentence is enough to start.
                        </Empty>
                    ) : (
                        <div className="cv-mini-grid">
                            {rows.map((m) => <MiniCard key={m.id} mini={m} ctx={ctx} onOpen={setOpen} />)}
                        </div>
                    )}
                </div>
                <aside className="ds-split-side">
                    <Card quiet data-tone="mini">
                        <h2 className="ds-h3" style={{ marginTop: 0 }}>How mini ideas work</h2>
                        <div className="ds-stack ds-small" style={{ '--gap': '10px', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                            <span><b><Zap size={13} style={{ verticalAlign: -2 }} /> Spark</b> the ones you like. It helps them rise.</span>
                            <span><b><Sprout size={13} style={{ verticalAlign: -2 }} /> I&rsquo;d help grow it</b> means you would put in some time. Accounts a day old or more can press it.</span>
                            <span><b><Check size={13} style={{ verticalAlign: -2 }} /> Ready to grow:</b> when enough people want to help, the author is asked to turn it into a full idea, with the problem, how it works and a first step.</span>
                            <span><b>Adopt it.</b> If the author doesn&rsquo;t, someone who pressed &ldquo;I&rsquo;d help&rdquo; can grow it after two weeks. The author is always credited.</span>
                            <span>Full ideas need to clear the idea bar, a quick check that they say enough for people to build on. Anything under it can live here first.</span>
                        </div>
                    </Card>
                </aside>
            </div>
            {open && <MiniSheet mini={open} ctx={ctx} onClose={() => setOpen(null)} onChanged={load} onGrow={grow} />}
            {toastNode}
        </Page>
    );
};

export default MiniIdeasScreen;
