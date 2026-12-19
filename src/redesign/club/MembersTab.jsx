// Members: join requests for leads, the roster with roles and titles, and
// per-member actions (role, title, mute, remove, hand over).
import React, { useCallback, useEffect, useState } from 'react';
import { Check, X, MessageCircle } from 'lucide-react';
import { Card, Button, Chip, Section, Sheet, Avatar, Empty, timeAgo } from '../ui';
import * as api from '../../team/teamApi';
import { nameOf, RoleChip, Field } from './shared';

const MemberSheet = ({ ctx, member, onClose }) => {
    const { club, role: myRole, run, busy, reload, user } = ctx;
    const [title, setTitle] = useState(member.title || '');
    const memberRun = club.governance === 'member_run';
    const isLeader = myRole === 'leader';
    const roles = isLeader ? ['co_lead', 'moderator', 'member'] : ['moderator', 'member'];
    const canChangeRole = ctx.canLead && member.role !== 'leader' && !(member.role === 'co_lead' && !isLeader) && member.user_id !== user.id;
    const muted = member.muted_until && new Date(member.muted_until) > new Date();
    const done = async (ok) => { if (ok) { await reload(); onClose(); } };

    return (
        <Sheet title={nameOf(member.profile)} onClose={onClose}>
            <p className="ds-small" style={{ marginTop: 0 }}>{api.ROLE_LABEL[member.role]}{member.title ? ` · ${member.title}` : ''} · joined {timeAgo(member.joined_at)}</p>
            {canChangeRole && (
                <Section title="Role" style={{ marginTop: 0 }}>
                    {memberRun ? (
                        <p className="ds-small">This club is member-run, so roles change by vote. Use Votes → Propose → Elect or change a role.</p>
                    ) : (
                        <div className="ts-options">
                            {roles.map((r) => (
                                <button key={r} type="button" className="ts-option" aria-pressed={member.role === r} disabled={busy}
                                    onClick={() => run(() => api.setMemberRole(club.id, member.user_id, r), `${nameOf(member.profile)} is now ${api.ROLE_LABEL[r].toLowerCase()}.`).then(done)}>
                                    {api.ROLE_LABEL[r]}
                                    <small>{{ co_lead: 'Approves joins, edits rules, makes channels, appoints moderators.', moderator: 'Removes posts that break rules, pins and locks threads, mutes.', member: 'Chats, posts, shares files and votes.' }[r]}</small>
                                </button>
                            ))}
                        </div>
                    )}
                </Section>
            )}
            {ctx.canLead && <Section title="Title">
                <div className="ds-row" style={{ '--gap': '8px' }}>
                    <input className="ts-input" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Treasurer, Events lead" aria-label="Title" />
                    <Button disabled={busy || title === (member.title || '')} onClick={() => run(() => api.setMemberTitle(club.id, member.user_id, title.trim()), 'Title saved.').then(done)}>Save</Button>
                </div>
            </Section>}
            {member.role === 'member' && (
                <Section title="Moderation">
                    <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                        {muted
                            ? <Button onClick={() => run(() => api.muteMember(club.id, member.user_id, 0), 'Unmuted.').then(done)}>Unmute</Button>
                            : <Button onClick={() => run(() => api.muteMember(club.id, member.user_id, 24), 'Muted for 24 hours.').then(done)}>Mute 24 hours</Button>}
                        <Button kind="danger" onClick={() => window.confirm(`Remove ${nameOf(member.profile)} from ${club.name}?`)
                            && run(() => api.removeMember(club.id, member.user_id), 'Removed from the club.').then(done)}>Remove from club</Button>
                    </div>
                    <p className="ds-small">They can still appeal to site moderators. Strikes and bans are for site moderators only.</p>
                </Section>
            )}
            {isLeader && member.role === 'co_lead' && !memberRun && (
                <Section title="Leadership">
                    <Button onClick={() => window.confirm(`Hand ${club.name} over to ${nameOf(member.profile)}? You'll become a co-lead.`)
                        && run(() => api.handOver(club.id, member.user_id), 'Leadership handed over.').then(done)}>Make them leader</Button>
                </Section>
            )}
        </Sheet>
    );
};

const MembersTab = ({ ctx }) => {
    const { club, members, canLead, canModerate, run, reload, openProfile, message, user } = ctx;
    const [requests, setRequests] = useState([]);
    const [editing, setEditing] = useState(null);
    const loadRequests = useCallback(async () => {
        if (!canLead) return;
        setRequests(await api.getJoinRequests(club.id).catch(() => []));
    }, [club.id, canLead]);
    useEffect(() => { void loadRequests(); }, [loadRequests]);

    const decide = async (r, approve) => {
        if (await run(() => api.decideJoinRequest(r.id, approve), approve ? `${nameOf(r.profile)} joined.` : 'Request declined.')) {
            await loadRequests(); await reload();
        }
    };
    const canEdit = (m) => (canLead && m.role !== 'leader' && m.user_id !== user?.id) || (canModerate && !canLead && m.role === 'member');

    return (
        <div>
            {canLead && requests.length > 0 && (
                <Section title={`Asking to join (${requests.length})`} style={{ marginTop: 0 }}>
                    <div className="ds-stack" style={{ '--gap': '10px' }}>
                        {requests.map((r) => (
                            <Card key={r.id}>
                                <div className="ds-row" style={{ '--gap': '10px' }}>
                                    <Avatar src={r.profile?.avatar_url} name={nameOf(r.profile)} size={40} />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <button type="button" className="ds-link" onClick={() => openProfile(r.user_id)}>{nameOf(r.profile)}</button>
                                        <div className="ds-small">{r.message || 'No message'} · {timeAgo(r.created_at)}</div>
                                    </div>
                                    <Button size="sm" kind="go" onClick={() => decide(r, true)} aria-label="Approve"><Check size={16} /></Button>
                                    <Button size="sm" onClick={() => decide(r, false)} aria-label="Decline"><X size={16} /></Button>
                                </div>
                            </Card>
                        ))}
                    </div>
                </Section>
            )}
            <Section title={`${members.length} ${members.length === 1 ? 'member' : 'members'}`} style={canLead && requests.length ? undefined : { marginTop: 0 }}>
                {members.length === 0 ? <Empty title="No members yet" /> : (
                    <Card flush>
                        <div className="ds-list">
                            {members.map((m) => (
                                <div key={m.user_id} className="ds-item">
                                    <Avatar src={m.profile?.avatar_url} name={nameOf(m.profile)} size={40} />
                                    <div className="ds-item-main">
                                        <div className="ds-item-title">
                                            <button type="button" className="ds-link" style={{ color: 'var(--ink)' }} onClick={() => openProfile(m.user_id)}>{nameOf(m.profile)}</button>
                                            {' '}<span className="ts-badges"><RoleChip role={m.role} title={m.title} />
                                                {m.muted_until && new Date(m.muted_until) > new Date() && <Chip>Muted</Chip>}</span>
                                        </div>
                                        <div className="ds-item-meta">
                                            {[m.profile?.location, (m.profile?.open_to || []).map((t) => api.OPEN_TO.find((o) => o.id === t)?.label).filter(Boolean).join(', '), `joined ${timeAgo(m.joined_at)}`].filter(Boolean).join(' · ')}
                                        </div>
                                    </div>
                                    <div className="ds-row" style={{ '--gap': '4px' }}>
                                        {user && m.user_id !== user.id && <button type="button" className="ds-iconbtn" aria-label={`Message ${nameOf(m.profile)}`} onClick={() => message(m.user_id)}><MessageCircle size={16} /></button>}
                                        {canEdit(m) && <Button size="sm" onClick={() => setEditing(m)}>Manage</Button>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}
            </Section>
            {editing && <MemberSheet ctx={ctx} member={editing} onClose={() => setEditing(null)} />}
        </div>
    );
};

export default MembersTab;
