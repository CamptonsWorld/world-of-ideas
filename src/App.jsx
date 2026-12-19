import React from 'react';
import Layout from './components/Layout';
import QuickSubmit from './components/QuickSubmit';
import SubmissionForm from './components/SubmissionForm';
import GroupsPage from './components/GroupsPage';
import Leaderboard from './components/Leaderboard';
import Dashboard from './components/Dashboard';
import Feed from './components/Feed';
import AdminPage from './components/AdminPage';
import VolunteerPage from './components/volunteer/VolunteerPage';
import OpportunitiesPage from './components/roles/OpportunitiesPage';
import LegalPage from './components/legal/LegalPage';
import { captureShareRef, useRecordShareArrival } from './components/impact/spread';
import MissionsPage from './components/missions/MissionsPage';
import SponsorsPage from './components/sponsors/SponsorsPage';
import { AppProvider, useAppContext } from './context/AppContext';
import { PlansProvider } from './context/PlansContext';
import FieldGuide from './components/FieldGuide';
import IdeaFundPage from './fund/IdeaFundPage';

import logo from './assets/logo.png';
import ActivityFeed from './components/ActivityFeed';
import PeopleFeed from './components/PeopleFeed'; // Added
import GuidesFeed from './components/GuidesFeed'; // Added
import { debugError, debugInfo } from './debug/runtimeDebug';

import PeoplePage from './components/PeoplePage';
import CommunityRules from './safety/CommunityRules';
import SafetyCenter from './safety/SafetyCenter';
import './styles/home-layout.css';
import './redesign/ds.css';
import { getVariant, isRedesign, variantChosen } from './redesign/variant';
import AppShell, { VariantSwitch } from './redesign/AppShell';
import YouScreen from './redesign/screens/YouScreen';
import ClubsScreen from './redesign/screens/ClubsScreen';
import PeopleScreen from './redesign/screens/PeopleScreen';
import LeaderboardScreen from './redesign/screens/LeaderboardScreen';
import AdminScreen from './redesign/screens/AdminScreen';
import StoreScreen from './redesign/screens/StoreScreen';
import NeedsScreen from './redesign/screens/NeedsScreen';
import FieldGuideScreen from './redesign/screens/FieldGuideScreen';
import { extractIdeaIdFromLocation, extractProfileIdFromLocation, extractClubIdFromLocation, isSharePath } from './utils/deepLinks';

// Item links (/?event=<id>, /?role=<id>, /?mission=<id>, /?pledge=<id>, /?sponsor_ask=<id>): the page that shows the item, where the
// id is left for it, and the window event that tells an already-open page.
const ITEM_LINKS = {
    event: { page: 'volunteer', key: 'woi_open_event_id', event: 'woi-open-event' },
    role: { page: 'opportunities', key: 'woi_open_role_id', event: 'woi-open-role' },
    legal: { page: 'legal', key: 'woi_open_legal_doc', event: 'woi-open-legal' },
    board: { page: 'leaderboard', key: 'woi_open_board', event: 'woi-open-board' },
    mission: { page: 'missions', key: 'woi_open_mission_id', event: 'woi-open-mission' },
    pledge: { page: 'sponsors', key: 'woi_open_pledge_id', event: 'woi-open-pledge' },
    sponsor_ask: { page: 'sponsors', key: 'woi_open_sponsor_ask_id', event: 'woi-open-sponsor-ask' },
};

// Inner component to access context
function AppContent() {
    const {
        isFormOpen, setIsFormOpen, draftTitle, setDraftTitle, draftData,
        currentPage, selectedIdea, setSelectedIdea, ideas, loading, refreshIdeas, setCurrentPage,
        selectedProfileUserId, setSelectedProfileUserId, user
    } = useAppContext();
    const [isDarkMode, setIsDarkMode] = React.useState(false);
    const [pendingIdeaId, setPendingIdeaId] = React.useState(null);
    const [pendingProfileId, setPendingProfileId] = React.useState(null);
    const [pendingItemOpen, setPendingItemOpen] = React.useState(null);
    const formReopenBlockedUntilRef = React.useRef(0);

    React.useEffect(() => {
        debugInfo('app-content', 'AppContent mounted');
        return () => debugInfo('app-content', 'AppContent unmounted');
    }, []);

    // Parse deep links like /?idea=<id>, /?profile=<id>, /idea/<id>, /profile/<id>.
    React.useEffect(() => {
        const syncFromUrl = () => {
            // ?r=<code> on a share link: remember whose link this was (Spread points).
            captureShareRef();
            const deepLinkedIdeaId = extractIdeaIdFromLocation();
            if (deepLinkedIdeaId) {
                setPendingIdeaId(deepLinkedIdeaId);
            }
            const deepLinkedProfileId = extractProfileIdFromLocation();
            if (deepLinkedProfileId) {
                setPendingProfileId(deepLinkedProfileId);
            }
            // /rules and /safety (links in emails and notifications).
            const pagePath = window.location.pathname.replace(/\/+$/, '');
            if (pagePath === '/rules' || pagePath === '/safety') {
                setCurrentPage(pagePath.slice(1));
                window.history.replaceState({}, '', `/${window.location.search}${window.location.hash}`);
            }
            const deepLinkedClubId = extractClubIdFromLocation();
            if (deepLinkedClubId) {
                // GroupsPage opens this club once its list has loaded.
                try { localStorage.setItem('woi_open_club_id', String(deepLinkedClubId)); } catch { /* private mode */ }
                setCurrentPage('groups');
            }
            // Links from notifications: /?event=<id> opens the Volunteer page and
            // /?role=<id> the Opportunities page, /?mission=<id> the Missions page and /?pledge=<id> or
            // /?sponsor_ask=<id> the Sponsors page, with that item open.
            for (const [param, link] of Object.entries(ITEM_LINKS)) {
                const linkUrl = new URL(window.location.href);
                const linkedId = linkUrl.searchParams.get(param);
                if (!linkedId) continue;
                try { localStorage.setItem(link.key, linkedId); } catch { /* private mode */ }
                linkUrl.searchParams.delete(param);
                window.history.replaceState({}, '', `${linkUrl.pathname}${linkUrl.search}${linkUrl.hash}`);
                setPendingItemOpen(param);
            }
            // Share links arrive as /i/<id>, /u/<id> or /c/<id>. Once the id is
            // read, move back to "/" (keeping utm_* and other params) so closing
            // the item and reloading does not reopen it.
            if (isSharePath()) {
                const url = new URL(window.location.href);
                url.searchParams.delete('club');
                window.history.replaceState({}, '', `/${url.search}${url.hash}`);
            }
        };
        syncFromUrl();
        window.addEventListener('popstate', syncFromUrl);
        window.addEventListener('hashchange', syncFromUrl);
        return () => {
            window.removeEventListener('popstate', syncFromUrl);
            window.removeEventListener('hashchange', syncFromUrl);
        };
    }, []);

    // A share link opened before signing in is recorded once they are signed in.
    useRecordShareArrival(user?.id);

    // Open idea card when deep-link id resolves in loaded ideas.
    React.useEffect(() => {
        if (!pendingIdeaId) return;
        const match = (ideas || []).find((i) => String(i.id) === String(pendingIdeaId));
        if (match) {
            setCurrentPage('home');
            setSelectedProfileUserId(null);
            setSelectedIdea(match);
            setPendingIdeaId(null);
            return;
        }
        if (!loading) {
            refreshIdeas?.();
        }
    }, [pendingIdeaId, ideas, loading, refreshIdeas, setSelectedIdea, setCurrentPage]);

    // Open the page for an event or role link once start-up (which resets the page) is done.
    React.useEffect(() => {
        if (!pendingItemOpen || loading) return;
        const link = ITEM_LINKS[pendingItemOpen];
        setSelectedIdea(null);
        setSelectedProfileUserId(null);
        setCurrentPage(link.page);
        setPendingItemOpen(null);
        // Tells a page that is already open; a new one reads the id itself.
        setTimeout(() => window.dispatchEvent(new Event(link.event)), 0);
    }, [pendingItemOpen, loading, setCurrentPage, setSelectedIdea, setSelectedProfileUserId]);

    React.useEffect(() => {
        if (!pendingProfileId) return;
        setCurrentPage('home');
        setSelectedIdea(null);
        setSelectedProfileUserId(String(pendingProfileId));
        setPendingProfileId(null);
    }, [pendingProfileId, setCurrentPage, setSelectedIdea, setSelectedProfileUserId]);

    // Keep URL deep link aligned with selected idea card.
    React.useEffect(() => {
        const url = new URL(window.location.href);
        const currentIdea = url.searchParams.get('idea');
        const selectedId = selectedIdea?.id ? String(selectedIdea.id) : null;
        if (selectedId && currentIdea !== selectedId) {
            url.searchParams.set('idea', selectedId);
            url.searchParams.delete('profile');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        } else if (!selectedId && currentIdea) {
            url.searchParams.delete('idea');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
    }, [selectedIdea?.id]);

    React.useEffect(() => {
        const url = new URL(window.location.href);
        const currentProfile = url.searchParams.get('profile');
        const selectedId = selectedProfileUserId ? String(selectedProfileUserId) : null;
        if (selectedId && currentProfile !== selectedId) {
            url.searchParams.set('profile', selectedId);
            url.searchParams.delete('idea');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        } else if (!selectedId && currentProfile) {
            url.searchParams.delete('profile');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
    }, [selectedProfileUserId]);

    // Apply dark mode class to body
    React.useEffect(() => {
        if (isDarkMode) {
            document.body.classList.add('dark-mode');
        } else {
            document.body.classList.remove('dark-mode');
        }
    }, [isDarkMode]);

    const handleQuickStart = (title) => {
        if (Date.now() < formReopenBlockedUntilRef.current) return;
        if (selectedIdea) return;
        setDraftTitle(title);
        setIsFormOpen(true);
    };

    // Safety: Ensure form is closed if we are viewing an idea
    React.useEffect(() => {
        if (selectedIdea) {
            setIsFormOpen(false);
        }
    }, [selectedIdea]);

    const variant = getVariant();
    const Shell = isRedesign(variant) ? AppShell : Layout;
    const v2 = isRedesign(variant);

    return (
        <Shell variant={variant}>
            {/* The form is a modal, so it opens from any page (the + menu, clubs, forks). */}
            {isFormOpen && (
                <SubmissionForm
                    initialTitle={draftTitle}
                    initialData={draftData}
                    onClose={(submittedIdea) => {
                        // Prevent immediate reopen from ghost clicks after modal unmount.
                        formReopenBlockedUntilRef.current = Date.now() + 700;
                        setIsFormOpen(false);
                        // If an idea was passed, navigate to it (ideas open from the home feed)
                        if (submittedIdea && submittedIdea.id) {
                            if (currentPage !== 'home') setCurrentPage('home');
                            setSelectedIdea(submittedIdea);
                        }
                    }}
                />
            )}
            {currentPage === 'home' && (
                <>
                    {/* Hide Hero/QuickSubmit when viewing an idea to prevent ghost clicks and glitches */}
                    {!selectedIdea && (
                        <>
                            {/* Header / Hero */}
                            <div className="hero-section home-hero">
                                <div className="home-brand">
                                    <img src={logo} alt="World of Ideas Logo" className="home-brand-logo" />
                                    <h1 className="hero-title home-brand-title">World of Ideas.</h1>
                                    <p className="subtitle home-brand-sub">Submit your idea. Change the world.</p>
                                </div>
                                {!isFormOpen && <QuickSubmit onExpand={handleQuickStart} />}
                            </div>

                            {/* Activity Feed */}
                            <ActivityFeed />

                        </>
                    )}
                    <Feed />

                    {/* People & Guides moved after Feed */}
                    <PeopleFeed />
                    <GuidesFeed />
                </>
            )}
            {currentPage === 'people' && (v2 ? <PeopleScreen /> : <PeoplePage />)}
            {currentPage === 'groups' && (v2 ? <ClubsScreen /> : <GroupsPage />)}
            {currentPage === 'leaderboard' && (v2 ? <LeaderboardScreen /> : <Leaderboard />)}
            {currentPage === 'admin' && (v2 ? <AdminScreen /> : <AdminPage />)}
            {currentPage === 'dashboard' && (v2 ? <YouScreen /> : <Dashboard />)}
            {v2 && currentPage === 'you' && <YouScreen />}
            {v2 && currentPage === 'store' && <StoreScreen />}
            {v2 && currentPage === 'needs' && <NeedsScreen />}
            {currentPage === 'guides' && <div className="feed-container"><GuidesFeed /></div>}
            {(currentPage === 'volunteer' || currentPage === 'quests') && <VolunteerPage />}
            {currentPage === 'opportunities' && <OpportunitiesPage />}
            {currentPage === 'legal' && <LegalPage />}
            {(currentPage === 'missions' || currentPage === 'map') && <MissionsPage />}
            {currentPage === 'sponsors' && <SponsorsPage />}
            {currentPage === 'fieldguide' && (v2 ? <FieldGuideScreen /> : <FieldGuide />)}
            {currentPage === 'rules' && <CommunityRules />}
            {currentPage === 'safety' && <SafetyCenter />}
            {currentPage === 'fund' && <IdeaFundPage />}
            {!v2 && variantChosen() && <VariantSwitch variant={variant} />}
        </Shell>
    );
}

// Error Boundary for debugging standalone issues
class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true };
    }

    componentDidCatch(error, errorInfo) {
        this.setState({ error, errorInfo });
        console.error("Uncaught error:", error, errorInfo);
        debugError('react.error-boundary', 'ErrorBoundary captured render error', error, {
            componentStack: errorInfo?.componentStack || null,
        });
    }

    render() {
        if (this.state.hasError) {
            return (
                <div style={{ padding: '2rem', color: 'red', background: '#ffe6e6' }}>
                    <h1>Something went wrong.</h1>
                    <details style={{ whiteSpace: 'pre-wrap' }}>
                        {this.state.error && this.state.error.toString()}
                        <br />
                        {this.state.errorInfo && this.state.errorInfo.componentStack}
                    </details>
                </div>
            );
        }

        return this.props.children;
    }
}

function App() {
    return (
        <ErrorBoundary>
            <AppProvider>
                <PlansProvider>
                    <AppContent />
                </PlansProvider>
            </AppProvider>
        </ErrorBoundary>
    );
}

export default App;
