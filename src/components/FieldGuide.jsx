import React, { useEffect, useState } from 'react';
import { FIELD_GUIDE_ARTICLES, FIELD_GUIDE_CHAPTERS, getFieldGuideArticle } from '../data/fieldGuide';

const READ_KEY = 'woi_field_guide_read_v1';
const readSet = () => {
    try { return new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')); } catch { return new Set(); }
};
const markRead = (id) => {
    try {
        const s = readSet(); s.add(id);
        localStorage.setItem(READ_KEY, JSON.stringify([...s]));
    } catch { /* storage full or blocked */ }
};

const QuickCheck = ({ article, onRead }) => {
    const [answers, setAnswers] = useState({});
    useEffect(() => { setAnswers({}); }, [article.id]);
    const total = article.check?.length || 0;
    const correct = (article.check || []).filter((c, i) => answers[i] === c.answer).length;
    useEffect(() => {
        if (total && correct === total) { markRead(article.id); onRead?.(article.id); }
    }, [correct, total, article.id, onRead]);
    if (!total) return null;
    return (
        <div style={{ marginTop: '2rem', padding: '1.25rem', borderRadius: '16px', background: 'var(--bg-surface)', border: '1px solid var(--color-border)' }}>
            <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1.05rem' }}>Quick check</h3>
            <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                {correct === total ? 'All right. This article is marked as read.' : `${correct} of ${total} right so far.`}
            </p>
            {article.check.map((c, i) => (
                <div key={c.q} style={{ marginBottom: '1rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.4rem' }}>{c.q}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                        {c.options.map((o, j) => {
                            const picked = answers[i] === j;
                            const right = picked && j === c.answer;
                            const wrong = picked && j !== c.answer;
                            return (
                                <button
                                    key={o}
                                    type="button"
                                    onClick={() => setAnswers((a) => ({ ...a, [i]: j }))}
                                    style={{
                                        padding: '0.4rem 0.8rem', borderRadius: '999px', cursor: 'pointer', fontSize: '0.85rem',
                                        border: `1px solid ${right ? 'var(--color-secondary)' : wrong ? 'var(--color-primary)' : 'var(--color-border)'}`,
                                        background: right ? 'rgba(0,184,148,0.12)' : wrong ? 'rgba(255,107,107,0.12)' : 'transparent',
                                        color: 'var(--color-text-main)', fontFamily: 'inherit',
                                    }}
                                >
                                    {right ? '\u2713 ' : wrong ? '\u2715 ' : ''}{o}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );
};

export const FieldGuideArticle = ({ article, onRead }) => (
    <article style={{ lineHeight: 1.65, color: 'var(--color-text-main)' }}>
        <div style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
            Field Guide · Chapter {article.chapter}
        </div>
        <h2 style={{ margin: '0.25rem 0 0.5rem 0', fontSize: '1.7rem', fontFamily: "'Playfair Display', Georgia, serif" }}>{article.title}</h2>
        <p style={{ margin: '0 0 1.5rem 0', fontSize: '1.05rem', color: 'var(--color-text-muted)' }}>{article.summary}</p>
        {article.review && (
            <p role="note" style={{ margin: '0 0 1.5rem 0', padding: '0.75rem 1rem', borderRadius: '12px', background: 'var(--bg-surface)', border: '1px dashed var(--color-border)', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                General information, not legal advice. Laws differ by country and change over time; for your own situation, ask a qualified person.
            </p>
        )}
        {article.sections.map((s) => (
            <section key={s.heading} style={{ marginBottom: '1.25rem' }}>
                <h3 style={{ margin: '0 0 0.4rem 0', fontSize: '1.1rem' }}>{s.heading}</h3>
                {s.text && <p style={{ margin: '0 0 0.5rem 0' }}>{s.text}</p>}
                {s.list && (
                    <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                        {s.list.map((item) => <li key={item} style={{ marginBottom: '0.3rem' }}>{item}</li>)}
                    </ul>
                )}
                {s.links && (
                    <ul style={{ margin: '0.5rem 0 0 0', paddingLeft: '1.2rem' }}>
                        {s.links.map((l) => (
                            <li key={l.url} style={{ marginBottom: '0.3rem' }}>
                                <a href={l.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-secondary)', fontWeight: 600 }}>{l.label}{' \u2197'}</a>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        ))}
        <QuickCheck article={article} onRead={onRead} />
    </article>
);

// A small link that opens one article over whatever is on screen.
export const FieldGuideLink = ({ articleId, children, style }) => {
    const [open, setOpen] = useState(false);
    const article = getFieldGuideArticle(articleId);
    if (!article) return null;
    return (
        <>
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setOpen(true); }}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--color-secondary)', fontWeight: 700, fontFamily: 'inherit', fontSize: 'inherit', textDecoration: 'underline', ...style }}
            >
                {children || article.title}
            </button>
            {open && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={article.title}
                    onClick={() => setOpen(false)}
                    style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{ background: 'var(--bg-panel)', borderRadius: '20px', maxWidth: '680px', width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: '2rem', position: 'relative', textAlign: 'left' }}
                    >
                        <button type="button" aria-label="Close" onClick={() => setOpen(false)} style={{ position: 'absolute', top: '1rem', right: '1.2rem', background: 'none', border: 'none', fontSize: '1.6rem', cursor: 'pointer', color: 'var(--color-text-muted)' }}>&times;</button>
                        <FieldGuideArticle article={article} />
                    </div>
                </div>
            )}
        </>
    );
};

const FieldGuide = () => {
    const [activeId, setActiveId] = useState(FIELD_GUIDE_ARTICLES[0].id);
    const [read, setRead] = useState(readSet);
    const article = getFieldGuideArticle(activeId);
    const handleRead = React.useCallback(() => setRead(readSet()), []);

    return (
        <div className="feed-container" style={{ maxWidth: '1100px', margin: '0 auto', padding: '2rem 1rem' }}>
            <h1 style={{ margin: '0 0 0.25rem 0', fontSize: '2.2rem', fontFamily: "'Playfair Display', Georgia, serif" }}>Field Guide</h1>
            <p style={{ margin: '0 0 2rem 0', color: 'var(--color-text-muted)', maxWidth: '680px' }}>
                How World of Ideas works, how to stay safe, and how to work well with people you just met. Short reads, each with a quick check.
            </p>
            <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <nav aria-label="Field Guide chapters" style={{ flex: '0 0 260px', minWidth: '240px' }}>
                    {FIELD_GUIDE_CHAPTERS.map((ch) => (
                        <div key={ch.id} style={{ marginBottom: '1rem' }}>
                            <div style={{ fontWeight: 800, fontSize: '0.85rem', color: ch.ready ? 'var(--color-text-main)' : 'var(--color-text-muted)' }}>
                                {ch.id}. {ch.title}{!ch.ready && ' (coming soon)'}
                            </div>
                            {FIELD_GUIDE_ARTICLES.filter((a) => a.chapter === ch.id).map((a) => (
                                <button
                                    key={a.id}
                                    type="button"
                                    onClick={() => { setActiveId(a.id); window.scrollTo(0, 0); }}
                                    style={{
                                        display: 'block', width: '100%', textAlign: 'left', margin: '0.2rem 0', padding: '0.35rem 0.6rem',
                                        borderRadius: '8px', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.9rem',
                                        background: a.id === activeId ? 'var(--bg-pill)' : 'transparent',
                                        color: 'var(--color-text-main)', fontWeight: a.id === activeId ? 700 : 500,
                                    }}
                                >
                                    {read.has(a.id) ? '\u2713 ' : ''}{a.title}
                                </button>
                            ))}
                        </div>
                    ))}
                </nav>
                <div style={{ flex: '1 1 420px', minWidth: 0, background: 'var(--bg-panel)', borderRadius: '20px', padding: '2rem', border: '1px solid var(--color-border)' }}>
                    {article && <FieldGuideArticle article={article} onRead={handleRead} />}
                </div>
            </div>
        </div>
    );
};

export default FieldGuide;
