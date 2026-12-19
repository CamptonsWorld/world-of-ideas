// New app shell for the calm and studio variants.
// Phones: slim top bar + five-tab bottom bar (Home, Clubs, Create, Inbox, You).
// Desktop: calm keeps a top bar with the main sections; studio moves them into a left sidebar.
import React, { useEffect, useState } from 'react';
import { Home, Users, Plus, MessageCircle, Bell, UserRound, Compass, BookOpen, Trophy, Shield, Sparkles, HeartHandshake, Store, Moon, Sun } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import AuthModal from '../components/AuthModal';
import { LegalModal } from '../components/LegalModal';
import CheckoutNotice from '../payments/CheckoutNotice';
import MessagingModal from '../components/MessagingModal';
import ProfileScreen from './screens/ProfileScreen';
import { Avatar, Sheet, Item, Empty, timeAgo, go } from './ui';
import { VARIANTS, setVariant } from './variant';
import logo from '../assets/logo.png';

const MAIN_NAV = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'needs', label: 'Needs you', icon: HeartHandshake },
    { id: 'groups', label: 'Clubs', icon: Users },
    { id: 'people', label: 'People', icon: Compass },
    { id: 'fieldguide', label: 'Field Guide', icon: BookOpen },
];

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
        getNotifications, markAllNotificationsRead, markNotificationRead, canModerate,
        isDarkMode, toggleTheme,
    } = useAppContext();
    const [sheet, setSheet] = useState(null); // 'create' | 'notifications'
    const [authModal, setAuthModal] = useState(null);
    const [legal, setLegal] = useState(null);
    const [notifications, setNotifications] = useState([]);
    const [hidden, setHidden] = useState(false);

    useEffect(() => {
        document.body.dataset.variant = variant;
        return () => { delete document.body.dataset.variant; };
    }, [variant]);

    useEffect(() => {
        let active = true;
        if (!user || !getNotifications) { setNotifications([]); return undefined; }
        Promise.resolve(getNotifications()).then((rows) => { if (active) setNotifications(Array.isArray(rows) ? rows : []); });
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]);

    // Hide the top bar while scrolling down, show it again on the way up.
    useEffect(() => {
        let last = window.scrollY;
        const onScroll = () => {
            const y = window.scrollY;
            setHidden(y > 80 && y > last);
            last = y;
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Pages can ask the shell for things it owns (legal pages, sign in).
    useEffect(() => {
        const onOpen = (e) => {
            const what = e.detail;
            if (what === 'rules' || what === 'policy') setLegal(what);
            if (what === 'login' || what === 'signup') setAuthModal(what);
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
    const nav = (id) => { setSheet(null); setSelectedProfileUserId(null); go(setCurrentPage, id); };
    const needUser = (fn) => () => { if (!user) { setAuthModal('login'); return; } fn(); };
    const openCreate = needUser(() => setSheet('create'));
    const openInbox = needUser(() => { setSheet(null); setShowMessaging(true); });
    const newIdea = () => { setSheet(null); setDraftTitle(''); setIsFormOpen(true); };
    const studioSide = variant === 'studio';

    const right = user ? (
        <>
            <button type="button" className="ds-coins ds-only-desktop" onClick={() => nav('store')} title="Coins and plans">🪙 {Number(user.coins ?? 0).toLocaleString()}</button>
            <button type="button" className="ds-create ds-only-desktop ds-no-studio-desktop" onClick={openCreate}><Plus size={16} /> Create</button>
            <button type="button" className="ds-iconbtn ds-only-desktop" onClick={openInbox} aria-label="Messages"><MessageCircle size={20} /></button>
            <button type="button" className="ds-iconbtn" onClick={() => setSheet('notifications')} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                <Bell size={20} />{unread > 0 && <span className="ds-dot">{unread > 9 ? '9+' : unread}</span>}
            </button>
            <button type="button" className="ds-iconbtn ds-only-desktop" onClick={() => nav('you')} aria-label="Your space">
                <Avatar src={user.avatar} name={user.username} size={30} />
            </button>
        </>
    ) : (
        <>
            <button type="button" className="ds-btn ds-btn-ghost is-sm" onClick={() => setAuthModal('login')}>Log in</button>
            <button type="button" className="ds-btn ds-btn-primary is-sm" onClick={() => setAuthModal('signup')}>Join free</button>
        </>
    );

    return (
        <div className="ds-shell">
            {studioSide && !idea && (
                <aside className="ds-sidebar ds-studio-desktop" aria-label="Main">
                    <button type="button" className="ds-brand" onClick={() => nav('home')}><img src={logo} alt="" />World of Ideas</button>
                    <button type="button" className="ds-create ds-side-create" onClick={openCreate}><Plus size={16} /> Create</button>
                    {MAIN_NAV.map(({ id, label, icon: Icon }) => (
                        <button key={id} type="button" className="ds-side-item" aria-current={page === id ? 'page' : undefined} onClick={() => nav(id)}><Icon size={18} />{label}</button>
                    ))}
                    <button type="button" className="ds-side-item" aria-current={page === 'leaderboard' ? 'page' : undefined} onClick={() => nav('leaderboard')}><Trophy size={18} />Leaderboard</button>
                    <div className="ds-side-label">You</div>
                    <button type="button" className="ds-side-item" aria-current={page === 'you' ? 'page' : undefined} onClick={needUser(() => nav('you'))}><UserRound size={18} />Your space</button>
                    <button type="button" className="ds-side-item" onClick={openInbox}><MessageCircle size={18} />Messages</button>
                    <button type="button" className="ds-side-item" aria-current={page === 'store' ? 'page' : undefined} onClick={() => nav('store')}><Store size={18} />Coins and plans</button>
                    {canModerate && (
                        <>
                            <div className="ds-side-label">Staff</div>
                            <button type="button" className="ds-side-item" aria-current={page === 'admin' ? 'page' : undefined} onClick={() => nav('admin')}><Shield size={18} />Moderation</button>
                        </>
                    )}
                    <div style={{ flex: 1 }} />
                    <button type="button" className="ds-side-item" onClick={toggleTheme}>{isDarkMode ? <Sun size={18} /> : <Moon size={18} />}{isDarkMode ? 'Light mode' : 'Dark mode'}</button>
                </aside>
            )}

            {!idea && (
                <header className={`ds-topbar${hidden ? ' is-hidden' : ''}`}>
                    <button type="button" className={`ds-brand${studioSide ? ' ds-no-studio-desktop' : ''}`} onClick={() => nav('home')}>
                        <img src={logo} alt="" /><span className="ds-only-desktop">World of Ideas</span>
                    </button>
                    <nav className={`ds-topnav ds-only-desktop${studioSide ? ' ds-no-studio-desktop' : ''}`} aria-label="Main">
                        {MAIN_NAV.map(({ id, label }) => (
                            <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => nav(id)}>{label}</button>
                        ))}
                    </nav>
                    <div className="ds-topbar-spacer" />
                    {user && <button type="button" className="ds-coins ds-only-mobile" onClick={() => nav('store')}>🪙 {Number(user.coins ?? 0).toLocaleString()}</button>}
                    {right}
                </header>
            )}

            <main className="ds-shell-main">{children}</main>

            {!idea && (
                <nav className="ds-tabbar ds-only-mobile" aria-label="Main">
                    <button type="button" className="ds-tab" aria-current={page === 'home' ? 'page' : undefined} onClick={() => nav('home')}><Home size={22} />Home</button>
                    <button type="button" className="ds-tab" aria-current={page === 'groups' ? 'page' : undefined} onClick={() => nav('groups')}><Users size={22} />Clubs</button>
                    <button type="button" className="ds-tab" onClick={openCreate} aria-label="Create"><span className="ds-tab-create"><Plus size={24} /></span></button>
                    <button type="button" className="ds-tab" onClick={openInbox}><MessageCircle size={22} />Inbox</button>
                    <button type="button" className="ds-tab" aria-current={['you', 'store', 'leaderboard', 'admin', 'people', 'fieldguide', 'needs'].includes(page) ? 'page' : undefined} onClick={needUser(() => nav('you'))}>
                        {user ? <Avatar src={user.avatar} name={user.username} size={24} /> : <UserRound size={22} />}You
                    </button>
                </nav>
            )}

            {sheet === 'create' && (
                <Sheet title="Create" onClose={() => setSheet(null)}>
                    <Item lead={<span className="ds-item-lead">💡</span>} title="Post an idea" meta="A problem and how you'd fix it" onClick={newIdea} />
                    <Item lead={<span className="ds-item-lead">📘</span>} title="Write a guide" meta="Teach something you know" onClick={() => nav('guides')} />
                    <Item lead={<span className="ds-item-lead">🏠</span>} title="Start a club" meta="Gather people around a cause" onClick={() => { try { localStorage.setItem('woi_open_club_create', '1'); } catch { /* */ } nav('groups'); }} />
                    <Item lead={<span className="ds-item-lead">📖</span>} title="Share a story" meta="A quick update for your followers" onClick={openInbox} />
                </Sheet>
            )}

            {sheet === 'notifications' && (
                <Sheet title="Notifications" onClose={() => setSheet(null)}
                    footer={unread > 0 ? (
                        <div style={{ padding: 12, borderTop: '1px solid var(--line)' }}>
                            <button type="button" className="ds-btn ds-btn-secondary is-block" onClick={() => { markAllNotificationsRead?.(); setNotifications((p) => p.map((n) => ({ ...n, read: true }))); }}>Mark all read</button>
                        </div>
                    ) : null}>
                    {notifications.length === 0
                        ? <Empty icon="🔔" title="You're all caught up">Replies, follows and club news will show up here.</Empty>
                        : notifications.slice(0, 30).map((n) => (
                            <Item key={n.id}
                                lead={<span className="ds-item-lead" style={{ background: n.read ? 'var(--bg-pill)' : 'var(--brand-soft)' }}><Sparkles size={18} /></span>}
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

            {selectedProfileUserId && (
                <ProfileScreen userId={selectedProfileUserId} onClose={() => setSelectedProfileUserId(null)} onNavigate={nav} />
            )}
            {authModal && <AuthModal initialMode={authModal} onClose={() => setAuthModal(null)} />}
            {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
            <CheckoutNotice />
            {showMessaging && (
                <MessagingModal onClose={() => { setShowMessaging(false); setMessagingUserId(null); }} initialUserId={messagingUserId} />
            )}
            <VariantSwitch variant={variant} />
        </div>
    );
};

export const openShell = (what) => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: what }));

export default AppShell;
