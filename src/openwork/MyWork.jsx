// "My work": say Done on work the poster confirmed (and, for paid work, whether
// you were paid), and review the people you worked with. No stars: would you
// work together again, up to 3 strengths, a short note, and a private safety
// box that only moderators see.
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, MessageSquareHeart } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Section, Card, Button, Empty, List, Item, Lead, Sheet, Filters, timeAgo } from '../redesign/ui';
import { STRENGTHS, kindInfo, myWorkTodo, confirmWorkDone, reviewWork } from './api';
import { Msg, useRun } from './parts';

function ConfirmRow({ w, onDone }) {
    const [problem, setProblem] = useState(false);
    const [text, setText] = useState('');
    const { busy, msg, run } = useRun();
    const k = kindInfo(w.kind);
    const go = async (opts) => { if (await run(() => confirmWorkDone(w.id, opts))) onDone(); };
    return (
        <Card>
            <div className="ds-row ds-wrap" style={{ justifyContent: 'space-between', '--gap': '8px' }}>
                <div>
                    <p className="ds-item-title" style={{ margin: 0 }}>{w.title}</p>
                    <p className="ds-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                        <span style={{ color: k.color, fontWeight: 700 }}>{k.label}</span> · {w.poster_name || 'The poster'} confirmed it {timeAgo(w.done_at)}
                    </p>
                </div>
                <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                    {w.paid ? (
                        <>
                            <Button kind="go" size="sm" disabled={busy} onClick={() => go({ paid: true })}>Done, and I was paid</Button>
                            <Button kind="secondary" size="sm" disabled={busy} onClick={() => go({ paid: false })}>Not paid yet</Button>
                        </>
                    ) : <Button kind="go" size="sm" disabled={busy} onClick={() => go({})}>Yes, it&apos;s done</Button>}
                    <Button kind="ghost" size="sm" onClick={() => setProblem((p) => !p)}>Problem</Button>
                </div>
            </div>
            {problem && (
                <div className="ow-report">
                    <textarea className="ds-input" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
                        placeholder="What went wrong? A moderator will help both of you." aria-label="What went wrong" />
                    <Button kind="danger" size="sm" disabled={busy || text.trim().length < 5} onClick={() => go({ problem: text })}>Send to a moderator</Button>
                </div>
            )}
            <Msg tone={msg?.tone}>{msg?.text}</Msg>
        </Card>
    );
}

function ReviewSheet({ w, onClose, onDone }) {
    const [again, setAgain] = useState(null);
    const [tags, setTags] = useState([]);
    const [note, setNote] = useState('');
    const [safety, setSafety] = useState('');
    const { busy, msg, run } = useRun();
    const toggle = (t) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length < 3 ? [...cur, t] : cur));
    const send = async () => {
        if (await run(() => reviewWork(w.id, { wouldAgain: again, tags, note, safetyNote: safety }))) { onDone(); onClose(); }
    };
    return (
        <Sheet title={`Review ${w.other_name || 'them'}`} onClose={onClose} footer={(
            <div className="ow-sheet-foot"><Button kind="primary" disabled={busy || again === null} onClick={send}>Send review</Button></div>
        )}>
            <div className="ow-sheet">
            <p className="ds-muted" style={{ marginTop: 0 }}>For &ldquo;{w.title}&rdquo;. They see it once they review you too, or in 14 days.</p>
            <p className="ow-q">Would you work with {w.other_name || 'them'} again?</p>
            <Filters options={[{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }]} value={again === null ? null : again ? 'yes' : 'no'} onChange={(v) => setAgain(v === 'yes')} />
            <p className="ow-q">Strengths (up to 3)</p>
            <div className="ow-tags">
                {Object.entries(STRENGTHS).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={tags.includes(id)} onClick={() => toggle(id)}>{label}</button>
                ))}
            </div>
            <label className="ow-q" htmlFor="ow-note">A short note (optional)</label>
            <textarea id="ow-note" className="ds-input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What went well?" />
            <label className="ow-q" htmlFor="ow-safety">Anything a moderator should know? (private)</label>
            <textarea id="ow-safety" className="ds-input" rows={2} maxLength={2000} value={safety} onChange={(e) => setSafety(e.target.value)}
                placeholder="Only moderators see this. It never shows on a profile." />
            <Msg tone={msg?.tone}>{msg?.text}</Msg>
            </div>
        </Sheet>
    );
}

export default function MyWork({ user }) {
    const { viewProfile } = useAppContext();
    const [todo, setTodo] = useState(null);
    const [reviewing, setReviewing] = useState(null);
    const load = useCallback(async () => { try { setTodo(await myWorkTodo()); } catch { setTodo({ confirm: [], review: [] }); } }, []);
    useEffect(() => { void load(); }, [load]);
    if (!todo) return <p className="ds-muted">Loading…</p>;
    return (
        <>
            <Section title="Say it's done" tone="volunteer">
                {todo.confirm.length
                    ? <div className="ds-stack" style={{ display: 'grid', gap: 'var(--s2)' }}>{todo.confirm.map((w) => <ConfirmRow key={w.id} w={w} onDone={load} />)}</div>
                    : <Card quiet><Empty icon="✅" title="Nothing waiting">When a poster confirms your work, say Done here. It confirms itself after 7 days.</Empty></Card>}
            </Section>
            <Section title="Review who you worked with" tone="people">
                {todo.review.length ? (
                    <List>
                        {todo.review.map((w) => (
                            <Item key={w.id} onClick={() => setReviewing(w)}
                                lead={<Lead tone="people" icon={MessageSquareHeart} />}
                                title={w.title}
                                meta={`${w.other_role === 'poster' ? 'Posted by' : 'Done by'} ${w.other_name || 'a member'} · ${timeAgo(w.done_at)}`}
                                trailing={<Button kind="secondary" size="sm" onClick={(e) => { e.stopPropagation(); setReviewing(w); }}>Review</Button>} />
                        ))}
                    </List>
                ) : <Card quiet><Empty icon="🤝" title="All caught up">Reviews open for 30 days after the work.</Empty></Card>}
            </Section>
            <Button kind="secondary" onClick={() => viewProfile(user.id)}><CheckCircle2 size={16} aria-hidden="true" /> See your Work Record</Button>
            {reviewing && <ReviewSheet w={reviewing} onClose={() => setReviewing(null)} onDone={load} />}
        </>
    );
}
