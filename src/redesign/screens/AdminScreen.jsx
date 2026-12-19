// Moderation console: side navigation with counts instead of ten wrapping tab buttons,
// an overview that says what needs attention, and the same actions as before.
import React, { useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import FeedRankingPanel from '../../components/FeedRankingPanel';
import IdentityAdminTab, { RevokeBadgeButton } from '../../components/identity/IdentityAdminTab';
import { Shield, LayoutDashboard, Flag, BadgeCheck, Inbox, Tags, Users, FileText, SlidersHorizontal, Lightbulb, Sparkles, ListChecks, Scale, Clock } from 'lucide-react';
import FounderHome from '../../founder/FounderHome';
import FounderInbox from '../../founder/FounderInbox';
import SafetyQueue from '../../safety/SafetyQueue';
import AppealsQueue from '../../safety/AppealsQueue';
import SafetyRulesPanel from '../../safety/SafetyRulesPanel';
import { Page, PageHeader, Stat, List, Item, Empty, Button, Chip, Card, Filters, SearchField, Avatar, Lead, Notice, timeAgo } from '../ui';

const INBOX_TYPES = {
    feedback: ['feedback', 'website_feedback'],
    ban_review: ['ban_review', 'ban_reviews'],
    role_request: ['role_request', 'applications', 'application'],
};
const INBOX_ALL = Object.values(INBOX_TYPES).flat();
// Where the founder inbox's "Open" buttons go: inbox lane -> section here (and inbox filter).
const OPEN_TAB = {
    reports: ['reports'], appeals: ['appeals'], identity: ['identity'], category: ['categories'], content: ['content'],
    ranking: ['ranking'], safety_rules: ['safety_rules'],
    feedback: ['inbox', 'feedback'], ban_reviews: ['inbox', 'ban_review'], role_requests: ['inbox', 'role_request'],
};

const AdminScreen = () => {
    const {
        user, canModerate, isAdmin, allUsers, ideas, getSystemStats, getModerationReports,
        getCategoryRequests, approveCategoryRequest, rejectCategoryRequest, reviewReport,
        deleteIdeaModeration, banUser, unbanUser, assignUserRole,
    } = useAppContext();
    // Admins land on Founder home, moderators on the staff inbox.
    const [picked, setSection] = useState(null);
    const section = picked || (isAdmin ? 'founder' : 'waiting');
    const openTab = (tab) => {
        const to = OPEN_TAB[tab];
        if (!to) return;
        if (to[1]) setInboxFilter(to[1]);
        setSection(to[0]);
        window.scrollTo(0, 0);
    };
    const [notice, setNotice] = useState('');
    const [stats, setStats] = useState({});
    const [reports, setReports] = useState([]);
    const [categories, setCategories] = useState([]);
    const [inboxFilter, setInboxFilter] = useState('all');
    const [userQ, setUserQ] = useState('');
    const [ideaQ, setIdeaQ] = useState('');

    const load = async () => {
        const [s, r, c] = await Promise.all([
            getSystemStats?.(), getModerationReports?.(), getCategoryRequests ? getCategoryRequests() : [],
        ]);
        setStats(s || {});
        setReports(Array.isArray(r) ? r : []);
        setCategories(Array.isArray(c) ? c : []);
    };
    useEffect(() => { if (canModerate) void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canModerate]);

    const openReports = useMemo(() => reports.filter((r) => !INBOX_ALL.includes(r.target_type) && (r.status || 'open') !== 'resolved' && r.status !== 'dismissed'), [reports]);
    const inbox = useMemo(() => reports.filter((r) => (inboxFilter === 'all' ? INBOX_ALL : INBOX_TYPES[inboxFilter] || []).includes(r.target_type)), [reports, inboxFilter]);
    const pendingCats = categories.filter((c) => (c.status || 'pending') === 'pending');
    const users = useMemo(() => {
        const q = userQ.trim().toLowerCase().replace(/^@/, '');
        const list = allUsers || [];
        return q ? list.filter((u) => `${u.username} ${u.handle} ${u.email}`.toLowerCase().includes(q)) : list.slice(0, 20);
    }, [allUsers, userQ]);
    const content = useMemo(() => {
        const q = ideaQ.trim().toLowerCase();
        const list = ideas || [];
        return q ? list.filter((i) => `${i.title} ${i.author}`.toLowerCase().includes(q)) : list.slice(0, 20);
    }, [ideas, ideaQ]);

    if (!user || !canModerate) {
        return <Page><Empty icon="🛡️" title="Staff only">You need a moderator or admin role to open this page.</Empty></Page>;
    }

    const NAV = [
        ...(isAdmin
            ? [{ id: 'founder', label: 'Founder home', icon: Sparkles, tone: 'staff' }]
            : [{ id: 'waiting', label: 'Waiting for staff', icon: Clock, tone: 'staff' }]),
        { id: 'overview', label: 'Overview', icon: LayoutDashboard, tone: 'staff' },
        { id: 'reports', label: 'Safety Queue', icon: Flag, tone: 'ideas', count: openReports.length },
        { id: 'appeals', label: 'Appeals', icon: Scale, tone: 'people' },
        { id: 'safety_rules', label: 'Safety checks', icon: ListChecks, tone: 'guide' },
        { id: 'identity', label: 'Identity', icon: BadgeCheck, tone: 'people' },
        { id: 'inbox', label: 'Inbox', icon: Inbox, tone: 'inbox', count: reports.filter((r) => INBOX_ALL.includes(r.target_type)).length },
        { id: 'categories', label: 'Categories', icon: Tags, tone: 'clubs', count: pendingCats.length },
        { id: 'users', label: 'Users', icon: Users, tone: 'needs' },
        { id: 'content', label: 'Content', icon: FileText, tone: 'guide' },
        ...(isAdmin ? [{ id: 'ranking', label: 'Feed ranking', icon: SlidersHorizontal, tone: 'ranks' }] : []),
    ];
    const act = async (fn) => { const res = await fn(); if (res && res.success === false) setNotice(res.reason || 'That did not work. Please try again.'); await load(); };

    const ReportRow = ({ r }) => (
        <Item lead={<Lead tone="ideas" icon={Flag} />}
            title={<span style={{ whiteSpace: 'normal' }}>{r.reason || 'No reason given'}</span>}
            meta={`${r.target_type} · ${String(r.target_id || '').slice(0, 8)} · ${timeAgo(r.created_at)}${r.details ? ` · ${r.details}` : ''}`}
            trailing={<div className="ds-row" style={{ '--gap': '6px' }}>
                <Button kind="secondary" size="sm" onClick={() => act(() => reviewReport(r.id, 'Resolved by moderator', 'resolved'))}>Resolve</Button>
                <Button kind="ghost" size="sm" onClick={() => act(() => reviewReport(r.id, 'Dismissed', 'dismissed'))}>Dismiss</Button>
            </div>} />
    );

    return (
        <Page style={{ maxWidth: 1200 }}>
            {section !== 'founder' && <PageHeader icon={Shield} eyebrow={`Signed in as ${user.username} · ${user.role || 'user'}`} title={isAdmin ? 'Staff tools' : 'Moderation'} />}
            <div className="ds-admin">
                <nav className="ds-admin-nav" aria-label="Moderation sections">
                    {NAV.map((n) => (
                        <button key={n.id} type="button" className="ds-side-item" data-tone={n.tone} aria-current={section === n.id ? 'page' : undefined} onClick={() => setSection(n.id)}>
                            <span className="ds-side-icon" aria-hidden="true"><n.icon size={16} /></span>{n.label}{n.count ? <span className="ds-count">{n.count}</span> : null}
                        </button>
                    ))}
                </nav>

                <div className="ds-admin-panel">
                    {section === 'founder' && isAdmin && (
                        <FounderHome name={user.username} openableTabs={Object.keys(OPEN_TAB)} onOpenTab={openTab} />
                    )}
                    {section === 'waiting' && (
                        <FounderInbox isAdmin={isAdmin} openableTabs={Object.keys(OPEN_TAB)} onOpenTab={openTab} />
                    )}
                    {section === 'appeals' && <Card><AppealsQueue /></Card>}
                    {section === 'safety_rules' && <Card><SafetyRulesPanel isAdmin={isAdmin} /></Card>}
                    {section === 'overview' && (
                        <>
                            <div className="ds-stats">
                                <Stat tone="needs" icon={Users} label="People" value={(stats.totalUsers || 0).toLocaleString()} />
                                <Stat tone="ranks" icon={Lightbulb} label="Ideas" value={(stats.totalIdeas || 0).toLocaleString()} />
                                <Stat tone="ideas" icon={Flag} label="Open reports" value={(stats.pendingReports ?? openReports.length).toLocaleString()} onClick={() => setSection('reports')} />
                                <Stat tone="clubs" icon={Tags} label="Category requests" value={pendingCats.length} onClick={() => setSection('categories')} />
                            </div>
                            <Card>
                                <h2 className="ds-h3" style={{ marginBottom: 10 }}>Needs attention</h2>
                                {openReports.length === 0 && pendingCats.length === 0
                                    ? <Empty icon="✅" title="Nothing waiting">New reports and requests will show up here.</Empty>
                                    : <List>{openReports.slice(0, 5).map((r) => <ReportRow key={r.id} r={r} />)}
                                        {pendingCats.slice(0, 3).map((c) => <Item key={c.id} lead={<Lead tone="clubs" icon={Tags} />} title={`New category: ${c.name || c.category_name}`} meta="Category request" onClick={() => setSection('categories')} />)}
                                    </List>}
                            </Card>
                        </>
                    )}

                    {section === 'reports' && <Card><SafetyQueue onChanged={load} /></Card>}

                    {section === 'identity' && <Card><IdentityAdminTab isAdmin={isAdmin} /></Card>}

                    {section === 'inbox' && (
                        <>
                            <Filters value={inboxFilter} onChange={setInboxFilter} options={[
                                { id: 'all', label: 'All' }, { id: 'feedback', label: 'Feedback' }, { id: 'ban_review', label: 'Ban reviews' }, { id: 'role_request', label: 'Role requests' },
                            ]} />
                            {inbox.length ? <List>{inbox.map((r) => <ReportRow key={r.id} r={r} />)}</List> : <Card quiet><Empty icon="📥" title="Inbox is empty" /></Card>}
                        </>
                    )}

                    {section === 'categories' && (categories.length ? (
                        <List>{categories.map((c) => (
                            <Item key={c.id} lead={<Lead tone="clubs" icon={Tags} />} title={c.name || c.category_name || 'Unnamed'} meta={`Requested by ${c.requested_by || 'someone'} · ${c.status || 'pending'}`}
                                trailing={(c.status || 'pending') === 'pending' && <div className="ds-row" style={{ '--gap': '6px' }}>
                                    <Button kind="go" size="sm" onClick={() => act(() => approveCategoryRequest?.(c.id))}>Approve</Button>
                                    <Button kind="ghost" size="sm" onClick={() => act(() => rejectCategoryRequest?.(c.id))}>Reject</Button>
                                </div>} />
                        ))}</List>
                    ) : <Card quiet><Empty icon="🏷️" title="No category requests" /></Card>)}

                    {section === 'users' && (
                        <>
                            <SearchField value={userQ} onChange={setUserQ} placeholder="Search by name, @handle or email" />
                            <List>{users.map((u) => (
                                <Item key={u.id} lead={<Avatar src={u.avatar} name={u.username} size={36} />}
                                    title={<>{u.username}{u.isVerified ? ' ✔' : ''} {u.is_banned && <Chip tone="brand">banned</Chip>}</>}
                                    meta={[u.handle && `@${u.handle}`, u.email, u.role || 'user'].filter(Boolean).join(' · ')}
                                    trailing={<div className="ds-row" style={{ '--gap': '6px' }}>
                                        {isAdmin && (
                                            <select className="ds-select" defaultValue={u.role || 'user'} aria-label={`Role for ${u.username}`}
                                                onChange={(e) => act(() => assignUserRole(u.id, e.target.value))}>
                                                <option value="user">user</option><option value="moderator">moderator</option><option value="admin">admin</option>
                                            </select>
                                        )}
                                        {isAdmin && u.isVerified && <RevokeBadgeButton userId={u.id} onDone={(res) => { if (!res.success) setNotice(res.reason || 'Could not remove the badge.'); }} />}
                                        <Button kind={u.is_banned ? 'secondary' : 'danger'} size="sm" onClick={() => act(() => (u.is_banned ? unbanUser(u.id) : banUser(u.id, 'Manual moderation action')))}>{u.is_banned ? 'Unban' : 'Ban'}</Button>
                                    </div>} />
                            ))}</List>
                        </>
                    )}

                    {section === 'content' && (
                        <>
                            <SearchField value={ideaQ} onChange={setIdeaQ} placeholder="Search ideas by title or author" />
                            <List>{content.map((i) => (
                                <Item key={i.id} lead={<Lead tone="ideas" icon={Lightbulb} />} title={i.title} meta={`by ${i.author || 'Unknown'} · ${timeAgo(i.created_at || i.timestamp)}`}
                                    trailing={<Button kind="danger" size="sm" onClick={() => { if (window.confirm('Delete this idea?')) void act(() => deleteIdeaModeration(i.id)); }}>Delete</Button>} />
                            ))}</List>
                        </>
                    )}

                    {section === 'ranking' && <Card><FeedRankingPanel /></Card>}
                </div>
            </div>
            <Notice text={notice} onClose={() => setNotice('')} />
        </Page>
    );
};

export default AdminScreen;
