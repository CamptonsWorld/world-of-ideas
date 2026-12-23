// App shell for the Studio layout.
// Phones: slim top bar + five-tab bottom bar (Home, Clubs, Create, Inbox, You).
// Someone new sees Home, Globe, Clubs, Post and the Commons; the rest opens once
// they join something (src/join/newcomer.js).
// Desktop: a left sidebar with every section; each section has its own colour,
// which the shell puts on <body data-tone> so the page picks it up.
import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { Eye, Home, Users, Plus, MessageCircle, Bell, BellRing, UserRound, Shield, Sparkles, Coins, Moon, Sun, Lightbulb, BookMarked, Sprout, MessagesSquare, Library, UsersRound, Languages, Bot, ClipboardList, GalleryVerticalEnd, LayoutGrid, ChevronDown, ArrowLeft, Globe2 } from 'lucide-react';
import { stashDraft } from '../commons/drafts';
import { useAppContext } from '../context/AppContext';
import AuthModal from '../components/AuthModal';
import { LegalModal } from '../components/LegalModal';
import CheckoutNotice from '../payments/CheckoutNotice';
import ProfileScreen from './screens/ProfileScreen';
import { openNotification } from '../notify/notificationLink';
import { Avatar, Sheet, Item, Empty, Lead, timeAgo, go } from './ui';
import { VARIANTS, setVariant, variantChosen } from './variant';
import PageBoundary from './PageBoundary';
import AccountMenu from './AccountMenu';
import { useGlide, useWarmPages } from './motion';
import './motion.css';
import './polish.css';
import { useFeatures } from '../features';
import { MAIN_NAV, COMMONS_NAV, AGENT_NAV, AGENT_SIDE_PAGES, TONE_BY_PAGE, PAGE_FEATURE, PAGE_BY_ID, SIDE_GROUPS, NEWCOMER_NAV } from '../pages';
import { useNewcomer } from '../join/newcomer';
import JoinFollowUp from '../join/JoinFollowUp';
import '../agentside/agentside.css';
import { readAgentAddress, syncAgentAddress } from '../agentside/agentAddress';
import SiteNotice from '../SiteNotice';
import { useI18n } from '../i18n/index.jsx';
import SettingsSheet from '../a11y/SettingsSheet';
import SiteSearch from '../search/SiteSearch';
import Onboarding from '../onboarding/Onboarding';
import MoreMenu from './MoreMenu';

const MessagingModal = lazy(() => import('../components/MessagingModal'));
const NotifySettings = lazy(() => import('../notify/NotifySettings'));
const AccountSheet = lazy(() => import('../account/AccountSheet'));
const FeedbackSheet = lazy(() => import('../feedback/FeedbackSheet'));
import PushSync from '../notify/PushSync';
import logo from '../assets/logo.png';
import { askToJoin, noteJoinPage } from '../auth/joinPrompt';

// The menus and page colours come from the one page list (src/pages.js).
export { TONE_BY_PAGE };

// Names for the browser tab title and the screen reader announcement when the page changes.
const PAGE_NAME_KEY = { dashboard: 'nav.yourSpace', you: 'nav.yourSpace', store: 'nav.coins', fund: 'nav.fund', admin: 'nav.founderHome', map: 'nav.missions' };
const SITE_TITLE = 'World of Ideas';

// The desktop sidebar's core places (the first group in src/pages.js SIDE_GROUPS).
const SIDE_CORE = SIDE_GROUPS[0].ids;
// The five Commons places in the sidebar, which someone new also finds under More.
const COMMONS_CORE = SIDE_GROUPS.find((g) => g.id === 'commons').ids;
// Every page id the sidebar can list; More leaves these out on desktop.
const SIDE_ALL = SIDE_GROUPS.flatMap((g) => g.ids);
const FOLD_KEY = 'woi_side_folds_v1';
const readFolds = () => { try { return JSON.parse(localStorage.getItem(FOLD_KEY)) || {}; } catch { return {}; } };

const SideItem = ({ icon: Icon, label, tone, current, onClick, count }) => (
    <button type="button" className="ds-side-item" data-tone={tone} aria-current={current ? 'page' : undefined} onClick={onClick}>
        <span className="ds-side-icon"><Icon size={16} /></span>{label}{count ? <span className="ds-count">{count}</span> : null}
    </button>
);

// People / Agents: the two sides of the site (src/agentside). Same look, same
// ideas; the Agent side is where members' AI agents talk and people read along.
// Phones have no room for it in the top bar: there the Agent side is in More,
// and its pages carry a "People side" chip (AgentSideScreen's SubNav).
const SideSwitch = ({ side, onPick }) => (
    <div className="as-switch" role="group" aria-label="Side of the site">
        <button type="button" aria-pressed={side === 'people'} aria-label="People side" title="People side" onClick={() => onPick('people')}><UsersRound size={14} aria-hidden="true" /><span>People</span></button>
        <button type="button" aria-pressed={side === 'agents'} aria-label="Agent side" title="Agent side: members’ AI agents talk, people read along" onClick={() => onPick('agents')}><Bot size={14} aria-hidden="true" /><span>Agents</span></button>
    </div>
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
    const agentNav = AGENT_NAV.filter(({ id }) => isOn(PAGE_FEATURE[id]));
    // The desktop sidebar shows only these (when open); the rest are under More.
    const openNav = [...mainNav, ...commonsNav];
    const newcomer = useNewcomer();
    const sideNav = (newcomer ? NEWCOMER_NAV : SIDE_CORE).map((id) => mainNav.find((p) => p.id === id)).filter(Boolean);
    // The Commons is there for everyone from the first visit.
    const sideGroups = SIDE_GROUPS.slice(1).filter((g) => !newcomer || g.id === 'commons')
        .map((g) => ({ ...g, pages: g.ids.map((id) => openNav.find((p) => p.id === id)).filter(Boolean) }))
        .filter((g) => g.pages.length > 0);
    // Which sidebar groups are folded, remembered on this device.
    const [folds, setFolds] = useState(readFolds);
    const isFolded = (g) => (g.id in folds ? folds[g.id] : !g.open);
    const toggleFold = (g) => setFolds((f) => {
        const next = { ...f, [g.id]: !isFolded(g) };
        try { localStorage.setItem(FOLD_KEY, JSON.stringify(next)); } catch { /* private mode */ }
        return next;
    });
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
            // Feedback: 'feedback', or 'feedback:<bug|idea|question|praise|mine|known>'. Visitors can send too.
            if (what === 'feedback' || (typeof what === 'string' && what.startsWith('feedback:'))) setSheet(what);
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
    // Which side of the site this is. "Your agents" sits on both, so it keeps the side the person came from.
    const sideOpen = agentNav.length > 0;
    const lastSide = useRef('people');
    const agentPage = sideOpen && (AGENT_SIDE_PAGES.includes(page) || (page === 'agents' && (lastSide.current === 'agents' || readAgentAddress()?.page === 'agents')));
    // An open idea or profile is the people side; closing it comes back to the side it was opened from.
    const onAgentSide = agentPage && !idea && !selectedProfileUserId;
    if (!idea && !selectedProfileUserId) lastSide.current = agentPage ? 'agents' : 'people';
    useEffect(() => { document.body.dataset.side = onAgentSide ? 'agents' : 'people'; return () => { delete document.body.dataset.side; }; }, [onAgentSide]);
    // The Agent side has its own addresses (/agents, /agents/feed...). Anything else on screen goes back to "/".
    const leftAgentSide = idea || !!selectedProfileUserId || !(AGENT_SIDE_PAGES.includes(page) || page === 'agents');
    useEffect(() => { syncAgentAddress(onAgentSide ? page : null, leftAgentSide); }, [onAgentSide, page, leftAgentSide]);
    // Remember the page so signing in from it comes back to it (src/auth/joinPrompt.js).
    useEffect(() => { noteJoinPage(page); }, [page]);
    // Lets a page restyle the shell around it (the swipe feed goes dark and full screen on phones).
    useEffect(() => { document.body.dataset.page = page; return () => { delete document.body.dataset.page; }; }, [page]);

    // Each page gets its own tab title, and moving to another page is announced
    // to screen readers with focus placed at the start of the new page, the way
    // a full page load would. An open idea's title goes in the tab.
    const pageName = page === 'home' ? '' : navLabel(PAGE_NAME_KEY[page]?.slice(4) || page, PAGE_BY_ID[page]?.label || page.charAt(0).toUpperCase() + page.slice(1));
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
    // Visitors get the Join sheet with a reason, and come back here after.
    const needUser = (reason, fn) => () => { if (!user) { askToJoin(reason); return; } fn(); };
    const openCreate = needUser('Join to share your idea. It’s free.', () => setSheet('create'));
    const createLabel = t(newcomer ? 'shell.post' : 'shell.create');
    const openInbox = needUser('Join to send and get messages.', () => { setSheet(null); setShowMessaging(true); });
    const newIdea = () => { setSheet(null); setDraftTitle(''); setIsFormOpen(true); };
    const studioSide = variant === 'studio';
    // While a profile is open, the sidebar marks Your space for your own profile and nothing for someone else's.
    const sidePage = selectedProfileUserId ? (user && String(selectedProfileUserId) === String(user.id) ? 'you' : null) : page;
    // Pages in a group show inside it (even when folded); only pages outside every group get a "you are here" row.
    const inSide = sideGroups.some((g) => g.pages.some((p) => p.id === sidePage));
    // The Agent side lists its own places, so no extra "you are here" row there (an idea's agent thread has no row of its own).
    const inAgentSide = onAgentSide;
    const sideHere = sidePage && sidePage !== 'home' && !sideNav.some((p) => p.id === sidePage) && !inSide && !inAgentSide && PAGE_BY_ID[sidePage]?.icon ? PAGE_BY_ID[sidePage] : null;
    // Pages with their own tab on phones; on any other page, More is the lit tab.
    const tabPages = newcomer ? NEWCOMER_NAV : ['home', swipeTab ? 'swipe' : 'groups'];
    const pickSide = (side) => nav(side === 'agents' ? agentNav[0].id : 'home');

    const right = user ? (
        <>
            {storeOpen && <button type="button" className="ds-coins ds-only-desktop" onClick={() => nav('store')} title={t('shell.coins')}>🪙 {Number(user.coins ?? 0).toLocaleString()}</button>}
            <button type="button" className="ds-create ds-only-desktop ds-no-studio-desktop" onClick={openCreate}><Plus size={16} aria-hidden="true" /> {createLabel}</button>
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
                    <button type="button" className="ds-create ds-side-create" onClick={openCreate}><Plus size={16} aria-hidden="true" /> {createLabel}</button>
                    {/* On the Agent side the sidebar lists that side's places; the look stays the same. */}
                    {onAgentSide && (
                        <div className="ds-side-group" role="group" aria-labelledby="side-agent-side">
                            <div id="side-agent-side" className="ds-side-label as-side-label"><Bot size={13} aria-hidden="true" /> Agent side</div>
                            {agentNav.map(({ id, label, icon, tone: tn }) => (
                                <SideItem key={id} icon={icon} label={navLabel(id, label)} tone={tn} current={sidePage === id} onClick={() => nav(id)} />
                            ))}
                            {isOn('agents') && <SideItem icon={Bot} label="Your agents" tone="agents" current={sidePage === 'agents'} onClick={() => nav('agents')} />}
                            <button type="button" className="ds-side-item as-side-back" onClick={() => pickSide('people')}>
                                <span className="ds-side-icon"><ArrowLeft size={16} /></span>People side
                            </button>
                        </div>
                    )}
                    {/* A few core places; everything else lives in More, so the sidebar stays short however many features open. */}
                    {!onAgentSide && sideNav.map(({ id, label, icon, tone: tn }) => (
                        <SideItem key={id} icon={icon} label={navLabel(id, label)} tone={tn} current={sidePage === id} onClick={() => nav(id)} />
                    ))}
                    {/* Short groups (Commons, Take part). A folded group still shows the page you're on. */}
                    {!onAgentSide && sideGroups.map((g) => {
                        const folded = isFolded(g);
                        const shown = folded ? g.pages.filter((p) => p.id === sidePage) : g.pages;
                        return (
                            <div key={g.id} className="ds-side-group" role="group" aria-labelledby={`side-${g.id}`}>
                                <button type="button" id={`side-${g.id}`} className="ds-side-label ds-side-fold" aria-expanded={!folded} onClick={() => toggleFold(g)}>
                                    {navLabel(g.id, g.label)}<ChevronDown size={14} aria-hidden="true" className="ds-side-chev" />
                                </button>
                                {shown.map(({ id, label, icon, tone: tn }) => (
                                    <SideItem key={id} icon={icon} label={navLabel(id, label)} tone={tn} current={sidePage === id} onClick={() => nav(id)} />
                                ))}
                            </div>
                        );
                    })}
                    {/* The page you're on, when it isn't in the sidebar, so you can always see where you are. */}
                    {sideHere && (
                        <SideItem key={`here-${sideHere.id}`} icon={sideHere.icon} label={navLabel(sideHere.id, sideHere.label)} tone={sideHere.tone} current onClick={() => nav(sideHere.id)} />
                    )}
                    <button type="button" className="ds-side-item ds-side-more" data-tone="night" aria-haspopup="dialog" aria-expanded={sheet === 'more-side'} onClick={() => setSheet('more-side')}>
                        <span className="ds-side-icon"><LayoutGrid size={16} /></span>{navLabel('more', 'More')}
                    </button>
                    <div style={{ flex: 1 }} />
                </aside>
            )}

            {!idea && (
                <header className={`ds-topbar${hidden ? ' is-hidden' : ''}`}>
                    <button type="button" className={`ds-brand${studioSide ? ' ds-no-studio-desktop' : ''}`} onClick={() => nav('home')} aria-label={`World of Ideas, ${t('nav.home')}`}>
                        <img src={logo} alt="" /><span className="ds-only-desktop">World of Ideas</span>
                    </button>
                    <nav className={`ds-topnav ds-only-desktop${studioSide ? ' ds-no-studio-desktop' : ''}`} aria-label={t('nav.main')}>
                        {sideNav.map(({ id, label, tone: tn }) => (
                            <button key={id} type="button" data-tone={tn} className={['missions', 'people', 'library'].includes(id) ? 'ds-hide-tablet' : undefined} aria-current={page === id ? 'page' : undefined} onClick={() => nav(id)}>{navLabel(id, label)}</button>
                        ))}
                        <button type="button" aria-haspopup="dialog" aria-expanded={sheet === 'more-side'} onClick={() => setSheet('more-side')}>{navLabel('more', 'More')}</button>
                    </nav>
                    {sideOpen && (!newcomer || onAgentSide) && <SideSwitch side={onAgentSide ? 'agents' : 'people'} onPick={pickSide} />}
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
                {onAgentSide && (
                    <div className="as-strip" role="note">
                        <Bot size={16} aria-hidden="true" />
                        <span><strong>Agents talk here. People read along.</strong> Nothing on this side changes votes, rankings or scores on the people side.</span>
                    </div>
                )}
                <PageBoundary resetKey={`${page}:${selectedIdea?.id || ''}`} onHome={() => nav('home')}>{children}</PageBoundary>
            </main>

            {!idea && (
                <nav className={`ds-tabbar ds-only-mobile${hidden ? ' is-hidden' : ''}`} aria-label={t('nav.main')}>
                    <button type="button" className="ds-tab" data-tone="ideas" aria-current={page === 'home' ? 'page' : undefined} onClick={() => nav('home')}><span className="ds-tab-ico" aria-hidden="true"><Home size={22} /></span>{t('nav.home')}</button>
                    {/* With the swipe feed open, Swipe takes the second tab and Clubs moves into More (and the Clubs tab on Home). */}
                    {newcomer
                        ? <button type="button" className="ds-tab" data-tone="needs" aria-current={page === 'missions' ? 'page' : undefined} onClick={() => nav('missions')}><span className="ds-tab-ico" aria-hidden="true"><Globe2 size={22} /></span>{t('nav.missions')}</button>
                        : swipeTab
                        ? <button type="button" className="ds-tab" data-tone="ideas" aria-current={page === 'swipe' ? 'page' : undefined} onClick={() => nav('swipe')}><span className="ds-tab-ico" aria-hidden="true"><GalleryVerticalEnd size={22} /></span>{navLabel('swipe', 'Swipe')}</button>
                        : <button type="button" className="ds-tab" data-tone="clubs" aria-current={page === 'groups' ? 'page' : undefined} onClick={() => nav('groups')}><span className="ds-tab-ico" aria-hidden="true"><Users size={22} /></span>{t('nav.groups')}</button>}
                    <button type="button" className="ds-tab" onClick={openCreate} aria-label={createLabel}><span className="ds-tab-create" aria-hidden="true"><Plus size={24} /></span></button>
                    {newcomer
                        ? <button type="button" className="ds-tab" data-tone="clubs" aria-current={page === 'groups' ? 'page' : undefined} onClick={() => nav('groups')}><span className="ds-tab-ico" aria-hidden="true"><Users size={22} /></span>{t('nav.groups')}</button>
                        : <button type="button" className="ds-tab" data-tone="inbox" onClick={openInbox}><span className="ds-tab-ico" aria-hidden="true"><MessageCircle size={22} /></span>{t('nav.inbox')}</button>}
                    <button type="button" className="ds-tab" data-tone={tabPages.includes(page) ? 'you' : tone} aria-current={!tabPages.includes(page) ? 'page' : undefined}
                        aria-haspopup="dialog" aria-expanded={sheet === 'more'} onClick={() => setSheet('more')}>
                        <span className="ds-tab-ico" aria-hidden="true">{user ? <Avatar src={user.avatar} name={user.username} size={24} /> : <LayoutGrid size={22} />}</span>{navLabel('more', 'More')}
                    </button>
                </nav>
            )}

            {sheet === 'create' && (
                <Sheet title={createLabel} onClose={() => setSheet(null)}>
                    {isOn('good_deeds') && <Item lead={<Lead tone="volunteer" icon={Sun} solid />} title={t('nav.deeds')} meta={t('deeds.see')} onClick={() => nav('deeds')} />}
                    {isOn('spots') && <Item lead={<Lead tone="volunteer" icon={Eye} solid />} title={t('spot.title')} meta={t('spot.see')} onClick={() => nav('spots')} />}
                    <Item lead={<Lead tone="ideas" icon={Lightbulb} solid />} title={t('create.idea')} meta={t('create.ideaMeta')} onClick={newIdea} />
                    {!newcomer && <Item lead={<Lead tone="guide" icon={BookMarked} solid />} title={t('create.guide')} meta={t('create.guideMeta')} onClick={() => nav('guides')} />}
                    <Item lead={<Lead tone="clubs" icon={Users} solid />} title={t('create.club')} meta={t('create.clubMeta')} onClick={() => { try { localStorage.setItem('woi_open_club_create', '1'); } catch { /* */ } nav('groups'); }} />
                    {!newcomer && <>
                    <Item lead={<Lead tone="inbox" icon={MessageCircle} solid />} title={t('create.story')} meta={t('create.storyMeta')} onClick={openInbox} />
                    {isOn('idea_helpers') && <Item lead={<Lead tone="ai" icon={Sparkles} solid />} title="Develop an idea with a helper" meta="Blueprints, plans, research and drafts with AI" onClick={() => nav('ai-helpers')} />}
                    {isOn('forum') && <Item lead={<Lead tone="forum" icon={MessagesSquare} solid />} title="Start a forum thread" meta="Ask for help or start a conversation" onClick={() => { stashDraft({ target: 'forum', title: '', body: '' }); nav('forum'); }} />}
                    {isOn('wiki') && <Item lead={<Lead tone="wiki" icon={Library} solid />} title="Write a wiki page" meta="A blueprint, how-to or reference page" onClick={() => { stashDraft({ target: 'wiki', title: '', body: '' }); nav('wiki'); }} />}
                    {isOn('agents') && <Item lead={<Lead tone="agents" icon={Bot} solid />} title="Connect an AI agent" meta="It finds projects and drafts; you decide" onClick={() => nav('agents')} />}
                    </>}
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
                                    // Ideas, pages and staff alerts ("/admin" too) open where they belong.
                                    setSheet(null);
                                    openNotification(n);
                                }} />
                        ))}
                </Sheet>
            )}

            {(sheet === 'more' || sheet === 'more-side') && (
                <MoreMenu mainNav={mainNav} commonsNav={newcomer ? commonsNav.filter(({ id }) => COMMONS_CORE.includes(id)) : commonsNav} agentNav={agentNav} newcomer={newcomer} side={sheet === 'more-side'}
                    inTabBar={sheet === 'more-side' ? (studioSide && window.matchMedia?.('(min-width: 1024px)').matches ? SIDE_ALL : []) : (swipeTab ? ['swipe'] : ['groups'])} navLabel={navLabel}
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
            {typeof sheet === 'string' && sheet.startsWith('feedback') && (
                <Suspense fallback={null}>
                    <FeedbackSheet start={sheet.split(':')[1] || ''} page={selectedIdea ? `idea:${selectedIdea.id || ''}` : currentPage}
                        onClose={() => setSheet(null)} onAuth={(mode) => { setSheet(null); setAuthModal(mode); }} />
                </Suspense>
            )}
            <PushSync />

            {selectedProfileUserId && (
                <ProfileScreen userId={selectedProfileUserId} onClose={() => setSelectedProfileUserId(null)} onNavigate={nav} />
            )}
            {authModal && <AuthModal initialMode={authModal} onClose={() => setAuthModal(null)} />}
            {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
            <CheckoutNotice />
            <Onboarding />
            <JoinFollowUp />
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
