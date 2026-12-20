// The composer used for discussions, comments, club forum posts and idea bodies.
// Writes plain Markdown (so the database stays plain text) with a toolbar,
// keyboard shortcuts, list continuation, a live preview, and photos you can
// pick, paste or drop. Photos upload in the background while you keep typing.
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
    Bold, Italic, Strikethrough, Heading2, List, ListOrdered, ListChecks, Quote,
    Link2, Code, ImagePlus, Eye, PencilLine, X, Loader2,
} from 'lucide-react';
import Markdown from './editor/markdown';
import { prepareImage, altFromName, ALLOWED_IMAGE_TYPES } from './editor/imageTools';
import './editor/editor.css';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const MOD = isMac ? '⌘' : 'Ctrl';
const IMAGE_MD = /!\[([^\]\n]*)\]\(([^)\s]+)\)/g;
const IMAGE_LINE = /^\s*(!\[[^\]\n]*\]\([^)\s]+\)\s*)+$/;

const Tool = ({ icon: Icon, label, keys, onClick, active = false, disabled = false }) => (
    <button
        type="button"
        className={`rte-tool${active ? ' is-on' : ''}`}
        onMouseDown={(e) => e.preventDefault()} // keep the text selection
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active || undefined}
        title={keys ? `${label} (${keys})` : label}
    >
        <Icon size={17} strokeWidth={2.2} />
    </button>
);

const RichTextEditor = ({
    value = '',
    onChange,
    placeholder = 'Write something…',
    onSubmit = null,
    onCancel = null,
    submitLabel = 'Post',
    onImageUpload = null,
    maxImages = 6,
    maxLength = null,
    minRows = 3,
    autoFocus = false,
    busy = false,
    label = 'Write',
    showSubmit,
}) => {
    const taRef = useRef(null);
    const fileRef = useRef(null);
    const valueRef = useRef(value);
    valueRef.current = value;
    const [mode, setMode] = useState('write');
    const [focused, setFocused] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [uploads, setUploads] = useState(0);
    const [error, setError] = useState('');
    const hintId = useId();
    const canImage = typeof onImageUpload === 'function';
    const withSubmit = showSubmit ?? typeof onSubmit === 'function';

    // Grow with the text, up to about half the screen, then scroll inside.
    useLayoutEffect(() => {
        const el = taRef.current;
        if (!el || mode !== 'write') return;
        el.style.height = 'auto';
        const max = Math.max(200, Math.round((typeof window !== 'undefined' ? window.innerHeight : 800) * 0.5));
        el.style.height = `${Math.min(el.scrollHeight + 2, max)}px`;
        el.style.overflowY = el.scrollHeight + 2 > max ? 'auto' : 'hidden';
    }, [value, mode]);

    useEffect(() => { if (autoFocus) taRef.current?.focus(); }, [autoFocus]);
    useEffect(() => {
        if (!error) return undefined;
        const t = setTimeout(() => setError(''), 6000);
        return () => clearTimeout(t);
    }, [error]);

    // Put the cursor back right after React re-renders the new text, before
    // the next key press can land in the wrong place.
    const pendingSel = useRef(null);
    useLayoutEffect(() => {
        const want = pendingSel.current;
        const el = taRef.current;
        if (!want || !el) return;
        pendingSel.current = null;
        el.focus();
        el.setSelectionRange(want[0], want[1]);
    });

    const emit = (next, selStart, selEnd = selStart) => {
        const clipped = maxLength ? next.slice(0, maxLength) : next;
        valueRef.current = clipped;
        pendingSel.current = [Math.min(selStart, clipped.length), Math.min(selEnd, clipped.length)];
        onChange(clipped);
    };

    const sel = () => {
        const el = taRef.current;
        const v = valueRef.current;
        return { el, v, start: el?.selectionStart ?? v.length, end: el?.selectionEnd ?? v.length };
    };

    // **bold**: wraps the selection, or unwraps it if it's already wrapped.
    const wrap = (before, after = before, fallback = '') => {
        const { v, start, end } = sel();
        const picked = v.slice(start, end);
        if (v.slice(start - before.length, start) === before && v.slice(end, end + after.length) === after) {
            const next = v.slice(0, start - before.length) + picked + v.slice(end + after.length);
            emit(next, start - before.length, end - before.length);
            return;
        }
        const inner = picked || fallback;
        const next = v.slice(0, start) + before + inner + after + v.slice(end);
        emit(next, start + before.length, start + before.length + inner.length);
    };

    // "- " at the start of each picked line; toggles off if every line has it.
    const linePrefix = (makePrefix, test) => {
        const { v, start, end } = sel();
        const lineStart = v.lastIndexOf('\n', start - 1) + 1;
        const lineEndIdx = v.indexOf('\n', end);
        const lineEnd = lineEndIdx === -1 ? v.length : lineEndIdx;
        const lines = v.slice(lineStart, lineEnd).split('\n');
        const allOn = lines.every((l) => test.test(l));
        const nextLines = lines.map((l, i) => (allOn ? l.replace(test, '') : makePrefix(i) + l.replace(/^(\s*([-*•]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?|#{1,3}\s+))/, '')));
        const block = nextLines.join('\n');
        const next = v.slice(0, lineStart) + block + v.slice(lineEnd);
        emit(next, lineStart + block.length);
    };

    const insertLink = () => {
        const { v, start, end } = sel();
        const picked = v.slice(start, end);
        if (/^https?:\/\/\S+$/i.test(picked)) {
            const next = `${v.slice(0, start)}[link text](${picked})${v.slice(end)}`;
            emit(next, start + 1, start + 10);
            return;
        }
        const text = picked || 'link text';
        const next = `${v.slice(0, start)}[${text}](https://)${v.slice(end)}`;
        const urlAt = start + text.length + 3;
        emit(next, urlAt, urlAt + 8);
    };

    const insertCode = () => {
        const { v, start, end } = sel();
        if (v.slice(start, end).includes('\n')) {
            const next = `${v.slice(0, start)}\n\`\`\`\n${v.slice(start, end)}\n\`\`\`\n${v.slice(end)}`;
            emit(next, start + 5, end + 5);
        } else wrap('`', '`', 'code');
    };

    const actions = {
        bold: () => wrap('**', '**', 'bold text'),
        italic: () => wrap('*', '*', 'italic text'),
        strike: () => wrap('~~', '~~', 'struck text'),
        heading: () => linePrefix(() => '## ', /^##\s+/),
        bullet: () => linePrefix(() => '- ', /^\s*[-*•]\s+(?!\[[ xX]\])/),
        numbered: () => linePrefix((i) => `${i + 1}. `, /^\s*\d+[.)]\s+/),
        task: () => linePrefix(() => '- [ ] ', /^\s*[-*•]\s+\[[ xX]\]\s+/),
        quote: () => linePrefix(() => '> ', /^>\s?/),
        link: insertLink,
        code: insertCode,
    };

    const imageCount = (value.match(IMAGE_MD) || []).length;

    const uploadFiles = useCallback(async (fileList) => {
        if (!canImage) return;
        const files = Array.from(fileList || []).filter((f) => (f.type || '').startsWith('image/'));
        if (!files.length) { setError('Only images can be added here.'); return; }
        const room = Math.max(0, maxImages - (valueRef.current.match(IMAGE_MD) || []).length);
        if (room === 0) { setError(`You can add up to ${maxImages} photos.`); return; }
        const take = files.slice(0, room);
        if (files.length > room) setError(`Only ${room} more ${room === 1 ? 'photo fits' : 'photos fit'}; the rest were skipped.`);

        // Drop a placeholder at the cursor for each photo so the spot is kept.
        const { start, end } = sel();
        const tokens = take.map((f, i) => ({ f, token: `![Uploading ${altFromName(f.name)}…](uploading:${Date.now()}-${i})` }));
        const v0 = valueRef.current;
        const before = v0.slice(0, start);
        const lines = before.split('\n');
        const cur = lines[lines.length - 1];
        const prev = lines.length > 1 ? lines[lines.length - 2] : '';
        let lead = '\n';
        if (!before.trim()) lead = '';
        else if (cur.trim()) lead = IMAGE_LINE.test(cur) ? '\n' : '\n\n';
        else if (!prev.trim() || IMAGE_LINE.test(prev)) lead = '';
        const after = v0.slice(end);
        const trail = after.startsWith('\n') ? '' : '\n';
        const insert = lead + tokens.map((t) => t.token).join('\n') + trail;
        emit(v0.slice(0, start) + insert + v0.slice(end), start + insert.length);
        setUploads((n) => n + take.length);

        await Promise.all(tokens.map(async ({ f, token }) => {
            let replacement = '';
            try {
                if (!ALLOWED_IMAGE_TYPES.includes((f.type || '').toLowerCase()) && !/heic|heif/i.test(f.type)) {
                    throw new Error('Use a JPG, PNG, WebP, GIF or AVIF image.');
                }
                const ready = await prepareImage(f);
                const url = await onImageUpload(ready);
                const href = typeof url === 'string' ? url : url?.url;
                if (!href) throw new Error('The photo did not upload. Check your connection and try again.');
                replacement = `![${altFromName(f.name)}](${href})`;
            } catch (err) {
                setError(err?.message || 'The photo did not upload.');
            } finally {
                const cur = valueRef.current;
                const at = cur.indexOf(token);
                if (at !== -1) {
                    const tail = cur.slice(at + token.length);
                    const next = cur.slice(0, at) + replacement + (replacement ? tail : tail.replace(/^\n/, ''));
                    onChange(next);
                    valueRef.current = next;
                }
                setUploads((n) => n - 1);
            }
        }));
    }, [canImage, maxImages, onChange, onImageUpload]); // eslint-disable-line react-hooks/exhaustive-deps

    const removeImage = (raw) => {
        const v = valueRef.current;
        const at = v.indexOf(raw);
        if (at === -1) return;
        let tail = v.slice(at + raw.length);
        if (tail.startsWith('\n') && (at === 0 || v[at - 1] === '\n')) tail = tail.slice(1);
        onChange(v.slice(0, at) + tail);
    };

    const onKeyDown = (e) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key === 'Enter') {
            e.preventDefault();
            if (withSubmit && canSubmit) onSubmit();
            return;
        }
        if (mod && !e.shiftKey && !e.altKey) {
            const k = e.key.toLowerCase();
            if (k === 'b') { e.preventDefault(); actions.bold(); return; }
            if (k === 'i') { e.preventDefault(); actions.italic(); return; }
            if (k === 'k') { e.preventDefault(); actions.link(); return; }
        }
        if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); return; }
        // Enter inside a list starts the next item; Enter on an empty item ends the list.
        if (e.key === 'Enter' && !e.shiftKey && !mod) {
            const { v, start, end } = sel();
            if (start !== end) return;
            const lineStart = v.lastIndexOf('\n', start - 1) + 1;
            const line = v.slice(lineStart, start);
            const m = /^(\s*)([-*•]\s+\[[ xX]\]\s+|[-*•]\s+|(\d+)([.)])\s+|>\s?)(.*)$/.exec(line);
            if (!m) return;
            e.preventDefault();
            if (!m[5].trim()) {
                const next = v.slice(0, lineStart) + v.slice(start);
                emit(next, lineStart);
                return;
            }
            let marker = m[2];
            if (m[3]) marker = `${Number(m[3]) + 1}${m[4]} `;
            else if (/\[[ xX]\]/.test(marker)) marker = marker.replace(/\[[xX]\]/, '[ ]');
            const ins = `\n${m[1]}${marker}`;
            emit(v.slice(0, start) + ins + v.slice(end), start + ins.length);
        }
    };

    const onPaste = (e) => {
        if (!canImage) return;
        const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
        if (files.length) { e.preventDefault(); void uploadFiles(files); return; }
        // Pasting a link over selected words makes a [words](link).
        const text = e.clipboardData?.getData('text/plain') || '';
        const { v, start, end } = sel();
        if (start !== end && /^https?:\/\/\S+$/i.test(text.trim()) && !/\n/.test(v.slice(start, end))) {
            e.preventDefault();
            const next = `${v.slice(0, start)}[${v.slice(start, end)}](${text.trim()})${v.slice(end)}`;
            emit(next, next.length - v.length + end);
        }
    };

    const hasDraggedFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');

    const images = [...value.matchAll(IMAGE_MD)].map((m) => ({ raw: m[0], alt: m[1], src: m[2] }));
    const length = value.length;
    const nearLimit = maxLength && length > maxLength * 0.85;
    const canSubmit = Boolean(value.trim()) && uploads === 0 && !busy && !(maxLength && length > maxLength);

    return (
        <div
            className={`rte${focused ? ' is-focused' : ''}${dragging ? ' is-dragging' : ''}`}
            onDragEnter={(e) => { if (canImage && hasDraggedFiles(e)) { e.preventDefault(); setDragging(true); } }}
            onDragOver={(e) => { if (canImage && hasDraggedFiles(e)) e.preventDefault(); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
            onDrop={(e) => {
                if (!canImage || !hasDraggedFiles(e)) return;
                e.preventDefault();
                setDragging(false);
                setMode('write');
                void uploadFiles(e.dataTransfer.files);
            }}
        >
            <div className="rte-bar" role="toolbar" aria-label="Formatting">
                <div className="rte-tools">
                    <Tool icon={Bold} label="Bold" keys={`${MOD}+B`} onClick={actions.bold} disabled={mode !== 'write'} />
                    <Tool icon={Italic} label="Italic" keys={`${MOD}+I`} onClick={actions.italic} disabled={mode !== 'write'} />
                    <Tool icon={Strikethrough} label="Strikethrough" onClick={actions.strike} disabled={mode !== 'write'} />
                    <span className="rte-sep" aria-hidden="true" />
                    <Tool icon={Heading2} label="Heading" onClick={actions.heading} disabled={mode !== 'write'} />
                    <Tool icon={List} label="Bulleted list" onClick={actions.bullet} disabled={mode !== 'write'} />
                    <Tool icon={ListOrdered} label="Numbered list" onClick={actions.numbered} disabled={mode !== 'write'} />
                    <Tool icon={ListChecks} label="Checklist" onClick={actions.task} disabled={mode !== 'write'} />
                    <Tool icon={Quote} label="Quote" onClick={actions.quote} disabled={mode !== 'write'} />
                    <span className="rte-sep" aria-hidden="true" />
                    <Tool icon={Link2} label="Link" keys={`${MOD}+K`} onClick={actions.link} disabled={mode !== 'write'} />
                    <Tool icon={Code} label="Code" onClick={actions.code} disabled={mode !== 'write'} />
                </div>
                {canImage && (
                    <button type="button" className="rte-photo" onClick={() => fileRef.current?.click()} disabled={imageCount >= maxImages}
                        aria-label={`Add photos (up to ${maxImages})`} title={`Add photos (up to ${maxImages})`}>
                        <ImagePlus size={17} strokeWidth={2.2} /><span>Photo</span>
                    </button>
                )}
                <div className="rte-modes" role="tablist" aria-label="Write or preview">
                    <button type="button" role="tab" aria-label="Write" aria-selected={mode === 'write'} className={mode === 'write' ? 'is-on' : ''} onClick={() => setMode('write')}>
                        <PencilLine size={14} /> <span>Write</span>
                    </button>
                    <button type="button" role="tab" aria-label="Preview" aria-selected={mode === 'preview'} className={mode === 'preview' ? 'is-on' : ''} onClick={() => setMode('preview')}>
                        <Eye size={14} /> <span>Preview</span>
                    </button>
                </div>
            </div>

            {mode === 'write' ? (
                <textarea
                    ref={taRef}
                    className="rte-input"
                    name="rich_text_editor"
                    aria-label={label}
                    aria-describedby={hintId}
                    rows={minRows}
                    value={value}
                    placeholder={placeholder}
                    onChange={(e) => onChange(maxLength ? e.target.value.slice(0, maxLength) : e.target.value)}
                    onKeyDown={onKeyDown}
                    onPaste={onPaste}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                />
            ) : (
                <div className="rte-preview">
                    {value.trim() ? <Markdown text={value.replace(/!\[[^\]]*\]\(uploading:[^)]*\)/g, '')} /> : <p className="rte-empty">Nothing to preview yet.</p>}
                </div>
            )}

            {images.length > 0 && mode === 'write' && (
                <div className="rte-tray" aria-label="Photos in this post">
                    {images.map((img, idx) => {
                        const pending = img.src.startsWith('uploading:');
                        return (
                            <div key={`${idx}-${img.src}`} className={`rte-thumb${pending ? ' is-pending' : ''}`}>
                                {pending ? <Loader2 size={18} className="rte-spin" aria-label="Uploading" /> : <img src={img.src} alt={img.alt} />}
                                {!pending && (
                                    <button type="button" className="rte-thumb-x" onClick={() => removeImage(img.raw)} aria-label={`Remove ${img.alt || 'photo'}`}>
                                        <X size={12} strokeWidth={3} />
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {dragging && <div className="rte-drop" aria-hidden="true"><ImagePlus size={22} /> Drop photos to add them</div>}

            {error && <div className="rte-error" role="alert">{error}</div>}

            <div className="rte-foot">
                <span id={hintId} className="rte-hint">
                    {uploads > 0
                        ? <><Loader2 size={13} className="rte-spin" /> Uploading {uploads} {uploads === 1 ? 'photo' : 'photos'}…</>
                        : <span className="rte-kbd-hint">{canImage ? 'Paste or drop photos · ' : ''}<kbd>{MOD}</kbd>+<kbd>Enter</kbd> to {withSubmit ? submitLabel.toLowerCase() : 'finish'}</span>}
                    {nearLimit && <span className={`rte-count${length > maxLength ? ' is-over' : ''}`}>{length.toLocaleString()} / {maxLength.toLocaleString()}</span>}
                </span>
                {(onCancel || withSubmit) && (
                    <span className="rte-actions">
                        {onCancel && <button type="button" className="rte-btn" onClick={onCancel}>Cancel</button>}
                        {withSubmit && (
                            <button type="button" className="rte-btn rte-btn-primary" onClick={() => canSubmit && onSubmit()} disabled={!canSubmit}>
                                {busy ? <Loader2 size={14} className="rte-spin" /> : null}{submitLabel}
                            </button>
                        )}
                    </span>
                )}
            </div>

            {canImage && (
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif"
                    multiple
                    hidden
                    onChange={(e) => { void uploadFiles(e.target.files); e.target.value = ''; }}
                />
            )}
        </div>
    );
};

export default RichTextEditor;
