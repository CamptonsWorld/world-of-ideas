// Connecting people: suggestions with reasons, two-way connection requests, and
// the "open to" tags people set so others know what they're looking for.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { Section, Card, Button, Chip, Avatar } from '../ui';
import { openShell } from '../AppShell';
import * as api from '../../team/teamApi';
import { nameOf, useToast, useAction, Field, Sheet } from './shared';
import './team.css';

const openToLabel = (id) => api.OPEN_TO.find((o) => o.id === id)?.label;

// My connections, loaded once per mount; `with(id)` says where I stand with someone.
const useConnections = (skip = false) => {
    const { user } = useAppContext();
    const [rows, setRows] = useState([]);
    const load = useCallback(async () => {
        if (skip) return;
        if (!user?.id) { setRows([]); return; }
        try { setRows(await api.getConnections(user.id)); } catch { setRows([]); }
    }, [user?.id, skip]);
    useEffect(() => { void load(); }, [load]);
    const withPerson = (id) => rows.find((r) => r.other?.id === id || r.requester_id === id || r.addressee_id === id) || null;
    return { rows, load, withPerson };
};

const ConnectSheet = ({ person, onCancel, onSend, busy }) => {
    const [note, setNote] = useState('');
    return (
        <Sheet title={`Connect with ${nameOf(person)}`} onClose={onCancel}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onCancel}>Cancel</Button>
                <Button kind="primary" disabled={busy} onClick={() => onSend(note)}>Send request</Button>
            </div>}>
            <p className="ds-small" style={{ marginTop: 0 }}>
                When they accept, you can message each other freely and you'll see each other first in suggestions. If they decline, they aren't asked again and you aren't told.
            </p>
            <Field label="Say why (optional)" hint={`${note.length}/300`}>
                <textarea rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder="I saw your water filter idea and I build pumps. Want to team up?" />
            </Field>
        </Sheet>
    );
};

// Connect / Request sent / Accept / Connected, for one person. A list can pass
// its own `connections` so each button doesn't load them again.
export const ConnectButton = ({ personId, person, size, onChange, connections }) => {
    const { user } = useAppContext();
    const own = useConnections(!!connections);
    const { withPerson, load } = connections || own;
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [asking, setAsking] = useState(false);
    if (!personId || personId === user?.id) return null;
    const c = withPerson(personId);
    const after = async () => { await load(); onChange?.(); };

    let button;
    if (!user) {
        button = <Button kind="secondary" size={size} onClick={() => openShell('signup')}>Connect</Button>;
    } else if (c?.status === 'accepted') {
        button = (
            <Button kind="secondary" size={size} disabled={busy} title="Tap to remove this connection"
                onClick={async () => { if (window.confirm(`Remove your connection with ${nameOf(person || c.other)}?`) && await run(() => api.removeConnection(c.id), 'Connection removed.')) await after(); }}>
                Connected
            </Button>
        );
    } else if (c?.incoming && c.status === 'pending') {
        button = (
            <Button kind="go" size={size} disabled={busy}
                onClick={async () => { if (await run(() => api.respondConnection(c.id, true), 'You are now connected.')) await after(); }}>
                Accept request
            </Button>
        );
    } else if (c && !c.incoming) {
        // Pending or quietly declined: both look the same to the person who asked.
        button = (
            <Button kind="secondary" size={size} disabled={busy} title="Tap to withdraw your request"
                onClick={async () => { if (window.confirm('Withdraw your request to connect?') && await run(() => api.removeConnection(c.id), 'Request withdrawn.')) await after(); }}>
                Request sent
            </Button>
        );
    } else {
        button = <Button kind="secondary" size={size} disabled={busy} onClick={() => setAsking(true)}>Connect</Button>;
    }

    return (
        <>
            {button}
            {asking && (
                <ConnectSheet person={person || { id: personId }} busy={busy} onCancel={() => setAsking(false)}
                    onSend={async (note) => {
                        const out = await run(() => api.requestConnection(personId, note));
                        if (out) {
                            toast(out === 'connected' ? 'You are now connected.' : 'Request sent.');
                            setAsking(false);
                            await after();
                        }
                    }} />
            )}
            {toastNode}
        </>
    );
};

// Top of the People page: requests waiting for me, then people I may know.
export const ConnectPanel = ({ onOpenProfile }) => {
    const { user } = useAppContext();
    const connections = useConnections();
    const { rows, load } = connections;
    const [suggested, setSuggested] = useState(null);
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);

    const loadSuggested = useCallback(async () => {
        if (!user?.id) { setSuggested([]); return; }
        try { setSuggested(await api.suggestPeople(8)); } catch { setSuggested([]); }
    }, [user?.id]);
    useEffect(() => { void loadSuggested(); }, [loadSuggested]);

    if (!user) return null;
    const incoming = rows.filter((r) => r.incoming && r.status === 'pending');
    const connected = rows.filter((r) => r.status === 'accepted').length;
    const answer = async (r, accept) => {
        if (await run(() => api.respondConnection(r.id, accept), accept ? `You are now connected with ${nameOf(r.other)}.` : 'Declined. They won\u2019t be told.')) {
            await load();
        }
    };

    return (
        <div className="ds-stack" style={{ marginBottom: 'var(--s5)' }}>
            {incoming.length > 0 && (
                <Section title={`Requests to connect (${incoming.length})`}>
                    <div className="ds-stack" style={{ '--gap': '8px' }}>
                        {incoming.map((r) => (
                            <Card key={r.id}>
                                <div className="ds-row" style={{ '--gap': '12px', alignItems: 'flex-start' }}>
                                    <button type="button" className="ts-plain" onClick={() => onOpenProfile?.(r.other?.id)} aria-label={`Open ${nameOf(r.other)}'s profile`}>
                                        <Avatar src={r.other?.avatar_url} name={nameOf(r.other)} size={40} />
                                    </button>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div className="ds-item-title">{nameOf(r.other)}</div>
                                        <div className="ds-item-meta">{[r.other?.location, ...(r.other?.open_to || []).map(openToLabel)].filter(Boolean).join(' · ') || 'Wants to connect'}</div>
                                        {r.note && <p className="ds-small" style={{ margin: '6px 0 0' }}>"{r.note}"</p>}
                                    </div>
                                    <div className="ds-row" style={{ '--gap': '6px' }}>
                                        <Button kind="go" size="sm" disabled={busy} onClick={() => answer(r, true)}>Accept</Button>
                                        <Button kind="ghost" size="sm" disabled={busy} onClick={() => answer(r, false)}>Decline</Button>
                                    </div>
                                </div>
                            </Card>
                        ))}
                    </div>
                </Section>
            )}
            {suggested && suggested.length > 0 && (
                <Section title="Suggested for you">
                    <p className="ds-small" style={{ marginTop: -6 }}>
                        Based on your clubs, skills, town and who you follow.{connected > 0 ? ` You have ${connected} connection${connected === 1 ? '' : 's'}.` : ''}
                    </p>
                    <div className="ds-grid" style={{ '--min': '240px' }}>
                        {suggested.map((s) => (
                            <Card key={s.profile_id}>
                                <div className="ds-row" style={{ '--gap': '10px', alignItems: 'flex-start' }}>
                                    <button type="button" className="ts-plain" onClick={() => onOpenProfile?.(s.profile_id)} aria-label={`Open ${nameOf(s.profile)}'s profile`}>
                                        <Avatar src={s.profile.avatar_url} name={nameOf(s.profile)} size={40} />
                                    </button>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <button type="button" className="ts-plain ds-item-title" onClick={() => onOpenProfile?.(s.profile_id)}>{nameOf(s.profile)}</button>
                                        <ul className="ts-reasons">{(s.reasons || []).slice(0, 2).map((why) => <li key={why}>{why}</li>)}</ul>
                                    </div>
                                </div>
                                <div className="ds-row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
                                    <ConnectButton personId={s.profile_id} person={s.profile} size="sm" connections={connections} />
                                </div>
                            </Card>
                        ))}
                    </div>
                </Section>
            )}
            {toastNode}
        </div>
    );
};

// Profile sidebar: what someone is open to. You can change your own.
export const OpenToCard = ({ profile, isSelf }) => {
    const { user } = useAppContext();
    const [tags, setTags] = useState(profile?.open_to || []);
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState([]);
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    useEffect(() => { setTags(profile?.open_to || []); }, [profile?.id, profile?.open_to]);

    if (!isSelf && tags.length === 0) return null;
    return (
        <Card>
            <div className="ds-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <h3 className="ds-h3" style={{ margin: 0 }}>Open to</h3>
                {isSelf && user && !editing && <Button kind="ghost" size="sm" onClick={() => { setDraft(tags); setEditing(true); }}>Change</Button>}
            </div>
            {editing ? (
                <>
                    <div className="ts-options" role="group" aria-label="What you're open to">
                        {api.OPEN_TO.map((o) => (
                            <button key={o.id} type="button" className="ts-option" aria-pressed={draft.includes(o.id)}
                                onClick={() => setDraft((d) => (d.includes(o.id) ? d.filter((x) => x !== o.id) : [...d, o.id]))}>
                                {o.label}
                            </button>
                        ))}
                    </div>
                    <div className="ds-row" style={{ marginTop: 10, '--gap': '8px', justifyContent: 'flex-end' }}>
                        <Button size="sm" onClick={() => setEditing(false)}>Cancel</Button>
                        <Button kind="primary" size="sm" disabled={busy}
                            onClick={async () => {
                                const out = await run(() => api.setOpenTo(user.id, draft), 'Saved. People can now find you by these.');
                                if (out) { setTags(out.open_to || draft); setEditing(false); }
                            }}>Save</Button>
                    </div>
                </>
            ) : tags.length ? (
                <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>{tags.map((t) => <Chip key={t} tone="go">{openToLabel(t) || t}</Chip>)}</div>
            ) : (
                <div className="ds-small">Tell people what you're looking for, like a team, a co-founder or a mentor. It helps the right people find you.</div>
            )}
            {toastNode}
        </Card>
    );
};
