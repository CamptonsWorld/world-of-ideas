// App shell for the Studio layout.
// Phones: slim top bar + five-tab bottom bar (Home, Clubs, Create, Inbox, You).
// Desktop: a left sidebar with every section; each section has its own colour,
// which the shell puts on <body data-tone> so the page picks it up.
import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { Hammer, Home, Users, Plus, MessageCircle, Bell, BellRing, UserRound, Compass, BookOpen, Trophy, Shield, Sparkles, HeartHandshake, Coins, Moon, Sun, Lightbulb, BookMarked, Sprout, Briefcase, Globe2, MessagesSquare, Library, Vote, Landmark, UsersRound, Languages, CalendarDays, BarChart3, Bot, Flag, ClipboardList, Zap, PieChart, Scale, GalleryVerticalEnd, LayoutGrid, Rocket, ListChecks, MessageCircleQuestion } from 'lucide-react';
import { stashDraft } from '../commons/drafts';
import { useAppContext } from '../context/AppContext';
import AuthModal from '../components/AuthModal';
import { LegalModal } from '../components/LegalModal';
import CheckoutNotice from '../payments/CheckoutNotice';
import ProfileScreen from './screens/ProfileScreen';
import { Avatar, Sheet, Item, Empty, Lead, timeAgo, go } from './ui';
import { VARIANTS, setVariant, variantChosen } from './variant';
import PageBoundary from './PageBoundary';
import AccountMenu from './AccountMenu';
import { useGlide, useWarmPages } from './motion';
import './motion.css';
import './polish.css';
import { useFeatures, PAGE_FEATURE } from '../features';
import SiteNotice from '../SiteNotice';
import { useI18n } from '../i18n/index.jsx';
import SettingsSheet from '../a11y/SettingsSheet';
import SiteSearch from '../search/SiteSearch';
import Onboarding from '../onboarding/Onboarding';
import MoreMenu from './MoreMenu';

const MessagingModal = lazy(() => import('../components/MessagingModal'));
const NotifySettings = lazy(() => import('../notify/NotifySettings'));
const AccountSheet = lazy(() => import('../account/AccountSheet'));
import PushSync from '../notify/PushSync';
import logo from '../assets/logo.png';
import { PROGRAM_NAME } from '../program/name';

const MAIN_NAV = [
    { id: 'home', label: 'Home', icon: Home, tone: 'ideas' },
    { id: 'swipe', label: 'Swipe', icon: GalleryVerticalEnd, tone: 'ideas' },
    { id: 'start', label: 'Start here', icon: Rocket, tone: 'needs' },
    { id: 'library', label: 'Library', icon: Library, tone: 'library' },
    { id: 'needs', label: 'Needs you', icon: HeartHandshake, tone: 'needs' },
    { id: 'flagship', label: 'Flagship missions', icon: Flag, tone: 'volunteer' },
    { id: 'challenges', label: 'Challenges', icon: ListChecks, tone: 'volunteer' },
    { id: 'question', label: 'Daily question', icon: MessageCircleQuestion, tone: 'votes' },
    { id: 'missions', label: 'Missions map', icon: Globe2, tone: 'volunteer' },
    { id: 'work', label: 'Open Work', icon: Hammer, tone: 'volunteer' },
    { id: 'program', label: PROGRAM_NAME, icon: Sprout, tone: 'volunteer' },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays, tone: 'clubs' },
    { id: 'opportunities', label: 'Opportunities', icon: Briefcase, tone: 'people' },
    { id: 'groups', label: 'Clubs', icon: Users, tone: 'clubs' },
    { id: 'people', label: 'People', icon: Compass, tone: 'people' },
    { id: 'fieldguide', label: 'Field Guide', icon: BookOpen, tone: 'guide' },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy, tone: 'ranks' },
    { id: 'impact', label: 'Impact', icon: BarChart3, tone: 'ranks' },
    { id: 'causes', label: 'Causes', icon: Flag, tone: 'volunteer' },
];

// The Commons: places the whole community builds together (src/commons).
const COMMONS_NAV = [
    { id: 'forum', label: 'Forum', icon: MessagesSquare, tone: 'forum' },
    { id: 'wiki', label: 'Wiki and docs', icon: Library, tone: 'wiki' },
    { id: 'ai-helpers', label: 'Idea helpers', icon: Sparkles, tone: 'ai' },
    { id: 'top', label: 'Top ideas and Agenda', icon: Landmark, tone: 'civic' },
    { id: 'votes', label: 'Vote board', icon: Vote, tone: 'votes' },
    { id: 'agents', label: 'Agents', icon: Bot, tone: 'agents' },
    { id: 'mini', label: 'Mini ideas', icon: Zap, tone: 'mini' },
    { id: 'polls', label: 'Polls', icon: PieChart, tone: 'polls' },
    { id: 'bills', label: 'Laws and bills', icon: Scale, tone: 'civic' },
];

// Which colour each page wears. Anything not listed is an idea page.
export const TONE_BY_PAGE = {
    home: 'ideas', swipe: 'ideas', needs: 'needs', groups: 'clubs', people: 'people', fieldguide: 'guide', guides: 'guide',
    leaderboard: 'ranks', you: 'you', dashboard: 'you', store: 'coins', admin: 'staff',
    quests: 'volunteer', volunteer: 'volunteer', opportunities: 'people', fund: 'fund', legal: 'guide', library: 'library', missions: 'volunteer', map: 'volunteer', flagship: 'volunteer', sponsors: 'coins', helpers: 'people', apply: 'people',
    'ai-helpers': 'ai', forum: 'forum', wiki: 'wiki', votes: 'votes', top: 'civic', agents: 'agents',
    calendar: 'clubs', impact: 'ranks', money: 'fund', work: 'volunteer', 'listing-review': 'volunteer', program: 'volunteer', 'hours-check': 'volunteer',
    mini: 'mini', polls: 'polls', bills: 'civic',
    start: 'needs', challenges: 'volunteer', question: 'votes',
    causes: 'volunteer',
};

// Names for the browser tab title and the screen reader announcement when the page changes.
const PAGE_NAME_KEY = { dashboard: 'nav.yourSpace', you: 'nav.yourSpace', store: 'nav.coins', fund: 'nav.fund', admin: 'nav.founderHome', map: 'nav.missions' };
const PAGE_NAME_FALLBACK = { program: PROGRAM_NAME, 'hours-check': 'Check service hours' };
const SITE_TITLE = 'World of Ideas';

const SideItem = ({ icon: Icon, label, tone, current, onClick, count }) => (
    <button type="button" className="ds-side-item" data-tone={tone} aria-current={current ? 'page' : undefined} onClick={onClick}>
        <span className="ds-side-icon"><Icon size={16} /></span>{label}{count ? <span className="ds-count">{count}</span> : null}
    </button>
);

export const VariantSwitch = ({ variant }) => (
    <div className="ds-variant-switch" role="group" aria-label="Layout variant">
        {VARIANTS.map((v) => (
            <button key={v.id} type="button" aria-pressed={variant === v.id} onClick={() => setVariant(v.id)}>{v.label}</button>
        ))}
    </div>
);

const AppShell = ({ variant, children }) => {
    const {
        user, currentPage, setCurrentPage, setIsFormOpen, setDraftTitle, selectedIdea,
        showMessaging, setShowMessaging, messagingUserId, setMessagingUserId,
        selectedProfileUserId, setSelectedProfileUserId,
        getNotifications, markAllNotificationsRead, markNotificationRead, canModerate, isAdmin,
        isDarkMode, toggleTheme,
    } = useAppContext();
    // Features that have not opened yet (see src/features.jsx) stay out of the menus.
    const { isOn } = useFeatures();
    const { t, lang } = useI18n();
    const navLabel = (id, label) => t(`nav.${id}`, null, label);
    const mainNav = MAIN_NAV.filter(({ id }) => isOn(PAGE_FEATURE[id]));
    const commonsNav = COMMONS_NAV.filter(({ id }) => isOn(PAGE_FEATURE[id]));
    const storeOpen = isOn('coin_store');
    const swipeTab = isOn('swipe_feed');
    const alertsOpen = isOn('phone_app') || isOn('email_digest');
    const [sheet, setSheet] = useState(null); // 'create' | 'notifications' | 'settings' | 'notify-settings' | 'more'
    const [announce, setAnnounce] = useState('');
    const [authModal, setAuthModal] = useState(null);
    const [legal, setLegal] = useState(null);
    const [notifications, setNotifications] = useState([]);
    const [hidden, setHidden] = useState(false);
    useGlide();
    useWarmPages();
    const userRef = React.useRef(user);
    userRef.current = user;

    useEffect(() => {
        document.body.dataset.variant = variant;
        return () => { delete document.body.dataset.variant; delete document.body.dataset.tone; };
    }, [variant]);

    useEffect(() => {
        let active = true;
        if (!user || !getNotifications) { setNotifications([]); return undefined; }
        Promise.resolve(getNotifications()).then((rows) => { if (active) setNotifications(Array.isArray(rows) ? rows : []); });
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]);

    // Scrolling down hands the whole screen to the content: the top bar (and the
    // tab bar on phones) slide away, and come back as soon as you scroll up.
    // Small wobbles are ignored so the bars don't flicker, and the work runs at
    // most once a frame.
    useEffect(() => {
        let last = window.scrollY;
        let frame = 0;
        const onScroll = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                const y = window.scrollY;
                const delta = y - last;
                if (y < 80) setHidden(false);
                else if (delta > 8) setHidden(true);
                else if (delta < -8) setHidden(false);
                if (Math.abs(delta) > 8 || y < 80) last = y;
            });
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => { window.removeEventListener('scroll', onScroll); if (frame) cancelAnimationFrame(frame); };
    }, []);
    useEffect(() => { setHidden(false); }, [currentPage]);

    // Pages can ask the shell for things it owns (legal pages, sign in).
    useEffect(() => {
        const onOpen = (e) => {
            const what = e.detail;
            if (what === 'rules' || what === 'policy') setLegal(what);
            if (what === 'login' || what === 'signup') setAuthModal(what);
            // From email, alert and app-shortcut links (see App.jsx).
            const needsUser = what === 'notify-settings' || what === 'account' || what === 'create-idea' || (typeof what === 'string' && what.startsWith('messages'));
            if (needsUser && !userRef.current) { setAuthModal('login'); return; }
            if (what === 'notify-settings') setSheet('notify-settings');
            if (what === 'account') setSheet('account');
            if (what === 'create-idea') { setSheet(null); setDraftTitle(''); setIsFormOpen(true); }
            if (typeof what === 'string' && what.startsWith('messages')) {
                const id = what.split(':')[1];
                if (id) setMessagingUserId(id);
                setSheet(null);
                setShowMessaging(true);
            }
        };
        window.addEventListener('woi-shell-open', onOpen);
        return () => window.removeEventListener('woi-shell-open', onOpen);
    }, []);

    // Dev-only hook so screenshot scripts can move between pages.
    useEffect(() => {
        if (!import.meta.env.DEV) return undefined;
        window.__woiNav = (id) => { setSelectedProfileUserId(null); setCurrentPage(id); window.scrollTo(0, 0); };
        window.__woiSheet = setSheet;
        return () => { delete window.__woiNav; delete window.__woiSheet; };
    }, [setCurrentPage, setSelectedProfileUserId]);

    const unread = notifications.filter((n) => !n.read).length;
    const idea = !!selectedIdea;
    const page = currentPage === 'dashboard' ? 'you' : currentPage;
    const tone = selectedProfileUserId ? 'you' : (TONE_BY_PAGE[page] || 'ideas');
    useEffect(() => { document.body.dataset.tone = tone; }, [tone]);
    // Lets a page restyle the shell around it (the swipe feed goes dark and full screen on phones).
    useEffect(() => { document.body.dataset.page = page; return () => { delete document.body.dataset.page; }; }, [page]);

    // Each page gets its own tab title, and moving to another page is announced
    // to screen readers with focus placed at the start of the new page, the way
    // a full page load would. An open idea's title goes in the tab.
    const pageName = page === 'home' ? '' : navLabel(PAGE_NAME_KEY[page]?.slice(4) || page, PAGE_NAME_FALLBACK[page] || page.charAt(0).toUpperCase() + page.slice(1));
    const ideaTitle = selectedIdea?.title;
    useEffect(() => {
        if (ideaTitle) document.title = `${ideaTitle} · ${SITE_TITLE}`;
        else document.title = pageName ? `${pageName} · ${SITE_TITLE}` : `${SITE_TITLE}: ${t('home.tagline')}`;
    }, [pageName, ideaTitle, lang]); // eslint-disable-line react-hooks/exhaustive-deps
    const shownPage = useRef(page);
    useEffect(() => {
        if (shownPage.current === page) return;
        shownPage.current = page;
        setAnnounce(t('shell.pageOpened', { page: pageName || t('nav.home') }));
        document.getElementById('main-content')?.focus({ preventScroll: true });
    }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
    const nav = (id) => { setSheet(null); setSelectedProfileUserId(null); go(setCurrentPage, id); };
    const needUser = (fn) => () => { if (!user) { setAuthModal('login'); return; } fn(); };
    const openCreate = needUser(() => setSheet('create'));
    const openInbox = needUser(() => { setSheet(null); setShowMessaging(true); });
    const newIdea = () => { setSheet(null); setDraftTitle(''); setIsFormOpen(true); };
    const studioSide = variant === 'studio';
    // While a profile is open, the sidebar marks Your space for your own profile and nothing for someone else's.
    const sidePage = selectedProfileUserId ? (user && String(selectedProfileUserId) === String(user.id) ? 'you' : null) : page;

    const right = user ? (
        <>
            {storeOpen && <button type="button" className="ds-coins ds-only-desktop" onClick={() => nav('store')} title={t('shell.coins')}>🪙 {Number(user.coins ?? 0).toLocaleString()}</button>}
            <button type="button" className="ds-create ds-only-desktop ds-no-studio-desktop" onClick={openCreate}><Plus size={16} aria-hidden="true" /> {t('shell.create')}</button>
            <button type="button" className="ds-iconbtn ds-only-desktop" onClick={openInbox} aria-label={t('nav.messages')}><MessageCircle size={20} aria-hidden="true" /></button>
            <button type="button" className="ds-iconbtn" onClick={() => setSheet('notifications')} aria-label={unread ? t('shell.notificationsUnread', { count: unread }) : t('shell.notifications')}>
                <Bell size={20} aria-hidden="true" />{unread > 0 && <span className="ds-dot" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
            </button>
            <AccountMenu nav={nav} openInbox={openInbox} openSettings={() => setSheet('settings')} openNotify={() => setSheet('notify-settings')} storeOpen={storeOpen} alertsOpen={alertsOpen} />
        </>
    ) : (
        <>
            <button type="button" className="ds-btn ds-btn-ghost is-sm" onClick={() => setAuthModal('login')}>{t('shell.logIn')}</button>
            <button type="button" className="ds-btn ds-btn-primary is-sm" onClick={() => setAuthModal('signup')}>{t('shell.joinFree')}</button>
        </>
    );

    return (
        <div className="ds-shell">
            <a className="woi-skip" href="#main-content" onClick={(e) => { e.preventDefault(); const m = document.getElementById('main-content'); m?.focus(); m?.scrollIntoView(); }}>{t('shell.skip')}</a>
            <div className="woi-sr-only" role="status" aria-live="polite">{announce}</div>
            {studioSide && !idea && (
                <aside className="ds-sidebar ds-studio-desktop" aria-label={t('nav.main')}>
                    <button type="button" className="ds-brand" onClick={() => nav('home')} aria-label={`World of Ideas, ${t('nav.home')}`}><img src={logo} alt="" />World of Ideas</button>
                    <button type="button" className="ds-create ds-side-create" onClick={openCreate}><Plus size={16} aria-hidden="true" /> {t('shell.create')}</button>
                    {mainNav.map(({ id, label, icon, tone: tn }) => (
                        <SideItem key={id} icon={icon} label={navLabel(id, label)} tone={tn} current={sidePage === id} onClick={() => nav(id)} />
                    ))}
                    {commonsNav.length > 0 && <div className="ds-side-label">{t('nav.commons')}</div>}
                    {commonsNav.map(({ id, label, icon, tone: tn }) => (
                        <SideItem key={id} icon={icon} label={navLabel(id, label)} tone={tn} current={sidePage === id} onClick={() => nav(id)} />
                    ))}
                    <div className="ds-side-label">{t('nav.you')}</div>
                    <SideItem icon={UserRound} label={t('nav.yourSpace')} tone="you" current={sidePage === 'you'} onClick={needUser(() => nav('you'))} />
                    <SideItem icon={MessageCircle} label={t('nav.messages')} tone="inbox" onClick={openInbox} />
                    {storeOpen && <SideItem icon={Coins} label={t('nav.coins')} tone="coins" current={sidePage === 'store'} onClick={() => nav('store')} />}
                    {isOn('idea_fund') && <SideItem icon={Sprout} label={t('nav.fund')} tone="fund" current={sidePage === 'fund'} onClick={() => nav('fund')} />}
                    <SideItem icon={UsersRound} label={t('nav.helpers')} tone="people" current={sidePage === 'helpers'} onClick={() => nav('helpers')} />
                    {isOn('signup_forms') && <SideItem icon={ClipboardList} label="Sign up and apply" tone="people" current={sidePage === 'apply'} onClick={() => nav('apply')} />}
                    {canModerate && (
                        <>
                            <div className="ds-side-label">{t('nav.staff')}</div>
                            <SideItem icon={Shield} label={isAdmin ? t('nav.founderHome') : t('nav.moderation')} tone="staff" current={sidePage === 'admin'} onClick={() => nav('admin')} />
                        </>
                    )}
                    <div style={{ flex: 1 }} />
                    <SideItem icon={Languages} label={t('settings.title')} tone="night" onClick={() => setSheet('settings')} />
                    <SideItem icon={isDarkMode ? Sun : Moon} label={isDarkMode ? t('nav.lightMode') : t('nav.darkMode')} tone="night" onClick={toggleTheme} />
                </aside>
            )}

            {!idea && (
                <header className={`ds-topbar${hidden ? ' is-hidden' : ''}`}>
                    <button type="button" className={`ds-brand${studioSide ? ' ds-no-studio-desktop' : ''}`} onClick={() => nav('home')} aria-label={`World of Ideas, ${t('nav.home')}`}>
                        <img src={logo} alt="" /><span className="ds-only-desktop">World of Ideas</span>
                    </button>
                    <nav className={`ds-topnav ds-only-desktop${studioSide ? ' ds-no-studio-desktop' : ''}`} aria-label={t('nav.main')}>
                        {mainNav.map(({ id, label, tone: tn }) => (
                            <button key={id} type="button" data-tone={tn} className={['leaderboard', 'opportunities', 'missions', 'work', 'flagship', 'program', 'swipe', 'challenges', 'question'].includes(id) ? 'ds-hide-tablet' : undefined} aria-current={page === id ? 'page' : undefined} onClick={() => nav(id)}>{navLabel(id, label)}</button>
                        ))}
                    </nav>
                    <SiteSearch />
                    {user && storeOpen && <button type="button" className="ds-coins ds-only-mobile" onClick={() => nav('store')}>🪙 {Number(user.coins ?? 0).toLocaleString()}</button>}
                    <button type="button" className="ds-iconbtn ds-lang-btn" onClick={() => setSheet('settings')}
                        aria-label={t('settings.open', { language: lang.toUpperCase() })} title={t('settings.title')}>
                        <Languages size={20} aria-hidden="true" /><span className="ds-lang-code" aria-hidden="true">{lang.toUpperCase()}</span>
                    </button>
                    {right}
                </header>
            )}

            <main className="ds-shell-main" id="main-content" tabIndex={-1}>
                {!idea && page !== 'swipe' && <SiteNotice />}
                <PageBoundary resetKey={`${page}:${selectedIdea?.id || ''}`} onHome={() => nav('home')}>{children}</PageBoundary>
            </main>

            {!idea && (
                <nav className={`ds-tabbar ds-only-mobile${hidden ? ' is-hidden' : ''}`} aria-label={t('nav.main')}>
                    <button type="button" className="ds-tab" data-tone="ideas" aria-current={page === 'home' ? 'page' : undefined} onClick={() => nav('home')}><span className="ds-tab-ico" aria-hidden="true"><Home size={22} /></span>{t('nav.home')}</button>
                    {/* With the swipe feed open, Swipe takes the second tab and Clubs moves into More (and the Clubs tab on Home). */}
                    {swipeTab
                        ? <button type="button" className="ds-tab" data-tone="ideas" aria-current={page === 'swipe' ? 'page' : undefined} onClick={() => nav('swipe')}><span className="ds-tab-ico" aria-hidden="true"><GalleryVerticalEnd size={22} /></span>{navLabel('swipe', 'Swipe')}</button>
                        : <button type="button" className="ds-tab" data-tone="clubs" aria-current={page === 'groups' ? 'page' : undefined} onClick={() => nav('groups')}><span className="ds-tab-ico" aria-hidden="true"><Users size={22} /></span>{t('nav.groups')}</button>}
                    <button type="button" className="ds-tab" onClick={openCreate} aria-label={t('shell.create')}><span className="ds-tab-create" aria-hidden="true"><Plus size={24} /></span></button>
                    <button type="button" className="ds-tab" data-tone="inbox" onClick={openInbox}><span className="ds-tab-ico" aria-hidden="true"><MessageCircle size={22} /></span>{t('nav.inbox')}</button>
                    <button type="button" className="ds-tab" data-tone={['home', 'groups', 'swipe'].includes(page) ? 'you' : tone} aria-current={!['home', 'swipe', ...(swipeTab ? [] : ['groups'])].includes(page) ? 'page' : undefined}
                        aria-haspopup="dialog" aria-expanded={sheet === 'more'} onClick={() => setSheet('more')}>
                        <span className="ds-tab-ico" aria-hidden="true">{user ? <Avatar src={user.avatar} name={user.username} size={24} /> : <LayoutGrid size={22} />}</span>{navLabel('more', 'More')}
                    </button>
                </nav>
            )}

            {sheet === 'create' && (
                <Sheet title={t('shell.create')} onClose={() => setSheet(null)}>
                    <Item lead={<Lead tone="ideas" icon={Lightbulb} solid />} title={t('create.idea')} meta={t('create.ideaMeta')} onClick={newIdea} />
                    <Item lead={<Lead tone="guide" icon={BookMarked} solid />} title={t('create.guide')} meta={t('create.guideMeta')} onClick={() => nav('guides')} />
                    <Item lead={<Lead tone="clubs" icon={Users} solid />} title={t('create.club')} meta={t('create.clubMeta')} onClick={() => { try { localStorage.setItem('woi_open_club_create', '1'); } catch { /* */ } nav('groups'); }} />
                    <Item lead={<Lead tone="inbox" icon={MessageCircle} solid />} title={t('create.story')} meta={t('create.storyMeta')} onClick={openInbox} />
                    {isOn('idea_helpers') && <Item lead={<Lead tone="ai" icon={Sparkles} solid />} title="Develop an idea with a helper" meta="Blueprints, plans, research and drafts with AI" onClick={() => nav('ai-helpers')} />}
                    {isOn('forum') && <Item lead={<Lead tone="forum" icon={MessagesSquare} solid />} title="Start a forum thread" meta="Ask for help or start a conversation" onClick={() => { stashDraft({ target: 'forum', title: '', body: '' }); nav('forum'); }} />}
                    {isOn('wiki') && <Item lead={<Lead tone="wiki" icon={Library} solid />} title="Write a wiki page" meta="A blueprint, how-to or reference page" onClick={() => { stashDraft({ target: 'wiki', title: '', body: '' }); nav('wiki'); }} />}
                    {isOn('agents') && <Item lead={<Lead tone="agents" icon={Bot} solid />} title="Connect an AI agent" meta="It finds projects and drafts; you decide" onClick={() => nav('agents')} />}
                </Sheet>
            )}

            {sheet === 'notifications' && (
                <Sheet title={t('shell.notifications')} onClose={() => setSheet(null)}
                    footer={unread > 0 || alertsOpen ? (
                        <div style={{ padding: 12, borderTop: '1px solid var(--line)', display: 'flex', gap: 8 }}>
                            {unread > 0 && <button type="button" className="ds-btn ds-btn-secondary is-block" onClick={() => { markAllNotificationsRead?.(); setNotifications((p) => p.map((n) => ({ ...n, read: true }))); }}>{t('notes.markAll')}</button>}
                            {alertsOpen && <button type="button" className={`ds-btn ds-btn-ghost${unread > 0 ? '' : ' is-block'}`} onClick={() => setSheet('notify-settings')}><BellRing size={16} aria-hidden="true" /> {t('notes.alerts')}</button>}
                        </div>
                    ) : null}>
                    {notifications.length === 0
                        ? <Empty icon="🔔" title={t('notes.emptyTitle')}>{t('notes.empty')}</Empty>
                        : notifications.slice(0, 30).map((n) => (
                            <Item key={n.id}
                                lead={n.read ? <span className="ds-item-lead"><Sparkles size={18} /></span> : <Lead tone="you" icon={Sparkles} />}
                                title={<span style={{ whiteSpace: 'normal', fontWeight: n.read ? 500 : 600 }}>{n.message}</span>}
                                meta={timeAgo(n.timestamp || n.created_at)}
                                onClick={() => {
                                    markNotificationRead?.(n.id);
                                    setNotifications((p) => p.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                                    // Same as the live header: links like "/?idea=..." open their item.
                                    if (typeof n.link === 'string' && n.link.startsWith('/?')) {
                                        setSheet(null);
                                        window.history.pushState({}, '', n.link);
                                        window.dispatchEvent(new PopStateEvent('popstate'));
                                    }
                                }} />
                        ))}
                </Sheet>
            )}

            {sheet === 'more' && (
                <MoreMenu mainNav={mainNav} commonsNav={commonsNav} inTabBar={swipeTab ? ['swipe'] : ['groups']} navLabel={navLabel}
                    nav={nav} onClose={() => setSheet(null)} openInbox={openInbox}
                    openSettings={() => setSheet('settings')} openNotify={() => setSheet('notify-settings')}
                    onAuth={(mode) => { setSheet(null); setAuthModal(mode); }} />
            )}
            {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} />}
            {sheet === 'notify-settings' && (
                <Suspense fallback={null}><NotifySettings onClose={() => setSheet(null)} /></Suspense>
            )}
            {sheet === 'account' && (
                <Suspense fallback={null}><AccountSheet onClose={() => setSheet(null)} /></Suspense>
            )}
            <PushSync />

            {selectedProfileUserId && (
                <ProfileScreen userId={selectedProfileUserId} onClose={() => setSelectedProfileUserId(null)} onNavigate={nav} />
            )}
            {authModal && <AuthModal initialMode={authModal} onClose={() => setAuthModal(null)} />}
            {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
            <CheckoutNotice />
            <Onboarding />
            {showMessaging && (
                <Suspense fallback={null}>
                    <MessagingModal onClose={() => { setShowMessaging(false); setMessagingUserId(null); }} initialUserId={messagingUserId} />
                </Suspense>
            )}
            {variantChosen() && <VariantSwitch variant={variant} />}
        </div>
    );
};

export const openShell = (what) => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: what }));

export default AppShell;
