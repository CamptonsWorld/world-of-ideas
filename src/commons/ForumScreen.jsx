// Site-wide forum: boards, threads, replies, upvotes, answers, and pin/lock/
// move for moderators. Threads live in the discussions table, so threads
// started from the home feed show up here too.
import React, { useCallback, useEffect, useState } from 'react';
import { MessagesSquare, ArrowUp, ArrowLeft, Pin, Lock, CheckCircle2, Plus, Trash2, Sparkles, MoveRight } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Filters, SearchField, timeAgo, compact } from '../redesign/ui';
import { useToast, useAction, Sheet, Field, Person, nameOf } from '../redesign/club/shared';
import Markdown from './Markdown';
import RichTextEditor from '../components/RichTextEditor';
import * as api from './commonsApi';
import '../redesign/club/team.css';
import './commons.css';
import SummaryCard from '../summaries/SummaryCard';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import JoinLink from '../auth/JoinLink';

// Photos go to our own storage (the same uploader as idea and club posts), so
// they show inline; signed-out visitors get no photo button.
const usePostImages = () => {
    const { user, uploadPostImage } = useAppContext();
    return user?.id && uploadPostImage ? uploadPostImage : null;
};

const NewThreadSheet = ({ boards, initial, canStaff, onClose, onCreate, busy }) => {
    const imageUpload = usePostImages();
    const [board, setBoard] = useState(initial.board || 'general');
    const [title, setTitle] = useState(initial.title || '');
    const [body, setBody] = useState(initial.body || '');
    return (
        <Sheet title="New thread" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || title.trim().length < 3 || !body.trim()} onClick={() => onCreate({ board, title: title.trim(), body: body.trim() })}>Post</Button>
            </div>}>
            {api.isAiDraft(initial) && <div className="cm-note" data-tone="ai" style={{ marginBottom: 'var(--s3)' }}><Sparkles size={16} /><span>Drafted {api.draftSource(initial)}. Read it through and make it yours before posting.</span></div>}
            <Field label="Board">
                <select className="ts-select" value={board} onChange={(e) => setBoard(e.target.value)}>
                    {boards.filter((b) => canStaff || !b.staff_only).map((b) => <option key={b.id} value={b.id}>{b.emoji} {b.name}</option>)}
                </select>
            </Field>
            <Field label="Title"><input className="ts-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></Field>
            {/* Not a <label>: the toolbar buttons inside would steal its clicks. */}
            <div className="ts-field">
                <span>Post</span>
                <RichTextEditor value={body} onChange={setBody} maxLength={20000} minRows={6} label="Post"
                    placeholder="Say what you need or what you found. Add photos, lists, links or a table." onImageUpload={imageUpload} />
            </div>
        </Sheet>
    );
};

const ThreadView = ({ id, boards, onBack, ctx, initialReply }) => {
    const { user, canModerate, run, busy, openProfile } = ctx;
    const imageUpload = usePostImages();
    const [data, setData] = useState(null);
    const [mine, setMine] = useState(0);
    const [text, setText] = useState(initialReply?.body || '');
    const [moving, setMoving] = useState(false);
    const load = useCallback(async () => {
        const d = await api.getThread(id).catch(() => ({ thread: null, comments: [] }));
        setData(d);
        if (user?.id && d.thread) setMine((await api.getMyThreadVotes(user.id, [d.thread.id])).get(d.thread.id) || 0);
    }, [id, user?.id]);
    useEffect(() => { void load(); }, [load]);

    if (!data) return <div className="ds-muted">Loading…</div>;
    const { thread: t, comments } = data;
    if (!t) return <Empty icon="🗂️" title="This thread was removed" action={<Button onClick={onBack}>Back to the forum</Button>} />;
    const demo = api.isDemo(t);
    const board = boards.find((b) => b.id === t.board);
    const asker = user?.id && t.author_id === user.id;
    const ordered = [...comments].sort((a, b) => (b.id === t.answered_comment_id) - (a.id === t.answered_comment_id));
    const upvote = async () => {
        if (!user) { window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' })); return; }
        if (demo) return;
        const r = await run(() => api.voteThread(t.id, user.id, 1));
        if (r) { setMine(r[0]?.my_vote ?? 0); setData((d) => ({ ...d, thread: { ...d.thread, votes: r[0]?.net_votes ?? d.thread.votes } })); }
    };
    const reply = async (e) => {
        e?.preventDefault?.();
        if (!text.trim()) return;
        if (await run(() => api.replyToThread(t.id, user.id, text.trim()))) { setText(''); await load(); }
    };
    const mod = (action, b) => run(() => api.moderateThread(t.id, action, b), 'Done.').then(load);

    return (
        <div>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> {board ? board.name : 'All threads'}</button>
            <Card>
                <div className="cm-thread-row">
                    <button type="button" className="cm-vote" aria-pressed={mine === 1} onClick={upvote} aria-label={mine === 1 ? 'Remove upvote' : 'Upvote'}>
                        <ArrowUp size={16} />{compact(t.votes)}
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="cm-meta">
                            {board && <Chip hue="forum">{board.emoji} {board.name}</Chip>}
                            {t.pinned && <Chip tone="gold"><Pin size={12} /> Pinned</Chip>}
                            {t.locked && <Chip><Lock size={12} /> Locked</Chip>}
                            {t.answered_comment_id && <Chip tone="go"><CheckCircle2 size={12} /> Answered</Chip>}
                            {t.ai_assisted && <Chip hue="ai"><Sparkles size={12} /> Drafted with AI</Chip>}
                            {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                        </div>
                        <h1 className="ds-h2" style={{ margin: '10px 0 6px', fontSize: 'var(--t-xl)' }}>{t.title}</h1>
                        <div className="cm-meta" style={{ marginBottom: 'var(--s3)' }}>
                            <Person profile={t.author_profile} size={22} onClick={() => openProfile(t.author_id)} /> <span>· {timeAgo(t.created_at)}</span>
                        </div>
                        <Markdown text={t.body} />
                        {canModerate && !demo && (
                            <div className="cm-actions">
                                <Button size="sm" onClick={() => mod(t.pinned ? 'unpin' : 'pin')}><Pin size={14} /> {t.pinned ? 'Unpin' : 'Pin'}</Button>
                                <Button size="sm" onClick={() => mod(t.locked ? 'unlock' : 'lock')}><Lock size={14} /> {t.locked ? 'Unlock' : 'Lock'}</Button>
                                {moving ? (
                                    <select className="ts-select" style={{ width: 'auto' }} defaultValue="" aria-label="Move to board"
                                        onChange={(e) => { setMoving(false); if (e.target.value) void mod('move', e.target.value); }}>
                                        <option value="">Move to…</option>
                                        {boards.filter((b) => b.id !== t.board).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                                    </select>
                                ) : <Button size="sm" onClick={() => setMoving(true)}><MoveRight size={14} /> Move</Button>}
                            </div>
                        )}
                    </div>
                </div>
            </Card>

            <SummaryCard type="thread" id={t.id} title={t.title} compact example={demo} />

            <h2 className="ds-h3" style={{ margin: 'var(--s5) 0 var(--s2)' }}>{comments.length} {comments.length === 1 ? 'reply' : 'replies'}</h2>
            <Card>
                {ordered.length === 0 && <span className="ds-muted">No replies yet. Be the first to help.</span>}
                {ordered.map((r) => {
                    const isAnswer = r.id === t.answered_comment_id;
                    return (
                        <div key={r.id} id={`comment-${r.id}`} className={`cm-reply woi-comment${isAnswer ? ' is-answer' : ''}`}>
                            <div className="cm-meta">
                                <Person profile={r.author_profile} size={22} onClick={() => openProfile(r.user_id)} /> <span>· {timeAgo(r.created_at)}</span>
                                {isAnswer && <Chip tone="go"><CheckCircle2 size={12} /> Answer</Chip>}
                            </div>
                            <div style={{ margin: '6px 0 0 30px' }}><Markdown text={r.content} /></div>
                            {!demo && (
                                <div className="cm-actions" style={{ marginLeft: 30, marginTop: 6 }}>
                                    {(asker || canModerate) && (
                                        <Button size="sm" kind="ghost" onClick={() => run(() => api.markAnswer(t.id, isAnswer ? null : r.id)).then(load)}>
                                            <CheckCircle2 size={14} /> {isAnswer ? 'Unmark answer' : 'Mark as answer'}
                                        </Button>
                                    )}
                                    {(r.user_id === user?.id || canModerate) && <Button size="sm" kind="ghost" onClick={() => run(() => api.deleteReply(r.id), 'Deleted.').then(load)}><Trash2 size={14} /> Delete</Button>}
                                </div>
                            )}
                        </div>
                    );
                })}
            </Card>
            {user && !t.locked && !demo && (
                <div style={{ marginTop: 'var(--s4)' }}>
                    {initialReply && text && <div className="cm-note" data-tone="ai" style={{ marginBottom: 'var(--s2)' }}><Sparkles size={16} /><span>Drafted {api.draftSource(initialReply)}. Read it through and make it yours before replying.</span></div>}
                    <RichTextEditor value={text} onChange={setText} maxLength={10000} minRows={2} label="Reply"
                        placeholder="Write a reply" submitLabel="Reply" busy={busy} onSubmit={reply} onImageUpload={imageUpload} />
                </div>
            )}
            {t.locked && <p className="ds-muted ds-small">This thread is locked.</p>}
            {!user && <p><JoinLink>Join to reply</JoinLink></p>}
        </div>
    );
};

const ForumScreen = () => {
    const { user, canModerate, setSelectedProfileUserId } = useAppContext();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [boards, setBoards] = useState([]);
    const [board, setBoard] = useState('all');
    const [sort, setSort] = useState('active');
    const [search, setSearch] = useState('');
    const [threads, setThreads] = useState(null);
    const [openId, setOpenId] = useState(null);
    const [composing, setComposing] = useState(null);
    const [replyDraft, setReplyDraft] = useState(null);

    useEffect(() => { api.getBoards().then(setBoards).catch(() => setBoards([])); }, []);
    const load = useCallback(async () => {
        setThreads(await api.listThreads({ board, sort, search }).catch((e) => { toast(e.message, true); return []; }));
    }, [board, sort, search, toast]);
    useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t); }, [load, search]);

    // A draft handed over from the idea helpers.
    useEffect(() => {
        const d = api.takeDraft('forum');
        if (d?.threadId) { setReplyDraft(d); setOpenId(d.threadId); return; }
        if (d) setComposing({ board: d.board, title: d.title, body: d.body, from: d.from, agent: d.agent, ai: api.isAiDraft(d), ideaId: d.ideaId });
        const id = api.takeLinkParam('thread');
        if (id) setOpenId(id);
    }, []);

    const ctx = { user, canModerate, run, busy, openProfile: (id) => id && !String(id).startsWith('demo-') && setSelectedProfileUserId(id) };
    const current = boards.find((b) => b.id === board);
    const start = () => {
        if (!user) { window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' })); return; }
        setComposing({ board: board !== 'all' && !current?.staff_only ? board : 'general' });
    };
    const create = async ({ board: b, title, body }) => {
        const row = await run(() => api.createThread({ userId: user.id, author: user.username || user.name, avatar: user.avatar, board: b, title, body, ideaId: composing?.ideaId || null, ai: !!composing?.ai }), 'Posted.');
        if (row) { setComposing(null); await load(); setOpenId(row.id); }
    };

    return (
        <Page>
            <PageHeader icon={MessagesSquare} eyebrow="Commons" title="Forum"
                subtitle="Ask for help, share build logs, plan wiki pages and talk policy. Every board, one community."
                actions={<Button kind="primary" onClick={start}><Plus size={16} /> New thread</Button>} />
            <div className="ds-split cm-forum-split">
                <aside className="ds-split-side">
                    <nav className="cm-boards" aria-label="Boards" data-tone="forum">
                        <button type="button" className="cm-board" aria-current={board === 'all'} onClick={() => { setBoard('all'); setOpenId(null); }}>
                            <span className="cm-board-emoji" aria-hidden="true">🗂️</span>All boards<small>{boards.reduce((n, b) => n + (b.threads || 0), 0) || ''}</small>
                        </button>
                        {boards.map((b) => (
                            <button key={b.id} type="button" className="cm-board" aria-current={board === b.id} onClick={() => { setBoard(b.id); setOpenId(null); }}>
                                <span className="cm-board-emoji" aria-hidden="true">{b.emoji}</span>{b.name}<small>{b.threads || ''}</small>
                            </button>
                        ))}
                    </nav>
                </aside>
                <div className="ds-split-main">
                    {openId ? <ThreadView id={openId} boards={boards} ctx={ctx} initialReply={replyDraft?.threadId === openId ? replyDraft : null} onBack={() => { setOpenId(null); setReplyDraft(null); void load(); }} /> : (
                        <>
                            {current && <p className="ds-muted" style={{ marginTop: 0 }}>{current.description}</p>}
                            <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginBottom: 'var(--s4)', justifyContent: 'space-between' }}>
                                <Filters value={sort} onChange={setSort} options={[{ id: 'active', label: 'Active' }, { id: 'new', label: 'New' }, { id: 'top', label: 'Top' }]} />
                                <div style={{ minWidth: 220, flex: '0 1 320px' }}><SearchField value={search} onChange={setSearch} placeholder="Search threads" /></div>
                            </div>
                            {!threads ? <div className="ds-muted">Loading…</div> : threads.length === 0 ? (
                                <Empty icon="💬" title="Nothing here yet" action={<Button kind="primary" onClick={start}>Start a thread</Button>}>Start the first conversation on this board.</Empty>
                            ) : (
                                <div className="ds-stack" style={{ '--gap': '10px' }}>
                                    {threads.map((t) => {
                                        const b = boards.find((x) => x.id === t.board);
                                        return (
                                            <Card key={t.id} className="cm-card-btn" data-tone="forum" role="button" tabIndex={0}
                                                onClick={() => setOpenId(t.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(t.id); }}>
                                                <div className="cm-thread-row">
                                                    <span className="cm-vote" aria-label={`${t.votes} votes`}><ArrowUp size={14} />{compact(t.votes)}</span>
                                                    <div style={{ flex: 1, minWidth: 0 }}>
                                                        <div className="cm-meta">
                                                            {t.pinned && <Chip tone="gold"><Pin size={12} /> Pinned</Chip>}
                                                            {board === 'all' && b && <Chip hue="forum">{b.emoji} {b.name}</Chip>}
                                                            {t.answered_comment_id && <Chip tone="go">Answered</Chip>}
                                                            {t.locked && <Chip><Lock size={12} /></Chip>}
                                                            {SHOW_EXAMPLE_LABELS && api.isDemo(t) && <span className="cm-example">Example</span>}
                                                        </div>
                                                        <h3 className="cm-title">{t.title}</h3>
                                                        <div className="cm-meta">{nameOf(t.author_profile)} · {t.comments} {t.comments === 1 ? 'reply' : 'replies'} · active {timeAgo(t.last_activity_at)}</div>
                                                    </div>
                                                </div>
                                            </Card>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
            {composing && <NewThreadSheet boards={boards} initial={composing} canStaff={!!canModerate} busy={busy} onClose={() => setComposing(null)} onCreate={create} />}
            {toastNode}
        </Page>
    );
};

export default ForumScreen;
