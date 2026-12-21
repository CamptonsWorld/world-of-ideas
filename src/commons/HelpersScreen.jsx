// AI idea helpers: members develop an idea with Claude. Pick a helper, pick
// one of your ideas (or none), and talk it through. Replies stream in, and any
// reply can go to the wiki, the forum or the policy desk as a draft you check
// and edit before it's published.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Plus, Send, Square, Copy, BookOpen, MessagesSquare, Landmark, Info, Trash2, ArrowLeft, Lightbulb } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Section, go } from '../redesign/ui';
import { useToast, useAction } from '../redesign/club/shared';
import Markdown from './Markdown';
import * as api from './commonsApi';
import { DEMO_HELPER_CHAT } from './demoData';
import '../redesign/club/team.css';
import './commons.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';

const HelperCard = ({ h, on, onPick }) => (
    <button type="button" className="cm-helper" data-tone={h.tone} aria-pressed={on} onClick={() => onPick(h.id)}>
        <span className="cm-helper-emoji" aria-hidden="true">{h.emoji}</span>
        <b>{h.name}</b>
        <span>{h.tagline}</span>
    </button>
);

const PUBLISH = {
    wiki: { label: 'Save to the wiki', icon: BookOpen, page: 'wiki' },
    forum: { label: 'Post in the forum', icon: MessagesSquare, page: 'forum' },
    policy: { label: 'Start a policy draft', icon: Landmark, page: 'top' },
    doc: { label: 'Save as a wiki doc', icon: BookOpen, page: 'wiki' },
};

const AiReply = ({ text, sources, helper, streaming, onSend, demo }) => {
    const h = api.helperById(helper);
    const copy = () => navigator.clipboard?.writeText(text).catch(() => {});
    const firstHeading = (text.match(/^#{1,3}\s+(.+)$/m) || [])[1];
    const send = (target) => onSend(target, { title: firstHeading || '', body: text });
    return (
        <div className="cm-msg-ai" data-tone={h.tone}>
            <span className="cm-ai-face" aria-hidden="true">{h.emoji}</span>
            <Card>
                <div className="cm-meta" style={{ marginBottom: 8 }}>
                    <b style={{ color: 'var(--ink)' }}>{h.name} helper</b>{SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                </div>
                {text ? <Markdown text={text} /> : <span className="cm-typing" aria-label="Writing"><i /><i /><i /></span>}
                {streaming && text && <span className="cm-typing" aria-hidden="true"><i /><i /><i /></span>}
                {sources?.length > 0 && (
                    <div className="cm-sources">
                        <b style={{ color: 'var(--ink-2)' }}>Sources the helper looked at</b>
                        {sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title || s.url}</a>)}
                    </div>
                )}
                {!streaming && text && !demo && (
                    <div className="cm-actions">
                        <Button size="sm" onClick={copy}><Copy size={14} /> Copy</Button>
                        {['wiki', 'forum', 'policy'].map((t) => {
                            const P = PUBLISH[t];
                            return <Button key={t} size="sm" kind={t === (h.publish === 'doc' ? 'wiki' : h.publish) ? 'primary' : 'secondary'} onClick={() => send(t)}><P.icon size={14} /> {P.label}</Button>;
                        })}
                    </div>
                )}
            </Card>
        </div>
    );
};

const HelpersScreen = () => {
    const { user, setCurrentPage } = useAppContext();
    const [toast, toastNode] = useToast();
    const [run] = useAction(toast);
    const [status, setStatus] = useState(null);
    const [sessions, setSessions] = useState([]);
    const [ideas, setIdeas] = useState([]);
    const [active, setActive] = useState(null); // session row or null for a new one
    const [helper, setHelper] = useState('blueprint');
    const [ideaId, setIdeaId] = useState('');
    const [messages, setMessages] = useState([]);
    const [text, setText] = useState('');
    const [streaming, setStreaming] = useState(false);
    const abort = useRef(null);
    const endRef = useRef(null);

    const refresh = useCallback(async () => {
        const [st, ss, my] = await Promise.all([api.getHelperStatus(), api.listHelperSessions(user?.id), api.myIdeasForHelpers(user?.id)]);
        setStatus(st); setSessions(ss || []); setIdeas(my || []);
    }, [user?.id]);
    useEffect(() => { void refresh(); }, [refresh]);

    // Opened from an idea page: start a new session on that idea.
    useEffect(() => {
        try {
            const id = sessionStorage.getItem(api.HELPER_IDEA_KEY);
            if (id) { sessionStorage.removeItem(api.HELPER_IDEA_KEY); setIdeaId(id); }
        } catch { /* */ }
    }, []);

    // Follow the conversation as it grows (not on first load, which would jump past the helper picker).
    useEffect(() => { if (messages.length) endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [messages.length, streaming]);

    const openSession = async (s) => {
        setActive(s); setHelper(s.helper); setIdeaId(s.idea_id || '');
        setMessages([]);
        const rows = await run(() => api.getHelperMessages(s.id));
        if (rows) setMessages(rows.map((m) => ({ role: m.role, content: m.content, sources: m.sources })));
    };
    const newSession = () => { abort.current?.abort(); setActive(null); setMessages([]); setText(''); };

    const send = async (msg) => {
        const body = String(msg ?? text).trim();
        if (!body || streaming) return;
        setText('');
        setMessages((m) => [...m, { role: 'user', content: body }, { role: 'assistant', content: '', streaming: true }]);
        setStreaming(true);
        const ctl = new AbortController();
        abort.current = ctl;
        let sessionId = active?.id || null;
        const patchLast = (fn) => setMessages((m) => { const c = [...m]; c[c.length - 1] = fn(c[c.length - 1]); return c; });
        await api.streamHelperTurn({
            sessionId, helper, ideaId: ideaId || null, message: body, signal: ctl.signal,
            onMeta: (meta) => { sessionId = meta.session_id; if (!active) setActive({ id: meta.session_id, helper: meta.helper, idea_id: ideaId || null }); },
            onDelta: (d) => patchLast((x) => ({ ...x, content: x.content + d })),
            onDone: (done) => patchLast((x) => ({ ...x, streaming: false, sources: done.sources || [] })),
            onError: (err) => {
                setMessages((m) => {
                    const c = [...m];
                    if (c.length && c[c.length - 1].role === 'assistant' && !c[c.length - 1].content) c.pop();
                    return c;
                });
                toast(err, true);
            },
        }).catch((e) => { if (e?.name !== 'AbortError') toast('The helper stopped unexpectedly.', true); });
        patchLast((x) => (x.role === 'assistant' ? { ...x, streaming: false } : x));
        setStreaming(false);
        void refresh();
    };

    const stop = () => { abort.current?.abort(); setStreaming(false); };

    const publish = (target, draft) => {
        const h = api.helperById(helper);
        api.stashDraft({
            target, title: draft.title, body: draft.body, ideaId: ideaId || null,
            kind: helper === 'blueprint' ? 'blueprint' : helper === 'policy' ? 'policy_brief' : helper === 'doc' ? 'how_to' : 'article',
            board: helper === 'critic' || helper === 'brainstorm' ? 'idea-help' : helper === 'blueprint' ? 'inventions' : helper === 'policy' ? 'policy' : 'general',
            from: h.name,
        });
        go(setCurrentPage, PUBLISH[target].page);
    };

    const removeSession = async (s) => {
        if (await run(() => api.deleteHelperSession(s.id), 'Deleted.')) { if (active?.id === s.id) newSession(); void refresh(); }
    };

    const h = api.helperById(helper);
    const canUse = !!status?.can_use;
    const showDemo = !user || (status && !canUse && messages.length === 0 && !active);
    const ideaTitle = useMemo(() => ideas.find((i) => String(i.id) === String(ideaId))?.title, [ideas, ideaId]);

    return (
        <Page>
            <PageHeader icon={Sparkles} eyebrow="Commons" title="Idea helpers"
                subtitle="Develop your idea with AI helpers: blueprints, plans, research, docs, wiki pages, policy drafts and pitches. They draft; you decide what to publish." />
            <div className="ds-split">
                <aside className="ds-split-side">
                    {user && (
                        <Card quiet>
                            <div className="cm-allow">
                                <div className="ds-row" style={{ justifyContent: 'space-between' }}>
                                    <b className="ds-h3">Today</b>
                                    <span className="ds-small">{status?.used_today ?? 0} of {status?.daily_limit ?? 0} replies</span>
                                </div>
                                <div className="cm-bar" data-tone="ai"><span style={{ width: `${Math.min(100, ((status?.used_today || 0) / Math.max(1, status?.daily_limit || 1)) * 100)}%` }} /></div>
                                <span className="ds-small">Builder Trust and above get more each day.</span>
                            </div>
                        </Card>
                    )}
                    {user && (
                        <Section title="Your sessions" style={{ marginTop: 0 }} action="New" onAction={newSession}>
                            {sessions.length === 0 ? <p className="ds-muted" style={{ margin: 0 }}>Sessions you start are kept here, only for you.</p> : (
                                <div className="cm-boards">
                                    {sessions.map((s) => {
                                        const sh = api.helperById(s.helper);
                                        return (
                                            <div key={s.id} className="ds-row" style={{ '--gap': '2px' }}>
                                                <button type="button" className="cm-board" style={{ flex: 1 }} data-tone={sh.tone} aria-current={active?.id === s.id} onClick={() => openSession(s)}>
                                                    <span className="cm-board-emoji" aria-hidden="true">{sh.emoji}</span>
                                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                                                    <small>{s.turns}</small>
                                                </button>
                                                <button type="button" className="ds-iconbtn ds-only-desktop" aria-label={`Delete ${s.title}`} onClick={() => removeSession(s)}><Trash2 size={14} /></button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Section>
                    )}
                    <div className="cm-note" data-tone="ai">
                        <Info size={16} />
                        <span>Helpers run on Claude by Anthropic. Check facts and links before you publish, and don&apos;t share private details like addresses or health information. Sessions are private to you.</span>
                    </div>
                </aside>

                <div className="ds-split-main" data-tone={h.tone}>
                    {!active && (
                        <>
                            <h2 className="ds-h2" style={{ marginBottom: 'var(--s3)' }}>Pick a helper</h2>
                            <div className="cm-helpers">
                                {api.HELPERS.map((x) => <HelperCard key={x.id} h={x} on={helper === x.id} onPick={setHelper} />)}
                            </div>
                            {user && (
                                <div className="ds-row ds-wrap" style={{ marginTop: 'var(--s4)', '--gap': '8px' }}>
                                    <Lightbulb size={16} aria-hidden="true" />
                                    <label className="ds-small" htmlFor="cm-helper-idea" style={{ color: 'var(--ink-2)' }}>Work on</label>
                                    <select id="cm-helper-idea" className="ts-select" style={{ maxWidth: 360 }} value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
                                        <option value="">No idea yet (just talk it through)</option>
                                        {ideas.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
                                        {ideaId && !ideas.some((i) => String(i.id) === String(ideaId)) && <option value={ideaId}>The idea you opened</option>}
                                    </select>
                                </div>
                            )}
                        </>
                    )}

                    {active && (
                        <div className="ds-row ds-wrap" style={{ marginBottom: 'var(--s4)', '--gap': '8px' }}>
                            <Button size="sm" kind="ghost" onClick={newSession}><ArrowLeft size={14} /> New session</Button>
                            <Chip hue={h.tone}>{h.emoji} {h.name}</Chip>
                            {ideaTitle && <Chip>💡 {ideaTitle}</Chip>}
                        </div>
                    )}

                    <div className="cm-chat" style={{ marginTop: 'var(--s5)' }}>
                        {showDemo ? (
                            <>
                                <div className="cm-note" data-tone="ai"><Info size={16} /><span>{!user ? 'Here is what a session looks like. Log in to start your own.' : status?.reason}</span></div>
                                {DEMO_HELPER_CHAT.map((m, i) => (m.role === 'user'
                                    ? <div key={i} className="cm-msg-user">{m.content}</div>
                                    : <AiReply key={i} text={m.content} helper="blueprint" demo onSend={() => {}} />))}
                            </>
                        ) : messages.map((m, i) => (m.role === 'user'
                            ? <div key={i} className="cm-msg-user">{m.content}</div>
                            : <AiReply key={i} text={m.content} sources={m.sources} helper={active?.helper || helper} streaming={m.streaming} onSend={publish} />))}
                        <div ref={endRef} />
                    </div>

                    {user && canUse && (
                        <div className="cm-composer">
                            {messages.length === 0 && (
                                <div className="cm-starters">
                                    {h.starters.map((s) => <button key={s} type="button" className="cm-starter" onClick={() => send(s)}>{s}</button>)}
                                </div>
                            )}
                            <form className="cm-composer-box" onSubmit={(e) => { e.preventDefault(); void send(); }}>
                                <textarea rows={2} value={text} maxLength={12000} aria-label={`Message the ${h.name} helper`}
                                    placeholder={messages.length ? 'Ask a follow-up…' : `Tell the ${h.name} helper about your idea…`}
                                    onChange={(e) => setText(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
                                {streaming
                                    ? <Button kind="secondary" onClick={stop} aria-label="Stop"><Square size={16} /></Button>
                                    : <Button kind="primary" type="submit" disabled={!text.trim()} aria-label="Send"><Send size={16} /></Button>}
                            </form>
                        </div>
                    )}
                    {user && status && !canUse && messages.length > 0 && <p className="ds-muted" style={{ marginTop: 'var(--s3)' }}>{status.reason}</p>}
                    {!user && (
                        <div style={{ marginTop: 'var(--s4)' }}>
                            <Empty icon="✨" title="Log in to use the idea helpers"
                                action={<Button kind="primary" onClick={() => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' }))}><Plus size={16} /> Log in</Button>}>
                                Every member gets free helper replies each day.
                            </Empty>
                        </div>
                    )}
                </div>
            </div>
            {toastNode}
        </Page>
    );
};

export default HelpersScreen;
