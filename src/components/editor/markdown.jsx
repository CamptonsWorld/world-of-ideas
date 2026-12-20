// The one safe Markdown renderer for the whole site: posts, comments, forum
// threads and replies, wiki pages, policy drafts and AI helper replies
// (src/commons/Markdown.jsx is a thin wrapper with the Commons look).
// It builds React elements directly (never innerHTML), so typed HTML shows as
// plain text. Links must be http(s) or mailto. Images only show when they come
// from our own storage (or this site), so posts can't load tracking pixels or
// hot-link outside pictures; anything else shows as a plain link.
import React from 'react';
import { createPortal } from 'react-dom';

const SUPABASE_URL = (import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/+$/, '');

export const isSafeHref = (url) => /^(https?:\/\/|mailto:)/i.test(String(url || '').trim());

export const isAllowedImage = (url) => {
    const u = String(url || '').trim();
    if (!/^https:\/\//i.test(u) && !u.startsWith('/')) return false;
    if (u.startsWith('//')) return false;
    if (u.startsWith('/')) return true; // same site
    if (SUPABASE_URL && u.startsWith(`${SUPABASE_URL}/storage/v1/object/public/`)) return true;
    try {
        if (typeof window !== 'undefined' && new URL(u).origin === window.location.origin) return true;
    } catch { /* bad url */ }
    return false;
};

// Inline: images, links, bold, italic, strike, code, [[idea]] links, bare urls.
const INLINE = /(!\[([^\]\n]{0,200})\]\(([^)\s]{1,2048})\))|(\[([^\]\n]{1,300})\]\(([^)\s]{1,2048})\))|(\*\*([^*\n]+?)\*\*)|(__([^_\n]+?)__)|(~~([^~\n]+?)~~)|(`([^`\n]+?)`)|(\[\[([^\]\n]{1,200})\]\])|(\*([^*\n]+?)\*(?!\w))|(_([^_\n]+?)_(?!\w))|(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;

const renderInline = (text, opts, keyBase = 'i') => {
    const out = [];
    let last = 0;
    let n = 0;
    const src = String(text || '');
    const re = new RegExp(INLINE.source, 'g'); // own copy: this function recurses
    let m;
    while ((m = re.exec(src)) !== null) {
        // Italic needs a non-word character before it (snake_case stays plain).
        if ((m[17] || m[19]) && m.index > 0 && /\w/.test(src[m.index - 1])) {
            re.lastIndex = m.index + 1;
            continue;
        }
        if (m.index > last) out.push(src.slice(last, m.index));
        const key = `${keyBase}-${n++}`;
        if (m[1]) {
            const alt = m[2] || 'Image';
            const url = m[3];
            if (isAllowedImage(url)) {
                out.push(<PostImage key={key} src={url} alt={alt} onOpen={opts.onOpenImage} />);
            } else if (isSafeHref(url)) {
                out.push(<a key={key} href={url} target="_blank" rel="noopener noreferrer nofollow ugc">{alt || url}</a>);
            } else {
                out.push(m[0]);
            }
        } else if (m[4]) {
            const url = m[6];
            if (isSafeHref(url)) {
                out.push(<a key={key} href={url} target="_blank" rel="noopener noreferrer nofollow ugc">{renderInline(m[5], opts, key)}</a>);
            } else {
                out.push(m[5]);
            }
        } else if (m[7]) out.push(<strong key={key}>{renderInline(m[8], opts, key)}</strong>);
        else if (m[9]) out.push(<strong key={key}>{renderInline(m[10], opts, key)}</strong>);
        else if (m[11]) out.push(<del key={key}>{renderInline(m[12], opts, key)}</del>);
        else if (m[13]) out.push(<code key={key} className="md-code">{m[14]}</code>);
        else if (m[15]) {
            const name = m[16];
            out.push(opts.onIdeaLink
                ? <button key={key} type="button" className="md-idealink" onClick={() => opts.onIdeaLink(name)}>{name}</button>
                : <span key={key} className="md-idealink">{name}</span>);
        }
        else if (m[17]) out.push(<em key={key}>{renderInline(m[18], opts, key)}</em>);
        else if (m[19]) out.push(<em key={key}>{renderInline(m[20], opts, key)}</em>);
        else if (m[21]) out.push(<a key={key} href={m[21]} target="_blank" rel="noopener noreferrer nofollow ugc">{m[21]}</a>);
        last = re.lastIndex;
    }
    if (last < src.length) out.push(src.slice(last));
    return out;
};

// Single newlines inside a paragraph become line breaks.
const withBreaks = (text, opts, key) => {
    const lines = text.split('\n');
    return lines.flatMap((line, i) => {
        const parts = renderInline(line, opts, `${key}-l${i}`);
        return i < lines.length - 1 ? [...parts, <br key={`${key}-br${i}`} />] : parts;
    });
};

const IMAGE_ONLY = /^\s*(!\[[^\]\n]{0,200}\]\([^)\s]{1,2048}\)\s*)+$/;

// Tables: a header row, a |---|---| line, then rows.
const isTableSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(String(line || ''));
const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const tableStarts = (lines, i) => lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]);

// Heading anchors for a table of contents (wiki pages, policy drafts).
export const slugOf = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export const parseBlocks = (src) => {
    const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i++; continue; }
        if (/^```/.test(line)) {
            const buf = [];
            i++;
            while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
            i++;
            blocks.push({ type: 'pre', text: buf.join('\n') });
            continue;
        }
        const h = /^(#{1,4})\s+(.*)$/.exec(line);
        if (h) { blocks.push({ type: 'h', level: h[1].length, text: h[2].replace(/\s+#+\s*$/, '') }); i++; continue; }
        if (tableStarts(lines, i)) {
            const head = cells(line);
            const rows = [];
            i += 2;
            while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
            blocks.push({ type: 'table', head, rows });
            continue;
        }
        if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { blocks.push({ type: 'hr' }); i++; continue; }
        if (/^>\s?/.test(line)) {
            const buf = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
            blocks.push({ type: 'quote', text: buf.join('\n') });
            continue;
        }
        if (/^\s*[-*•]\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
                const sub = /^\s{2,}/.test(lines[i]);
                const raw = lines[i++].replace(/^\s*[-*•]\s+/, '');
                const task = /^\[( |x|X)\]\s+(.*)$/.exec(raw);
                items.push(task ? { text: task[2], done: task[1] !== ' ', task: true, sub } : { text: raw, sub });
            }
            blocks.push({ type: 'ul', items });
            continue;
        }
        if (/^\s*\d+[.)]\s+/.test(line)) {
            const items = [];
            const start = parseInt(line, 10) || 1;
            while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push({ text: lines[i++].replace(/^\s*\d+[.)]\s+/, '') });
            blocks.push({ type: 'ol', items, start });
            continue;
        }
        const buf = [];
        while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|>\s?|\s*[-*•]\s+|\s*\d+[.)]\s+)/.test(lines[i])
            && !(buf.length && tableStarts(lines, i))) buf.push(lines[i++]);
        if (!buf.length) { buf.push(lines[i++]); }
        // Runs of photo-only lines become a gallery, even without a blank line
        // between them and the text above or below.
        let run = [];
        let runIsImages = null;
        const flush = () => {
            if (run.length) blocks.push({ type: runIsImages ? 'gallery' : 'p', text: run.join('\n') });
            run = [];
        };
        for (const l of buf) {
            const img = IMAGE_ONLY.test(l);
            if (runIsImages !== null && img !== runIsImages) flush();
            runIsImages = img;
            run.push(l);
        }
        flush();
    }
    return blocks;
};

export const PostImage = ({ src, alt, onOpen }) => {
    const [broken, setBroken] = React.useState(false);
    if (broken) return <span className="md-img-broken">Image unavailable</span>;
    return (
        <button type="button" className="md-img" onClick={() => onOpen?.({ src, alt })} aria-label={alt ? `Open image: ${alt}` : 'Open image'}>
            <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        </button>
    );
};

export const Lightbox = ({ image, onClose }) => {
    React.useEffect(() => {
        if (!image) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [image, onClose]);
    if (!image || typeof document === 'undefined') return null;
    return createPortal(
        <div className="md-lightbox" role="dialog" aria-modal="true" aria-label="Image" onClick={onClose}>
            <img src={image.src} alt={image.alt} onClick={(e) => e.stopPropagation()} />
            <button type="button" className="md-lightbox-close" onClick={onClose} aria-label="Close image">✕</button>
        </div>,
        document.body
    );
};

// Headings for a table of contents: [{ level, text, id }].
export const headingsOf = (src) => parseBlocks(src).filter((b) => b.type === 'h' && b.level <= 3)
    .map((b) => ({ level: b.level, text: b.text, id: slugOf(b.text) }));

// headingBase: # becomes h(1 + headingBase). Posts use 2 (h3) so they sit under
// the page title; long documents (wiki, policy) use 1 (h2). headingIds adds
// anchors for a table of contents; leave it off in lists of posts.
const Markdown = ({ text, className = '', onIdeaLink = null, compact = false, headingBase = 2, headingIds = false }) => {
    const [open, setOpen] = React.useState(null);
    const blocks = React.useMemo(() => parseBlocks(text), [text]);
    const opts = { onIdeaLink, onOpenImage: setOpen };
    return (
        <div className={`md-body${compact ? ' md-compact' : ''} ${className}`.trim()}>
            {blocks.map((b, k) => {
                const key = `b${k}`;
                switch (b.type) {
                    case 'pre': return <pre key={key} className="md-pre"><code>{b.text}</code></pre>;
                    case 'h': return React.createElement(`h${Math.min(b.level + headingBase, 6)}`,
                        { key, className: 'md-h', id: headingIds ? slugOf(b.text) : undefined }, renderInline(b.text, opts, key));
                    case 'table': return (
                        <div key={key} className="md-table-wrap cm-table-wrap">
                            <table>
                                <thead><tr>{b.head.map((c, j) => <th key={j}>{renderInline(c, opts, `${key}h${j}`)}</th>)}</tr></thead>
                                <tbody>{b.rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{renderInline(c, opts, `${key}r${ri}c${j}`)}</td>)}</tr>)}</tbody>
                            </table>
                        </div>
                    );
                    case 'hr': return <hr key={key} />;
                    case 'quote': return <blockquote key={key}>{withBreaks(b.text, opts, key)}</blockquote>;
                    case 'ul': return (
                        <ul key={key} className={b.items.some((it) => it.task) ? 'md-tasks' : undefined}>
                            {b.items.map((it, j) => (
                                <li key={j} className={it.sub ? 'is-sub' : undefined}>{it.task && <input type="checkbox" checked={it.done} readOnly tabIndex={-1} aria-label={it.done ? 'Done' : 'Not done'} />}{renderInline(it.text, opts, `${key}-${j}`)}</li>
                            ))}
                        </ul>
                    );
                    case 'ol': return <ol key={key} start={b.start}>{b.items.map((it, j) => <li key={j}>{renderInline(it.text, opts, `${key}-${j}`)}</li>)}</ol>;
                    case 'gallery': {
                        const parts = renderInline(b.text, opts, key).filter((p) => typeof p !== 'string' || p.trim());
                        return <div key={key} className={`md-gallery md-gallery-${Math.min(parts.length, 4)}`}>{parts}</div>;
                    }
                    default: return <p key={key}>{withBreaks(b.text, opts, key)}</p>;
                }
            })}
            <Lightbox image={open} onClose={() => setOpen(null)} />
        </div>
    );
};

// Plain text for previews and share cards: drops images and markup.
export const markdownToPlain = (text) => String(text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export default Markdown;
