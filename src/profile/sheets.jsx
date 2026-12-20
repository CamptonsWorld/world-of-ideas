// Editors for the profile showcase: links, proof, work, teammate asks and team badges.
import React, { useMemo, useState } from 'react';
import { Copy, Check, Github, Trash2, ArrowUp, ShieldCheck, Upload, X } from 'lucide-react';
import { Button, Avatar } from '../redesign/ui';
import { Sheet, Field } from '../redesign/club/shared';
import '../redesign/club/team.css';
import * as api from './api';
import { LinkIcon, ProofChip, useAction } from './parts';
import { kindInfo, linkKind, prettyUrl, profileLink, PROOF_TEXT, WORK_KINDS } from './linkKinds';
import { BADGES } from './badges';
import SkillInput from '../components/SkillInput';

const footer = (children) => (
    <div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end', borderTop: '1px solid var(--line)' }}>{children}</div>
);

const CopyBox = ({ value, label }) => {
    const [done, setDone] = useState(false);
    const copy = async () => {
        try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* the text is selectable anyway */ }
    };
    return (
        <div className="pf-code" aria-label={label}>
            <code>{value}</code>
            <button type="button" className="pf-mini" onClick={copy}>{done ? <Check size={12} /> : <Copy size={12} />}{done ? 'Copied' : 'Copy'}</button>
        </div>
    );
};

// ---------------------------------------------------------------------------
// Links: add, remove, reorder, and open the proof steps for one.
// ---------------------------------------------------------------------------
export const LinksSheet = ({ links, onClose, onChanged, onProve, toast }) => {
    const [url, setUrl] = useState('');
    const [label, setLabel] = useState('');
    const [run, busy] = useAction(toast);
    const full = api.normalizeUrl(url);
    const kind = url.trim() ? linkKind(full) : null;
    const full12 = links.length >= 12;

    const add = async () => {
        const row = await run(() => api.addLink({ url, label: label.trim(), position: links.length + 1 }), 'Link added.');
        if (row) {
            setUrl(''); setLabel('');
            await onChanged();
            if (row.proof_status !== 'proven' && kindInfo(row.kind).check !== 'none') onProve(row);
        }
    };
    const move = async (i) => {
        const ids = links.map((l) => l.id);
        [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
        if (await run(() => api.reorderLinks(ids))) await onChanged();
    };
    const remove = async (l) => {
        if (!window.confirm(`Remove ${l.label || prettyUrl(l.url)} from your profile?`)) return;
        if (await run(() => api.deleteLink(l.id), 'Link removed.')) await onChanged();
    };

    return (
        <Sheet title="Your links" onClose={onClose} footer={footer(<Button onClick={onClose}>Done</Button>)}>
            <p className="ds-small" style={{ marginTop: 0 }}>
                Add your GitHub, website, portfolio or socials. We check the ones we can, so people know they're really yours. Up to 12.
            </p>
            {links.length > 0 && (
                <div className="pf-manage">
                    {links.map((l, i) => (
                        <div key={l.id} className="pf-manage-row">
                            <LinkIcon kind={l.kind} size={28} />
                            <span className="pf-link-text">
                                <strong>{l.label || kindInfo(l.kind).label}</strong>
                                <span>{prettyUrl(l.url)}</span>
                            </span>
                            {l.proof_status === 'proven'
                                ? <ProofChip item={l} compact />
                                : <button type="button" className="pf-mini" onClick={() => onProve(l)}><ShieldCheck size={12} />Prove</button>}
                            <button type="button" className="pf-mini" disabled={busy || i === 0} onClick={() => move(i)} aria-label="Move up"><ArrowUp size={12} /></button>
                            <button type="button" className="pf-mini" disabled={busy} onClick={() => remove(l)} aria-label="Remove"><Trash2 size={12} /></button>
                        </div>
                    ))}
                </div>
            )}
            {full12 ? <p className="ds-muted">You have 12 links, the most a profile can show. Remove one to add another.</p> : (
                <>
                    <Field label="Add a link" hint={kind ? `Looks like ${kindInfo(kind).label}.` : 'For example github.com/yourname or yoursite.com'}>
                        <input className="ts-input" value={url} inputMode="url" autoComplete="url" maxLength={500}
                            placeholder="https://" onChange={(e) => setUrl(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) void add(); }} />
                    </Field>
                    <Field label="Label (optional)">
                        <input className="ts-input" value={label} maxLength={60} placeholder={kind ? kindInfo(kind).label : 'My portfolio'} onChange={(e) => setLabel(e.target.value)} />
                    </Field>
                    <Button kind="primary" disabled={busy || !url.trim()} onClick={add}>Add link</Button>
                </>
            )}
        </Sheet>
    );
};

// ---------------------------------------------------------------------------
// Proof steps for one link or piece of work.
// ---------------------------------------------------------------------------
const isGithubUrl = (u) => linkKind(u || '') === 'github';

export const ProveSheet = ({ target, item, showcase, userId, onClose, onChanged, onAsk, onEditWork, toast }) => {
    const [run, busy] = useAction(toast);
    const [result, setResult] = useState(null);
    const code = showcase?.proof_code || '';
    const login = showcase?.github_login || '';
    const link = profileLink(userId);
    const kind = target === 'link' ? item.kind : null;
    const k = kindInfo(kind);
    const proven = (result?.ok || item.proof_status === 'proven');

    const check = async () => {
        setResult(null);
        const out = await run(() => api.checkProof(target, item.id));
        if (out) {
            setResult(out);
            if (out.ok || out.status === 'proven') await onChanged();
        }
    };
    const connect = () => run(() => api.connectGithub(userId));

    const github = (target === 'link' && kind === 'github') || (target === 'work' && isGithubUrl(item.url));
    const pageSteps = (
        <>
            <p className="ds-small" style={{ margin: '0 0 6px' }}>Add your profile link to that page:</p>
            <CopyBox value={link} label="Your profile link" />
            <p className="ds-small" style={{ margin: '10px 0 6px' }}>Or paste your proof code anywhere on it (you can take it off after):</p>
            {code && <CopyBox value={code} label="Your proof code" />}
        </>
    );

    let body;
    if (target === 'link' && k.check === 'none') {
        body = (
            <>
                <p className="ds-muted" style={{ marginTop: 0 }}>
                    {k.label} blocks automatic checks, so this link stays listed without proof for now.
                    {kind === 'linkedin' && ' We plan to add LinkedIn\u2019s own verification later.'}
                </p>
                <p className="ds-small">Tip: put your World of Ideas profile link on your {k.label} profile so people can check both ways.</p>
                <CopyBox value={link} label="Your profile link" />
            </>
        );
    } else if (target === 'link') {
        body = (
            <>
                {github && (
                    <div style={{ marginBottom: 'var(--s4)' }}>
                        <p className="ds-muted" style={{ marginTop: 0 }}>
                            {login
                                ? <>You signed in with GitHub as <strong>@{login}</strong>. Links to that account are proven straight away.</>
                                : 'Fastest: connect your GitHub account. Links to it are proven straight away.'}
                        </p>
                        {!login && <Button kind="secondary" disabled={busy} onClick={connect}><Github size={15} />Connect GitHub</Button>}
                        <p className="ds-small" style={{ margin: 'var(--s3) 0 0' }}>Or put your proof code in your GitHub bio or profile README, then check.</p>
                        {code && <div style={{ marginTop: 6 }}><CopyBox value={code} label="Your proof code" /></div>}
                    </div>
                )}
                {!github && k.check === 'bio' && (
                    <>
                        <p className="ds-small" style={{ margin: '0 0 6px' }}>Put your proof code or profile link in your {k.label} bio:</p>
                        {code && <CopyBox value={code} label="Your proof code" />}
                    </>
                )}
                {!github && k.check === 'page' && pageSteps}
                {kind === 'website' && code && (
                    <p className="ds-small" style={{ margin: 'var(--s3) 0 0' }}>
                        Own the domain? You can add a DNS TXT record with your proof code instead, on the domain itself or on <code>_worldofideas.{prettyUrl(item.url).split('/')[0]}</code>.
                    </p>
                )}
            </>
        );
    } else {
        body = (
            <>
                <ol className="pf-how">
                    <li>
                        <strong>Link it to an idea you worked on here.</strong>{' '}
                        {item.idea_id
                            ? 'It\u2019s linked. It counts once you\u2019re the idea\u2019s author, on its crew, or have confirmed work on it.'
                            : <button type="button" className="pf-linkbtn" onClick={() => onEditWork(item)}>Pick the idea</button>}
                    </li>
                    {github && (
                        <li>
                            <strong>Show it\u2019s your GitHub repository.</strong>{' '}
                            {login ? `You signed in with GitHub as @${login}. Check now looks at whether you own it or contributed to it.` : 'Connect GitHub, then check: we look at whether you own it or contributed to it.'}
                            {!login && <div style={{ marginTop: 6 }}><Button kind="secondary" size="sm" disabled={busy} onClick={connect}><Github size={14} />Connect GitHub</Button></div>}
                        </li>
                    )}
                    {item.url && !github && (
                        <li><strong>Add your profile link or proof code to the page,</strong> then check.<div style={{ marginTop: 6 }}>{pageSteps}</div></li>
                    )}
                    <li>
                        <strong>Ask two teammates to confirm.</strong> When two people who worked with you say yes, it&apos;s proven.{' '}
                        <button type="button" className="pf-linkbtn" onClick={() => onAsk(item)}>Ask a teammate</button>
                    </li>
                </ol>
            </>
        );
    }

    const canCheck = !(target === 'link' && k.check === 'none') && !(target === 'work' && !item.url && !item.idea_id);
    return (
        <Sheet title={`Prove ${item.label || item.title || k.label}`} onClose={onClose}
            footer={footer(<>
                <Button onClick={onClose}>{proven ? 'Done' : canCheck ? 'Later' : 'Got it'}</Button>
                {canCheck && !proven && <Button kind="primary" disabled={busy} onClick={check}>{busy ? 'Checking\u2026' : 'Check now'}</Button>}
            </>)}>
            {proven && <div className="pf-result is-ok"><Check size={14} style={{ verticalAlign: '-2px' }} /> Proven: {PROOF_TEXT[result?.method || item.proof_method] || 'it checks out'}.</div>}
            {result && !result.ok && result.status !== 'proven' && <div className="pf-result is-no">{result.detail || 'We couldn\u2019t prove it yet.'}</div>}
            {body}
        </Sheet>
    );
};

// ---------------------------------------------------------------------------
// Add or edit a piece of work.
// ---------------------------------------------------------------------------
const toMonth = (d) => (d ? String(d).slice(0, 7) : '');
const fromMonth = (m) => (m ? `${m}-01` : null);

export const WorkSheet = ({ item, ideas, userId, onClose, onSaved, toast }) => {
    const [form, setForm] = useState(() => ({
        kind: item?.kind || 'project', title: item?.title || '', summary: item?.summary || '', url: item?.url || '',
        image_url: item?.image_url || '', role: item?.role || '', started: toMonth(item?.started_on), ended: toMonth(item?.ended_on),
        skills: (item?.skills || []).join(', '), idea_id: item?.idea_id || null, idea_title: item?.idea_title || '', featured: !!item?.featured,
    }));
    const [ideaQuery, setIdeaQuery] = useState('');
    const [run, busy] = useAction(toast);
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));

    const mine = useMemo(() => (ideas || []).filter((i) => String(i.author_id) === String(userId)), [ideas, userId]);
    const ideaMatches = useMemo(() => {
        const q = ideaQuery.trim().toLowerCase();
        const pool = q ? (ideas || []).filter((i) => String(i.title || '').toLowerCase().includes(q)) : mine;
        return pool.slice(0, 6);
    }, [ideaQuery, ideas, mine]);
    const linked = form.idea_id
        ? ((ideas || []).find((i) => String(i.id) === String(form.idea_id)) || { id: form.idea_id, title: form.idea_title || 'Linked idea' })
        : null;

    const upload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        const url = await run(() => api.uploadWorkImage(file, userId));
        if (url) setForm((f) => ({ ...f, image_url: url }));
    };

    const save = async () => {
        const row = {
            id: item?.id, kind: form.kind, title: form.title.trim(), summary: form.summary.trim(), url: form.url.trim() || null,
            image_url: form.image_url.trim() || null, role: form.role.trim() || null,
            started_on: fromMonth(form.started), ended_on: fromMonth(form.ended),
            skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8),
            idea_id: form.idea_id || null, featured: form.featured,
        };
        const saved = await run(() => api.saveWork(row), item?.id ? 'Saved.' : 'Added to your work.');
        if (saved) onSaved(saved);
    };

    const valid = form.title.trim().length >= 2 && (!form.url.trim() || /^(https?:\/\/)?[^\s/]+\.[^\s]+/i.test(form.url.trim()));
    return (
        <Sheet title={item?.id ? 'Edit work' : 'Add work'} onClose={onClose}
            footer={footer(<>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || !valid} onClick={save}>{item?.id ? 'Save' : 'Add'}</Button>
            </>)}>
            <Field label="What is it?">
                <select className="ts-select" value={form.kind} onChange={set('kind')}>
                    {Object.entries(WORK_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
            </Field>
            <Field label="Title"><input className="ts-input" value={form.title} maxLength={90} onChange={set('title')} placeholder="Solar water pump for the community garden" /></Field>
            <Field label="What you did" hint={`${form.summary.length}/600`}>
                <textarea className="ts-textarea" value={form.summary} maxLength={600} onChange={set('summary')} placeholder="What it is, what you did, and what came of it." />
            </Field>
            <Field label="Your role (optional)"><input className="ts-input" value={form.role} maxLength={60} onChange={set('role')} placeholder="Lead builder" /></Field>
            <div className="pf-twocol">
                <Field label="Started"><input className="ts-input" type="month" value={form.started} onChange={set('started')} /></Field>
                <Field label="Finished"><input className="ts-input" type="month" value={form.ended} onChange={set('ended')} /></Field>
            </div>
            <Field label="Link (optional)" hint="A repo, live site, video, paper or write-up. Proof checks use it.">
                <input className="ts-input" value={form.url} inputMode="url" maxLength={500} onChange={set('url')} placeholder="https://" />
            </Field>
            <Field label="Picture (optional)">
                <div className="pf-imgpick">
                    {form.image_url && <img src={form.image_url} alt="" />}
                    <label className="ds-btn ds-btn-secondary is-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />{form.image_url ? 'Change' : 'Upload'}
                        <input type="file" accept="image/*" hidden onChange={upload} />
                    </label>
                    {form.image_url && <button type="button" className="pf-mini" onClick={() => setForm((f) => ({ ...f, image_url: '' }))}><X size={12} />Remove</button>}
                </div>
            </Field>
            <Field label="Skills used (optional)" hint="Separate with commas. Up to 8."><SkillInput className="ts-input" ariaLabel="Skills used" value={form.skills} onChange={set('skills')} placeholder="Solar installation, Plumbing, Hardware and sensors" /></Field>
            <Field label="Idea on World of Ideas (optional)" hint="Linking an idea you worked on proves this piece of work.">
                {linked ? (
                    <div className="ds-row" style={{ '--gap': '8px' }}>
                        <strong style={{ flex: 1, minWidth: 0 }}>{linked.title}</strong>
                        <button type="button" className="pf-mini" onClick={() => setForm((f) => ({ ...f, idea_id: null }))}><X size={12} />Unlink</button>
                    </div>
                ) : (
                    <>
                        <input className="ts-input" value={ideaQuery} onChange={(e) => setIdeaQuery(e.target.value)} placeholder={mine.length ? 'Search, or pick one of yours below' : 'Search ideas'} />
                        {ideaMatches.length > 0 && (
                            <div className="pf-people" style={{ marginTop: 6 }}>
                                {ideaMatches.map((i) => (
                                    <button key={i.id} type="button" className="ts-option" style={{ padding: '8px 10px' }} onClick={() => setForm((f) => ({ ...f, idea_id: i.id, idea_title: i.title }))}>{i.title}</button>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </Field>
            <label className="ds-row" style={{ '--gap': '8px', fontSize: 'var(--t-sm)' }}>
                <input type="checkbox" checked={form.featured} onChange={set('featured')} />
                Feature it at the top of my profile (up to 3)
            </label>
        </Sheet>
    );
};

// ---------------------------------------------------------------------------
// Ask a teammate to confirm a piece of work.
// ---------------------------------------------------------------------------
export const AskSheet = ({ item, people, selfId, onClose, onChanged, toast }) => {
    const [q, setQ] = useState('');
    const [run, busy] = useAction(toast);
    const asked = new Set([...(item.asked || []).map((a) => a.id), ...(item.confirmed || []).map((c) => c.id)]);
    const list = useMemo(() => {
        const term = q.trim().toLowerCase();
        return (people || [])
            .filter((p) => p?.id && String(p.id) !== String(selfId))
            .filter((p) => !term || `${p.display_name || ''} ${p.username || ''}`.toLowerCase().includes(term))
            .slice(0, 30);
    }, [people, q, selfId]);
    const ask = async (p) => {
        if (await run(() => api.askConfirmation(item.id, p.id), `Asked ${p.display_name || p.username}. They'll get a notification.`)) await onChanged();
    };
    return (
        <Sheet title="Ask a teammate" onClose={onClose} footer={footer(<Button onClick={onClose}>Done</Button>)}>
            <p className="ds-small" style={{ marginTop: 0 }}>
                Ask people who worked on <strong>{item.title}</strong> with you. When two say yes, it&apos;s proven. Accounts newer than a week can&apos;t confirm yet.
            </p>
            <Field label="Find a member">
                <input className="ts-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or username" autoFocus />
            </Field>
            <div className="pf-people">
                {list.map((p) => {
                    const done = asked.has(p.id);
                    const status = (item.confirmed || []).some((c) => c.id === p.id) ? 'Confirmed' : (item.asked || []).find((a) => a.id === p.id)?.status === 'declined' ? 'Said no' : 'Asked';
                    return (
                        <div key={p.id} className="pf-person">
                            <Avatar src={p.avatar || p.avatar_url} name={p.display_name || p.username} size={30} />
                            <span>{p.display_name || p.username}</span>
                            {done ? <span className="ds-small">{status}</span>
                                : <Button size="sm" disabled={busy} onClick={() => ask(p)}>Ask</Button>}
                        </div>
                    );
                })}
                {list.length === 0 && <p className="ds-small">No one matches that name.</p>}
            </div>
        </Sheet>
    );
};

// ---------------------------------------------------------------------------
// Admins give team badges (founder, launch crew, hub lead, bug hunter, guide author).
// ---------------------------------------------------------------------------
export const GiveBadgeSheet = ({ person, has, onClose, onChanged, toast }) => {
    const staffKeys = Object.entries(BADGES).filter(([, b]) => b.staff).map(([k]) => k);
    const [key, setKey] = useState(staffKeys.find((k) => !has.includes(k)) || staffKeys[0]);
    const [note, setNote] = useState('');
    const [run, busy] = useAction(toast);
    const give = async () => {
        if (await run(() => api.giveBadge(person.id, key, note.trim()), 'Badge given.')) { await onChanged(); onClose(); }
    };
    return (
        <Sheet title={`Give ${person.display_name || person.username} a team badge`} onClose={onClose}
            footer={footer(<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={busy || has.includes(key)} onClick={give}>Give badge</Button></>)}>
            <div className="ts-options" role="radiogroup" aria-label="Badge">
                {staffKeys.map((k) => (
                    <button key={k} type="button" className="ts-option" aria-pressed={key === k} disabled={has.includes(k)} onClick={() => setKey(k)}>
                        {BADGES[k].name}{has.includes(k) ? ' (has it)' : ''}<small>{BADGES[k].description}</small>
                    </button>
                ))}
            </div>
            <Field label="Why (optional, shown on the badge)">
                <input className="ts-input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="Found the login bug before launch" />
            </Field>
        </Sheet>
    );
};
