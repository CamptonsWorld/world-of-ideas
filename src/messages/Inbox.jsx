// Direct messages: chats, message requests (and hidden requests), who can
// message you, and photos. The database decides what's allowed; this screen
// says so before anyone types.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Ban, Check, EyeOff, ImagePlus, PenSquare, Search, Send, Settings, ShieldCheck, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import ReportButton from '../moderation/ReportButton';
import { HeldLabel } from '../safety/SafetyCenter';
import { useInboxLive } from '../realtime/useClubLive';
import * as api from './dmApi';
import './inbox.css';

const nameOf = (p) => p?.display_name || p?.username || 'Someone';
const avatarOf = (p) => p?.avatar_url || p?.avatar
    || `https://ui-avatars.com/api/?name=${encodeURIComponent(nameOf(p))}&background=random&color=fff`;
const when = (iso) => {
    const t = new Date(iso).getTime();
    if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
    return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const preview = (m, me) => {
    if (!m) return 'No messages yet';
    const words = (m.text || '').trim() || (m.photo_path ? '📷 Photo' : '');
    return `${m.from_id === me ? 'You: ' : ''}${words}`;
};

// --- one photo in a message ------------------------------------------------------
const Photo = ({ msg, mine }) => {
    const [url, setUrl] = useState(null);
    const [revealed, setRevealed] = useState(false);
    const state = msg.photo_state || 'unchecked';
    const waitedOut = state === 'pending' && Date.now() - new Date(msg.created_at).getTime() > 15 * 60 * 1000;
    const viewable = mine || ['clear', 'sensitive', 'unchecked'].includes(state) || waitedOut;
    const hiddenForAll = state === 'held' || state === 'removed';
    useEffect(() => {
        let live = true;
        if (msg.photo_path && viewable && (!hiddenForAll || mine)) {
            api.dmPhotoUrl(msg.photo_path).then((u) => { if (live) setUrl(u); });
        }
        return () => { live = false; };
    }, [msg.photo_path, viewable, hiddenForAll, mine]);

    if (state === 'removed') return <div className="ib-photo-note">Photo removed by a moderator.</div>;
    if (state === 'held' && !mine) return <div className="ib-photo-note">This photo is hidden while a moderator checks it.</div>;
    if (state === 'pending' && !mine && !waitedOut) return <div className="ib-photo-note ib-photo-wait">Checking this photo…</div>;
    const blurred = state === 'sensitive' && !revealed;
    return (
        <div className={`ib-photo${blurred ? ' is-blurred' : ''}`}>
            {url ? <img src={url} alt={mine ? 'Photo you sent' : 'Photo they sent'} loading="lazy" /> : <div className="ib-photo-ph" />}
            {blurred && (
                <button type="button" className="ib-photo-reveal" onClick={() => setRevealed(true)}>
                    <EyeOff size={18} aria-hidden="true" />
                    <span>This photo may be upsetting.</span>
                    <b>Show it</b>
                </button>
            )}
            {mine && state === 'held' && <div className="ib-photo-flag">Hidden while a moderator checks it</div>}
            {mine && state === 'pending' && <div className="ib-photo-flag">Being checked. They'll see it once it passes.</div>}
        </div>
    );
};

// --- who is writing to me ------------------------------------------------------
const RequestCard = ({ thread, me, onAnswered, onError }) => {
    const [ctx, setCtx] = useState(null);
    const [busy, setBusy] = useState('');
    const name = nameOf(thread.other);
    useEffect(() => {
        let live = true;
        api.requestContext(thread.otherId).then((c) => { if (live) setCtx(c); }).catch(() => {});
        return () => { live = false; };
    }, [thread.otherId]);
    const facts = [];
    if (ctx) {
        if (ctx.verified) facts.push('Verified');
        facts.push(ctx.new_account ? `New account, joined ${ctx.joined}` : `Joined ${ctx.joined}`);
        if (ctx.shared_clubs?.length) facts.push(`Also in ${ctx.shared_clubs.join(', ')}`);
        if (ctx.followed_by_your_follows > 0) facts.push(`Followed by ${ctx.followed_by_your_follows} ${ctx.followed_by_your_follows === 1 ? 'person' : 'people'} you follow`);
        if (ctx.follows_you) facts.push('Follows you');
        if (ctx.ideas > 0) facts.push(`${ctx.ideas} idea${ctx.ideas === 1 ? '' : 's'} posted`);
    }
    const act = (what) => async () => {
        setBusy(what);
        try {
            if (what === 'accept') await api.answerRequest(thread.otherId, true);
            else if (what === 'decline') await api.answerRequest(thread.otherId, false);
            else {
                await api.answerRequest(thread.otherId, false);
                await api.blockPerson(me, thread.otherId);
            }
            onAnswered(what);
        } catch (e) {
            onError(e.message);
        } finally {
            setBusy('');
        }
    };
    return (
        <div className="ib-request">
            <div className="ib-request-head">
                <img src={avatarOf(thread.other)} alt="" />
                <div>
                    <strong>{name} wants to message you</strong>
                    <div className="ib-request-facts">{ctx ? facts.join(' · ') : 'Loading…'}</div>
                </div>
            </div>
            <p className="ib-request-note">
                {thread.kind === 'hidden'
                    ? 'This request was moved to Hidden requests because it looks like it could be spam. '
                    : ''}
                They can't send anything else, links or photos until you accept. If you decline, they aren't told.
            </p>
            <div className="ib-request-actions">
                <button type="button" className="ib-btn ib-btn-primary" disabled={!!busy} onClick={act('accept')}>
                    <Check size={16} aria-hidden="true" /> {busy === 'accept' ? 'Accepting…' : 'Accept'}
                </button>
                {thread.kind !== 'declined' && (
                    <button type="button" className="ib-btn" disabled={!!busy} onClick={act('decline')}>{busy === 'decline' ? 'Declining…' : 'Decline'}</button>
                )}
                <button type="button" className="ib-btn ib-btn-danger" disabled={!!busy} onClick={act('block')}>
                    <Ban size={16} aria-hidden="true" /> {busy === 'block' ? 'Blocking…' : 'Block'}
                </button>
            </div>
        </div>
    );
};

// --- one conversation ------------------------------------------------------------
const Conversation = ({ me, otherId, thread, person, onBack, onChanged, onViewProfile, toast }) => {
    const [status, setStatus] = useState(null);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [photo, setPhoto] = useState(null);   // { path, previewUrl }
    const [error, setError] = useState('');
    const fileRef = useRef(null);
    const scrollRef = useRef(null);
    const other = thread?.other || person || { id: otherId };
    const messages = useMemo(() => thread?.messages || [], [thread]);
    const isIncomingRequest = thread && thread.kind !== 'chat';

    const refreshStatus = useCallback(() => {
        api.dmStatus(otherId).then(setStatus).catch((e) => setError(e.message));
    }, [otherId]);
    useEffect(() => { setStatus(null); setText(''); setError(''); setPhoto(null); refreshStatus(); }, [otherId, refreshStatus]);
    const msgCount = thread?.messages?.length || 0;
    const threadKind = thread?.kind;
    useEffect(() => { if (msgCount) refreshStatus(); }, [msgCount, threadKind, refreshStatus]);

    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, [messages.length, otherId]);

    // Opening a chat marks it read (requests stay unread until you accept).
    useEffect(() => {
        if (thread?.kind === 'chat' && thread.unread > 0) {
            api.markRead(me, otherId).then(() => onChanged()).catch(() => {});
        }
    }, [thread?.kind, thread?.unread, me, otherId, onChanged]);

    // Leaving with an unsent photo removes the upload.
    const photoRef = useRef(null);
    photoRef.current = photo;
    useEffect(() => () => {
        const p = photoRef.current;
        if (p?.path) { URL.revokeObjectURL(p.previewUrl); void api.discardDmPhoto(p.path); }
    }, [otherId]);

    const state = status?.state;
    const canWrite = state === 'open' || state === 'request';
    const send = async (e) => {
        e?.preventDefault();
        const words = text.trim();
        if ((!words && !photo) || busy || !canWrite) return;
        setBusy(true);
        setError('');
        try {
            await api.sendMessage(me, otherId, words, photo?.path || null);
            setText('');
            if (photo) { URL.revokeObjectURL(photo.previewUrl); setPhoto(null); }
            onChanged();
            refreshStatus();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };
    const pickPhoto = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setBusy(true);
        setError('');
        try {
            if (photo?.path) await api.discardDmPhoto(photo.path);
            const path = await api.uploadDmPhoto(me, file);
            setPhoto({ path, previewUrl: URL.createObjectURL(file) });
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };
    const removePhoto = async () => {
        if (!photo) return;
        const p = photo;
        setPhoto(null);
        URL.revokeObjectURL(p.previewUrl);
        await api.discardDmPhoto(p.path);
    };

    return (
        <section className="ib-chat" aria-label={`Conversation with ${nameOf(other)}`}>
            <header className="ib-chat-head">
                <button type="button" className="ib-icon ib-back" onClick={onBack} aria-label="Back to messages"><ArrowLeft size={20} /></button>
                <img src={avatarOf(other)} alt="" className="ib-avatar-sm" />
                <button type="button" className="ib-chat-name" onClick={() => onViewProfile(otherId)}>
                    {nameOf(other)}
                    {other?.is_verified && <ShieldCheck size={14} aria-label="Verified" className="ib-verified" />}
                </button>
                {state !== 'blocked' && thread?.kind === 'chat' && (
                    <button type="button" className="ib-link-btn" onClick={async () => {
                        try { await api.blockPerson(me, otherId); toast(`You blocked ${nameOf(other)}.`); onChanged(); refreshStatus(); } catch (err) { setError(err.message); }
                    }}>Block</button>
                )}
            </header>

            {isIncomingRequest && (
                <RequestCard thread={thread} me={me} onError={setError} onAnswered={(what) => {
                    toast(what === 'accept' ? 'Request accepted.' : what === 'decline' ? 'Request declined. They won\'t be told.' : `You blocked ${nameOf(other)}.`);
                    onChanged();
                    if (what !== 'accept') onBack();
                }} />
            )}

            <div className="ib-msgs" ref={scrollRef}>
                {messages.length === 0 && (
                    <div className="ib-empty-chat">
                        <img src={avatarOf(other)} alt="" />
                        <strong>{nameOf(other)}</strong>
                        <button type="button" className="ib-btn" onClick={() => onViewProfile(otherId)}>View profile</button>
                    </div>
                )}
                {messages.map((m) => {
                    const mine = m.from_id === me;
                    return (
                        <div key={m.id} className={`ib-msg ${mine ? 'is-mine' : ''}`}>
                            {m.photo_path && <Photo msg={m} mine={mine} />}
                            {(m.text || '').trim() && <div className="ib-bubble">{m.text}</div>}
                            <div className="ib-meta">
                                <span>{when(m.created_at)}</span>
                                {mine && m.is_request && <span>· Request</span>}
                                {!mine && <ReportButton targetType="message" targetId={m.id} authorId={m.from_id} compact />}
                            </div>
                            {mine && m.held_at && <HeldLabel style={{ marginTop: 4 }} />}
                        </div>
                    );
                })}
            </div>

            {error && <div role="alert" className="ib-error">{error}</div>}
            {status?.note && !isIncomingRequest && (
                <div className={`ib-note ${canWrite ? '' : 'is-stop'}`}>{status.note}</div>
            )}

            {!isIncomingRequest && canWrite && (
                <form className="ib-compose" onSubmit={send}>
                    {photo && (
                        <div className="ib-compose-photo">
                            <img src={photo.previewUrl} alt="Photo to send" />
                            <button type="button" className="ib-icon" onClick={removePhoto} aria-label="Remove photo"><X size={16} /></button>
                        </div>
                    )}
                    <div className="ib-compose-row">
                        {status?.photos && (
                            <>
                                <button type="button" className="ib-icon" disabled={busy} onClick={() => fileRef.current?.click()} aria-label="Add a photo" title="Add a photo">
                                    <ImagePlus size={20} />
                                </button>
                                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={pickPhoto} />
                            </>
                        )}
                        <textarea
                            className="ib-input"
                            rows={1}
                            value={text}
                            maxLength={state === 'request' ? 1000 : 5000}
                            placeholder={state === 'request' ? 'Say who you are and why you\'re writing' : 'Message…'}
                            onChange={(e) => setText(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
                            aria-label={`Message ${nameOf(other)}`}
                        />
                        <button type="submit" className="ib-send" disabled={busy || (!text.trim() && !photo)} aria-label="Send">
                            <Send size={18} />
                        </button>
                    </div>
                </form>
            )}
        </section>
    );
};

// --- settings ------------------------------------------------------------------------
const SettingsPanel = ({ me, onClose, toast }) => {
    const [s, setS] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { api.fetchSettings(me).then(setS).catch((e) => setError(e.message)); }, [me]);
    const save = async (patch) => {
        const prev = s;
        setS({ ...s, ...patch });
        try { setS(await api.saveSettings(me, patch)); toast('Saved.'); } catch (e) { setS(prev); setError(e.message); }
    };
    return (
        <section className="ib-chat ib-settings" aria-label="Message settings">
            <header className="ib-chat-head">
                <button type="button" className="ib-icon" onClick={onClose} aria-label="Back"><ArrowLeft size={20} /></button>
                <strong className="ib-grow">Who can message you</strong>
            </header>
            <div className="ib-settings-body">
                {error && <div role="alert" className="ib-error">{error}</div>}
                {!s ? <div className="ib-muted">Loading…</div> : (
                    <>
                        <fieldset className="ib-radios">
                            <legend className="ib-sr">Who can message you</legend>
                            {api.ALLOW_FROM.map((o) => (
                                <label key={o.id} className={`ib-radio ${s.allow_from === o.id ? 'is-on' : ''}`}>
                                    <input type="radio" name="allow_from" checked={s.allow_from === o.id} onChange={() => save({ allow_from: o.id })} />
                                    <span><b>{o.label}</b><small>{o.hint}</small></span>
                                </label>
                            ))}
                        </fieldset>
                        <label className="ib-check">
                            <input type="checkbox" checked={s.filter_requests} onChange={(e) => save({ filter_requests: e.target.checked })} />
                            <span><b>Move likely spam to Hidden requests</b><small>Requests from brand-new accounts, accounts with a strike, or someone writing to lots of people at once.</small></span>
                        </label>
                        <p className="ib-muted">
                            Requests are always one message, words only, until you accept. People under 18 only get messages from adults they're connected with.
                        </p>
                    </>
                )}
            </div>
        </section>
    );
};

// --- start a new chat -----------------------------------------------------------------
const NewChat = ({ me, people, onPick, onClose }) => {
    const [q, setQ] = useState('');
    const list = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return people.filter((p) => p?.id && p.id !== me)
            .filter((p) => !needle || nameOf(p).toLowerCase().includes(needle) || String(p.handle || '').toLowerCase().includes(needle))
            .slice(0, 60);
    }, [q, people, me]);
    return (
        <section className="ib-chat" aria-label="New message">
            <header className="ib-chat-head">
                <button type="button" className="ib-icon" onClick={onClose} aria-label="Back"><ArrowLeft size={20} /></button>
                <strong className="ib-grow">New message</strong>
            </header>
            <div className="ib-settings-body">
                <div className="ib-search">
                    <Search size={16} aria-hidden="true" />
                    <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" aria-label="Search people" />
                </div>
                <ul className="ib-people">
                    {list.map((p) => (
                        <li key={p.id}>
                            <button type="button" onClick={() => onPick(p)}>
                                <img src={avatarOf(p)} alt="" className="ib-avatar-sm" />
                                <span>{nameOf(p)}</span>
                                {p.handle && <small>@{p.handle}</small>}
                            </button>
                        </li>
                    ))}
                    {list.length === 0 && <li className="ib-muted">No one by that name.</li>}
                </ul>
            </div>
        </section>
    );
};

// --- the inbox ----------------------------------------------------------------------
const FOLDERS = [['chats', 'Chats'], ['requests', 'Requests']];

const Inbox = ({ onClose, initialUserId }) => {
    const { user, allUsers, viewProfile } = useAppContext();
    const me = user?.id;
    const [threads, setThreads] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState('');
    const [folder, setFolder] = useState('chats');
    const [showHidden, setShowHidden] = useState(false);
    const [search, setSearch] = useState('');
    const [openId, setOpenId] = useState(initialUserId || null);
    const [person, setPerson] = useState(null);
    const [panel, setPanel] = useState(null);   // 'settings' | 'new' | null
    const [toastText, setToastText] = useState('');
    const people = useMemo(() => (Array.isArray(allUsers) ? allUsers : []), [allUsers]);

    const load = useCallback(async () => {
        if (!me) return;
        try {
            setThreads(await api.fetchInbox(me, people));
            setError('');
        } catch (e) {
            setError(e.message);
        } finally {
            setLoaded(true);
        }
    }, [me, people]);
    useEffect(() => { void load(); }, [load]);
    useInboxLive(me, () => { void load(); });
    useEffect(() => {
        const t = setInterval(() => { if (!document.hidden) void load(); }, 30000);
        return () => clearInterval(t);
    }, [load]);
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    useEffect(() => { if (initialUserId) setOpenId(initialUserId); }, [initialUserId]);
    useEffect(() => {
        if (!toastText) return undefined;
        const t = setTimeout(() => setToastText(''), 3200);
        return () => clearTimeout(t);
    }, [toastText]);

    const open = threads.find((t) => t.otherId === openId) || null;
    // Someone you haven't written to yet: look them up for the header.
    useEffect(() => {
        if (!openId || open) { setPerson(null); return; }
        const known = people.find((p) => p.id === openId);
        if (known) { setPerson(known); return; }
        api.fetchPerson(openId).then(setPerson).catch(() => setPerson({ id: openId }));
    }, [openId, open, people]);

    const counts = useMemo(() => ({
        chats: threads.filter((t) => t.kind === 'chat').reduce((n, t) => n + (t.unread > 0 ? 1 : 0), 0),
        requests: threads.filter((t) => t.kind === 'request').length,
        hidden: threads.filter((t) => t.kind === 'hidden').length,
    }), [threads]);
    const shown = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return threads
            .filter((t) => (folder === 'chats' ? t.kind === 'chat' : showHidden ? t.kind === 'hidden' : t.kind === 'request'))
            .filter((t) => !needle || nameOf(t.other).toLowerCase().includes(needle));
    }, [threads, folder, showHidden, search]);

    if (!user) return null;
    const hasRight = Boolean(openId || panel);

    return (
        <div className="ib-overlay" onClick={onClose} role="presentation">
            <div className={`ib-sheet ${hasRight ? 'has-open' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Messages">
                <aside className="ib-list">
                    <header className="ib-list-head">
                        <h2>Messages</h2>
                        <button type="button" className="ib-icon" onClick={() => { setPanel('settings'); setOpenId(null); }} aria-label="Who can message you" title="Who can message you"><Settings size={19} /></button>
                        <button type="button" className="ib-icon" onClick={() => { setPanel('new'); setOpenId(null); }} aria-label="New message" title="New message"><PenSquare size={19} /></button>
                        <button type="button" className="ib-icon" onClick={onClose} aria-label="Close messages"><X size={20} /></button>
                    </header>
                    <div className="ib-search">
                        <Search size={16} aria-hidden="true" />
                        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations" aria-label="Search conversations" />
                    </div>
                    <div className="ib-folders" role="tablist">
                        {FOLDERS.map(([id, label]) => (
                            <button key={id} type="button" role="tab" aria-selected={folder === id}
                                className={folder === id ? 'is-on' : ''} onClick={() => { setFolder(id); setShowHidden(false); }}>
                                {label}{counts[id] > 0 && <span className="ib-count">{counts[id]}</span>}
                            </button>
                        ))}
                    </div>
                    {folder === 'requests' && (
                        <button type="button" className="ib-hidden-toggle" onClick={() => setShowHidden((v) => !v)}>
                            {showHidden ? '← Back to requests' : `Hidden requests${counts.hidden ? ` (${counts.hidden})` : ''}`}
                        </button>
                    )}
                    {error && <div role="alert" className="ib-error">{error}</div>}
                    <ul className="ib-threads">
                        {!loaded && <li className="ib-muted ib-pad">Loading…</li>}
                        {loaded && shown.length === 0 && (
                            <li className="ib-muted ib-pad">
                                {folder === 'chats' ? 'No conversations yet. Start one with the pencil above.'
                                    : showHidden ? 'No hidden requests.' : 'No message requests. When someone you don\'t know writes, it waits here.'}
                            </li>
                        )}
                        {shown.map((t) => (
                            <li key={t.otherId}>
                                <button type="button" className={`ib-thread ${openId === t.otherId ? 'is-open' : ''}`} onClick={() => { setOpenId(t.otherId); setPanel(null); }}>
                                    <img src={avatarOf(t.other)} alt="" className="ib-avatar" />
                                    <span className="ib-thread-main">
                                        <span className="ib-thread-top">
                                            <b>{nameOf(t.other)}</b>
                                            <small>{when(t.last.created_at)}</small>
                                        </span>
                                        <span className={`ib-thread-last ${t.unread ? 'is-unread' : ''}`}>
                                            {t.waiting ? 'Request sent · ' : ''}{preview(t.last, me)}
                                        </span>
                                    </span>
                                    {t.unread > 0 && <span className="ib-dot" aria-label={`${t.unread} unread`} />}
                                </button>
                            </li>
                        ))}
                    </ul>
                </aside>

                {panel === 'settings' && <SettingsPanel me={me} onClose={() => setPanel(null)} toast={setToastText} />}
                {panel === 'new' && (
                    <NewChat me={me} people={people} onClose={() => setPanel(null)} onPick={(p) => { setPanel(null); setOpenId(p.id); }} />
                )}
                {!panel && openId && (
                    <Conversation
                        me={me}
                        otherId={openId}
                        thread={open}
                        person={person}
                        onBack={() => setOpenId(null)}
                        onChanged={load}
                        onViewProfile={(id) => { onClose?.(); viewProfile?.(id); }}
                        toast={setToastText}
                    />
                )}
                {!hasRight && (
                    <section className="ib-chat ib-blank">
                        <div className="ib-empty-chat">
                            <PenSquare size={28} aria-hidden="true" />
                            <strong>Your messages</strong>
                            <span className="ib-muted">Pick a conversation, or start a new one.</span>
                        </div>
                    </section>
                )}
                {toastText && <div className="ib-toast" role="status">{toastText}</div>}
            </div>
        </div>
    );
};

export default Inbox;
