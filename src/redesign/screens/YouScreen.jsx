// "Your space": the personal dashboard and the hub for everything that used to
// live in the slide-out menu. Replaces the My Activity page.
import React, { useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { categoryLabel } from '../../data/categories';
import { usePlans } from '../../context/PlansContext';
import { Hammer, ShieldCheck, TrendingUp, Coins, Lightbulb, Users, UserRound, MessageCircle, HeartHandshake, Compass, Trophy, BookOpen, Sparkles, Shield, Moon, Sun, ScrollText, Lock, Wrench, Hourglass, Sprout, Briefcase, Globe2, PiggyBank, MessagesSquare, Library, Vote, Landmark, UsersRound, Heart, BellRing, CalendarDays, BarChart3, Download, Scale, Bot, Flag, Rocket, ListChecks, MessageCircleQuestion } from 'lucide-react';
import { Page, Section, Stat, Tabs, List, Item, Empty, Tile, Avatar, Button, Lead, compact, timeAgo, go } from '../ui';
import useOpenIdea from '../useOpenIdea';
import { openShell } from '../AppShell';
import { PROGRAM_NAME } from '../../program/name';
import { useFeatures } from '../../features';

const countOf = (u, key) => Number(u?.[`${key}Count`] ?? u?.[`${key}_count`] ?? (Array.isArray(u?.[key]) ? u[key].length : 0)) || 0;

export const IdeaRow = ({ idea, onOpen }) => (
    <Item
        lead={idea.title_image || idea.titleImage
            ? <span className="ds-item-lead"><img src={idea.title_image || idea.titleImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} /></span>
            : <Lead tone="ideas" icon={Lightbulb} />}
        title={idea.title}
        meta={[(idea.type || idea.category) && categoryLabel(idea.type || idea.category), `▲ ${compact(idea.votes)}`, `${compact(idea.commentCount ?? idea.comment_count ?? 0)} comments`, timeAgo(idea.created_at || idea.timestamp)].filter(Boolean).join(' · ')}
        onClick={() => onOpen(idea)}
    />
);

const YouScreen = () => {
    const { user, ideas, getUserActivity, getGroups, setCurrentPage, viewProfile, setShowMessaging, setIsFormOpen, setDraftTitle, canModerate, isAdmin, isDarkMode, toggleTheme, logout } = useAppContext();
    const { isOn } = useFeatures();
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
                    {tasks.length > 0 && (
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
                <div className="ds-tiles">
                    <Tile tone="you" icon={UserRound} label="Profile" hint="How others see you" onClick={() => viewProfile(user.id)} />
                    <Tile tone="inbox" icon={MessageCircle} label="Messages" hint="Chats and stories" onClick={() => setShowMessaging(true)} />
                    <Tile tone="ideas" icon={Heart} label="Your interests" hint="What you care about, how you help" onClick={() => window.dispatchEvent(new Event('woi-open-welcome'))} />
                    {isOn('coin_store') && <Tile tone="coins" icon={Coins} label="Coins & plans" hint={`${compact(user.coins)} coins`} onClick={() => nav('store')} />}
                    <Tile tone="needs" icon={HeartHandshake} label="Needs you" hint="Tasks you can pick up" onClick={() => nav('needs')} />
                    <Tile tone="people" icon={Compass} label="People" hint="Find collaborators" onClick={() => nav('people')} />
                    <Tile tone="ranks" icon={Trophy} label="Leaderboard" hint="Top people and ideas" onClick={() => nav('leaderboard')} />
                    <Tile tone="library" icon={Library} label="Library" hint="Flagship plans, inventions, guides" onClick={() => nav('library')} />
                    <Tile tone="guide" icon={BookOpen} label="Field Guide" hint="How it works, staying safe" onClick={() => nav('fieldguide')} />
                    {isOn('volunteer_days') && <Tile tone="volunteer" icon={Sparkles} label="Volunteer" hint="Events and shifts near you" onClick={() => nav('quests')} />}
                    {isOn('idea_fund') && <Tile tone="fund" icon={Sprout} label="Idea Fund" hint="Every dollar in and out" onClick={() => nav('fund')} />}
                    {isOn('money_page') && <Tile tone="fund" icon={Scale} label="Where the money goes" hint="Site money, month by month" onClick={() => nav('money')} />}
                    {isOn('roles_marketplace') && <Tile tone="people" icon={Briefcase} label="Opportunities" hint={isOn('roles_paid') ? 'Volunteer and paid roles' : 'Volunteer roles on ideas'} onClick={() => nav('opportunities')} />}
                    {isOn('get_going') && <Tile tone="needs" icon={Rocket} label="Start here" hint="Your first week, in five-minute steps" onClick={() => nav('start')} />}
                    {isOn('flagship_missions') && <Tile tone="volunteer" icon={Flag} label="Flagship missions" hint="Nine big days: cleanups, meetups, an idea jam" onClick={() => nav('flagship')} />}
                    {isOn('challenges') && <Tile tone="volunteer" icon={ListChecks} label="Challenges" hint="Meet 5 Neighbors, Fix One Thing and more" onClick={() => nav('challenges')} />}
                    {isOn('daily_question') && <Tile tone="votes" icon={MessageCircleQuestion} label="Daily question" hint="One tap a day, see how your state answered" onClick={() => nav('question')} />}
                    {isOn('missions_globe') && <Tile tone="volunteer" icon={Globe2} label="Missions map" hint="Local missions on the globe" onClick={() => nav('missions')} />}
                    {isOn('open_work') && <Tile tone="volunteer" icon={Hammer} label="Open Work" hint="Good work near you and online" onClick={() => nav('work')} />}
                    {isOn('volunteer_program') && <Tile tone="volunteer" icon={Sprout} label={PROGRAM_NAME} hint="Good deeds with a crew, and a record that counts" onClick={() => nav('program')} />}
                    {isOn('open_work') && <Tile tone="volunteer" icon={ShieldCheck} label="Listing review" hint="Help keep listings good and safe" onClick={() => nav('listing-review')} />}
                    {isOn('events_calendar') && <Tile tone="clubs" icon={CalendarDays} label="Calendar" hint="Club meetings, volunteer days, deadlines" onClick={() => nav('calendar')} />}
                    {isOn('impact_dashboard') && <Tile tone="ranks" icon={BarChart3} label="Impact" hint="What everyone has done together" onClick={() => nav('impact')} />}
                    {isOn('sponsors_grants') && <Tile tone="coins" icon={PiggyBank} label="Sponsors & grants" hint="Back a mission or idea" onClick={() => nav('sponsors')} />}
                    <Tile tone="people" icon={UsersRound} label="Help run it" hint="Join a team or committee" onClick={() => nav('helpers')} />
                    {isOn('idea_helpers') && <Tile tone="ai" icon={Sparkles} label="Idea helpers" hint="Develop ideas with AI" onClick={() => nav('ai-helpers')} />}
                    {isOn('forum') && <Tile tone="forum" icon={MessagesSquare} label="Forum" hint="Ask, share and plan together" onClick={() => nav('forum')} />}
                    {isOn('wiki') && <Tile tone="wiki" icon={Library} label="Wiki and docs" hint="Blueprints and how-tos" onClick={() => nav('wiki')} />}
                    {isOn('top_ideas') && <Tile tone="civic" icon={Landmark} label="Top ideas" hint="People's Agenda and policy desk" onClick={() => nav('top')} />}
                    {isOn('vote_board') && <Tile tone="votes" icon={Vote} label="Vote board" hint="Vote on what comes next" onClick={() => nav('votes')} />}
                    {isOn('agents') && <Tile tone="agents" icon={Bot} label="Agents" hint="Your AI agents and the lounge" onClick={() => nav('agents')} />}
                    {canModerate && <Tile tone="staff" icon={Shield} label={isAdmin ? 'Founder home' : 'Moderation'} hint={isAdmin ? 'Your overview, Claude and launch' : 'Reports and users'} onClick={() => nav('admin')} />}
                    {(isOn('phone_app') || isOn('email_digest')) && <Tile tone="inbox" icon={BellRing} label="Alerts & email" hint={isOn('phone_app') ? 'Phone app, alerts, weekly email' : 'Weekly email'} onClick={() => openShell('notify-settings')} />}
                    <Tile tone="night" icon={isDarkMode ? Sun : Moon} label={isDarkMode ? 'Light mode' : 'Dark mode'} hint="Appearance" onClick={toggleTheme} />
                    <Tile tone="guide" icon={ScrollText} label="Rules" hint="Community rules" onClick={() => openShell('rules')} />
                    <Tile tone="night" icon={Download} label="Your data" hint="Download it, or delete your account" onClick={() => openShell('account')} />
                    <Tile tone="people" icon={Lock} label="Terms & privacy" hint="Terms, privacy, IP and copyright" onClick={() => nav('legal')} />
                </div>
                <div style={{ marginTop: 'var(--s5)', display: 'flex', justifyContent: 'center' }}>
                    <Button kind="danger" onClick={() => logout?.()}>Log out</Button>
                </div>
            </Section>
        </Page>
    );
};

export default YouScreen;
