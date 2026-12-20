// Club forum: threads by category, replies, upvotes, pin/lock, mark answered.
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUp, ArrowLeft, Pin, Lock, CheckCircle2, ShieldAlert, Trash2, Plus } from 'lucide-react';
import { Card, Button, Chip, Empty, Filters, timeAgo } from '../ui';
import * as api from '../../team/teamApi';
import { nameOf, Person, RemoveSheet, Field, Sheet } from './shared';
import RichTextEditor from '../../components/RichTextEditor';
import Markdown from '../../components/editor/markdown';
import { useAppContext } from '../../context/AppContext';

const usePostImages = () => {
    const { user, uploadPostImage } = useAppContext();
    return user?.id && uploadPostImage ? uploadPostImage : null;
};
import TranslateButton from '../../i18n/TranslateButton';

const catLabel = (id) => api.THREAD_CATEGORIES.find((c) => c.id === id)?.label || 'General';

const Upvote = ({ count, on, onToggle, disabled }) => (
    <button type="button" className="ts-upvote" aria-pressed={on} disabled={disabled} onClick={(e) => { e.stopPropagation(); onToggle(); }}
        aria-label={on ? 'Remove upvote' : 'Upvote'}>
        <ArrowUp size={16} /><b>{count}</b>
    </button>
);

const NewThreadSheet = ({ onClose, onCreate, busy }) => {
    const imageUpload = usePostImages();
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [category, setCategory] = useState('general');
    return (
        <Sheet title="New thread" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || !title.trim()} onClick={() => onCreate(title.trim(), body.trim(), category)}>Post</Button>
            </div>}>
            <Field label="Kind of post">
                <select className="ts-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {api.THREAD_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
            </Field>
            <Field label="Title"><input className="ts-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></Field>
            {/* Not a <label>: the toolbar buttons inside would steal its clicks. */}
            <div className="ts-field">
                <span>Details</span>
                <RichTextEditor value={body} onChange={setBody} maxLength={20000} minRows={5} label="Details"
                    placeholder="Share the details. Add photos, lists or links." onImageUpload={imageUpload} />
            </div>
        </Sheet>
    );
};

const ThreadView = ({ ctx, postId, onBack, myVotes, toggleVote }) => {
    const { isMember, canModerate, user, rules, run, busy } = ctx;
    const imageUpload = usePostImages();
    const [data, setData] = useState(null);
    const [text, setText] = useState('');
    const [removing, setRemoving] = useState(null);
    const load = useCallback(async () => { setData(await api.getThread(postId).catch(() => ({ post: null, replies: [] }))); }, [postId]);
    useEffect(() => { void load(); }, [load]);

    if (!data) return <div className="ds-muted">Loading…</div>;
    const { post, replies } = data;
    if (!post) return <Empty icon="🗂️" title="This thread was removed" action={<Button onClick={onBack}>Back to the forum</Button>} />;
    const asker = post.author_id === user?.id;
    const mod = (action) => run(() => api.moderateThread(post.id, action)).then(load);
    const ordered = [...replies].sort((a, b) => (b.id === post.answered_reply_id) - (a.id === post.answered_reply_id));

    const reply = async (e) => {
        e?.preventDefault?.();
        if (!text.trim()) return;
        if (await run(() => api.replyToThread(post.id, text.trim()))) { setText(''); await load(); }
    };

    return (
        <div>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> All threads</button>
            <Card>
                <div className="ts-thread">
                    <Upvote count={post.score} on={myVotes.has(post.id)} disabled={!isMember}
                        onToggle={async () => { await toggleVote({ postId: post.id }); await load(); }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ts-badges">
                            <Chip>{catLabel(post.category)}</Chip>
                            {post.pinned && <Chip tone="gold"><Pin size={12} /> Pinned</Chip>}
                            {post.locked && <Chip><Lock size={12} /> Locked</Chip>}
                            {post.answered_reply_id && <Chip tone="go"><CheckCircle2 size={12} /> Answered</Chip>}
                        </div>
                        <h2 className="ds-h2" dir="auto" style={{ margin: '8px 0' }}>{post.title}</h2>
                        <div className="ds-row ds-small" style={{ '--gap': '8px' }}>
                            <Person profile={post.author} size={22} onClick={() => ctx.openProfile(post.author_id)} /> · {timeAgo(post.created_at)}
                        </div>
                        {post.body && <Markdown className="ts-md" text={post.body} />}
                        <TranslateButton text={[post.title, post.body].filter(Boolean).join('\n\n')} />
                        {canModerate && (
                            <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                                <Button size="sm" onClick={() => mod(post.pinned ? 'unpin' : 'pin')}><Pin size={14} /> {post.pinned ? 'Unpin' : 'Pin'}</Button>
                                <Button size="sm" onClick={() => mod(post.locked ? 'unlock' : 'lock')}><Lock size={14} /> {post.locked ? 'Unlock' : 'Lock'}</Button>
                                {!asker && <Button size="sm" kind="ghost" onClick={() => setRemoving({ type: 'post', id: post.id })}><ShieldAlert size={14} /> Remove</Button>}
                            </div>
                        )}
                    </div>
                </div>
            </Card>

            <h3 className="ds-h3" style={{ margin: 'var(--s5) 0 var(--s2)' }}>{replies.length} {replies.length === 1 ? 'reply' : 'replies'}</h3>
            <Card>
                {ordered.length === 0 && <span className="ds-muted">No replies yet.</span>}
                {ordered.map((r) => {
                    const isAnswer = r.id === post.answered_reply_id;
                    return (
                        <div key={r.id} className={`ts-reply${isAnswer ? ' is-answer' : ''}`}>
                            <div className="ts-thread">
                                <Upvote count={r.score} on={myVotes.has(r.id)} disabled={!isMember}
                                    onToggle={async () => { await toggleVote({ replyId: r.id }); await load(); }} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div className="ds-row ds-small" style={{ '--gap': '8px' }}>
                                        <Person profile={r.author} size={22} onClick={() => ctx.openProfile(r.author_id)} /> · {timeAgo(r.created_at)}
                                        {isAnswer && <Chip tone="go"><CheckCircle2 size={12} /> Answer</Chip>}
                                    </div>
                                    <Markdown className="ts-md" text={r.body} compact />
                                    <TranslateButton text={r.body} />
                                    <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                                        {(asker || canModerate) && post.category === 'question' && (
                                            <Button size="sm" kind="ghost" onClick={() => run(() => api.moderateThread(post.id, 'answer', isAnswer ? null : r.id)).then(load)}>
                                                <CheckCircle2 size={14} /> {isAnswer ? 'Unmark answer' : 'Mark as answer'}
                                            </Button>
                                        )}
                                        {r.author_id === user?.id && <Button size="sm" kind="ghost" onClick={() => run(() => api.deleteReply(r.id)).then(load)}><Trash2 size={14} /> Delete</Button>}
                                        {canModerate && r.author_id !== user?.id && <Button size="sm" kind="ghost" onClick={() => setRemoving({ type: 'reply', id: r.id })}><ShieldAlert size={14} /> Remove</Button>}
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </Card>
            {isMember && !post.locked && (
                <div style={{ marginTop: 'var(--s4)' }}>
                    <RichTextEditor value={text} onChange={setText} maxLength={10000} minRows={2} label="Reply"
                        placeholder="Write a reply" submitLabel="Reply" busy={busy} onSubmit={reply} onImageUpload={imageUpload} />
                </div>
            )}
            {post.locked && <p className="ds-muted ds-small">This thread is locked.</p>}
            {removing && (
                <RemoveSheet what={removing.type === 'post' ? 'thread' : 'reply'} rules={rules} busy={busy} onCancel={() => setRemoving(null)}
                    onRemove={async (ruleId, note) => {
                        if (await run(() => api.removeContent(removing.type, removing.id, ruleId, note), 'Removed.')) {
                            setRemoving(null);
                            if (removing.type === 'post') onBack(); else await load();
                        }
                    }} />
            )}
        </div>
    );
};

const ForumTab = ({ ctx }) => {
    const { club, isMember, user, run, busy } = ctx;
    const [threads, setThreads] = useState(null);
    const [cat, setCat] = useState('all');
    const [openId, setOpenId] = useState(null);
    const [composing, setComposing] = useState(false);
    const [myVotes, setMyVotes] = useState(new Set());

    const load = useCallback(async () => {
        const [t, v] = await Promise.all([api.getThreads(club.id).catch(() => []), api.getMyUpvotes(club.id, user?.id).catch(() => new Set())]);
        setThreads(t); setMyVotes(v);
    }, [club.id, user?.id]);
    useEffect(() => { void load(); }, [load]);

    const toggleVote = async (target) => {
        const id = target.postId || target.replyId;
        const on = !myVotes.has(id);
        if (await run(() => api.upvote(target, on))) {
            setMyVotes((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
        }
    };

    if (openId) return <ThreadView ctx={ctx} postId={openId} myVotes={myVotes} toggleVote={toggleVote} onBack={() => { setOpenId(null); void load(); }} />;
    if (!threads) return <div className="ds-muted">Loading…</div>;

    const shown = threads.filter((t) => cat === 'all' || t.category === cat);
    const create = async (title, body, category) => {
        const row = await run(() => api.createThread(club.id, user.id, title, body, category), 'Posted.');
        if (row) { setComposing(false); await load(); setOpenId(row.id); }
    };

    return (
        <div>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginBottom: 'var(--s4)', justifyContent: 'space-between' }}>
                <Filters options={[{ id: 'all', label: 'All' }, ...api.THREAD_CATEGORIES]} value={cat} onChange={setCat} />
                {isMember && <Button kind="primary" onClick={() => setComposing(true)}><Plus size={16} /> New thread</Button>}
            </div>
            {shown.length === 0 ? (
                <Empty icon="💬" title="Nothing here yet">{isMember ? 'Start the first thread.' : 'Join the club to post.'}</Empty>
            ) : (
                <div className="ds-stack" style={{ '--gap': '10px' }}>
                    {shown.map((t) => (
                        <Card key={t.id} onClick={() => setOpenId(t.id)} style={{ cursor: 'pointer' }}>
                            <div className="ts-thread">
                                <Upvote count={t.score} on={myVotes.has(t.id)} disabled={!isMember} onToggle={async () => { await toggleVote({ postId: t.id }); await load(); }} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div className="ts-badges">
                                        {t.pinned && <Chip tone="gold"><Pin size={12} /> Pinned</Chip>}
                                        <Chip>{catLabel(t.category)}</Chip>
                                        {t.answered_reply_id && <Chip tone="go">Answered</Chip>}
                                        {t.locked && <Chip><Lock size={12} /></Chip>}
                                    </div>
                                    <h3 className="ds-h3" style={{ margin: '6px 0 4px' }}>{t.title}</h3>
                                    <div className="ds-small">{nameOf(t.author)} · {t.reply_count} {t.reply_count === 1 ? 'reply' : 'replies'} · active {timeAgo(t.last_activity_at)}</div>
                                </div>
                            </div>
                        </Card>
                    ))}
                </div>
            )}
            {composing && <NewThreadSheet busy={busy} onClose={() => setComposing(false)} onCreate={create} />}
        </div>
    );
};

export default ForumTab;
