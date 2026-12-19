// "Your space": the personal dashboard and the hub for everything that used to
// live in the slide-out menu. Replaces the My Activity page.
import React, { useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { Page, Section, Stat, Tabs, List, Item, Empty, Tile, Avatar, Button, Chip, compact, timeAgo, go } from '../ui';
import useOpenIdea from '../useOpenIdea';
import { openShell } from '../AppShell';

const countOf = (u, key) => Number(u?.[`${key}Count`] ?? u?.[`${key}_count`] ?? (Array.isArray(u?.[key]) ? u[key].length : 0)) || 0;

export const IdeaRow = ({ idea, onOpen }) => (
    <Item
        lead={<span className="ds-item-lead">{idea.title_image || idea.titleImage ? <img src={idea.title_image || idea.titleImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} /> : '💡'}</span>}
        title={idea.title}
        meta={[idea.type || idea.category, `▲ ${compact(idea.votes)}`, `${compact(idea.commentCount ?? idea.comment_count ?? 0)} comments`, timeAgo(idea.created_at || idea.timestamp)].filter(Boolean).join(' · ')}
        onClick={() => onOpen(idea)}
    />
);

const YouScreen = () => {
    const { user, ideas, getUserActivity, getGroups, setCurrentPage, viewProfile, setShowMessaging, setIsFormOpen, setDraftTitle, canModerate, isDarkMode, toggleTheme, logout } = useAppContext();
    const { getMyTasks } = usePlans();
    const openIdea = useOpenIdea();
    const [tab, setTab] = useState('posted');
    const [sparks, setSparks] = useState([]);
    const [clubs, setClubs] = useState([]);
    const [tasks, setTasks] = useState([]);

    const mine = useMemo(() => (ideas || []).filter((i) => user && String(i.author_id) === String(user.id)), [ideas, user]);
    const forks = useMemo(() => mine.filter((i) => i.forkedFrom || i.parentIdeaId), [mine]);

    useEffect(() => {
        if (!user?.id) return undefined;
        let active = true;
        Promise.resolve(getUserActivity?.(user.id)).then((res) => {
            if (!active) return;
            const byId = new Map((ideas || []).map((i) => [String(i.id), i]));
            const seen = new Set();
            setSparks((res?.sparksGiven || []).map((r) => byId.get(String(r.idea_id))).filter((i) => i && !seen.has(i.id) && seen.add(i.id)));
        }).catch(() => {});
        Promise.resolve(getGroups?.()).then((g) => { if (active) setClubs((g || []).filter((c) => (c.members || []).includes(user.id))); }).catch(() => {});
        Promise.resolve(getMyTasks?.()).then((t) => { if (active) setTasks(Array.isArray(t) ? t : []); }).catch(() => {});
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, ideas?.length]);

    if (!user) {
        return (
            <Page>
                <Empty icon="👋" title="Your space" action={<Button kind="primary" onClick={() => openShell('login')}>Log in</Button>}>
                    Log in to see your ideas, clubs, tasks and coins in one place.
                </Empty>
            </Page>
        );
    }

    const lists = { posted: mine, upvoted: sparks, forks };
    const shown = lists[tab] || [];
    const nav = (p) => go(setCurrentPage, p);
    const newIdea = () => { setDraftTitle(''); setIsFormOpen(true); };

    return (
        <Page>
            <header className="ds-row" style={{ '--gap': '14px', marginBottom: 'var(--s5)' }}>
                <Avatar src={user.avatar} name={user.username} size={56} />
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h1 className="ds-h1" style={{ fontSize: 'var(--t-2xl)' }}>Hi, {String(user.username || 'there').split(' ')[0]}</h1>
                    <div className="ds-muted">{user.handle ? `@${user.handle} · ` : ''}{user.location || 'Your space'}</div>
                </div>
                <Button kind="secondary" className="ds-only-desktop" onClick={() => viewProfile(user.id)}>View profile</Button>
            </header>

            <div className="ds-stats">
                <Stat label="Influence" value={compact(user.influence)} hint="From votes on your ideas" />
                <Stat label="Coins" value={compact(user.coins)} hint="Tip, stake and boost" onClick={() => nav('store')} />
                <Stat label="Ideas" value={mine.length} hint={forks.length ? `${forks.length} forks` : 'Posted by you'} />
                <Stat label="Followers" value={compact(countOf(user, 'followers'))} hint={`Following ${compact(countOf(user, 'following'))}`} onClick={() => viewProfile(user.id)} />
            </div>

            <div className="ds-two-col" style={{ marginTop: 'var(--s6)' }}>
                <div>
                    {tasks.length > 0 && (
                        <Section title="You're working on" style={{ marginTop: 0, marginBottom: 'var(--s6)' }}>
                            <List>
                                {tasks.map((t) => (
                                    <Item key={t.id}
                                        lead={<span className="ds-item-lead">{t.status === 'review' ? '⏳' : '🛠️'}</span>}
                                        title={t.title}
                                        meta={`${t.idea?.title || 'Idea'} · ${t.status === 'review' ? 'Waiting for review' : 'In progress'}`}
                                        onClick={() => openIdea(t.idea_id)} />
                                ))}
                            </List>
                        </Section>
                    )}

                    <Section title="Your ideas" style={{ marginTop: 0 }}>
                        <Tabs value={tab} onChange={setTab} style={{ marginBottom: 'var(--s3)' }} tabs={[
                            { id: 'posted', label: 'Posted', count: mine.length },
                            { id: 'upvoted', label: 'Upvoted', count: sparks.length },
                            { id: 'forks', label: 'Forks', count: forks.length },
                        ]} />
                        {shown.length === 0 ? (
                            <div className="ds-card is-quiet">
                                <Empty icon={tab === 'posted' ? '💡' : tab === 'forks' ? '🍴' : '▲'}
                                    title={tab === 'posted' ? 'No ideas yet' : tab === 'forks' ? 'No forks yet' : 'Nothing upvoted yet'}
                                    action={tab === 'posted' ? <Button kind="primary" onClick={newIdea}>Post your first idea</Button> : <Button kind="secondary" onClick={() => nav('home')}>Browse ideas</Button>}>
                                    {tab === 'posted' ? 'Share a problem you care about and how you would fix it.' : tab === 'forks' ? 'Fork an idea to try your own take on it.' : 'Ideas you vote for land here so you can find them again.'}
                                </Empty>
                            </div>
                        ) : (
                            <List>{shown.slice(0, 12).map((i) => <IdeaRow key={i.id} idea={i} onOpen={openIdea} />)}</List>
                        )}
                    </Section>
                </div>

                <aside>
                    <Section title="Your clubs" action={clubs.length ? 'All clubs' : null} onAction={() => nav('groups')} style={{ marginTop: 0 }}>
                        {clubs.length === 0 ? (
                            <div className="ds-card is-quiet"><Empty icon="🏠" title="No clubs yet" action={<Button kind="secondary" size="sm" onClick={() => nav('groups')}>Find a club</Button>}>Clubs are where people team up on ideas.</Empty></div>
                        ) : (
                            <List>
                                {clubs.slice(0, 5).map((c) => (
                                    <Item key={c.id} lead={<span className="ds-item-lead">{c.badge || '🏠'}</span>} title={c.name} meta={`${c.memberCount || (c.members || []).length} members`}
                                        onClick={() => { try { localStorage.setItem('woi_open_club_id', String(c.id)); } catch { /* */ } nav('groups'); }} />
                                ))}
                            </List>
                        )}
                    </Section>
                </aside>
            </div>

            <Section title="Everything else">
                <div className="ds-tiles">
                    <Tile icon="👤" label="Profile" hint="How others see you" onClick={() => viewProfile(user.id)} />
                    <Tile icon="💬" label="Messages" hint="Chats and stories" onClick={() => setShowMessaging(true)} />
                    <Tile icon="🪙" label="Coins & plans" hint={`${compact(user.coins)} coins`} onClick={() => nav('store')} />
                    <Tile icon="🤝" label="Needs you" hint="Tasks you can pick up" onClick={() => nav('needs')} />
                    <Tile icon="🧭" label="People" hint="Find collaborators" onClick={() => nav('people')} />
                    <Tile icon="🏆" label="Leaderboard" hint="Top people and ideas" onClick={() => nav('leaderboard')} />
                    <Tile icon="📗" label="Field Guide" hint="How it works, staying safe" onClick={() => nav('fieldguide')} />
                    <Tile icon="🙌" label="Volunteer" hint="Events and shifts near you" onClick={() => nav('quests')} />
                    {canModerate && <Tile icon="🛡️" label="Moderation" hint="Reports and users" onClick={() => nav('admin')} />}
                    <Tile icon={isDarkMode ? '☀️' : '🌙'} label={isDarkMode ? 'Light mode' : 'Dark mode'} hint="Appearance" onClick={toggleTheme} />
                    <Tile icon="📜" label="Rules" hint="Community rules" onClick={() => openShell('rules')} />
                    <Tile icon="⚖️" label="Privacy" hint="Privacy policy" onClick={() => openShell('policy')} />
                </div>
                <div style={{ marginTop: 'var(--s5)', display: 'flex', justifyContent: 'center' }}>
                    <Button kind="danger" onClick={() => logout?.()}>Log out</Button>
                </div>
            </Section>
        </Page>
    );
};

export default YouScreen;
