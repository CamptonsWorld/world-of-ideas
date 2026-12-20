// Pieces of the Library page: item cards, the item sheet, the For You tuner and
// the suggest-a-resource form.
import React, { useState } from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, Code2, Lightbulb, Check, X } from 'lucide-react';
import { Sheet, Button, Chip, Card } from '../redesign/ui';
import { THEMES, getTheme } from '../data/categories';
import { KIND_BY_ID, KINDS, LEVELS, TRIBECODE_URL } from '../data/library/entries';
import { getFlagship } from '../data/library/flagships';
import { LENSES } from '../utils/libraryForYou';

const kindOf = (item) => (item.kind === 'flagship'
    ? { label: item.invention ? 'Flagship invention' : 'Flagship plan', icon: item.icon || '⭐' }
    : KIND_BY_ID[item.kind] || { label: item.kind, icon: '📄' });

export function ItemCard({ item, reasons, saved, onOpen, onToggleSave }) {
    const k = kindOf(item);
    const theme = getTheme(item.themes?.[0]);
    const flagship = item.kind === 'flagship';
    return (
        <Card className={`lib-card${flagship ? ' is-flagship' : ''}`} style={theme ? { '--theme': theme.color } : undefined}>
            <button type="button" className="lib-card-main" onClick={onOpen}>
                <span className="lib-card-kind"><span aria-hidden="true">{k.icon}</span>{k.label}{item.community && ' · member pick'}</span>
                <span className="lib-card-title">{item.title}</span>
                <span className="lib-card-sum">{item.summary}</span>
                {flagship && item.raise && <span className="lib-card-money">Raise {item.raise} · {item.place}</span>}
            </button>
            <div className="lib-card-foot">
                <div className="lib-card-why">
                    {(reasons || []).map((r) => <span key={r} className="lib-why">{r}</span>)}
                    {!reasons?.length && theme && <span className="lib-why is-quiet">{theme.label}</span>}
                    {item.source && !flagship && <span className="lib-why is-quiet">{item.source}</span>}
                </div>
                {onToggleSave && (
                    <button type="button" className="ds-iconbtn" onClick={onToggleSave} aria-pressed={!!saved} aria-label={saved ? `Unsave ${item.title}` : `Save ${item.title}`}>
                        {saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
                    </button>
                )}
            </div>
        </Card>
    );
}

export function ItemSheet({ item, saved, onToggleSave, onClose, onOpenPlan, onPostIdea }) {
    if (!item) return null;
    const k = kindOf(item);
    const related = (item.related || []).map(getFlagship).filter(Boolean);
    const isBuild = item.kind === 'build';
    return (
        <Sheet title={item.title} onClose={onClose} footer={(
            <div className="ds-sheet-foot ds-row ds-wrap" style={{ '--gap': '8px', padding: 'var(--s3) var(--s4)', borderTop: '1px solid var(--line)' }}>
                {item.url && <a className="ds-btn ds-btn-primary" href={item.url} target="_blank" rel="noopener noreferrer">Open {item.source || 'link'} <ExternalLink size={14} aria-hidden="true" /></a>}
                {isBuild && <a className="ds-btn ds-btn-primary" href={TRIBECODE_URL} target="_blank" rel="noopener noreferrer"><Code2 size={15} aria-hidden="true" /> Build it with TribeCode</a>}
                {isBuild && onPostIdea && <Button onClick={() => onPostIdea(item)}><Lightbulb size={15} aria-hidden="true" /> Post as an idea</Button>}
                <Button kind="ghost" onClick={onToggleSave} aria-pressed={!!saved}>{saved ? <BookmarkCheck size={15} aria-hidden="true" /> : <Bookmark size={15} aria-hidden="true" />} {saved ? 'Saved' : 'Save'}</Button>
            </div>
        )}>
            <div className="ds-stack lib-sheet" style={{ '--gap': 'var(--s3)' }} data-tone="library">
                <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                    <Chip hue="library">{k.icon} {k.label}</Chip>
                    {item.level && <Chip>{LEVELS[item.level]}</Chip>}
                    {(item.themes || []).map((t) => { const th = getTheme(t); return th ? <Chip key={t} color={th.color}>{th.label}</Chip> : null; })}
                </div>
                <p className="lib-lead" style={{ margin: 0 }}>{item.summary}</p>
                {item.source && <p className="ds-small" style={{ margin: 0 }}>From {item.source}{item.license ? ` · ${item.license}` : ''}</p>}

                {item.body && item.body.map((sec) => (
                    <section key={sec.h}>
                        <h3 className="ds-h3" style={{ marginBottom: 6 }}>{sec.h}</h3>
                        {sec.p && <p className="lib-p">{sec.p}</p>}
                        {sec.list && <ul className="lib-list">{sec.list.map((l) => <li key={l}>{l}</li>)}</ul>}
                    </section>
                ))}

                {isBuild && (
                    <>
                        <section>
                            <h3 className="ds-h3" style={{ marginBottom: 6 }}>First version should</h3>
                            <ul className="lib-list">{item.mvp.map((m) => <li key={m}>{m}</li>)}</ul>
                        </section>
                        <section>
                            <h3 className="ds-h3" style={{ marginBottom: 6 }}>Data it needs</h3>
                            <p className="lib-p">{item.data}</p>
                        </section>
                        <Card quiet>
                            <p className="lib-p" style={{ margin: 0 }}>TribeCode is where friends and their AIs build apps together. Start a tribe for this app, share the link with people who want to help, and post the finished app back here on its flagship plan. Keep it open source ({item.license}) so every town can use it.</p>
                        </Card>
                    </>
                )}

                {related.length > 0 && (
                    <section>
                        <h3 className="ds-h3" style={{ marginBottom: 6 }}>Part of these flagship plans</h3>
                        <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                            {related.map((p) => <Button key={p.slug} size="sm" onClick={() => onOpenPlan(p.slug)}>{p.icon} {p.title}</Button>)}
                        </div>
                    </section>
                )}
                {item.url && <p className="ds-small">Outside links open the organization's own site. World of Ideas does not run it or vouch for every page on it.</p>}
            </div>
        </Sheet>
    );
}

const toggle = (list, id, max) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-max));

export function TuneForYou({ prefs, onSave, onClose, signedIn }) {
    const [lenses, setLenses] = useState(prefs.lenses || []);
    const [themes, setThemes] = useState(prefs.themes || []);
    const [busy, setBusy] = useState(false);
    const save = async () => { setBusy(true); try { await onSave({ lenses, themes }); onClose(); } finally { setBusy(false); } };
    return (
        <Sheet title="Tune your For You" onClose={onClose} footer={(
            <div className="ds-row" style={{ '--gap': '8px', padding: 'var(--s3) var(--s4)', borderTop: '1px solid var(--line)', justifyContent: 'flex-end' }}>
                <Button kind="ghost" onClick={() => { setLenses([]); setThemes([]); }}>Clear</Button>
                <Button kind="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
            </div>
        )}>
            <div className="ds-stack lib-sheet" style={{ '--gap': 'var(--s4)' }}>
                <section>
                    <h3 className="ds-h3">I'm here as a… <span className="ds-small">(up to 4)</span></h3>
                    <div className="lib-pick">
                        {LENSES.map((l) => (
                            <button key={l.id} type="button" aria-pressed={lenses.includes(l.id)} onClick={() => setLenses((v) => toggle(v, l.id, 4))}>
                                <span aria-hidden="true">{l.icon}</span>{l.label}
                            </button>
                        ))}
                    </div>
                </section>
                <section>
                    <h3 className="ds-h3">Themes I care about</h3>
                    <div className="lib-pick">
                        {THEMES.map((t) => (
                            <button key={t.id} type="button" aria-pressed={themes.includes(t.id)} onClick={() => setThemes((v) => toggle(v, t.id, 9))}>
                                <span aria-hidden="true">{t.icon}</span>{t.label}
                            </button>
                        ))}
                    </div>
                </section>
                <p className="ds-small">For You also looks at the skills on your profile and the ideas you vote on and save. {signedIn ? 'Your picks are private to you.' : 'Sign in to keep your picks on every device.'}</p>
            </div>
        </Sheet>
    );
}

export function SuggestForm({ onSubmit, onClose }) {
    const [f, setF] = useState({ kind: 'blueprint', title: '', url: 'https://', summary: '', themes: [], license: '' });
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
    const submit = async () => {
        setErr('');
        if (f.title.trim().length < 3) return setErr('Add a title.');
        if (!/^https:\/\/\S+\.\S+/.test(f.url.trim())) return setErr('Add a full link starting with https://');
        if (f.summary.trim().length < 10) return setErr('Add a sentence on what it is and why it helps.');
        if (!f.themes.length) return setErr('Pick at least one theme.');
        setBusy(true);
        try { await onSubmit(f); setDone(true); } catch (e) { setErr(e.message); } finally { setBusy(false); }
    };
    return (
        <Sheet title="Suggest a resource" onClose={onClose} footer={!done && (
            <div className="ds-row" style={{ '--gap': '8px', padding: 'var(--s3) var(--s4)', borderTop: '1px solid var(--line)', justifyContent: 'flex-end' }}>
                <Button kind="ghost" onClick={onClose}>Cancel</Button>
                <Button kind="primary" onClick={submit} disabled={busy}>{busy ? 'Sending…' : 'Send for review'}</Button>
            </div>
        )}>
            {done ? (
                <div className="ds-stack lib-sheet">
                    <p className="lib-lead">Thanks. A moderator will check it, usually within a few days. You can see it under Saved and suggested meanwhile.</p>
                    <Button onClick={onClose}>Close</Button>
                </div>
            ) : (
                <div className="ds-stack lib-sheet" style={{ '--gap': 'var(--s3)' }}>
                    <p className="ds-muted" style={{ margin: 0 }}>Open designs, guides, tools and data that help people build a fairer, greener world. Free to use, ideally openly licensed. No ads, paid courses or anything you sell.</p>
                    <label className="ds-stack" style={{ '--gap': '4px' }}><span className="ds-eyebrow">Kind</span>
                        <select className="ds-input" value={f.kind} onChange={set('kind')}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
                    </label>
                    <label className="ds-stack" style={{ '--gap': '4px' }}><span className="ds-eyebrow">Title</span><input className="ds-input" maxLength={120} value={f.title} onChange={set('title')} /></label>
                    <label className="ds-stack" style={{ '--gap': '4px' }}><span className="ds-eyebrow">Link</span><input className="ds-input" type="url" maxLength={500} value={f.url} onChange={set('url')} /></label>
                    <label className="ds-stack" style={{ '--gap': '4px' }}><span className="ds-eyebrow">What is it, and why does it help?</span>
                        <textarea className="ds-input" style={{ height: 90, padding: 10, lineHeight: 1.4 }} maxLength={400} value={f.summary} onChange={set('summary')} />
                    </label>
                    <label className="ds-stack" style={{ '--gap': '4px' }}><span className="ds-eyebrow">License, if you know it</span><input className="ds-input" maxLength={60} placeholder="CC BY-SA 4.0, CERN-OHL-S, MIT…" value={f.license} onChange={set('license')} /></label>
                    <div><span className="ds-eyebrow">Themes (up to 3)</span>
                        <div className="lib-pick">{THEMES.map((t) => (
                            <button key={t.id} type="button" aria-pressed={f.themes.includes(t.id)} onClick={() => setF((v) => ({ ...v, themes: toggle(v.themes, t.id, 3) }))}><span aria-hidden="true">{t.icon}</span>{t.label}</button>
                        ))}</div>
                    </div>
                    {err && <p className="lib-error" role="alert">{err}</p>}
                </div>
            )}
        </Sheet>
    );
}

export function ReviewQueue({ rows, onDecide }) {
    const [busy, setBusy] = useState('');
    const decide = async (id, d) => { setBusy(id); try { await onDecide(id, d); } finally { setBusy(''); } };
    if (!rows.length) return <p className="ds-muted">Nothing waiting for review.</p>;
    return (
        <div className="ds-stack">
            {rows.map((r) => (
                <Card key={r.id}>
                    <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginBottom: 6 }}>
                        <Chip hue="library">{KIND_BY_ID[r.kind]?.label || r.kind}</Chip>
                        {(r.themes || []).map((t) => <Chip key={t}>{getTheme(t)?.label || t}</Chip>)}
                    </div>
                    <strong>{r.title}</strong>
                    <p className="lib-p" style={{ margin: '4px 0' }}>{r.summary}</p>
                    <a className="lib-link" href={r.url} target="_blank" rel="noopener noreferrer nofollow">{r.url}<ExternalLink size={12} aria-hidden="true" /></a>
                    <div className="ds-row" style={{ '--gap': '8px', marginTop: 8 }}>
                        <Button size="sm" kind="primary" disabled={busy === r.id} onClick={() => decide(r.id, 'approved')}><Check size={14} aria-hidden="true" /> Approve</Button>
                        <Button size="sm" disabled={busy === r.id} onClick={() => decide(r.id, 'rejected')}><X size={14} aria-hidden="true" /> Reject</Button>
                    </div>
                </Card>
            ))}
        </div>
    );
}
