// One search box for the whole site: ideas, people, clubs, the Library, open
// work (plan tasks, roles, missions, volunteer days), forum threads, wiki pages
// and guides (the Field Guide and members' guides).
// Opens from the search button in the top bar, Ctrl/Cmd+K, or "/".
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Lightbulb, Users, UserRound, Library, HeartHandshake, Clock, ArrowRight, BadgeCheck, CornerDownLeft, MessagesSquare, BookText, BookOpen, CheckCircle2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { Avatar, Lead, compact } from '../redesign/ui';
import { getCategory } from '../data/categories';
import { LIBRARY, KIND_BY_ID } from '../data/library/entries';
import { FLAGSHIPS } from '../data/library/flagships';
import { FIELD_GUIDE_ARTICLES, FIELD_GUIDE_CHAPTERS } from '../data/fieldGuide';
import { KINDS, WORK_TYPES, wordsOf, localRows, mergeResults, flatten, linkFor, normalizeQuery, visibleKinds, plain, clip } from './searchCore';
import { searchServer, loadRecent, saveRecent, clearRecent } from './searchApi';
import useOpenResult from './useOpenResult';
import './search.css';

const ICONS = { idea: Lightbulb, person: UserRound, club: Users, library: Library, work: HeartHandshake, forum: MessagesSquare, wiki: BookText, guide: BookOpen };
const WIKI_KINDS = { article: 'Article', blueprint: 'Blueprint', how_to: 'How-to', reference: 'Reference', policy_brief: 'Policy brief' };

const FIELD_GUIDE = FIELD_GUIDE_ARTICLES.map((a) => ({
    ...a, chapterTitle: FIELD_GUIDE_CHAPTERS.find((c) => c.id === a.chapter)?.title || null,
}));
const SUGGESTED = ['solar', 'clean water', 'food', 'teach', 'Phoenix', 'open source'];

const LIBRARY_ITEMS = [
    ...FLAGSHIPS.map((p) => ({
        id: `plan:${p.slug}`, kind: 'flagship', slug: p.slug, title: p.title, summary: p.tagline, themes: [p.theme],
        tags: p.tags, icon: p.icon, weight: 3, place: p.place,
    })),
    ...LIBRARY,
];

const workMeta = (r) => {
    const m = r.meta || {};
    const where = m.remote || m.online ? 'Remote' : m.city || '';
    if (m.type === 'task') return [WORK_TYPES.task.label, m.idea_title && `for ${m.idea_title}`, where].filter(Boolean).join(' · ');
    if (m.type === 'role') return [m.role_kind === 'paid' ? 'Paid role' : 'Volunteer role', where].filter(Boolean).join(' · ');
    if (m.type === 'mission') return ['Mission', m.effort && `about a${m.effort === 'hour' ? 'n' : ''} ${m.effort}`, where].filter(Boolean).join(' · ');
    if (m.type === 'event') {
        const when = m.starts_at ? new Date(m.starts_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
        return ['Volunteer day', when, where].filter(Boolean).join(' · ');
    }
    return '';
};

const metaLine = (r) => {
    const m = r.meta || {};
    switch (r.kind) {
        case 'idea': return [getCategory(m.category)?.label, m.votes ? `${compact(m.votes)} votes` : null, m.city].filter(Boolean).join(' · ');
        case 'person': return [m.handle ? `@${m.handle}` : null, r.subtitle].filter(Boolean).join(' · ');
        case 'club': return [m.members ? `${compact(m.members)} member${m.members === 1 ? '' : 's'}` : 'New club', r.subtitle].filter(Boolean).join(' · ');
        case 'library': return [m.library_kind === 'flagship' ? 'Flagship plan' : KIND_BY_ID[m.library_kind]?.label, r.subtitle].filter(Boolean).join(' · ');
        case 'work': return workMeta(r);
        case 'forum': return [m.board_name ? `${m.emoji ? `${m.emoji} ` : ''}${m.board_name}` : null,
            `${compact(m.replies || 0)} repl${m.replies === 1 ? 'y' : 'ies'}`, clip(plain(r.subtitle), 90)].filter(Boolean).join(' · ');
        case 'wiki': return [WIKI_KINDS[m.wiki_kind] || 'Wiki page', clip(plain(r.subtitle), 110)].filter(Boolean).join(' · ');
        case 'guide': return m.type === 'field'
            ? ['Field Guide', m.chapter_title, r.subtitle].filter(Boolean).join(' · ')
            : ['Member guide', m.author && `by ${m.author}`, r.subtitle].filter(Boolean).join(' · ');
        default: return r.subtitle;
    }
};

const leadFor = (r) => {
    if (r.kind === 'person') return <Avatar src={r.image} name={r.title} size={36} />;
    if (r.kind === 'club') return <Lead tone="clubs" icon={r.meta?.badge || Users} />;
    if (r.kind === 'library') return <Lead tone="library" icon={r.meta?.icon || KIND_BY_ID[r.meta?.library_kind]?.icon || Library} />;
    if (r.kind === 'idea') {
        const cat = getCategory(r.meta?.category);
        return <Lead color={cat?.color} icon={cat?.icon || Lightbulb} />;
    }
    return <Lead tone={KINDS.find((k) => k.id === r.kind)?.tone} icon={ICONS[r.kind]} />;
};

// Bold the words that matched, without ever rendering the text as HTML.
const Marked = ({ text, words }) => {
    const s = String(text ?? '');
    if (!words.length || !s) return s;
    const lower = s.toLowerCase();
    const marks = new Array(s.length).fill(false);
    for (const w of words) {
        let i = lower.indexOf(w);
        while (w && i !== -1) { for (let j = i; j < i + w.length; j += 1) marks[j] = true; i = lower.indexOf(w, i + w.length); }
    }
    const parts = [];
    let start = 0;
    for (let i = 1; i <= s.length; i += 1) {
        if (i === s.length || marks[i] !== marks[start]) {
            const piece = s.slice(start, i);
            parts.push(marks[start] ? <mark key={start}>{piece}</mark> : <React.Fragment key={start}>{piece}</React.Fragment>);
            start = i;
        }
    }
    return parts;
};

export default function SearchSheet({ onClose, initialQuery = '' }) {
    const { ideas, allUsers, getGroups, guides } = useAppContext();
    const { isOn } = useFeatures();
    const openResult = useOpenResult();
    const [query, setQuery] = useState(initialQuery);
    const [kind, setKind] = useState('all');
    const [clubs, setClubs] = useState([]);
    const [server, setServer] = useState({ q: '', rows: [] });
    const [pending, setPending] = useState(false);
    const [active, setActive] = useState(0);
    const [recent, setRecent] = useState(() => loadRecent());
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const seq = useRef(0);

    useEffect(() => { inputRef.current?.focus(); }, []);
    useEffect(() => {
        let live = true;
        Promise.resolve(getGroups?.()).then((rows) => { if (live && Array.isArray(rows)) setClubs(rows); }).catch(() => {});
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // The page behind stays put while the search is open.
    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, []);

    const words = useMemo(() => wordsOf(query), [query]);
    const q = normalizeQuery(query);
    const shown = useMemo(() => visibleKinds(isOn), [isOn]);
    const kinds = useMemo(() => (kind === 'all' ? shown : [kind]), [kind, shown]);
    const perKind = kind === 'all' ? 4 : 20;

    // Ask the server a moment after typing stops; the newest answer wins.
    useEffect(() => {
        if (q.length < 2) { setServer({ q: '', rows: [] }); setPending(false); return undefined; }
        setPending(true);
        const mine = ++seq.current;
        const t = setTimeout(async () => {
            const { rows } = await searchServer(q, { kinds, limit: perKind + 2 });
            if (mine !== seq.current) return;
            setServer({ q: `${kind}:${q}`, rows });
            setPending(false);
        }, 200);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [q, kind]);

    const local = useMemo(() => (q.length < 2 ? [] : localRows({
        ideas: ideas || [], people: allUsers || [], clubs, library: LIBRARY_ITEMS,
        fieldGuide: FIELD_GUIDE, guides: Array.isArray(guides) ? guides : [],
    }, words)), [q, words, ideas, allUsers, clubs, guides]);

    const grouped = useMemo(() => {
        if (q.length < 2) return {};
        const rows = server.q === `${kind}:${q}` ? server.rows : [];
        return mergeResults(rows, local, { perKind, kinds, isOn });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [q, kind, server, local, perKind, isOn, kinds]);
    const flat = useMemo(() => flatten(grouped, kinds), [grouped, kinds]);
    const order = useMemo(() => [...new Set(flat.map((r) => r.kind))], [flat]);

    useEffect(() => { setActive(0); }, [q, kind]);
    useEffect(() => {
        listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
    }, [active]);

    const choose = async (row) => {
        if (!row) return;
        setRecent(saveRecent(query));
        onClose();
        await openResult(row);
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, Math.max(flat.length - 1, 0))); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); return; }
        if (e.key === 'Enter' && flat[active]) { e.preventDefault(); void choose(flat[active]); }
    };

    const total = flat.length;
    let index = -1;

    return (
        <>
            <div className="ds-scrim srch-scrim" onClick={onClose} />
            <div className="srch" role="dialog" aria-modal="true" aria-label="Search World of Ideas">
                <div className="srch-head">
                    <label className="srch-field">
                        <Search size={18} aria-hidden="true" />
                        <input
                            ref={inputRef}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={onKeyDown}
                            placeholder="Search ideas, people, clubs, work, the forum, wiki and guides"
                            aria-label="Search"
                            role="combobox"
                            aria-expanded={total > 0}
                            aria-controls="srch-results"
                            aria-activedescendant={flat[active] ? `srch-opt-${active}` : undefined}
                            autoComplete="off"
                            spellCheck={false}
                            enterKeyHint="search"
                            maxLength={100}
                        />
                        {query && <button type="button" className="srch-clear" onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label="Clear search"><X size={16} /></button>}
                    </label>
                    <button type="button" className="srch-cancel" onClick={onClose}>Cancel</button>
                </div>
                <div className="ds-filters srch-kinds" role="group" aria-label="Search in">
                    {[{ id: 'all', label: 'All' }, ...KINDS.filter((k) => shown.includes(k.id))].map((k) => (
                        <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); inputRef.current?.focus(); }}>{k.label}</button>
                    ))}
                </div>

                <div className="srch-body" ref={listRef}>
                    {q.length < 2 ? (
                        <div className="srch-start">
                            {recent.length > 0 && (
                                <section>
                                    <div className="srch-group-head"><h3>Recent</h3><button type="button" className="srch-link" onClick={() => { clearRecent(); setRecent([]); }}>Clear</button></div>
                                    {recent.map((r) => (
                                        <button key={r} type="button" className="srch-recent" onClick={() => { setQuery(r); inputRef.current?.focus(); }}>
                                            <Clock size={16} aria-hidden="true" /><span>{r}</span>
                                        </button>
                                    ))}
                                </section>
                            )}
                            <section>
                                <div className="srch-group-head"><h3>Try</h3></div>
                                <div className="srch-try">
                                    {SUGGESTED.map((s) => <button key={s} type="button" className="ds-chip" onClick={() => { setQuery(s); inputRef.current?.focus(); }}>{s}</button>)}
                                </div>
                            </section>
                            <p className="srch-hint"><kbd>↑</kbd><kbd>↓</kbd> to move, <kbd><CornerDownLeft size={11} aria-hidden="true" /></kbd> to open, <kbd>Esc</kbd> to close.</p>
                        </div>
                    ) : total === 0 ? (
                        <div className="srch-empty" role="status">
                            {pending ? 'Searching…' : (
                                <>
                                    <p className="srch-empty-title">Nothing matches “{query.trim()}”</p>
                                    <p>Try fewer words, or another spelling.{kind !== 'all' ? ' You can also search everything.' : ''}</p>
                                    {kind !== 'all' && <button type="button" className="ds-btn ds-btn-secondary is-sm" onClick={() => setKind('all')}>Search everything</button>}
                                </>
                            )}
                        </div>
                    ) : (
                        <div id="srch-results" role="listbox" aria-label="Results">
                            {order.map((k) => {
                                const info = KINDS.find((x) => x.id === k);
                                const rows = grouped[k] || [];
                                return (
                                    <section key={k} className="srch-group" data-tone={info.tone} aria-label={info.label}>
                                        <div className="srch-group-head">
                                            <h3>{info.label}</h3>
                                            {kind === 'all' && rows.length >= perKind && (
                                                <button type="button" className="srch-link" onClick={() => setKind(k)}>More {info.label.toLowerCase()} <ArrowRight size={13} aria-hidden="true" /></button>
                                            )}
                                        </div>
                                        {rows.map((r) => {
                                            index += 1;
                                            const i = index;
                                            const href = linkFor(r);
                                            return (
                                                <a key={`${r.kind}:${r.id}`} id={`srch-opt-${i}`} data-index={i} role="option" aria-selected={i === active}
                                                    className="srch-row" href={href || undefined}
                                                    onMouseMove={() => { if (active !== i) setActive(i); }}
                                                    onClick={(e) => {
                                                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // new tab keeps working
                                                        e.preventDefault();
                                                        void choose(r);
                                                    }}>
                                                    {leadFor(r)}
                                                    <span className="srch-row-main">
                                                        <span className="srch-row-title">
                                                            <span className="srch-row-text"><Marked text={r.title} words={words} /></span>
                                                            {r.kind === 'person' && r.meta?.verified && <BadgeCheck size={14} className="srch-verified" aria-label="Verified" />}
                                                            {r.kind === 'forum' && r.meta?.answered && <CheckCircle2 size={14} className="srch-verified" aria-label="Answered" />}
                                                        </span>
                                                        <span className="srch-row-meta">{metaLine(r)}</span>
                                                    </span>
                                                    <span className="srch-row-kind">{r.kind === 'work' ? WORK_TYPES[r.meta?.type]?.label : info.one}</span>
                                                </a>
                                            );
                                        })}
                                    </section>
                                );
                            })}
                            {pending && <p className="srch-more" role="status">Looking for more…</p>}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
