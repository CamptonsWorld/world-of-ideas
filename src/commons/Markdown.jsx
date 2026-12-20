// A small, safe Markdown renderer for wiki pages, policy drafts, forum posts
// and helper replies. It builds React elements (never raw HTML), so text from
// members and from the AI helpers can't inject markup. Links must be https.
import React from 'react';

const SAFE_URL = /^https:\/\/[^\s<>"']+$/i;

// Inline: **bold**, *italic* / _italic_, `code`, [text](https://...), bare https links.
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+\*|(?<![\w/])_[^_\n]+_(?!\w)|https:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?])/g;

export const inline = (text, keyBase = 'i') => {
    const out = [];
    let last = 0;
    let n = 0;
    String(text || '').replace(INLINE, (m, _g, offset) => {
        if (offset > last) out.push(text.slice(last, offset));
        const key = `${keyBase}-${n++}`;
        if (m.startsWith('**')) out.push(<strong key={key}>{inline(m.slice(2, -2), key)}</strong>);
        else if (m.startsWith('`')) out.push(<code key={key}>{m.slice(1, -1)}</code>);
        else if (m.startsWith('[')) {
            const [, label, url] = m.match(/^\[([^\]]+)\]\(([^)]+)\)$/) || [];
            out.push(SAFE_URL.test(url || '')
                ? <a key={key} href={url} target="_blank" rel="noopener noreferrer nofollow">{label}</a>
                : <span key={key}>{label}</span>);
        } else if (m.startsWith('https://')) out.push(<a key={key} href={m} target="_blank" rel="noopener noreferrer nofollow">{m.replace(/^https:\/\//, '')}</a>);
        else out.push(<em key={key}>{inline(m.slice(1, -1), key)}</em>);
        last = offset + m.length;
        return m;
    });
    if (last < String(text || '').length) out.push(String(text).slice(last));
    return out;
};

const isTableSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

export const parseBlocks = (src) => {
    const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i += 1; continue; }
        if (/^```/.test(line)) {
            const code = [];
            i += 1;
            while (i < lines.length && !/^```/.test(lines[i])) { code.push(lines[i]); i += 1; }
            blocks.push({ type: 'code', text: code.join('\n') });
            i += 1;
            continue;
        }
        const h = line.match(/^(#{1,4})\s+(.*)$/);
        if (h) { blocks.push({ type: 'h', level: h[1].length, text: h[2].replace(/\s+#+\s*$/, '') }); i += 1; continue; }
        if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { blocks.push({ type: 'hr' }); i += 1; continue; }
        if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
            const head = cells(line);
            const rows = [];
            i += 2;
            while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(cells(lines[i])); i += 1; }
            blocks.push({ type: 'table', head, rows });
            continue;
        }
        if (/^\s*>/.test(line)) {
            const q = [];
            while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i += 1; }
            blocks.push({ type: 'quote', text: q.join(' ') });
            continue;
        }
        const li = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
        if (li) {
            const ordered = /\d/.test(li[1]);
            const items = [];
            while (i < lines.length) {
                const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
                if (m) { items.push({ text: m[3], sub: m[1].length >= 2 }); i += 1; continue; }
                if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items[items.length - 1].text += ` ${lines[i].trim()}`; i += 1; continue; }
                break;
            }
            blocks.push({ type: ordered ? 'ol' : 'ul', items });
            continue;
        }
        const para = [];
        while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[i])
            && !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))) {
            para.push(lines[i].trim());
            i += 1;
        }
        blocks.push({ type: 'p', text: para.join(' ') });
    }
    return blocks;
};

// Headings for a table of contents (wiki pages, policy drafts).
export const headingsOf = (src) => parseBlocks(src).filter((b) => b.type === 'h' && b.level <= 3)
    .map((b) => ({ level: b.level, text: b.text, id: slugOf(b.text) }));
export const slugOf = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

const Markdown = ({ text, className = '' }) => {
    const blocks = parseBlocks(text);
    return (
        <div className={`cm-prose ${className}`}>
            {blocks.map((b, n) => {
                const k = `b${n}`;
                switch (b.type) {
                    case 'h': {
                        const Tag = `h${Math.min(b.level + 1, 5)}`;
                        return <Tag key={k} id={slugOf(b.text)}>{inline(b.text, k)}</Tag>;
                    }
                    case 'code': return <pre key={k}><code>{b.text}</code></pre>;
                    case 'hr': return <hr key={k} />;
                    case 'quote': return <blockquote key={k}>{inline(b.text, k)}</blockquote>;
                    case 'table': return (
                        <div key={k} className="cm-table-wrap">
                            <table>
                                <thead><tr>{b.head.map((c, j) => <th key={j}>{inline(c, `${k}h${j}`)}</th>)}</tr></thead>
                                <tbody>{b.rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `${k}r${ri}c${j}`)}</td>)}</tr>)}</tbody>
                            </table>
                        </div>
                    );
                    case 'ul': case 'ol': {
                        const Tag = b.type;
                        return <Tag key={k}>{b.items.map((it, j) => <li key={j} className={it.sub ? 'is-sub' : undefined}>{inline(it.text, `${k}l${j}`)}</li>)}</Tag>;
                    }
                    default: return <p key={k}>{inline(b.text, k)}</p>;
                }
            })}
        </div>
    );
};

export default Markdown;
