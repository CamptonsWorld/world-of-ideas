// Wiki and docs: blueprints, how-tos, reference pages and policy briefs that
// anyone can write. Edits from newer members wait for a reviewer (staff, or
// members with Trust 300+); reviewers' own edits go live straight away.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, ArrowLeft, Pencil, History, Lock, Archive, Plus, Sparkles, CheckCircle2, XCircle, ClipboardCheck, MessagesSquare, Lightbulb } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Filters, SearchField, Tabs, timeAgo, go } from '../redesign/ui';
import { useToast, useAction, Field, nameOf } from '../redesign/club/shared';
import useOpenIdea from '../redesign/useOpenIdea';
import Markdown, { headingsOf } from './Markdown';
import * as api from './commonsApi';
import ReportButton from '../moderation/ReportButton';
import '../redesign/club/team.css';
import './commons.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';

const setUrlPage = (slug) => {
    try {
        const u = new URL(window.location.href);
        if (slug) { u.searchParams.set('page', 'wiki'); u.searchParams.set('wiki', slug); } else { u.searchParams.delete('wiki'); u.searchParams.delete('page'); }
        window.history.replaceState(window.history.state, '', u);
    } catch { /* */ }
};

const KindChip = ({ kind }) => {
    const k = api.wikiKind(kind);
    return <Chip hue="wiki">{k.emoji} {k.label}</Chip>;
};

// Write or edit a page. Markdown with a live preview.
const Editor = ({ page, draft, onCancel, onSaved, run, busy, reviewer }) => {
    const [title, setTitle] = useState(page?.title || draft?.title || '');
    const [kind, setKind] = useState(page?.kind || draft?.kind || 'article');
    const [category, setCategory] = useState(page?.category || 'community');
    const [summary, setSummary] = useState(page?.summary || '');
    const [body, setBody] = useState(page?.body || draft?.body || '');
    const [note, setNote] = useState('');
    const [tab, setTab] = useState('write');
    const ai = !!draft || !!page?.ai_assisted;
    const save = async () => {
        const r = await run(() => api.submitWiki({
            pageId: page?.id || null, title: title.trim(), body, summary: summary.trim(), kind, category,
            note: note.trim() || (page ? '' : 'New page'), ai: !!draft, ideaId: page?.idea_id || draft?.ideaId || null,
        }), null);
        if (r) onSaved(r);
    };
    return (
        <div className="cm-doc" style={{ maxWidth: 900 }}>
            <button type="button" className="ts-back" onClick={onCancel}><ArrowLeft size={16} /> {page ? page.title : 'Wiki'}</button>
            <h1 className="ds-h2" style={{ margin: '0 0 var(--s3)' }}>{page ? 'Edit page' : 'New wiki page'}</h1>
            {draft && <div className="cm-note" data-tone="ai" style={{ marginBottom: 'var(--s4)' }}><Sparkles size={16} /><span>Drafted {api.draftSource(draft)}. Check every fact and link, cut what you don&rsquo;t need, and make it yours. The page will be marked as written with a helper.</span></div>}
            {!reviewer && <div className="cm-note" data-tone="wiki" style={{ marginBottom: 'var(--s4)' }}><ClipboardCheck size={16} /><span>A reviewer checks new pages and edits before they go live. That usually takes a day.</span></div>}
            <Card>
                <div className="ds-stack" style={{ '--gap': 'var(--s3)' }}>
                    <Field label="Title"><input className="ts-input" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Rainwater first-flush diverter" /></Field>
                    <div className="ds-row ds-wrap" style={{ '--gap': 'var(--s3)', alignItems: 'flex-start' }}>
                        <div style={{ flex: '1 1 200px' }}><Field label="Type">
                            <select className="ts-select" value={kind} onChange={(e) => setKind(e.target.value)}>
                                {api.WIKI_KINDS.map((k) => <option key={k.id} value={k.id}>{k.emoji} {k.label}</option>)}
                            </select>
                        </Field></div>
                        <div style={{ flex: '1 1 200px' }}><Field label="Topic">
                            <select className="ts-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                                {api.WIKI_CATEGORIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
                            </select>
                        </Field></div>
                    </div>
                    <Field label="One-line summary" hint="Shown in lists and search."><input className="ts-input" value={summary} maxLength={500} onChange={(e) => setSummary(e.target.value)} /></Field>
                    <div>
                        <div className="cm-editor-tabs">
                            <Filters value={tab} onChange={setTab} options={[{ id: 'write', label: 'Write' }, { id: 'preview', label: 'Preview' }]} />
                        </div>
                        {tab === 'write' ? (
                            <textarea className="ts-textarea cm-editor-body" value={body} maxLength={100000} onChange={(e) => setBody(e.target.value)} aria-label="Page text"
                                placeholder={'## What it is\nA short plain-language explanation.\n\n## Parts or steps\n1. First step\n2. Second step\n\n## Sources\n- https://…'} />
                        ) : <div className="cm-preview"><Markdown text={body || '_Nothing to preview yet._'} /></div>}
                        <p className="ds-muted ds-small" style={{ margin: '6px 0 0' }}>Markdown: <code>## Heading</code>, <code>**bold**</code>, <code>- list</code>, <code>| tables |</code> and https links.</p>
                    </div>
                    {page && <Field label="What did you change?"><input className="ts-input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Fixed the parts list, added a safety note" /></Field>}
                    {ai && !draft && <p className="ds-muted ds-small" style={{ margin: 0 }}>This page was first drafted with a helper.</p>}
                </div>
                <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'flex-end', marginTop: 'var(--s4)' }}>
                    <Button onClick={onCancel}>Cancel</Button>
                    <Button kind="primary" disabled={busy || title.trim().length < 3 || body.trim().length < 20} onClick={save}>
                        {reviewer ? 'Publish' : 'Send for review'}
                    </Button>
                </div>
            </Card>
        </div>
    );
};

const HistoryList = ({ pageId }) => {
    const [rows, setRows] = useState(null);
    useEffect(() => { api.getWikiHistory(pageId).then(setRows).catch(() => setRows([])); }, [pageId]);
    if (!rows) return <span className="ds-muted">Loading…</span>;
    if (!rows.length) return <span className="ds-muted">No history to show yet.</span>;
    return (
        <div className="ds-stack" style={{ '--gap': '8px' }}>
            {rows.map((r) => (
                <div key={r.id} className="cm-meta" style={{ fontSize: 'var(--t-sm)' }}>
                    {r.status === 'approved' ? <Chip tone="go">Live</Chip> : r.status === 'rejected' ? <Chip tone="stop">Not accepted</Chip> : <Chip tone="gold">Waiting</Chip>}
                    <b style={{ color: 'var(--ink)' }}>{nameOf(r.author)}</b>
                    <span>{r.note || 'Edit'}</span>
                    {r.ai_assisted && <Chip hue="ai"><Sparkles size={12} /> Helper</Chip>}
                    <span>· {timeAgo(r.created_at)}</span>
                    {r.status === 'rejected' && r.review_note && <span>· “{r.review_note}”</span>}
                </div>
            ))}
        </div>
    );
};

const PageView = ({ slug, onBack, onEdit, ctx }) => {
    const { user, canModerate, run, toast, setCurrentPage, openIdea } = ctx;
    const [page, setPage] = useState(undefined);
    const [showHistory, setShowHistory] = useState(false);
    const load = useCallback(() => api.getWikiPage(slug).then(setPage).catch((e) => { toast(e.message, true); setPage(null); }), [slug, toast]);
    useEffect(() => { void load(); }, [load]);
    const toc = useMemo(() => headingsOf(page?.body || ''), [page?.body]);
    if (page === undefined) return <div className="ds-muted">Loading…</div>;
    if (!page) return <Empty icon="📚" title="That page isn’t here" action={<Button onClick={onBack}>Back to the wiki</Button>}>It may have been renamed, archived or still be waiting for review.</Empty>;
    const demo = api.isDemo(page);
    const discuss = () => {
        api.stashDraft({ target: 'forum', board: 'wiki-talk', title: `About the wiki page: ${page.title}`, body: `Page: ${window.location.origin}/?page=wiki&wiki=${page.slug}\n\n`, from: null });
        go(setCurrentPage, 'forum');
    };
    const mod = (action) => run(() => api.moderateWiki(page.id, action), 'Done.').then(load);
    return (
        <div>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> Wiki</button>
            <div className="cm-wiki-layout">
                <article>
                    <div className="cm-meta">
                        <KindChip kind={page.kind} />
                        <Chip>{page.category}</Chip>
                        {page.locked && <Chip><Lock size={12} /> Locked</Chip>}
                        {page.status === 'archived' && <Chip tone="stop">Archived</Chip>}
                        {page.status === 'pending' && <Chip tone="gold">Waiting for review</Chip>}
                        {page.ai_assisted && <Chip hue="ai"><Sparkles size={12} /> Drafted with a helper</Chip>}
                        {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                    </div>
                    <h1 className="ds-h1" style={{ margin: '10px 0 6px' }}>{page.title}</h1>
                    {page.summary && <p className="ds-sub" style={{ marginTop: 0 }}>{page.summary}</p>}
                    <div className="cm-meta" style={{ marginBottom: 'var(--s4)' }}>
                        <span>Started by {nameOf(page.creator)}</span>
                        <span>· last edit by {nameOf(page.editor || page.creator)} {timeAgo(page.updated_at)}</span>
                        <span>· {page.revisions} {page.revisions === 1 ? 'version' : 'versions'}</span>
                    </div>
                    <Card><Markdown text={page.body} /></Card>
                    {page.ai_assisted && <p className="ds-muted ds-small">Parts of this page were drafted with an AI helper and checked by people. If something is wrong, edit it or say so in Wiki and docs talk.</p>}
                    {showHistory && <Card style={{ marginTop: 'var(--s4)' }}><h2 className="ds-h3" style={{ marginTop: 0 }}>History</h2><HistoryList pageId={page.id} /></Card>}
                </article>
                <aside className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
                    {!demo && (
                        <Card>
                            <div className="ds-stack" style={{ '--gap': '8px' }}>
                                {user && (!page.locked || canModerate) && page.status !== 'archived' && <Button kind="primary" block onClick={() => onEdit(page)}><Pencil size={14} /> Edit this page</Button>}
                                {!user && <Button kind="primary" block onClick={() => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' }))}>Log in to edit</Button>}
                                <Button block onClick={() => setShowHistory((v) => !v)}><History size={14} /> {showHistory ? 'Hide history' : 'History'}</Button>
                                <Button block onClick={discuss}><MessagesSquare size={14} /> Discuss</Button>
                                {page.idea_id && <Button block onClick={() => openIdea(page.idea_id)}><Lightbulb size={14} /> Open the idea</Button>}
                                {/* Reports the version people see now, so Remove can put back the last good one. */}
                                <ReportButton targetType={page.current_revision_id ? 'wiki_revision' : 'wiki_page'} targetId={page.current_revision_id || page.id}
                                    authorId={page.current_revision_id ? page.last_editor : page.created_by} style={{ alignSelf: 'center', fontSize: 'var(--t-sm)' }} />
                                {canModerate && (
                                    <div className="ds-row" style={{ '--gap': '6px' }}>
                                        <Button size="sm" onClick={() => mod(page.locked ? 'unlock' : 'lock')}><Lock size={14} /> {page.locked ? 'Unlock' : 'Lock'}</Button>
                                        <Button size="sm" onClick={() => mod(page.status === 'archived' ? 'restore' : 'archive')}><Archive size={14} /> {page.status === 'archived' ? 'Restore' : 'Archive'}</Button>
                                    </div>
                                )}
                            </div>
                        </Card>
                    )}
                    {toc.length > 1 && (
                        <nav className="cm-toc" aria-label="On this page" data-tone="wiki">
                            <b className="ds-small" style={{ color: 'var(--ink-3)', padding: '0 8px 4px', textTransform: 'uppercase', letterSpacing: '.04em' }}>On this page</b>
                            {toc.map((h) => <a key={h.id} href={`#${h.id}`} className={h.level > 2 ? 'is-sub' : undefined}
                                onClick={(e) => { e.preventDefault(); document.getElementById(h.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{h.text}</a>)}
                        </nav>
                    )}
                </aside>
            </div>
        </div>
    );
};

// Pending edits for reviewers.
const ReviewQueue = ({ onBack, ctx }) => {
    const { user, run } = ctx;
    const [rows, setRows] = useState(null);
    const [open, setOpen] = useState(null);
    const [notes, setNotes] = useState({});
    const load = useCallback(() => api.wikiReviewQueue().then(setRows).catch(() => setRows([])), []);
    useEffect(() => { void load(); }, [load]);
    const decide = async (r, approve) => {
        if (await run(() => api.reviewWiki(r.id, approve, notes[r.id] || null), approve ? 'Approved. It’s live.' : 'Sent back with your note.')) void load();
    };
    return (
        <div>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> Wiki</button>
            <h1 className="ds-h2" style={{ margin: '0 0 var(--s2)' }}>Review queue</h1>
            <p className="ds-muted" style={{ marginTop: 0 }}>Approve edits that are accurate, kind and on topic. If you send one back, say why so the writer can fix it. You can&rsquo;t review your own edits.</p>
            {!rows ? <div className="ds-muted">Loading…</div> : rows.length === 0 ? <Empty icon="✅" title="All caught up">No edits are waiting.</Empty> : (
                <div className="ds-stack" style={{ '--gap': '10px' }}>
                    {rows.map((r) => (
                        <Card key={r.id}>
                            <div className="cm-meta">
                                {!r.page?.current_revision_id ? <Chip tone="gold">New page</Chip> : <Chip>Edit</Chip>}
                                {r.ai_assisted && <Chip hue="ai"><Sparkles size={12} /> Helper draft</Chip>}
                                <span>by {nameOf(r.author)} · {timeAgo(r.created_at)}</span>
                            </div>
                            <h3 className="cm-title">{r.title}</h3>
                            {r.note && <p className="ds-small" style={{ margin: '0 0 6px', color: 'var(--ink-2)' }}>“{r.note}”</p>}
                            <Button size="sm" kind="ghost" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Hide text' : 'Read it'}</Button>
                            {open === r.id && <div className="cm-preview" style={{ marginTop: 8, minHeight: 0 }}><Markdown text={r.body} /></div>}
                            <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginTop: 'var(--s3)' }}>
                                <input className="ts-input" style={{ flex: '1 1 240px' }} placeholder="Note for the writer (needed to send back)" value={notes[r.id] || ''}
                                    onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} />
                                <Button onClick={() => decide(r, false)} disabled={r.author?.id === user?.id}><XCircle size={14} /> Send back</Button>
                                <Button kind="primary" onClick={() => decide(r, true)}><CheckCircle2 size={14} /> Approve</Button>
                            </div>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
};

const WikiScreen = () => {
    const { user, canModerate, setCurrentPage } = useAppContext();
    const openIdea = useOpenIdea();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [kind, setKind] = useState('all');
    const [search, setSearch] = useState('');
    const [pages, setPages] = useState(null);
    const [view, setView] = useState({ name: 'list' });
    const [reviewer, setReviewer] = useState(false);
    const [queue, setQueue] = useState(0);

    const load = useCallback(async () => {
        setPages(await api.listWikiPages({ kind, search }).catch((e) => { toast(e.message, true); return []; }));
    }, [kind, search, toast]);
    useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t); }, [load, search]);

    useEffect(() => {
        let live = true;
        api.amWikiReviewer(user?.id).then(async (r) => {
            if (!live) return;
            setReviewer(!!r);
            if (r) setQueue((await api.wikiReviewQueue().catch(() => [])).length);
        });
        return () => { live = false; };
    }, [user?.id, view.name]);

    // Deep links (?wiki=slug) and drafts handed over from the idea helpers.
    useEffect(() => {
        const d = api.takeDraft('wiki');
        if (d) { setView({ name: 'edit', page: null, draft: api.isAiDraft(d) ? d : null }); return; }
        const slug = api.takeLinkParam('wiki');
        if (slug) setView({ name: 'page', slug });
    }, []);
    useEffect(() => () => setUrlPage(null), []);

    const show = (v) => { setView(v); setUrlPage(v.name === 'page' ? v.slug : null); window.scrollTo(0, 0); };
    const write = () => {
        if (!user) { window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' })); return; }
        show({ name: 'edit', page: null });
    };
    const saved = (r) => {
        if (r.status === 'live') { toast('Published.'); show({ name: 'page', slug: r.slug }); } else {
            toast('Sent for review. We’ll let you know when it’s live.');
            show({ name: 'list' });
        }
        void load();
    };
    const ctx = { user, canModerate, run, busy, toast, setCurrentPage, openIdea };
    const counts = useMemo(() => {
        const m = { all: (pages || []).length };
        (pages || []).forEach((p) => { m[p.kind] = (m[p.kind] || 0) + 1; });
        return m;
    }, [pages]);

    let body;
    if (view.name === 'page') body = <PageView slug={view.slug} ctx={ctx} onBack={() => show({ name: 'list' })} onEdit={(page) => show({ name: 'edit', page })} />;
    else if (view.name === 'edit') body = <Editor page={view.page} draft={view.draft} run={run} busy={busy} reviewer={reviewer} onSaved={saved} onCancel={() => (view.page ? show({ name: 'page', slug: view.page.slug }) : show({ name: 'list' }))} />;
    else if (view.name === 'review') body = <ReviewQueue ctx={ctx} onBack={() => show({ name: 'list' })} />;
    else {
        body = (
            <>
                <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginBottom: 'var(--s4)', justifyContent: 'space-between' }}>
                    <Tabs value={kind} onChange={setKind} tabs={[{ id: 'all', label: 'All' }, ...api.WIKI_KINDS.map((k) => ({ id: k.id, label: `${k.emoji} ${k.label}`, count: kind === 'all' ? counts[k.id] || null : null }))]} />
                    <div style={{ minWidth: 220, flex: '0 1 320px' }}><SearchField value={search} onChange={setSearch} placeholder="Search the wiki" /></div>
                </div>
                {!pages ? <div className="ds-muted">Loading…</div> : pages.length === 0 ? (
                    <Empty icon="📚" title={search ? 'No pages match' : 'No pages here yet'} action={<Button kind="primary" onClick={write}>Write the first one</Button>}>
                        Blueprints, how-tos and reference pages help everyone build faster.
                    </Empty>
                ) : (
                    <div className="cm-helpers" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
                        {pages.map((p) => (
                            <Card key={p.id} className="cm-card-btn" data-tone="wiki" role="button" tabIndex={0}
                                onClick={() => show({ name: 'page', slug: p.slug })} onKeyDown={(e) => { if (e.key === 'Enter') show({ name: 'page', slug: p.slug }); }}>
                                <div className="cm-meta">
                                    <KindChip kind={p.kind} />
                                    {p.ai_assisted && <Chip hue="ai"><Sparkles size={12} /></Chip>}
                                    {SHOW_EXAMPLE_LABELS && api.isDemo(p) && <span className="cm-example">Example</span>}
                                </div>
                                <h3 className="cm-title">{p.title}</h3>
                                <p className="cm-clamp ds-small" style={{ margin: '0 0 8px', color: 'var(--ink-2)' }}>{p.summary}</p>
                                <div className="cm-meta">{nameOf(p.editor || p.creator)} · {timeAgo(p.updated_at)} · {p.revisions} {p.revisions === 1 ? 'version' : 'versions'}</div>
                            </Card>
                        ))}
                    </div>
                )}
                <Card quiet style={{ marginTop: 'var(--s5)' }}>
                    <div className="cm-note" data-tone="wiki" style={{ background: 'none', padding: 0 }}>
                        <BookOpen size={16} />
                        <span>Anyone can write or improve a page. Ask the <b>Blueprint</b>, <b>Docs</b> or <b>Wiki</b> helper for a first draft, then check it and make it yours. Reviewers keep pages accurate and kind.</span>
                    </div>
                </Card>
            </>
        );
    }

    return (
        <Page>
            <PageHeader icon={BookOpen} eyebrow="Commons" title="Wiki and docs"
                subtitle="Blueprints for inventions, how-to guides, reference pages and policy briefs. Written by the community, checked by reviewers."
                actions={view.name === 'list' && <>
                    {reviewer && <Button onClick={() => show({ name: 'review' })}><ClipboardCheck size={16} /> Review queue{queue ? ` (${queue})` : ''}</Button>}
                    <Button onClick={() => go(setCurrentPage, 'ai-helpers')}><Sparkles size={16} /> Draft with a helper</Button>
                    <Button kind="primary" onClick={write}><Plus size={16} /> Write a page</Button>
                </>} />
            {body}
            {toastNode}
        </Page>
    );
};

export default WikiScreen;
