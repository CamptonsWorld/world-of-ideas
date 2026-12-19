// The Founder home panels: ask Claude, Claude's suggestions waiting for a yes,
// private notes, the docs library and the pitch. Everything that acts goes
// through a person's click; Claude only suggests.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ago, addNote, askClaude, decideSuggestion, deleteLibraryItem, deleteNote, dollars, fetchLibrary, fetchNotes,
    fetchPitch, fetchQuestions, fetchSuggestions, saveLibraryItem, savePitch, updateNote,
    DOC_STATUS, LIBRARY_SECTIONS, NOTE_TAGS, SAFETY_CATEGORIES,
} from './homeApi';
import { useFeatures } from '../features';

// ---------------------------------------------------------------------------
// A small, safe text renderer for Claude's answers: paragraphs, "- " lists,
// "## " headings, **bold** and links to this site or https pages. No HTML.
// ---------------------------------------------------------------------------
const safeHref = (url) => (/^https:\/\//i.test(url) || /^\/(?!\/)/.test(url) ? url : null);
const inline = (text, keyBase) => {
    const out = [];
    const re = /(\*\*([^*]+)\*\*)|(\[([^\]]+)\]\(([^)\s]+)\))/g;
    let last = 0; let m; let i = 0;
    while ((m = re.exec(text))) {
        if (m.index > last) out.push(text.slice(last, m.index));
        if (m[1]) out.push(<strong key={`${keyBase}-b${i}`}>{m[2]}</strong>);
        else {
            const href = safeHref(m[5]);
            out.push(href
                ? <a key={`${keyBase}-a${i}`} href={href} target={href.startsWith('/') ? undefined : '_blank'} rel="noopener noreferrer">{m[4]}</a>
                : m[4]);
        }
        last = m.index + m[0].length; i += 1;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
};
export const Markdownish = ({ text }) => {
    const blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    return (
        <div className="fh-md">
            {blocks.map((b, bi) => {
                const lines = b.split('\n');
                if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
                    const ordered = /^\s*\d/.test(lines[0]);
                    const items = lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''), `${bi}-${li}`)}</li>);
                    return ordered ? <ol key={bi}>{items}</ol> : <ul key={bi}>{items}</ul>;
                }
                if (/^#{1,4}\s/.test(lines[0])) {
                    return (
                        <React.Fragment key={bi}>
                            <p className="fh-md-h">{inline(lines[0].replace(/^#{1,4}\s+/, ''), `${bi}-h`)}</p>
                            {lines.length > 1 && <p>{inline(lines.slice(1).join(' '), `${bi}-p`)}</p>}
                        </React.Fragment>
                    );
                }
                return <p key={bi}>{lines.map((l, li) => <React.Fragment key={li}>{li > 0 && <br />}{inline(l, `${bi}-${li}`)}</React.Fragment>)}</p>;
            })}
        </div>
    );
};

const Err = ({ text }) => (text ? <div role="alert" className="fi-error fh-err">{text}</div> : null);

// ---------------------------------------------------------------------------
// Ask Claude
// ---------------------------------------------------------------------------
const STARTERS = [
    'What needs me today?',
    'Which new ideas look strongest this week?',
    'How close are we to the next milestone?',
    'Anything unusual in reports or sign-ups?',
];

export const AskBox = ({ compact = false, onAsked, onMore }) => {
    const [q, setQ] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [thread, setThread] = useState([]); // [{q, a, lookups, cost_cents}]

    const ask = async (question = q) => {
        const text = question.trim();
        if (!text || busy) return;
        setBusy(true); setError('');
        const res = await askClaude(text, thread.slice(-3).map(({ q: hq, a }) => ({ q: hq, a })));
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        setThread((t) => [...t, { q: text, a: res.data.answer || '', lookups: res.data.lookups || [], cost: res.data.cost_cents }]);
        setQ('');
        onAsked?.();
    };
    const last = thread[thread.length - 1];
    const shown = compact ? (last ? [last] : []) : thread;

    return (
        <div className={`fh-ask${compact ? ' is-compact' : ''}`}>
            {shown.map((t, i) => (
                <div key={i} className="fh-qa">
                    <div className="fh-q">{t.q}</div>
                    <div className={`fh-a${compact ? ' is-clipped' : ''}`}><Markdownish text={t.a} /></div>
                    <div className="fh-muted fh-small">
                        {t.lookups.length ? `Looked at: ${t.lookups.join(', ')}` : 'Answered from what it already knew'}
                        {t.cost != null ? ` · ${dollars(t.cost)}` : ''}
                    </div>
                    {compact && onMore && <button type="button" className="fi-link" onClick={onMore}>Ask a follow-up</button>}
                </div>
            ))}
            {!compact && thread.length === 0 && (
                <div className="fh-starters">
                    {STARTERS.map((s) => <button key={s} type="button" className="fi-chip" onClick={() => ask(s)} disabled={busy}>{s}</button>)}
                </div>
            )}
            <form className="fh-ask-form" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
                <label className="fh-sr" htmlFor={compact ? 'fh-ask-mini' : 'fh-ask-full'}>Ask Claude about the site</label>
                <textarea id={compact ? 'fh-ask-mini' : 'fh-ask-full'} className="fh-input" rows={compact ? 2 : 3} maxLength={2000}
                    value={q} onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void ask(); } }}
                    placeholder={thread.length ? 'Ask a follow-up' : 'Ask anything about members, ideas, reports, the feed or the fund'} />
                <div className="fh-ask-row">
                    <span className="fh-muted fh-small">{busy ? 'Claude is looking things up…' : 'Claude reads the site with your access. It cannot change anything.'}</span>
                    <button type="submit" className="fi-btn" disabled={busy || !q.trim()}>{busy ? 'Thinking…' : 'Ask'}</button>
                </div>
            </form>
            <Err text={error} />
        </div>
    );
};

export const AskPanel = ({ onAsked }) => {
    const [past, setPast] = useState([]);
    const [open, setOpen] = useState(null);
    const load = useCallback(async () => {
        const res = await fetchQuestions();
        if (res.success) setPast(res.data);
    }, []);
    useEffect(() => { void load(); }, [load]);
    return (
        <div className="fh-panel">
            <div className="fh-card">
                <h3 className="fh-h3">Ask Claude</h3>
                <p className="fh-muted fh-small fh-lead">Plain questions work best. Claude looks up members, ideas, reports, the feed, launch numbers, the fund and your notes, then answers in a few lines.</p>
                <AskBox onAsked={() => { void load(); onAsked?.(); }} />
            </div>
            {past.length > 0 && (
                <div className="fh-card">
                    <h3 className="fh-h3">Earlier questions</h3>
                    <ul className="fh-list">
                        {past.map((p) => (
                            <li key={p.id} className="fh-item">
                                <button type="button" className="fh-item-head" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
                                    <span className="fh-item-title">{p.question}</span>
                                    <span className="fh-muted fh-small">{ago(p.created_at)} · {dollars(p.cost_cents)}</span>
                                </button>
                                {open === p.id && <div className="fh-a"><Markdownish text={p.answer} /></div>}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Waiting for your yes: Claude's suggestions
// ---------------------------------------------------------------------------
const ACTIONS = {
    remove: 'Remove it',
    hold: 'Hold it for review',
    release: 'Put it back up',
    escalate: 'Check it in the Safety Queue',
    keep: 'Leave it up',
};
const KIND_LABEL = { post_review: 'Post review', feed_weight: 'Feed weight', fund_check: 'Fund check' };
const Confidence = ({ value }) => (value == null ? null : (
    <span className={`fh-conf${value >= 0.8 ? ' is-high' : value < 0.5 ? ' is-low' : ''}`}>{Math.round(Number(value) * 100)}% sure</span>
));

const SuggestionCard = ({ s, onDone, onOpenTab }) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [changing, setChanging] = useState(false);
    const [note, setNote] = useState('');
    const [action, setAction] = useState(s.payload?.action || 'keep');
    const [value, setValue] = useState(s.payload?.value ?? '');
    const p = s.payload || {};

    const decide = async (approve, override = null) => {
        setBusy(true); setError('');
        const res = await decideSuggestion(s.id, approve, note.trim() || null, override);
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        onDone();
    };
    const approveLabel = s.kind === 'post_review' ? (ACTIONS[p.action] || 'Approve')
        : s.kind === 'feed_weight' ? `Set it to ${p.value}` : 'Mark as read';

    return (
        <li className={`fh-sugg fh-sugg-${s.kind}${p.action === 'escalate' ? ' is-urgent' : ''}`}>
            <div className="fh-sugg-meta">
                <span className="fh-sugg-kind">{KIND_LABEL[s.kind]}</span>
                {p.category && <span className="fi-tag fi-tag-red">{SAFETY_CATEGORIES[p.category] || p.category}</span>}
                <Confidence value={s.confidence} />
                <span className="fh-muted fh-small fh-push">{ago(s.created_at)}</span>
            </div>
            <div className="fh-sugg-title">{s.title}</div>
            {s.kind === 'post_review' && (p.excerpt || p.author) && (
                <blockquote className="fh-quote">
                    {p.excerpt}
                    {p.author && <span className="fh-muted fh-small"> · by {p.author}</span>}
                </blockquote>
            )}
            {s.kind === 'feed_weight' && (
                <div className="fh-weight">
                    <code>{p.key}</code> {p.current ?? '?'} <span aria-hidden="true">→</span> <strong>{p.value}</strong>
                </div>
            )}
            {s.body && <p className="fh-sugg-body">{s.body}</p>}
            {s.kind === 'fund_check' && (
                <>
                    {p.grant_title && <div className="fh-small"><strong>{p.grant_title}</strong>{p.amount_cents ? ` · ${dollars(p.amount_cents)}` : ''}</div>}
                    {Array.isArray(p.checks) && (
                        <ul className="fh-checks">
                            {p.checks.map((c, i) => <li key={i} className={c.ok ? 'is-ok' : 'is-bad'}><span aria-hidden="true">{c.ok ? '✓' : '!'}</span> <strong>{c.rule}</strong>{c.note ? `: ${c.note}` : ''}</li>)}
                        </ul>
                    )}
                    {Array.isArray(p.questions) && p.questions.length > 0 && (
                        <div className="fh-small"><strong>Questions to ask:</strong><ul className="fh-qlist">{p.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></div>
                    )}
                    <p className="fh-muted fh-small">Claude never approves or moves money. Grants still need the council&apos;s approvals in the Idea Fund.</p>
                </>
            )}
            <div className="fh-sugg-links">
                {p.idea_id && <a className="fi-link" href={`/?idea=${encodeURIComponent(p.idea_id)}`} target="_blank" rel="noopener noreferrer">Open the post</a>}
                {p.action === 'escalate' && onOpenTab && <button type="button" className="fi-link" onClick={() => onOpenTab('reports')}>Open the Safety Queue</button>}
            </div>

            {changing && (
                <div className="fh-change">
                    {s.kind === 'post_review' && (
                        <label className="fh-field">Do this instead
                            <select className="fh-input" value={action} onChange={(e) => setAction(e.target.value)}>
                                {Object.entries(ACTIONS).filter(([k]) => k !== 'release' || p.action === 'release').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                            </select>
                        </label>
                    )}
                    {s.kind === 'feed_weight' && (
                        <label className="fh-field">New value
                            <input className="fh-input" type="number" step="0.1" value={value} onChange={(e) => setValue(e.target.value)} />
                        </label>
                    )}
                    <label className="fh-field">Note (optional)
                        <input className="fh-input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why you decided this" />
                    </label>
                    <div className="fh-row">
                        <button type="button" className="fi-btn" disabled={busy}
                            onClick={() => decide(true, s.kind === 'post_review' ? { action } : s.kind === 'feed_weight' ? { value: Number(value) } : null)}>
                            Do this
                        </button>
                        <button type="button" className="fi-btn fi-btn-ghost" onClick={() => setChanging(false)}>Cancel</button>
                    </div>
                </div>
            )}
            {!changing && (
                <div className="fh-row fh-sugg-actions">
                    <button type="button" className="fi-btn" disabled={busy} onClick={() => decide(true)}>{approveLabel}</button>
                    {s.kind !== 'fund_check' && <button type="button" className="fi-btn fi-btn-ghost" disabled={busy} onClick={() => setChanging(true)}>Change</button>}
                    <button type="button" className="fi-btn fi-btn-ghost" disabled={busy} onClick={() => decide(false)}>{s.kind === 'fund_check' ? 'Dismiss' : 'No, leave it'}</button>
                </div>
            )}
            <Err text={error} />
        </li>
    );
};

export const SuggestionsPanel = ({ onChanged, onOpenTab, rankingPending = 0 }) => {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [kind, setKind] = useState('all');
    // Grant checks are money work: they wait for the Idea Fund wave.
    const fundOpen = useFeatures().stateOf('idea_fund') === 'on';
    const load = useCallback(async () => {
        const res = await fetchSuggestions();
        if (res.success) { setRows(res.data); setError(''); } else { setRows([]); setError(res.reason); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const counts = useMemo(() => (rows || []).reduce((a, r) => ({ ...a, [r.kind]: (a[r.kind] || 0) + 1 }), {}), [rows]);
    // Child-safety checks first, then the rest by kind, newest first.
    const shown = (rows || []).filter((r) => kind === 'all' || r.kind === kind)
        .sort((a, b) => Number(b.payload?.action === 'escalate') - Number(a.payload?.action === 'escalate'));

    return (
        <div className="fh-panel">
            <div className="fh-panel-head">
                <div>
                    <h3 className="fh-h3">Waiting for your yes</h3>
                    <p className="fh-muted fh-small fh-lead">Claude reads new posts every 15 minutes and the feed every Monday{fundOpen ? ', and new grant requests each morning' : ''}. Nothing here happens until you press a button.</p>
                </div>
                <div className="fi-lanes" role="group" aria-label="Show">
                    {[['all', 'All'], ['post_review', 'Posts'], ['feed_weight', 'Feed'], ...(fundOpen || counts.fund_check ? [['fund_check', 'Fund']] : [])].map(([k, l]) => (
                        <button key={k} type="button" className={`fi-chip${kind === k ? ' is-active' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
                            {l}{k !== 'all' && counts[k] ? <span className="fi-chip-count">{counts[k]}</span> : null}
                        </button>
                    ))}
                </div>
            </div>
            {Number(rankingPending) > 0 && onOpenTab && (
                <button type="button" className="fh-nudge" onClick={() => onOpenTab('ranking')}>
                    <strong>{rankingPending} feed change{Number(rankingPending) === 1 ? '' : 's'}</strong> (pin, boost, hide or tag) wait in Feed ranking. Open it
                </button>
            )}
            <Err text={error} />
            {rows === null ? <div className="fh-muted">Loading…</div> : shown.length === 0 ? (
                <div className="fi-empty"><div className="fi-empty-mark">✓</div><strong>Nothing waiting.</strong><div>Claude&apos;s suggestions show here when there are some.</div></div>
            ) : (
                <ul className="fh-sugg-list">
                    {shown.map((s) => <SuggestionCard key={s.id} s={s} onOpenTab={onOpenTab} onDone={() => { void load(); onChanged?.(); }} />)}
                </ul>
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------
// My ideas: private notes
// ---------------------------------------------------------------------------
const TagPicker = ({ value, onChange }) => (
    <div className="fh-tags" role="group" aria-label="Tags">
        {NOTE_TAGS.map((t) => {
            const on = value.includes(t);
            return (
                <button key={t} type="button" className={`fh-tag${on ? ' is-on' : ''}`} aria-pressed={on}
                    onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}>{t}</button>
            );
        })}
    </div>
);

export const QuickNote = ({ onSaved }) => {
    const [body, setBody] = useState('');
    const [tags, setTags] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);
    const save = async () => {
        if (!body.trim()) return;
        setBusy(true); setError('');
        const res = await addNote(body.trim(), tags);
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        setBody(''); setTags([]); setSaved(true);
        setTimeout(() => setSaved(false), 2500);
        onSaved?.(res.data);
    };
    return (
        <form className="fh-quicknote" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <label className="fh-sr" htmlFor="fh-note">A note to yourself</label>
            <textarea id="fh-note" className="fh-input" rows={2} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)}
                placeholder="A brand idea, a legal question, someone to call…" />
            <TagPicker value={tags} onChange={setTags} />
            <div className="fh-row">
                <button type="submit" className="fi-btn" disabled={busy || !body.trim()}>Save note</button>
                {saved && <span className="fh-muted fh-small" role="status">Saved. Only you can see it.</span>}
            </div>
            <Err text={error} />
        </form>
    );
};

const NoteRow = ({ n, onChanged }) => {
    const [editing, setEditing] = useState(false);
    const [body, setBody] = useState(n.body);
    const [tags, setTags] = useState(n.tags || []);
    const [error, setError] = useState('');
    const patch = async (p) => { const res = await updateNote(n.id, p); if (!res.success) setError(res.reason); else onChanged(); };
    return (
        <li className={`fh-note${n.done ? ' is-done' : ''}${n.pinned ? ' is-pinned' : ''}`}>
            {editing ? (
                <div className="fh-change">
                    <textarea className="fh-input" rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Note" />
                    <TagPicker value={tags} onChange={setTags} />
                    <div className="fh-row">
                        <button type="button" className="fi-btn" disabled={!body.trim()} onClick={async () => { await patch({ body: body.trim(), tags }); setEditing(false); }}>Save</button>
                        <button type="button" className="fi-btn fi-btn-ghost" onClick={() => { setEditing(false); setBody(n.body); setTags(n.tags || []); }}>Cancel</button>
                    </div>
                </div>
            ) : (
                <>
                    <div className="fh-note-body">{n.body}</div>
                    <div className="fh-note-foot">
                        {(n.tags || []).map((t) => <span key={t} className="fh-tag is-static">{t}</span>)}
                        <span className="fh-muted fh-small">{ago(n.created_at)}</span>
                        <span className="fh-push" />
                        <button type="button" className="fi-link" onClick={() => patch({ pinned: !n.pinned })}>{n.pinned ? 'Unpin' : 'Pin'}</button>
                        <button type="button" className="fi-link" onClick={() => patch({ done: !n.done })}>{n.done ? 'Reopen' : 'Done'}</button>
                        <button type="button" className="fi-link" onClick={() => setEditing(true)}>Edit</button>
                        <button type="button" className="fi-link fh-danger" onClick={async () => {
                            if (!window.confirm('Delete this note?')) return;
                            const res = await deleteNote(n.id); if (!res.success) setError(res.reason); else onChanged();
                        }}>Delete</button>
                    </div>
                </>
            )}
            <Err text={error} />
        </li>
    );
};

export const NotesPanel = ({ onChanged }) => {
    const [notes, setNotes] = useState(null);
    const [tag, setTag] = useState('all');
    const [q, setQ] = useState('');
    const [showDone, setShowDone] = useState(false);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const res = await fetchNotes();
        if (res.success) { setNotes(res.data); setError(''); } else { setNotes([]); setError(res.reason); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const changed = () => { void load(); onChanged?.(); };
    const needle = q.trim().toLowerCase();
    const list = (notes || []).filter((n) => (showDone || !n.done) && (tag === 'all' || (n.tags || []).includes(tag))
        && (!needle || n.body.toLowerCase().includes(needle)));
    const doneCount = (notes || []).filter((n) => n.done).length;
    return (
        <div className="fh-panel">
            <div className="fh-card">
                <h3 className="fh-h3">My ideas</h3>
                <p className="fh-muted fh-small fh-lead">Private to you. Brand ideas, legal questions, people to call, things not to forget. Claude can search them when you ask it something.</p>
                <QuickNote onSaved={changed} />
            </div>
            <div className="fh-toolbar">
                <input className="fh-input fh-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your notes" aria-label="Search your notes" />
                <div className="fi-lanes" role="group" aria-label="Tag">
                    {['all', ...NOTE_TAGS].map((t) => (
                        <button key={t} type="button" className={`fi-chip${tag === t ? ' is-active' : ''}`} aria-pressed={tag === t} onClick={() => setTag(t)}>{t === 'all' ? 'All' : t}</button>
                    ))}
                </div>
                {doneCount > 0 && <label className="fh-small fh-check"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done ({doneCount})</label>}
            </div>
            <Err text={error} />
            {notes === null ? <div className="fh-muted">Loading…</div> : list.length === 0 ? (
                <div className="fi-empty"><strong>{notes.length ? 'No notes match.' : 'No notes yet.'}</strong><div>Jot something down above whenever it comes to you.</div></div>
            ) : <ul className="fh-notes">{list.map((n) => <NoteRow key={n.id} n={n} onChanged={changed} />)}</ul>}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Library: legal, safety, fund, brand, product and launch docs in one place
// ---------------------------------------------------------------------------
const EMPTY_DOC = { section: 'legal', title: '', status: 'draft', location: '', url: '', summary: '' };

const DocForm = ({ doc, onSaved, onCancel }) => {
    const [f, setF] = useState({ ...EMPTY_DOC, ...doc });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (p) => setF((x) => ({ ...x, ...p }));
    const save = async () => {
        if (f.url && !/^https:\/\//i.test(f.url)) { setError('Links must start with https://'); return; }
        setBusy(true); setError('');
        const res = await saveLibraryItem(f);
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        onSaved();
    };
    return (
        <form className="fh-change fh-docform" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <div className="fh-grid2">
                <label className="fh-field">Title<input className="fh-input" required maxLength={120} value={f.title} onChange={(e) => set({ title: e.target.value })} /></label>
                <label className="fh-field">Section
                    <select className="fh-input" value={f.section} onChange={(e) => set({ section: e.target.value })}>
                        {Object.entries(LIBRARY_SECTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                </label>
                <label className="fh-field">Status
                    <select className="fh-input" value={f.status} onChange={(e) => set({ status: e.target.value })}>
                        {Object.entries(DOC_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                </label>
                <label className="fh-field">Where it lives in the app or repo<input className="fh-input" maxLength={200} value={f.location || ''} onChange={(e) => set({ location: e.target.value })} placeholder="e.g. src/data/legal.js" /></label>
            </div>
            <label className="fh-field">Link (https)<input className="fh-input" type="url" maxLength={500} value={f.url || ''} onChange={(e) => set({ url: e.target.value })} placeholder="https://…" /></label>
            <label className="fh-field">What it covers and what is still open<textarea className="fh-input" rows={3} maxLength={2000} value={f.summary || ''} onChange={(e) => set({ summary: e.target.value })} /></label>
            <div className="fh-row">
                <button type="submit" className="fi-btn" disabled={busy || !f.title.trim()}>{doc?.id ? 'Save' : 'Add to library'}</button>
                <button type="button" className="fi-btn fi-btn-ghost" onClick={onCancel}>Cancel</button>
            </div>
            <Err text={error} />
        </form>
    );
};

export const LibraryPanel = () => {
    const [docs, setDocs] = useState(null);
    const [editing, setEditing] = useState(null); // doc or {} for new
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const res = await fetchLibrary();
        if (res.success) { setDocs(res.data); setError(''); } else { setDocs([]); setError(res.reason); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const bySection = useMemo(() => {
        const m = {};
        (docs || []).forEach((d) => { (m[d.section] = m[d.section] || []).push(d); });
        return m;
    }, [docs]);
    const needsLawyer = (docs || []).filter((d) => d.status === 'lawyer_review' || (d.section === 'legal' && d.status === 'draft')).length;
    return (
        <div className="fh-panel">
            <div className="fh-panel-head">
                <div>
                    <h3 className="fh-h3">Library</h3>
                    <p className="fh-muted fh-small fh-lead">Every legal, safety, fund, brand and launch document in one list, with where it lives and what is still open.
                        {needsLawyer ? ` ${needsLawyer} legal doc${needsLawyer === 1 ? '' : 's'} still need a lawyer's read.` : ''}</p>
                </div>
                {!editing && <button type="button" className="fi-btn" onClick={() => setEditing({})}>Add a document</button>}
            </div>
            {editing && !editing.id && <div className="fh-card"><DocForm doc={editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} /></div>}
            <Err text={error} />
            {docs === null ? <div className="fh-muted">Loading…</div> : Object.keys(LIBRARY_SECTIONS).filter((k) => bySection[k]).map((k) => (
                <section key={k} className="fh-card">
                    <h4 className="fh-h4">{LIBRARY_SECTIONS[k]}</h4>
                    <ul className="fh-list">
                        {bySection[k].map((d) => (
                            <li key={d.id} className="fh-doc">
                                {editing?.id === d.id ? (
                                    <DocForm doc={d} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
                                ) : (
                                    <>
                                        <div className="fh-doc-head">
                                            <span className="fh-item-title">{d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a> : d.title}</span>
                                            <span className={`fh-status fh-status-${d.status}`}>{DOC_STATUS[d.status] || d.status}</span>
                                        </div>
                                        {d.summary && <p className="fh-doc-sum">{d.summary}</p>}
                                        <div className="fh-note-foot">
                                            {d.location && <code className="fh-small">{d.location}</code>}
                                            <span className="fh-muted fh-small">updated {ago(d.updated_at)}</span>
                                            <span className="fh-push" />
                                            <button type="button" className="fi-link" onClick={() => setEditing(d)}>Edit</button>
                                            <button type="button" className="fi-link fh-danger" onClick={async () => {
                                                if (!window.confirm(`Remove "${d.title}" from the library? The document itself is not touched.`)) return;
                                                const res = await deleteLibraryItem(d.id); if (!res.success) setError(res.reason); else void load();
                                            }}>Remove</button>
                                        </div>
                                    </>
                                )}
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
};

// ---------------------------------------------------------------------------
// The pitch: one line, a paragraph, and the full story
// ---------------------------------------------------------------------------
const PITCH = [
    { key: 'one_line', label: 'In one line', hint: 'For a bio, a tweet, or "so what is it?"', max: 200 },
    { key: 'paragraph', label: 'In a paragraph', hint: 'For a post, an email intro or the About page', max: 900 },
    { key: 'full', label: 'The full story', hint: 'For partners, a grant or a lawyer', max: 6000 },
];

const PitchBlock = ({ def, row, onSaved }) => {
    const [editing, setEditing] = useState(false);
    const [body, setBody] = useState(row?.body || '');
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);
    useEffect(() => { setBody(row?.body || ''); }, [row?.body]);
    const words = (row?.body || '').trim().split(/\s+/).filter(Boolean).length;
    const save = async () => {
        const res = await savePitch(def.key, body.trim());
        if (!res.success) { setError(res.reason); return; }
        setEditing(false); setError(''); onSaved();
    };
    const copy = async () => {
        try { await navigator.clipboard.writeText(row?.body || ''); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* no clipboard */ }
    };
    return (
        <div className={`fh-pitch fh-pitch-${def.key}`}>
            <div className="fh-pitch-head">
                <div>
                    <div className="fh-eyebrow">{def.label}</div>
                    <div className="fh-muted fh-small">{def.hint} · {words} words</div>
                </div>
                {!editing && (
                    <div className="fh-row">
                        <button type="button" className="fi-link" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
                        <button type="button" className="fi-link" onClick={() => setEditing(true)}>Edit</button>
                    </div>
                )}
            </div>
            {editing ? (
                <div className="fh-change">
                    <textarea className="fh-input" rows={def.key === 'full' ? 12 : def.key === 'paragraph' ? 5 : 2} maxLength={def.max}
                        value={body} onChange={(e) => setBody(e.target.value)} aria-label={def.label} />
                    <div className="fh-row">
                        <button type="button" className="fi-btn" disabled={!body.trim()} onClick={save}>Save</button>
                        <button type="button" className="fi-btn fi-btn-ghost" onClick={() => { setEditing(false); setBody(row?.body || ''); }}>Cancel</button>
                        <span className="fh-muted fh-small">{body.length} / {def.max}</span>
                    </div>
                </div>
            ) : def.key === 'one_line' ? <p className="fh-pitch-line">{row?.body}</p> : <Markdownish text={row?.body} />}
            <Err text={error} />
        </div>
    );
};

export const PitchPanel = () => {
    const [rows, setRows] = useState(null);
    const [depth, setDepth] = useState(1);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const res = await fetchPitch();
        if (res.success) { setRows(Object.fromEntries(res.data.map((r) => [r.key, r]))); setError(''); } else { setRows({}); setError(res.reason); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    return (
        <div className="fh-panel">
            <div className="fh-card">
                <h3 className="fh-h3">The pitch</h3>
                <p className="fh-muted fh-small fh-lead">How we describe World of Ideas, short first. Open the longer versions only when you need them.</p>
                <Err text={error} />
                {rows === null ? <div className="fh-muted">Loading…</div> : (
                    <>
                        {PITCH.slice(0, depth).map((d) => <PitchBlock key={d.key} def={d} row={rows[d.key]} onSaved={load} />)}
                        <div className="fh-row">
                            {depth < PITCH.length && <button type="button" className="fi-btn fi-btn-ghost" onClick={() => setDepth(depth + 1)}>Show {PITCH[depth].label.toLowerCase()}</button>}
                            {depth > 1 && <button type="button" className="fi-link" onClick={() => setDepth(1)}>Show less</button>}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};
