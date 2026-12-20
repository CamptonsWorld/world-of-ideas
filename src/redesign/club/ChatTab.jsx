// Club chat: channels on the left (a row on phones), messages, and a composer.
// Anyone can read (clubs are public); who can post depends on the club.
// New messages arrive live (src/realtime/useClubLive.js, wired in ClubSpace);
// a slow poll covers the case where live updates are unavailable.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Trash2, ShieldAlert, Plus, Megaphone } from 'lucide-react';
import { Card, Button, Avatar } from '../ui';
import * as api from '../../team/teamApi';
import { nameOf, RemoveSheet, Field, Sheet, Linkify, PublicNote, useSafeOpen } from './shared';
import TranslateButton from '../../i18n/TranslateButton';

const FALLBACK_POLL_MS = 30000;
const DRAFT_KEY = 'woi_club_chat_draft';
const readDraft = (channelId) => { try { return sessionStorage.getItem(`${DRAFT_KEY}:${channelId}`) || ''; } catch { return ''; } };
const saveDraft = (channelId, text) => {
    try {
        if (text) sessionStorage.setItem(`${DRAFT_KEY}:${channelId}`, text);
        else sessionStorage.removeItem(`${DRAFT_KEY}:${channelId}`);
    } catch { /* private mode */ }
};

const ChatTab = ({ ctx }) => {
    const { club, isMember, canLead, canModerate, canPost: clubCanPost, user, rules, run, busy, me, pulse, startJoin } = ctx;
    const [openLink, leaveNode] = useSafeOpen();
    const [channels, setChannels] = useState([]);
    const [channelId, setChannelId] = useState(null);
    const [messages, setMessages] = useState([]);
    const [text, setText] = useState('');
    const [removing, setRemoving] = useState(null);
    const [creating, setCreating] = useState(false);
    const [newName, setNewName] = useState('');
    const [newTopic, setNewTopic] = useState('');
    const [newLeadsOnly, setNewLeadsOnly] = useState(false);
    const listRef = useRef(null);
    const atBottom = useRef(true);

    const loadChannels = useCallback(async () => {
        const rows = await api.getChannels(club.id).catch(() => []);
        setChannels(rows);
        setChannelId((cur) => cur || rows[0]?.id || null);
    }, [club.id]);
    useEffect(() => { void loadChannels(); }, [loadChannels]);

    const loadMessages = useCallback(async () => {
        if (!channelId) return;
        const rows = await api.getChat(channelId).catch(() => null);
        if (rows) setMessages(rows);
    }, [channelId]);

    useEffect(() => {
        setMessages([]);
        setText(channelId ? readDraft(channelId) : '');
        atBottom.current = true;
        void loadMessages();
        const t = setInterval(() => { if (!document.hidden) void loadMessages(); }, FALLBACK_POLL_MS);
        return () => clearInterval(t);
    }, [loadMessages, channelId]);

    // Live: ClubSpace counts hints per kind; a new count means re-read.
    const chatPulse = pulse?.chat || 0;
    useEffect(() => { if (chatPulse) void loadMessages(); }, [chatPulse, loadMessages]);
    useEffect(() => { if (channelId) saveDraft(channelId, text); }, [channelId, text]);

    useEffect(() => {
        const el = listRef.current;
        if (el && atBottom.current) el.scrollTop = el.scrollHeight;
    }, [messages]);

    const channel = channels.find((c) => c.id === channelId);
    const muted = !!(me?.muted_until && new Date(me.muted_until) > new Date());
    const canPost = !!channel && clubCanPost && (!channel.leads_only || canLead) && !muted;
    let whyNot = 'You can\u2019t post here right now.';
    if (!user) whyNot = 'Sign in and join the club to chat.';
    else if (!isMember) whyNot = club.posting === 'closed' ? 'This club is read-only.' : 'Join the club to chat.';
    else if (club.posting === 'closed') whyNot = 'This club is read-only. Nothing new can be posted.';
    else if (muted) whyNot = 'You are muted in this club for now.';
    else if (!clubCanPost) whyNot = 'Only leads and moderators post in this club.';
    else if (channel?.leads_only) whyNot = 'Only club leads post here.';
    const send = async (e) => {
        e.preventDefault();
        const body = text.trim();
        if (!body) return;
        atBottom.current = true;
        if (await run(() => api.sendChat(club.id, channelId, body))) { setText(''); saveDraft(channelId, ''); await loadMessages(); }
    };
    const createChannel = async () => {
        const row = await run(() => api.createChannel(club.id, newName, newTopic, newLeadsOnly), 'Channel added.');
        if (row) { setCreating(false); setNewName(''); setNewTopic(''); await loadChannels(); setChannelId(row.id); }
    };

    return (
        <div className="ts-chat">
            <nav className="ts-channels" aria-label="Channels">
                {channels.map((c) => (
                    <button key={c.id} type="button" className="ts-channel" aria-current={c.id === channelId} onClick={() => setChannelId(c.id)}>
                        {c.leads_only ? <Megaphone size={13} style={{ verticalAlign: '-1px' }} /> : '#'} {c.name}
                    </button>
                ))}
                {canLead && <button type="button" className="ts-channel" onClick={() => setCreating(true)}><Plus size={13} style={{ verticalAlign: '-1px' }} /> New channel</button>}
            </nav>
            <Card flush>
                {channel && <div style={{ padding: 'var(--s3) var(--s4)', borderBottom: '1px solid var(--line)' }}>
                    <b>#{channel.name}</b> <span className="ds-small">{channel.topic}</span>
                </div>}
                <div className="ts-messages" ref={listRef}
                    onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
                    {messages.length === 0 && <div className="ds-muted" style={{ margin: 'auto' }}>No messages yet. Say hello!</div>}
                    {messages.map((m) => (
                        <div key={m.id} className="ts-msg">
                            <Avatar src={m.author?.avatar_url} name={nameOf(m.author)} size={32} />
                            <div className="ts-msg-body">
                                <div className="ts-msg-head"><b>{nameOf(m.author)}</b>{new Date(m.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                                <div className="ts-msg-text" dir="auto"><Linkify text={m.text} onOpen={openLink} /></div>
                                {m.user_id !== user?.id && <TranslateButton text={m.text} />}
                            </div>
                            <div className="ts-msg-actions">
                                {m.user_id === user?.id && (
                                    <button type="button" className="ds-iconbtn" aria-label="Delete message"
                                        onClick={() => run(() => api.deleteChat(m.id)).then(loadMessages)}><Trash2 size={15} /></button>
                                )}
                                {canModerate && m.user_id !== user?.id && (
                                    <button type="button" className="ds-iconbtn" aria-label="Remove message" onClick={() => setRemoving(m)}><ShieldAlert size={15} /></button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
                {canPost ? (
                    <>
                        <form className="ts-composer" onSubmit={send}>
                            <input className="ts-input" value={text} maxLength={4000} onChange={(e) => setText(e.target.value)}
                                placeholder={channel ? `Message #${channel.name}` : 'Message'} aria-label="Message" />
                            <Button kind="primary" type="submit" disabled={busy || !text.trim()} aria-label="Send"><Send size={16} /></Button>
                        </form>
                        <PublicNote />
                    </>
                ) : (
                    <div className="ts-composer ds-small" style={{ alignItems: 'center' }}>
                        <span style={{ flex: 1 }}>{whyNot}</span>
                        {!isMember && club.posting !== 'closed' && club.join_policy !== 'invite' && startJoin && <Button size="sm" kind="go" onClick={startJoin}>Join</Button>}
                    </div>
                )}
            </Card>
            {removing && (
                <RemoveSheet what="message" rules={rules} busy={busy} onCancel={() => setRemoving(null)}
                    onRemove={async (ruleId, note) => {
                        if (await run(() => api.removeContent('chat', removing.id, ruleId, note), 'Message removed.')) { setRemoving(null); await loadMessages(); }
                    }} />
            )}
            {leaveNode}
            {creating && (
                <Sheet title="New channel" onClose={() => setCreating(false)}
                    footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                        <Button onClick={() => setCreating(false)}>Cancel</Button>
                        <Button kind="primary" disabled={busy || !newName.trim()} onClick={createChannel}>Add channel</Button>
                    </div>}>
                    <Field label="Name" hint="Lower-case letters, numbers and dashes, like beach-cleanups">
                        <input className="ts-input" value={newName} maxLength={30} onChange={(e) => setNewName(e.target.value)} />
                    </Field>
                    <Field label="Topic">
                        <input className="ts-input" value={newTopic} maxLength={200} onChange={(e) => setNewTopic(e.target.value)} />
                    </Field>
                    <label className="ds-row" style={{ '--gap': '8px' }}>
                        <input type="checkbox" checked={newLeadsOnly} onChange={(e) => setNewLeadsOnly(e.target.checked)} />
                        Only leads can post (for announcements)
                    </label>
                </Sheet>
            )}
        </div>
    );
};

export default ChatTab;
