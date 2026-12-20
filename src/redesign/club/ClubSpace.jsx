// One club's team space: Home, Chat, Forum, Files, Votes, Members, Rules.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Share2, LogOut } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import ShareSheet from '../../share/ShareSheet';
import { Page, Tabs, Button, Chip, Empty } from '../ui';
import { openShell } from '../AppShell';
import * as api from '../../team/teamApi';
import { useToast, useAction, Sheet } from './shared';
import HomeTab from './HomeTab';
import ChatTab from './ChatTab';
import ForumTab from './ForumTab';
import FilesTab from './FilesTab';
import VotesTab from './VotesTab';
import MembersTab from './MembersTab';
import RulesTab from './RulesTab';
import CalendarPage from '../../components/calendar/CalendarPage';
import ImpactDashboard from '../../components/impact/ImpactDashboard';
import { useFeatures } from '../../features';
import './team.css';

const TABS = [
    { id: 'home', label: 'Home' },
    { id: 'chat', label: 'Chat' },
    { id: 'forum', label: 'Forum' },
    { id: 'files', label: 'Files' },
    { id: 'votes', label: 'Votes' },
    { id: 'calendar', label: 'Calendar' },
    { id: 'impact', label: 'Impact' },
    { id: 'members', label: 'Members' },
    { id: 'rules', label: 'Rules' },
];
const TAB_KEY = 'woi_club_tab';
// Chat, forum, files and votes are the club_spaces wave (src/features.jsx).
const SPACE_TABS = ['chat', 'forum', 'files', 'votes'];
// The calendar and impact tabs open with their own waves.
const WAVE_TABS = { calendar: 'events_calendar', impact: 'impact_dashboard' };
const CalendarTab = ({ ctx }) => <CalendarPage groupId={ctx.club.id} groupName={ctx.club.name} embedded />;
const ImpactTab = ({ ctx }) => <ImpactDashboard groupId={ctx.club.id} embedded />;

const JoinSheet = ({ club, rules, onClose, onJoin, busy }) => {
    const [message, setMessage] = useState('');
    const asks = club.join_policy === 'request';
    return (
        <Sheet title={asks ? `Ask to join ${club.name}` : `Join ${club.name}`} onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Not now</Button>
                <Button kind="go" disabled={busy} onClick={() => onJoin(message)}>{rules.length ? 'I agree, ' : ''}{asks ? 'send request' : 'join'}</Button>
            </div>}>
            {rules.length > 0 && (
                <>
                    <p className="ds-small" style={{ marginTop: 0 }}>Members agree to the club's rules, on top of the site rules.</p>
                    <ol style={{ paddingLeft: '1.2em', margin: '0 0 var(--s4)' }}>
                        {rules.map((r) => <li key={r.id} style={{ marginBottom: 6 }}><b>{r.title}</b>{r.body ? <div className="ds-small">{r.body}</div> : null}</li>)}
                    </ol>
                </>
            )}
            {asks && (
                <label className="ts-field"><span>Say hello (optional)</span>
                    <textarea className="ts-textarea" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)}
                        placeholder="Why you'd like to join, or what you can help with" />
                </label>
            )}
            {!rules.length && !asks && <p className="ds-muted">You&apos;ll be able to post ideas with the club and team up with its members.</p>}
        </Sheet>
    );
};

const ClubSpace = ({ clubId, onBack, initialTab, initialProposal }) => {
    const { user, viewProfile, setMessagingUserId, setShowMessaging } = useAppContext();
    const { isOn } = useFeatures();
    const spaces = isOn('club_spaces');
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [club, setClub] = useState(null);
    const [members, setMembers] = useState([]);
    const [rules, setRules] = useState([]);
    const [request, setRequest] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const [missing, setMissing] = useState(false);
    const [tab, setTab] = useState(() => initialTab || (() => { try { return sessionStorage.getItem(`${TAB_KEY}:${clubId}`); } catch { return null; } })() || 'home');
    const [joining, setJoining] = useState(false);
    const [sharing, setSharing] = useState(false);

    const reload = useCallback(async () => {
        try {
            const [c, m, r, req] = await Promise.all([
                api.getClub(clubId), api.getMembers(clubId), api.getRules(clubId),
                user ? api.getMyJoinRequest(clubId, user.id).catch(() => null) : null,
            ]);
            if (!c) { setMissing(true); return; }
            setClub(c); setMembers(m); setRules(r); setRequest(req);
        } catch (e) {
            toast(e.message, true);
        } finally { setLoaded(true); }
    }, [clubId, user, toast]);

    useEffect(() => { void reload(); }, [reload]);
    useEffect(() => { try { sessionStorage.setItem(`${TAB_KEY}:${clubId}`, tab); } catch { /* */ } }, [tab, clubId]);

    const me = useMemo(() => members.find((m) => m.user_id === user?.id) || null, [members, user]);
    const role = me?.role || null;
    const ctx = useMemo(() => ({
        club, members, rules, user, me, role,
        isMember: !!me,
        canLead: role === 'leader' || role === 'co_lead',
        canModerate: role === 'leader' || role === 'co_lead' || role === 'moderator',
        reload, toast, run, busy,
        openProfile: (id) => viewProfile?.(id),
        message: (id) => { setMessagingUserId?.(id); setShowMessaging?.(true); },
        goTab: setTab,
        spaces,
    }), [club, members, rules, user, me, role, reload, toast, run, busy, viewProfile, setMessagingUserId, setShowMessaging, spaces]);

    if (missing) {
        return <Page><button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> Clubs</button>
            <Empty icon="🔒" title="This club is private or no longer exists" /></Page>;
    }
    if (!loaded || !club) return <Page><div className="ds-muted">Loading club…</div></Page>;

    const join = async (message) => {
        const status = await run(() => api.joinClub(club.id, message));
        if (!status) return;
        if (status === 'member' && rules.length) await api.acceptRules(club.id).catch(() => {});
        setJoining(false);
        toast(status === 'requested' ? 'Request sent. A club lead will review it.' : `Welcome to ${club.name}!`);
        await reload();
    };
    const leave = async () => {
        if (!window.confirm(`Leave ${club.name}?`)) return;
        if (await run(() => api.leaveClub(club.id, user.id), 'You left the club.')) await reload();
    };
    const startJoin = () => { if (!user) { openShell('signup'); return; } setJoining(true); };

    const color = club.color || '#c44a35';
    const cover = club.banner_url;
    const mode = api.GOVERNANCE[club.governance] || api.GOVERNANCE.led;
    const pending = request?.status === 'pending';

    let joinButton = null;
    if (!me) {
        if (pending) joinButton = <Button onClick={() => run(() => api.withdrawJoinRequest(club.id), 'Request withdrawn.').then(reload)}>Request sent · withdraw</Button>;
        else if (club.join_policy === 'invite') joinButton = <Chip>Invite only</Chip>;
        else joinButton = <Button kind="go" onClick={startJoin}>{club.join_policy === 'request' ? 'Ask to join' : 'Join club'}</Button>;
    }

    const hiddenTab = (id) => (!spaces && SPACE_TABS.includes(id)) || (WAVE_TABS[id] && !isOn(WAVE_TABS[id]));
    const shownTab = hiddenTab(tab) ? 'home' : tab;
    const tabs = TABS.filter((t) => !hiddenTab(t.id));
    const Tab = { home: HomeTab, chat: ChatTab, forum: ForumTab, files: FilesTab, votes: VotesTab, calendar: CalendarTab, impact: ImpactTab, members: MembersTab, rules: RulesTab }[shownTab] || HomeTab;

    return (
        <Page>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> Clubs</button>
            <div className="ts-cover" style={{ background: `${cover ? `center/cover url("${cover}"), ` : ''}linear-gradient(135deg, ${color}, ${color}99)` }}>
                <span className="ts-cover-emoji" aria-hidden="true">{club.badge || '🏠'}</span>
                <div>
                    <h1>{club.name}</h1>
                    {club.description && <p>{String(club.description).replace(/\[(category|emoji):[^\]]+\]/gi, '').trim()}</p>}
                </div>
            </div>
            <div className="ts-headbar">
                <Chip tone="brand">{mode.label}</Chip>
                <Chip>{api.JOIN_POLICY[club.join_policy]?.label || 'Open'}</Chip>
                <span className="ds-small">{members.length} {members.length === 1 ? 'member' : 'members'}</span>
                {me && <Chip tone="go">{me.role === 'member' ? 'Member' : api.ROLE_LABEL[me.role]}</Chip>}
                <span className="ts-grow" />
                {joinButton}
                <Button size="sm" onClick={() => setSharing(true)}><Share2 size={14} /> Invite</Button>
                {me && me.role !== 'leader' && <Button size="sm" kind="ghost" onClick={leave} aria-label="Leave club"><LogOut size={14} /></Button>}
            </div>
            <Tabs tabs={tabs} value={shownTab} onChange={setTab} style={{ marginBottom: 'var(--s5)' }} />
            <Tab ctx={ctx} initialProposal={shownTab === 'votes' ? initialProposal : undefined} />
            {joining && <JoinSheet club={club} rules={rules} busy={busy} onClose={() => setJoining(false)} onJoin={join} />}
            {sharing && (
                <ShareSheet kind="club" id={club.id} title="Invite people to this club"
                    data={{ ...club, description: club.description, category: club.category }} onClose={() => setSharing(false)} />
            )}
            {toastNode}
        </Page>
    );
};

export default ClubSpace;
