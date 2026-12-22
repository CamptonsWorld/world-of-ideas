// "Your space": the personal dashboard and the hub for everything that used to
// live in the slide-out menu. Replaces the My Activity page.
import React, { useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { categoryLabel } from '../../data/categories';
import { usePlans } from '../../context/PlansContext';
import { TrendingUp, Coins, Lightbulb, Users, UserRound, MessageCircle, Shield, Moon, Sun, ScrollText, Lock, Wrench, Hourglass, Heart, BellRing, Download, CheckCircle2, Globe2, CalendarDays, Flag, Briefcase } from 'lucide-react';
import { Page, Section, Stat, Tabs, List, Item, Empty, Tile, Avatar, Button, Lead, compact, timeAgo, go } from '../ui';
import useOpenIdea from '../useOpenIdea';
import { openShell } from '../AppShell';
import { useFeatures } from '../../features';
import { useI18n, useT } from '../../i18n/index.jsx';
import { YOU_GROUPS, youTiles } from '../../pages';
import { getMyTodos, todoWhen } from '../../followthrough/todos';
import { openNotification } from '../../notify/notificationLink';
import { useNewcomer } from '../../join/newcomer';

// How each kind of to-do looks in "Your to-dos".
const TODO_LOOK = {
    confirm_mission: { tone: 'coins', icon: CheckCircle2 },
    confirm_task: { tone: 'coins', icon: CheckCircle2 },
    mission: { tone: 'volunteer', icon: Globe2 },
    task: { tone: 'needs', icon: Wrench },
    event: { tone: 'clubs', icon: CalendarDays },
    big_day: { tone: 'volunteer', icon: Flag },
    role: { tone: 'people', icon: Briefcase },
};

const countOf = (u, key) => Number(u?.[`${key}Count`] ?? u?.[`${key}_count`] ?? (Array.isArray(u?.[key]) ? u[key].length : 0)) || 0;

export const IdeaRow = ({ idea, onOpen }) => {
    const t = useT();
    return (
        <Item
            lead={idea.title_image || idea.titleImage
                ? <span className="ds-item-lead"><img src={idea.title_image || idea.titleImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} /></span>
                : <Lead tone="ideas" icon={Lightbulb} />}
            title={idea.title}
            meta={[(idea.type || idea.category) && categoryLabel(idea.type || idea.category), idea.votes ? `▲ ${compact(idea.votes)}` : t('idea.new'), `${compact(idea.commentCount ?? idea.comment_count ?? 0)} comments`, timeAgo(idea.created_at || idea.timestamp)].filter(Boolean).join(' · ')}
            onClick={() => onOpen(idea)}
        />
    );
};

const YouScreen = () => {
    const { user, ideas, getUserActivity, getGroups, setCurrentPage, viewProfile, setShowMessaging, setIsFormOpen, setDraftTitle, canModerate, isAdmin, isDarkMode, toggleTheme, logout } = useAppContext();
    const { isOn } = useFeatures();
    const newcomer = useNewcomer();
    const { t } = useI18n();
    const { getMyTasks } = usePlans();
    const openIdea = useOpenIdea();
    const [tab, setTab] = useState('posted');
    const [sparks, setSparks] = useState([]);
    const [clubs, setClubs] = useState([]);
    const [tasks, setTasks] = useState([]);
    const [todos, setTodos] = useState(null); // null until loaded, or when the database can't list them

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
        getMyTodos().then((t) => { if (active) setTodos(t); });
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
            <header className="ds-page-header">
                <div className="ds-page-title">
                    <Avatar src={user.avatar} name={user.username} size={56} ring="var(--hue)" />
                    <div style={{ minWidth: 0 }}>
                        <h1 className="ds-h1" style={{ fontSize: 'var(--t-2xl)' }}>Hi, {String(user.username || 'there').split(' ')[0]}</h1>
                        <div className="ds-muted">{user.handle ? `@${user.handle} · ` : ''}{user.location || 'Your space'}</div>
                    </div>
                </div>
                <Button kind="secondary" className="ds-only-desktop" onClick={() => viewProfile(user.id)}>View profile</Button>
            </header>

            <div className="ds-stats">
                <Stat tone="ranks" icon={TrendingUp} label="Influence" value={compact(user.influence)} hint="From votes on your ideas" />
                {isOn('coin_store') && <Stat tone="coins" icon={Coins} label="Coins" value={compact(user.coins)} hint="Tip, stake and boost" onClick={() => nav('store')} />}
                <Stat tone="ideas" icon={Lightbulb} label="Ideas" value={mine.length} hint={forks.length ? `${forks.length} forks` : 'Posted by you'} />
                <Stat tone="clubs" icon={Users} label="Followers" value={compact(countOf(user, 'followers'))} hint={`Following ${compact(countOf(user, 'following'))}`} onClick={() => viewProfile(user.id)} />
            </div>

            <div className="ds-two-col" style={{ marginTop: 'var(--s6)' }}>
                <div>
                    {todos && (
                        <Section title="Your to-dos" tone="needs" style={{ marginTop: 0, marginBottom: 'var(--s6)' }}>
                            {todos.length === 0 ? (
                                <div className="ds-card is-quiet">
                                    <Empty icon="✅" title="Nothing on your list"
                                        action={<Button kind="secondary" size="sm" onClick={() => nav('needs')}>Find something to do</Button>}>
                                        Tasks, missions, events and proof waiting on you show up here.
                                    </Empty>
                                </div>
                            ) : (
                                <List>
                                    {todos.slice(0, 12).map((t) => {
                                        const look = TODO_LOOK[t.kind] || TODO_LOOK.task;
                                        return (
                                            <Item key={`${t.kind}:${t.item_id}`}
                                                lead={<Lead tone={look.tone} icon={t.kind === 'task' && !t.needs_me ? Hourglass : look.icon} />}
                                                title={t.title}
                                                meta={[t.detail, todoWhen(t)].filter(Boolean).join(' · ')}
                                                onClick={() => openNotification({ link: t.link })} />
                                        );
                                    })}
                                </List>
                            )}
                        </Section>
                    )}
                    {!todos && tasks.length > 0 && (
                        <Section title="You're working on" tone="needs" style={{ marginTop: 0, marginBottom: 'var(--s6)' }}>
                            <List>
                                {tasks.map((t) => (
                                    <Item key={t.id}
                                        lead={t.status === 'review' ? <Lead tone="coins" icon={Hourglass} /> : <Lead tone="needs" icon={Wrench} />}
                                        title={t.title}
                                        meta={`${t.idea?.title || 'Idea'} · ${t.status === 'review' ? 'Waiting for review' : 'In progress'}`}
                                        onClick={() => openIdea(t.idea_id)} />
                                ))}
                            </List>
                        </Section>
                    )}

                    <Section title="Your ideas" tone="ideas" style={{ marginTop: 0 }}>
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
                    <Section title="Your clubs" tone="clubs" action={clubs.length ? 'All clubs' : null} onAction={() => nav('groups')} style={{ marginTop: 0 }}>
                        {clubs.length === 0 ? (
                            <div className="ds-card is-quiet"><Empty icon="🏠" title="No clubs yet" action={<Button kind="secondary" size="sm" onClick={() => nav('groups')}>Find a club</Button>}>Clubs are where people team up on ideas.</Empty></div>
                        ) : (
                            <List>
                                {clubs.slice(0, 5).map((c) => (
                                    <Item key={c.id} lead={<Lead tone="clubs" icon={c.badge || '🏠'} />} title={c.name} meta={`${c.memberCount || (c.members || []).length} members`}
                                        onClick={() => { try { localStorage.setItem('woi_open_club_id', String(c.id)); } catch { /* */ } nav('groups'); }} />
                                ))}
                            </List>
                        )}
                    </Section>
                </aside>
            </div>

            <Section title="Everything else" tone="you">
                {/* The other rows open once they join something (src/join/newcomer.js). */}
                {YOU_GROUPS.filter((g) => !newcomer || g.id === 'you').map((g) => {
                    // Pages come from src/pages.js; the You row adds your own things.
                    const tiles = youTiles(g.id, { isOn }).map((p) => (
                        <Tile key={p.id} tone={p.tone} icon={p.icon} label={t(`nav.${p.id}`, null, p.label)}
                            hint={typeof p.you.hint === 'function' ? p.you.hint({ user, isOn, compact }) : p.you.hint} onClick={() => nav(p.id)} />
                    ));
                    if (g.id === 'you') {
                        tiles.unshift(
                            <Tile key="profile" tone="you" icon={UserRound} label="Profile" hint="How others see you" onClick={() => viewProfile(user.id)} />,
                            <Tile key="messages" tone="inbox" icon={MessageCircle} label={t('nav.messages', null, 'Messages')} hint="Chats and stories" onClick={() => setShowMessaging(true)} />,
                            <Tile key="interests" tone="ideas" icon={Heart} label="Your interests" hint="What you care about, how you help" onClick={() => window.dispatchEvent(new Event('woi-open-welcome'))} />,
                        );
                        if (isOn('phone_app') || isOn('email_digest')) tiles.push(<Tile key="alerts" tone="inbox" icon={BellRing} label="Alerts & email" hint={isOn('phone_app') ? 'Phone app, alerts, weekly email' : 'Weekly email'} onClick={() => openShell('notify-settings')} />);
                        tiles.push(
                            <Tile key="theme" tone="night" icon={isDarkMode ? Sun : Moon} label={isDarkMode ? t('nav.lightMode', null, 'Light mode') : t('nav.darkMode', null, 'Dark mode')} hint="Appearance" onClick={toggleTheme} />,
                            <Tile key="rules" tone="guide" icon={ScrollText} label="Rules" hint="Community rules" onClick={() => openShell('rules')} />,
                            <Tile key="data" tone="night" icon={Download} label="Your data" hint="Download it, or delete your account" onClick={() => openShell('account')} />,
                            <Tile key="legal" tone="people" icon={Lock} label="Terms & privacy" hint="Terms, privacy, IP and copyright" onClick={() => nav('legal')} />,
                        );
                        if (canModerate) tiles.push(<Tile key="admin" tone="staff" icon={Shield} label={isAdmin ? t('nav.founderHome', null, 'Founder home') : t('nav.moderation', null, 'Moderation')} hint={isAdmin ? 'Your overview, Claude and launch' : 'Reports and users'} onClick={() => nav('admin')} />);
                    }
                    if (!tiles.length) return null;
                    return (
                        <div key={g.id} className="ds-tiles-group">
                            <h3 className="ds-tiles-head">{t(`you.group.${g.id}`, null, g.label)}</h3>
                            <div className="ds-tiles">{tiles}</div>
                        </div>
                    );
                })}
                <div style={{ marginTop: 'var(--s5)', display: 'flex', justifyContent: 'center' }}>
                    <Button kind="danger" onClick={() => logout?.()}>Log out</Button>
                </div>
            </Section>
        </Page>
    );
};

export default YouScreen;
