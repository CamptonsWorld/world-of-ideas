// Club files: uploads and links, grouped by folder.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Link2, Upload, Trash2, ShieldAlert, Globe, Lock } from 'lucide-react';
import { Card, Button, Chip, Empty, Item, List, Sheet, timeAgo } from '../ui';
import * as api from '../../team/teamApi';
import { nameOf, RemoveSheet, Field } from './shared';

const host = (u) => { try { return new URL(u).hostname; } catch { return 'Link'; } };
const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);

const LinkSheet = ({ folders, onClose, onSave, busy, file }) => {
    const [name, setName] = useState(file?.name || '');
    const [url, setUrl] = useState('');
    const [folder, setFolder] = useState('');
    const [description, setDescription] = useState('');
    const [isPublic, setIsPublic] = useState(false);
    const isUpload = !!file;
    return (
        <Sheet title={isUpload ? 'Upload a file' : 'Add a link'} onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || (!isUpload && (!name.trim() || !/^https:\/\//i.test(url.trim())))}
                    onClick={() => onSave({ name: name.trim(), url: url.trim(), folder: folder.trim(), description: description.trim(), isPublic })}>
                    {isUpload ? (busy ? 'Uploading…' : 'Upload') : 'Add link'}
                </Button>
            </div>}>
            {isUpload
                ? <p className="ds-small" style={{ marginTop: 0 }}>{file.name} · {size(file.size)}</p>
                : (<>
                    <Field label="Name"><input className="ts-input" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} /></Field>
                    <Field label="Link" hint="Starts with https://"><input className="ts-input" value={url} inputMode="url" onChange={(e) => setUrl(e.target.value)} /></Field>
                </>)}
            <Field label="Folder (optional)">
                <input className="ts-input" value={folder} maxLength={60} list="ts-folders" onChange={(e) => setFolder(e.target.value)} placeholder="e.g. Plans, Photos, Guides" />
                <datalist id="ts-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
            </Field>
            <Field label="Description (optional)"><input className="ts-input" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} /></Field>
            <label className="ds-row" style={{ '--gap': '8px' }}>
                <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
                Visitors can see it too (public clubs only)
            </label>
        </Sheet>
    );
};

const FilesTab = ({ ctx }) => {
    const { club, isMember, canLead, canModerate, user, rules, run, busy, toast } = ctx;
    const [files, setFiles] = useState(null);
    const [adding, setAdding] = useState(null); // 'link' | File
    const [removing, setRemoving] = useState(null);
    const input = useRef(null);
    const load = useCallback(async () => setFiles(await api.getFiles(club.id).catch(() => [])), [club.id]);
    useEffect(() => { void load(); }, [load]);

    if (!files) return <div className="ds-muted">Loading…</div>;
    const folders = [...new Set(files.map((f) => f.folder).filter(Boolean))].sort();
    const groups = [['', files.filter((f) => !f.folder)], ...folders.map((f) => [f, files.filter((x) => x.folder === f)])].filter(([, rows]) => rows.length);

    const openFile = async (f) => {
        try { window.open(await api.fileUrl(f), '_blank', 'noopener,noreferrer'); } catch (e) { toast(e.message, true); }
    };
    const pick = (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        if (!api.FILE_TYPES[f.type]) { toast('That file type isn\u2019t allowed. Use PDF, images, Office files, CSV, text or Markdown.', true); return; }
        if (f.size > api.MAX_FILE_BYTES) { toast('Files can be up to 10 MB.', true); return; }
        setAdding(f);
    };
    const save = async (opts) => {
        const ok = adding === 'link'
            ? await run(() => api.addLink(club.id, opts), 'Link added.')
            : await run(() => api.uploadFile(club.id, adding, opts), 'Uploaded.');
        if (ok) { setAdding(null); await load(); }
    };

    return (
        <div>
            {isMember && (
                <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginBottom: 'var(--s4)' }}>
                    <Button kind="primary" onClick={() => input.current?.click()}><Upload size={16} /> Upload</Button>
                    <Button onClick={() => setAdding('link')}><Link2 size={16} /> Add link</Button>
                    <input ref={input} type="file" hidden onChange={pick} accept={Object.keys(api.FILE_TYPES).join(',')} />
                    <span className="ds-small">PDF, images, Office, CSV or text, up to 10 MB.</span>
                </div>
            )}
            {files.length === 0 ? (
                <Empty icon="📁" title="No files yet">{isMember ? 'Share plans, maps, photos and guides with the club.' : 'Members share plans, maps and guides here.'}</Empty>
            ) : groups.map(([folder, rows]) => (
                <div key={folder || 'root'}>
                    {folder && <div className="ts-folder">{folder}</div>}
                    <Card flush>
                        <List>
                            {rows.map((f) => (
                                <Item key={f.id}
                                    lead={<span className="ds-item-lead">{f.kind === 'link' ? <Link2 size={18} /> : <FileText size={18} />}</span>}
                                    title={f.name}
                                    meta={[f.kind === 'link' ? host(f.url) : `${api.FILE_TYPES[f.mime_type] || 'File'} · ${size(f.size_bytes)}`,
                                        nameOf(f.uploader), timeAgo(f.created_at), f.description].filter(Boolean).join(' · ')}
                                    onClick={() => openFile(f)}
                                    trailing={<div className="ds-row" style={{ '--gap': '4px' }} onClick={(e) => e.stopPropagation()}>
                                        {f.is_public ? <Chip><Globe size={12} /> Public</Chip> : <Chip><Lock size={12} /> Members</Chip>}
                                        {(f.uploaded_by === user?.id || canLead) && (
                                            <button type="button" className="ds-iconbtn" aria-label={f.is_public ? 'Make members only' : 'Make public'}
                                                onClick={() => run(async () => { await api.updateFile(f.id, { is_public: !f.is_public }); }).then(load)}>
                                                {f.is_public ? <Lock size={15} /> : <Globe size={15} />}
                                            </button>
                                        )}
                                        {f.uploaded_by === user?.id && (
                                            <button type="button" className="ds-iconbtn" aria-label="Delete file"
                                                onClick={() => window.confirm(`Delete ${f.name}?`) && run(() => api.deleteFile(f), 'Deleted.').then(load)}><Trash2 size={15} /></button>
                                        )}
                                        {canModerate && f.uploaded_by !== user?.id && (
                                            <button type="button" className="ds-iconbtn" aria-label="Remove file" onClick={() => setRemoving(f)}><ShieldAlert size={15} /></button>
                                        )}
                                    </div>} />
                            ))}
                        </List>
                    </Card>
                </div>
            ))}
            {adding && <LinkSheet folders={folders} busy={busy} file={adding === 'link' ? null : adding} onClose={() => setAdding(null)} onSave={save} />}
            {removing && (
                <RemoveSheet what="file" rules={rules} busy={busy} onCancel={() => setRemoving(null)}
                    onRemove={async (ruleId, note) => {
                        if (await run(() => api.removeContent('file', removing.id, ruleId, note), 'File removed.')) { setRemoving(null); await load(); }
                    }} />
            )}
        </div>
    );
};

export default FilesTab;
