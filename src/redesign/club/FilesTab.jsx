// Club files and links. Links come first: pinned ones (chosen by leads) are the
// club's front door to its website, code, docs, chat or meetings. Everything
// here is public, like the rest of the club.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Link2, Upload, Trash2, ShieldAlert, Pin, PinOff } from 'lucide-react';
import { Card, Button, Empty, Item, List, Lead, Section, timeAgo } from '../ui';
import * as api from '../../team/teamApi';
import { nameOf, RemoveSheet, Field, Sheet, PublicNote, useSafeOpen, linkHost } from './shared';

const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);

const AddSheet = ({ folders, onClose, onSave, busy, file, canPin }) => {
    const [name, setName] = useState(file?.name || '');
    const [url, setUrl] = useState('');
    const [linkKind, setLinkKind] = useState('website');
    const [folder, setFolder] = useState('');
    const [description, setDescription] = useState('');
    const [pinned, setPinned] = useState(false);
    const isUpload = !!file;
    const urlOk = /^https:\/\/\S+\.\S+/i.test(url.trim());
    return (
        <Sheet title={isUpload ? 'Upload a file' : 'Add a link'} onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || (!isUpload && (!name.trim() || !urlOk))}
                    onClick={() => onSave({ name: name.trim(), url: url.trim(), folder: folder.trim(), description: description.trim(), linkKind, pinned })}>
                    {isUpload ? (busy ? 'Uploading…' : 'Upload') : 'Add link'}
                </Button>
            </div>}>
            {isUpload
                ? <p className="ds-small" style={{ marginTop: 0 }}>{file.name} · {size(file.size)}</p>
                : (<>
                    <Field label="Name" hint="Like: Our website, Code on GitHub, Weekly call"><input className="ts-input" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} /></Field>
                    <Field label="Link" hint="The full address, starting with https://. Short links (bit.ly and the like) aren't allowed.">
                        <input className="ts-input" value={url} inputMode="url" onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
                    </Field>
                    <Field label="What it is">
                        <select className="ts-select" value={linkKind} onChange={(e) => setLinkKind(e.target.value)}>
                            {Object.entries(api.LINK_KINDS).map(([id, k]) => <option key={id} value={id}>{k.icon} {k.label}</option>)}
                        </select>
                    </Field>
                </>)}
            <Field label="Folder (optional)">
                <input className="ts-input" value={folder} maxLength={60} list="ts-folders" onChange={(e) => setFolder(e.target.value)} placeholder="e.g. Plans, Photos, Guides" />
                <datalist id="ts-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
            </Field>
            <Field label="Description (optional)"><input className="ts-input" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} /></Field>
            {!isUpload && canPin && (
                <label className="ds-row" style={{ '--gap': '8px', marginBottom: 'var(--s3)' }}>
                    <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
                    Pin it to the club&apos;s home page
                </label>
            )}
            <PublicNote />
        </Sheet>
    );
};

const FilesTab = ({ ctx }) => {
    const { club, canLead, canModerate, canPost, user, rules, run, busy, toast, pulse } = ctx;
    const [files, setFiles] = useState(null);
    const [adding, setAdding] = useState(null); // 'link' | File
    const [removing, setRemoving] = useState(null);
    const [openLink, leaveNode] = useSafeOpen();
    const input = useRef(null);
    const load = useCallback(async () => setFiles(await api.getFiles(club.id).catch(() => [])), [club.id]);
    useEffect(() => { void load(); }, [load]);
    const filesPulse = pulse?.files || 0;
    useEffect(() => { if (filesPulse) void load(); }, [filesPulse, load]);

    if (!files) return <div className="ds-muted">Loading…</div>;
    const links = files.filter((f) => f.kind === 'link').sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const uploads = files.filter((f) => f.kind !== 'link');
    const folders = [...new Set(files.map((f) => f.folder).filter(Boolean))].sort();
    const groups = [['', uploads.filter((f) => !f.folder)], ...folders.map((f) => [f, uploads.filter((x) => x.folder === f)])].filter(([, rows]) => rows.length);

    const openFile = async (f) => {
        if (f.kind === 'link') { openLink(f.url); return; }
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
    const actions = (f) => (
        <div className="ds-row" style={{ '--gap': '4px' }} onClick={(e) => e.stopPropagation()}>
            {f.kind === 'link' && canLead && (
                <button type="button" className="ds-iconbtn" aria-label={f.pinned ? 'Unpin link' : 'Pin link'}
                    onClick={() => run(() => api.pinLink(f.id, !f.pinned), f.pinned ? 'Unpinned.' : 'Pinned to the club home.').then(load)}>
                    {f.pinned ? <PinOff size={15} /> : <Pin size={15} />}
                </button>
            )}
            {f.uploaded_by === user?.id && (
                <button type="button" className="ds-iconbtn" aria-label={f.kind === 'link' ? 'Delete link' : 'Delete file'}
                    onClick={() => window.confirm(`Delete ${f.name}?`) && run(() => api.deleteFile(f), 'Deleted.').then(load)}><Trash2 size={15} /></button>
            )}
            {canModerate && f.uploaded_by !== user?.id && (
                <button type="button" className="ds-iconbtn" aria-label="Remove" onClick={() => setRemoving(f)}><ShieldAlert size={15} /></button>
            )}
        </div>
    );

    return (
        <div>
            {canPost && (
                <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginBottom: 'var(--s4)' }}>
                    <Button kind="primary" onClick={() => setAdding('link')}><Link2 size={16} /> Add link</Button>
                    <Button onClick={() => input.current?.click()}><Upload size={16} /> Upload</Button>
                    <input ref={input} type="file" hidden onChange={pick} accept={Object.keys(api.FILE_TYPES).join(',')} />
                    <span className="ds-small">PDF, images, Office, CSV or text, up to 10 MB. Everything here is public.</span>
                </div>
            )}

            <Section title="Links" style={{ marginTop: 0 }}>
                {links.length === 0 ? (
                    <Card quiet><span className="ds-muted">No links yet. {canPost ? 'Add the club\u2019s website, code, shared docs, group chat or meeting room.' : ''}</span></Card>
                ) : (
                    <Card flush>
                        <List>
                            {links.map((f) => (
                                <Item key={f.id}
                                    lead={<Lead tone={f.pinned ? 'clubs' : 'guide'} icon={api.LINK_KINDS[f.link_kind]?.icon || Link2} />}
                                    title={<>{f.pinned && <Pin size={12} aria-label="Pinned" style={{ verticalAlign: '-1px', marginRight: 4 }} />}{f.name}</>}
                                    meta={[linkHost(f.url), api.LINK_KINDS[f.link_kind]?.label, f.description, nameOf(f.uploader)].filter(Boolean).join(' · ')}
                                    onClick={() => openFile(f)}
                                    trailing={actions(f)} />
                            ))}
                        </List>
                    </Card>
                )}
            </Section>

            <Section title="Files">
                {uploads.length === 0 ? (
                    <Empty icon="📁" title="No files yet">{canPost ? 'Share plans, maps, photos and guides.' : 'Members share plans, maps and guides here.'}</Empty>
                ) : groups.map(([folder, rows]) => (
                    <div key={folder || 'root'}>
                        {folder && <div className="ts-folder">{folder}</div>}
                        <Card flush>
                            <List>
                                {rows.map((f) => (
                                    <Item key={f.id}
                                        lead={<Lead tone="guide" icon={FileText} />}
                                        title={f.name}
                                        meta={[`${api.FILE_TYPES[f.mime_type] || 'File'} · ${size(f.size_bytes)}`,
                                            nameOf(f.uploader), timeAgo(f.created_at), f.description].filter(Boolean).join(' · ')}
                                        onClick={() => openFile(f)}
                                        trailing={actions(f)} />
                                ))}
                            </List>
                        </Card>
                    </div>
                ))}
            </Section>
            {adding && <AddSheet folders={folders} busy={busy} file={adding === 'link' ? null : adding} canPin={canLead} onClose={() => setAdding(null)} onSave={save} />}
            {removing && (
                <RemoveSheet what={removing.kind === 'link' ? 'link' : 'file'} rules={rules} busy={busy} onCancel={() => setRemoving(null)}
                    onRemove={async (ruleId, note) => {
                        if (await run(() => api.removeContent('file', removing.id, ruleId, note), 'Removed.')) { setRemoving(null); await load(); }
                    }} />
            )}
            {leaveNode}
        </div>
    );
};

export default FilesTab;
