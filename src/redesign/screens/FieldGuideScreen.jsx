// Field Guide: chapter list on the left on desktop; on phones a chapter picker
// above the article and next/previous at the end, so the reading starts at once.
import React, { useCallback, useEffect, useState } from 'react';
import { FieldGuideArticle } from '../../components/FieldGuide';
import { FIELD_GUIDE_ARTICLES, FIELD_GUIDE_CHAPTERS, getFieldGuideArticle } from '../../data/fieldGuide';
import { BookOpen } from 'lucide-react';
import { Page, PageHeader, Card, Button } from '../ui';

const READ_KEY = 'woi_field_guide_read_v1';
const readSet = () => { try { return new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')); } catch { return new Set(); } };

// Which article to open: ?guide=<id> from a link, or one picked in search.
const OPEN_KEY = 'woi_open_field_guide';
const OPEN_EVENT = 'woi-open-field-guide';
const takeLinked = () => {
    let id = null;
    try {
        const u = new URL(window.location.href);
        if (u.searchParams.has('guide')) {
            id = u.searchParams.get('guide');
            u.searchParams.delete('guide');
            window.history.replaceState(window.history.state, '', u);
        }
    } catch { /* */ }
    try {
        const kept = localStorage.getItem(OPEN_KEY);
        if (kept) { localStorage.removeItem(OPEN_KEY); id = id || kept; }
    } catch { /* private mode */ }
    return id && getFieldGuideArticle(id) ? id : null;
};

const CHAPTER_TONES = ['guide', 'needs', 'people', 'clubs', 'you', 'ranks', 'inbox', 'staff'];

const FieldGuideScreen = () => {
    const [activeId, setActiveId] = useState(() => takeLinked() || FIELD_GUIDE_ARTICLES[0].id);
    const [read, setRead] = useState(readSet);
    const article = getFieldGuideArticle(activeId);
    const idx = FIELD_GUIDE_ARTICLES.findIndex((a) => a.id === activeId);
    const prev = FIELD_GUIDE_ARTICLES[idx - 1];
    const next = FIELD_GUIDE_ARTICLES[idx + 1];
    const onRead = useCallback(() => setRead(readSet()), []);
    const pick = (id) => { setActiveId(id); window.scrollTo(0, 0); };
    const done = FIELD_GUIDE_ARTICLES.filter((a) => read.has(a.id)).length;
    useEffect(() => {
        const onOpen = () => { const id = takeLinked(); if (id) { setActiveId(id); window.scrollTo(0, 0); } };
        window.addEventListener(OPEN_EVENT, onOpen);
        return () => window.removeEventListener(OPEN_EVENT, onOpen);
    }, []);

    return (
        <Page>
            <PageHeader icon={BookOpen} title="Field Guide" subtitle="How World of Ideas works, staying safe, and working well with people you just met."
                actions={<span className="ds-chip is-go">{done} of {FIELD_GUIDE_ARTICLES.length} read</span>} />

            <label className="ds-only-mobile" style={{ display: 'block', marginBottom: 'var(--s4)' }}>
                <span className="ds-eyebrow">Chapter</span>
                <select className="ds-input" value={activeId} onChange={(e) => pick(e.target.value)}>
                    {FIELD_GUIDE_CHAPTERS.map((ch) => {
                        const items = FIELD_GUIDE_ARTICLES.filter((a) => a.chapter === ch.id);
                        if (!items.length) return null;
                        return (
                            <optgroup key={ch.id} label={`${ch.id}. ${ch.title}`}>
                                {items.map((a) => <option key={a.id} value={a.id}>{read.has(a.id) ? '✓ ' : ''}{a.title}</option>)}
                            </optgroup>
                        );
                    })}
                </select>
            </label>

            <div className="ds-two-col" style={{ '--cols': '240px minmax(0, 1fr)' }}>
                <nav className="ds-only-desktop" aria-label="Chapters" style={{ position: 'sticky', top: 'calc(var(--shell-top) + 16px)' }}>
                    {FIELD_GUIDE_CHAPTERS.map((ch, n) => {
                        const items = FIELD_GUIDE_ARTICLES.filter((a) => a.chapter === ch.id);
                        return (
                            <div key={ch.id} data-tone={CHAPTER_TONES[n % CHAPTER_TONES.length]} style={{ marginBottom: 'var(--s3)' }}>
                                <div className="ds-small ds-row" style={{ '--gap': '8px', fontWeight: 600, color: ch.ready ? 'var(--ink)' : 'var(--ink-3)', padding: '4px 8px' }}>
                                    <span className="ds-chapter-num">{ch.id}</span>{ch.title}{!ch.ready && ' · soon'}
                                </div>
                                {items.map((a) => (
                                    <button key={a.id} type="button" className="ds-side-item" aria-current={a.id === activeId ? 'page' : undefined} onClick={() => pick(a.id)}>
                                        <span style={{ width: 14, color: 'var(--hue-ink)' }}>{read.has(a.id) ? '✓' : ''}</span>{a.title}
                                    </button>
                                ))}
                            </div>
                        );
                    })}
                </nav>
                <div>
                    <Card style={{ padding: 'clamp(16px, 4vw, 32px)' }}>{article && <FieldGuideArticle article={article} onRead={onRead} />}</Card>
                    <div className="ds-row" style={{ justifyContent: 'space-between', marginTop: 'var(--s4)' }}>
                        {prev ? <Button kind="ghost" onClick={() => pick(prev.id)}>← {prev.title}</Button> : <span />}
                        {next && <Button kind="secondary" onClick={() => pick(next.id)}>{next.title} →</Button>}
                    </div>
                </div>
            </div>
        </Page>
    );
};

export default FieldGuideScreen;
