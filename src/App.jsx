import React, { lazy, Suspense } from 'react';
import QuickSubmit from './components/QuickSubmit';
import HomeBrand from './components/HomeBrand';
import Feed from './components/Feed';
import { captureShareRef, useRecordShareArrival } from './components/impact/spread';
import { AppProvider, useAppContext } from './context/AppContext';
import { PlansProvider } from './context/PlansContext';

import logo from './assets/logo.png';
import ActivityFeed from './components/ActivityFeed';
import PeopleFeed from './components/PeopleFeed'; // Added
import GuidesFeed from './components/GuidesFeed'; // Added
import { debugError, debugInfo } from './debug/runtimeDebug';

import './styles/home-layout.css';
import './redesign/ds.css';
import './civic/tones.css';
import './a11y/a11y.css';
import './a11y/settings';
import { I18nProvider, useT } from './i18n/index.jsx';
import { getVariant, isRedesign, variantChosen } from './redesign/variant';
import AppShell, { VariantSwitch } from './redesign/AppShell';
import { PageLoading } from './redesign/PageBoundary';
import { Gate } from './features';
import FinishSignup from './auth/FinishSignup';
import PasswordRecovery from './auth/PasswordRecovery';
// Staff screens load through StaffGate, which only fetches them for staff.
const StaffGate = lazy(() => import('./StaffGate'));

// Home and the shell load first; every other screen (and the old layout) loads
// when someone opens it, so the first visit downloads far less code.
const Layout = lazy(() => import('./components/Layout'));
const SubmissionForm = lazy(() => import('./components/SubmissionForm'));
const GroupsPage = lazy(() => import('./components/GroupsPage'));
const Leaderboard = lazy(() => import('./components/Leaderboard'));
const Dashboard = lazy(() => import('./components/Dashboard'));
const FieldGuide = lazy(() => import('./components/FieldGuide'));
const PeoplePage = lazy(() => import('./components/PeoplePage'));
const YouScreen = lazy(() => import('./redesign/screens/YouScreen'));
const ClubsScreen = lazy(() => import('./redesign/screens/ClubsScreen'));
const PeopleScreen = lazy(() => import('./redesign/screens/PeopleScreen'));
const LeaderboardScreen = lazy(() => import('./redesign/screens/LeaderboardScreen'));
const StoreScreen = lazy(() => import('./redesign/screens/StoreScreen'));
const NeedsScreen = lazy(() => import('./redesign/screens/NeedsScreen'));
const FieldGuideScreen = lazy(() => import('./redesign/screens/FieldGuideScreen'));
const VolunteerPage = lazy(() => import('./components/volunteer/VolunteerPage'));
const OpportunitiesPage = lazy(() => import('./components/roles/OpportunitiesPage'));
const LegalPage = lazy(() => import('./components/legal/LegalPage'));
const MissionsPage = lazy(() => import('./components/missions/MissionsPage'));
const ImpactDashboard = lazy(() => import('./components/impact/ImpactDashboard'));
const OpenWorkPage = lazy(() => import('./openwork/OpenWorkPage'));
const ListingReviewPage = lazy(() => import('./openwork/ListingReviewPage'));
const ProgramPage = lazy(() => import('./program/ProgramPage'));
const HourCheckPage = lazy(() => import('./program/HourCheckPage'));
const HoursPage = lazy(() => import('./hours/HoursPage'));
const CalendarPage = lazy(() => import('./components/calendar/CalendarPage'));
const FlagshipPage = lazy(() => import('./components/flagship/FlagshipPage'));
import FlagshipBanner from './components/flagship/FlagshipBanner';
import HomeScreen from './join/HomeScreen';
import { noteJoined } from './join/joined';
import { useNewcomer, useNewcomerWatch } from './join/newcomer';
const SpotsPage = lazy(() => import('./spots/SpotsPage'));
const DeedsPage = lazy(() => import('./deeds/DeedsPage'));
const StartHerePage = lazy(() => import('./launch/StartHerePage'));
const ChallengesPage = lazy(() => import('./launch/ChallengesPage'));
const QuestionPage = lazy(() => import('./launch/QuestionPage'));
const CausesScreen = lazy(() => import('./causes/CausesScreen'));
const SponsorsPage = lazy(() => import('./components/sponsors/SponsorsPage'));
const IdeaFundPage = lazy(() => import('./fund/IdeaFundPage'));
const MoneyPage = lazy(() => import('./money/MoneyPage'));
const LibraryScreen = lazy(() => import('./library/LibraryScreen'));
const CommunityRules = lazy(() => import('./safety/CommunityRules'));
const SafetyCenter = lazy(() => import('./safety/SafetyCenter'));
const HelpersPage = lazy(() => import('./team/HelpersPage'));
const ApplyPage = lazy(() => import('./forms/ApplyPage'));
const HelpersScreen = lazy(() => import('./commons/HelpersScreen'));
const ForumScreen = lazy(() => import('./commons/ForumScreen'));
const WikiScreen = lazy(() => import('./commons/WikiScreen'));
const VoteBoardScreen = lazy(() => import('./commons/VoteBoardScreen'));
const MiniIdeasScreen = lazy(() => import('./civic/MiniIdeasScreen'));
const PollsScreen = lazy(() => import('./civic/PollsScreen'));
const BillsScreen = lazy(() => import('./civic/BillsScreen'));
const WhoStandsScreen = lazy(() => import('./civic/WhoStandsScreen'));
const TopIdeasScreen = lazy(() => import('./commons/TopIdeasScreen'));
const AgentsScreen = lazy(() => import('./agents/AgentsScreen'));
const AgentSideScreen = lazy(() => import('./agentside/AgentSideScreen'));
const UnsubscribePage = lazy(() => import('./notify/UnsubscribePage'));
const SwipeScreen = lazy(() => import('./swipe/SwipeScreen'));
import { UNSUB_KEY } from './notify/unsubscribeKey';
import { notificationTarget } from './notify/notificationLink';
import { extractIdeaIdFromLocation, extractProfileIdFromLocation, extractClubIdFromLocation, extractFlagshipSlugFromLocation, extractPollPath, extractBillPath, extractQuestionIdFromLocation, extractChallengeSlugFromLocation, extractMissionIdFromLocation, extractCoreSlug, isSharePath } from './utils/deepLinks';
import { PAGES, AGENT_SIDE_PAGES } from './pages';
import { markAddressRead, readAgentAddress, rememberThread } from './agentside/agentAddress';

// Item links (/?event=<id>, /?role=<id>, /?mission=<id>, /?pledge=<id>, /?sponsor_ask=<id>): the page that shows the item, where the
// id is left for it, and the window event that tells an already-open page.
const ITEM_LINKS = {
    event: { page: 'volunteer', key: 'woi_open_event_id', event: 'woi-open-event' },
    role: { page: 'opportunities', key: 'woi_open_role_id', event: 'woi-open-role' },
    legal: { page: 'legal', key: 'woi_open_legal_doc', event: 'woi-open-legal' },
    board: { page: 'leaderboard', key: 'woi_open_board', event: 'woi-open-board' },
    mission: { page: 'missions', key: 'woi_open_mission_id', event: 'woi-open-mission' },
    spot: { page: 'spots', key: 'woi_open_spot_id', event: 'woi-open-spot' },
    deed: { page: 'deeds', key: 'woi_open_deed_id', event: 'woi-open-deed' },
    // /?start=church: a ready-made page for a group that already exists (src/redesign/club/ReadyMade.jsx).
    start: { page: 'groups', key: 'woi_open_start', event: 'woi-open-start' },
    pledge: { page: 'sponsors', key: 'woi_open_pledge_id', event: 'woi-open-pledge' },
    sponsor_ask: { page: 'sponsors', key: 'woi_open_sponsor_ask_id', event: 'woi-open-sponsor-ask' },
    helpers: { page: 'helpers', key: 'woi_open_helpers', event: 'woi-open-helpers' },
    form: { page: 'apply', key: 'woi_open_form', event: 'woi-open-form' },
    founder: { page: 'admin', key: 'woi_open_founder_tab', event: 'woi-open-founder-tab' },
    cal: { page: 'calendar', key: 'woi_open_cal_id', event: 'woi-open-cal' },
    flagship: { page: 'flagship', key: 'woi_open_flagship', event: 'woi-open-flagship' },
    question: { page: 'question', key: 'woi_open_question', event: 'woi-open-question' },
    challenge: { page: 'challenges', key: 'woi_open_challenge', event: 'woi-open-challenge' },
};
// /?page=forum|wiki|votes|top|ai-helpers|agents|mini|polls|bills|causes opens a Commons page;
// the page reads its own item from the URL (?thread=, ?wiki=, ?policy=, ?tab=,
// ?mini=, ?poll=, ?bill=, ?campaign=, ?core=, ?build=, ?run=). Share links /p/<poll> and /b/<bill> land here too.
// The Agent side's pages work the same way (/?page=agent-idea&about=<idea id>;
// ?idea= is taken: it opens the idea itself on the people side).
const COMMONS_PAGES = ['forum', 'wiki', 'votes', 'top', 'ai-helpers', 'agents', 'mini', 'polls', 'bills', 'causes', ...AGENT_SIDE_PAGES];

// Links from emails, alerts, the installed app's shortcuts and the trip back
// from signing in (src/auth/joinPrompt.js): /?unsubscribe=<token>,
// /?settings=notifications, /?messages=<id or 1>, /?create=idea and
// /?page=<any page in src/pages.js but these>. Commons pages are handled above.
const NOT_LINKABLE = ['home', 'admin', 'unsubscribe', 'dashboard', 'rules', 'safety', 'legal'];
const LINKABLE_PAGES = PAGES.map((p) => p.id).filter((id) => !NOT_LINKABLE.includes(id) && !COMMONS_PAGES.includes(id));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


// Inner component to access context
function AppContent() {
    const {
        isFormOpen, setIsFormOpen, draftTitle, setDraftTitle, draftData,
        currentPage, selectedIdea, setSelectedIdea, ideas, loading, refreshIdeas, setCurrentPage,
        selectedProfileUserId, setSelectedProfileUserId, user, canModerate
    } = useAppContext();
    const [isDarkMode, setIsDarkMode] = React.useState(false);
    const [pendingIdeaId, setPendingIdeaId] = React.useState(null);
    const [pendingProfileId, setPendingProfileId] = React.useState(null);
    const [pendingItemOpen, setPendingItemOpen] = React.useState(null);
    const [commonsLink, setCommonsLink] = React.useState(0);
    // Search (and anything else in the app) opens a forum thread or wiki page by
    // putting it in the address and firing this, so the page reads it fresh.
    React.useEffect(() => {
        const bump = () => setCommonsLink((n) => n + 1);
        window.addEventListener('woi-commons-link', bump);
        return () => window.removeEventListener('woi-commons-link', bump);
    }, []);
    const [pendingPage, setPendingPage] = React.useState(null);
    const [pendingShell, setPendingShell] = React.useState(null);
    const formReopenBlockedUntilRef = React.useRef(0);
    const t = useT();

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
            // /rules, /safety, /helpers and /apply (links in emails, notifications and posts).
            const pagePath = window.location.pathname.replace(/\/+$/, '');
            if (pagePath === '/rules' || pagePath === '/safety' || pagePath === '/helpers' || pagePath === '/apply') {
                setCurrentPage(pagePath.slice(1));
                window.history.replaceState({}, '', `/${window.location.search}${window.location.hash}`);
            }
            // /go/<slug>: a core campaign's share link.
            {
                const coreSlug = extractCoreSlug();
                if (coreSlug) {
                    const linkUrl = new URL(window.location.href);
                    linkUrl.searchParams.set('page', 'causes');
                    linkUrl.searchParams.set('core', coreSlug);
                    window.history.replaceState({}, '', `/${linkUrl.search}${linkUrl.hash}`);
                }
            }
            // /p/<poll> and /b/<bill> share links open that poll or bill.
            {
                const pollId = extractPollPath();
                const billId = extractBillPath();
                if (pollId || billId) {
                    const linkUrl = new URL(window.location.href);
                    linkUrl.searchParams.set('page', pollId ? 'polls' : 'bills');
                    linkUrl.searchParams.set(pollId ? 'poll' : 'bill', pollId || billId);
                    window.history.replaceState({}, '', `/${linkUrl.search}${linkUrl.hash}`);
                }
            }
            const linkedPage = new URLSearchParams(window.location.search).get('page');
            if (COMMONS_PAGES.includes(linkedPage)) {
                if (linkedPage === 'agent-idea') rememberThread(new URLSearchParams(window.location.search).get('about'));
                setCurrentPage(linkedPage);
                setCommonsLink((n) => n + 1);
            }
            // /agents, /agents/feed, /agents/idea/<id>...: the Agent side's own addresses.
            // They stay in the address bar; AppShell.jsx clears them when the visitor leaves.
            const agentLink = COMMONS_PAGES.includes(linkedPage) ? null : readAgentAddress();
            if (agentLink) {
                if (agentLink.idea) rememberThread(agentLink.idea);
                setCurrentPage(agentLink.page);
                setCommonsLink((n) => n + 1);
            }
            markAddressRead();
            // /m/<slug>: a flagship mission's share link opens that day's page.
            if (/^\/m\//i.test(window.location.pathname)) {
                const flagshipSlug = extractFlagshipSlugFromLocation();
                if (flagshipSlug) {
                    try { localStorage.setItem(ITEM_LINKS.flagship.key, flagshipSlug); } catch { /* private mode */ }
                    setPendingItemOpen('flagship');
                }
            }
            // /q/<id>: a daily question's share link. /ch/<slug>: a challenge's.
            if (/^\/q\//i.test(window.location.pathname)) {
                const questionId = extractQuestionIdFromLocation();
                if (questionId) {
                    try { localStorage.setItem(ITEM_LINKS.question.key, questionId); } catch { /* private mode */ }
                    setPendingItemOpen('question');
                }
            }
            // /mi/<id>: a mission's share link opens it on the Missions page.
            if (/^\/mi\//i.test(window.location.pathname)) {
                const missionId = extractMissionIdFromLocation();
                if (missionId) {
                    try { localStorage.setItem(ITEM_LINKS.mission.key, missionId); } catch { /* private mode */ }
                    setPendingItemOpen('mission');
                }
            }
            if (/^\/ch\//i.test(window.location.pathname)) {
                const challengeSlug = extractChallengeSlugFromLocation();
                if (challengeSlug) {
                    try { localStorage.setItem(ITEM_LINKS.challenge.key, challengeSlug); } catch { /* private mode */ }
                    setPendingItemOpen('challenge');
                }
            }
            const deepLinkedClubId = extractClubIdFromLocation();
            if (deepLinkedClubId) {
                // GroupsPage opens this club once its list has loaded.
                try { localStorage.setItem('woi_open_club_id', String(deepLinkedClubId)); } catch { /* private mode */ }
                setCurrentPage('groups');
            }
            // Staff alerts in emails and phone alerts link to /admin (or /?page=admin):
            // turn those into /?founder=<tool> so the staff console opens on the right tool.
            {
                const adminPath = window.location.pathname.replace(/\/+$/, '');
                if (adminPath === '/admin' || new URLSearchParams(window.location.search).get('page') === 'admin') {
                    const target = notificationTarget({ link: `${adminPath || '/'}${window.location.search}` });
                    if (target?.inApp) window.history.replaceState({}, '', `${target.href}${window.location.hash}`);
                }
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
            {
                const linkUrl = new URL(window.location.href);
                const sp = linkUrl.searchParams;
                let changed = false;
                const unsub = sp.get('unsubscribe');
                if (unsub !== null) {
                    try { sessionStorage.setItem(UNSUB_KEY, unsub); } catch { /* private mode */ }
                    setPendingPage('unsubscribe');
                    sp.delete('unsubscribe'); changed = true;
                }
                if (sp.get('settings') === 'notifications') { setPendingShell('notify-settings'); sp.delete('settings'); changed = true; }
                const dm = sp.get('messages');
                if (dm !== null) { setPendingShell(UUID_RE.test(dm) ? `messages:${dm}` : 'messages'); sp.delete('messages'); changed = true; }
                if (sp.get('create') === 'idea') { setPendingShell('create-idea'); sp.delete('create'); changed = true; }
                // Feedback: /?feedback (the form), =bug|idea|question|praise, =mine (your reports), =known (known issues).
                const fb = sp.get('feedback');
                if (fb !== null) { setPendingShell(fb ? `feedback:${fb.replace(/[^a-z]/g, '').slice(0, 12)}` : 'feedback'); sp.delete('feedback'); changed = true; }
                const pg = sp.get('page');
                // Hours That Count keeps its address: a tablet by a door must survive a reload.
                if (pg !== null) { if (LINKABLE_PAGES.includes(pg)) setPendingPage(pg); if (pg !== 'hours') { sp.delete('page'); changed = true; } }
                if (sp.get('source') === 'app') { sp.delete('source'); changed = true; }
                if (changed) window.history.replaceState({}, '', `${linkUrl.pathname}${linkUrl.search}${linkUrl.hash}`);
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

    // Clubs are public: a club link (/?club=<id>) opened while signed out shows
    // the club once start-up (which resets the page when signed out) is done.
    React.useEffect(() => {
        if (loading || user || !extractClubIdFromLocation()) return;
        setCurrentPage('groups');
    }, [loading, user, setCurrentPage]);

    // Pages and sheets from email, alert and app-shortcut links, once start-up is done.
    React.useEffect(() => {
        if (loading || (!pendingPage && !pendingShell)) return;
        if (pendingPage) {
            setSelectedIdea(null);
            setSelectedProfileUserId(null);
            setCurrentPage(pendingPage);
            setPendingPage(null);
        }
        if (pendingShell) {
            const what = pendingShell;
            setPendingShell(null);
            setTimeout(() => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: what })), 0);
        }
    }, [pendingPage, pendingShell, loading, setCurrentPage, setSelectedIdea, setSelectedProfileUserId]);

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
    // Someone new sees real ideas only, in their topics first, and a short menu, until they join something.
    useNewcomerWatch(user, canModerate);
    const newHere = useNewcomer() && v2;

    return (
        <Suspense fallback={<PageLoading />}>
        <Shell variant={variant}>
            {/* The form is a modal, so it opens from any page (the + menu, clubs, forks). */}
            {isFormOpen && (
                <Suspense fallback={null}>
                <SubmissionForm
                    initialTitle={draftTitle}
                    initialData={draftData}
                    onClose={(submittedIdea) => {
                        // Prevent immediate reopen from ghost clicks after modal unmount.
                        formReopenBlockedUntilRef.current = Date.now() + 700;
                        setIsFormOpen(false);
                        // If an idea was passed, navigate to it (ideas open from the home feed)
                        if (submittedIdea && submittedIdea.id) {
                            noteJoined();
                            if (currentPage !== 'home') setCurrentPage('home');
                            setSelectedIdea(submittedIdea);
                        }
                    }}
                />
                </Suspense>
            )}
            {currentPage === 'home' && (
                <>
                    {/* One Home for everyone in the new layout: src/join/HomeScreen.jsx. */}
                    {v2 ? <HomeScreen onPost={isFormOpen ? null : handleQuickStart} newHere={newHere} /> : (
                        <>
                            {/* Hide Hero/QuickSubmit when viewing an idea to prevent ghost clicks and glitches */}
                            {!selectedIdea && (
                                <div className="hero-section home-hero">
                                    <HomeBrand />
                                    {!isFormOpen && <QuickSubmit onExpand={handleQuickStart} />}
                                </div>
                            )}
                            {!selectedIdea && <ActivityFeed />}
                            <FlagshipBanner />
                            <Feed />
                            <PeopleFeed />
                            <GuidesFeed />
                        </>
                    )}
                </>
            )}
            <Suspense fallback={<PageLoading />}>
            {currentPage === 'people' && (v2 ? <PeopleScreen /> : <PeoplePage />)}
            {currentPage === 'groups' && (v2 ? <ClubsScreen /> : <GroupsPage />)}
            {currentPage === 'leaderboard' && (v2 ? <LeaderboardScreen /> : <Leaderboard />)}
            {currentPage === 'admin' && <StaffGate v2={v2} />}
            {currentPage === 'dashboard' && (v2 ? <YouScreen /> : <Dashboard />)}
            {v2 && currentPage === 'you' && <YouScreen />}
            {v2 && currentPage === 'store' && <Gate page feature="coin_store"><StoreScreen /></Gate>}
            {v2 && currentPage === 'needs' && <NeedsScreen />}
            {currentPage === 'guides' && <div className="feed-container"><GuidesFeed /></div>}
            {(currentPage === 'volunteer' || currentPage === 'quests') && <Gate page feature="volunteer_days"><VolunteerPage /></Gate>}
            {currentPage === 'opportunities' && <Gate page feature="roles_marketplace"><OpportunitiesPage /></Gate>}
            {currentPage === 'legal' && <LegalPage />}
            {(currentPage === 'missions' || currentPage === 'map') && <Gate page feature="missions_globe"><MissionsPage /></Gate>}
            {v2 && currentPage === 'spots' && <Gate page feature="spots"><SpotsPage /></Gate>}
            {v2 && currentPage === 'deeds' && <Gate page feature="good_deeds"><DeedsPage /></Gate>}
            {currentPage === 'sponsors' && <Gate page feature="sponsors_grants"><SponsorsPage /></Gate>}
            {currentPage === 'impact' && <Gate page feature="impact_dashboard"><ImpactDashboard /></Gate>}
            {currentPage === 'work' && <Gate page feature="open_work"><OpenWorkPage /></Gate>}
            {currentPage === 'listing-review' && <Gate page feature="open_work"><ListingReviewPage /></Gate>}
            {currentPage === 'program' && <Gate page feature="volunteer_program"><ProgramPage /></Gate>}
            {currentPage === 'hours-check' && <HourCheckPage />}
            {currentPage === 'hours' && <HoursPage />}
            {currentPage === 'calendar' && <Gate page feature="events_calendar"><CalendarPage /></Gate>}
            {currentPage === 'flagship' && <Gate page feature="flagship_missions"><FlagshipPage /></Gate>}
            {currentPage === 'start' && <Gate page feature="get_going"><StartHerePage /></Gate>}
            {currentPage === 'challenges' && <Gate page feature="challenges"><ChallengesPage /></Gate>}
            {currentPage === 'question' && <Gate page feature="daily_question"><QuestionPage /></Gate>}
            {currentPage === 'causes' && <Gate page feature="cause_campaigns"><CausesScreen key={commonsLink} /></Gate>}
            {currentPage === 'fieldguide' && (v2 ? <FieldGuideScreen /> : <FieldGuide />)}
            {currentPage === 'rules' && <CommunityRules />}
            {currentPage === 'safety' && <SafetyCenter />}
            {currentPage === 'helpers' && <HelpersPage />}
            {currentPage === 'apply' && <Gate page feature="signup_forms"><ApplyPage /></Gate>}
            {currentPage === 'fund' && <Gate page feature="idea_fund"><IdeaFundPage /></Gate>}
            {v2 && currentPage === 'ai-helpers' && <Gate page feature="idea_helpers"><HelpersScreen key={commonsLink} /></Gate>}
            {v2 && currentPage === 'forum' && <Gate page feature="forum"><ForumScreen key={commonsLink} /></Gate>}
            {v2 && currentPage === 'wiki' && <Gate page feature="wiki"><WikiScreen key={commonsLink} /></Gate>}
            {v2 && currentPage === 'votes' && <Gate page feature="vote_board"><VoteBoardScreen key={commonsLink} /></Gate>}
            {v2 && currentPage === 'top' && <Gate page feature="top_ideas"><TopIdeasScreen key={commonsLink} /></Gate>}
            {currentPage === 'money' && <Gate page feature="money_page"><MoneyPage /></Gate>}
            {v2 && currentPage === 'agents' && <Gate page feature="agents"><AgentsScreen key={commonsLink} /></Gate>}
            {v2 && AGENT_SIDE_PAGES.includes(currentPage) && <Gate page feature="agent_side"><AgentSideScreen key={commonsLink} view={currentPage} /></Gate>}
            {v2 && currentPage === 'mini' && <Gate page feature="mini_ideas"><MiniIdeasScreen key={commonsLink} /></Gate>}
            {v2 && currentPage === 'polls' && <Gate page feature="polls"><PollsScreen key={commonsLink} /></Gate>}
            {v2 && currentPage === 'bills' && <Gate page feature="bills"><BillsScreen key={commonsLink} /></Gate>}
            {v2 && currentPage === 'who-stands' && <Gate page feature="who_stands"><WhoStandsScreen /></Gate>}
            {currentPage === 'library' && <LibraryScreen />}
            {v2 && currentPage === 'swipe' && <Gate page feature="swipe_feed"><SwipeScreen /></Gate>}
            {currentPage === 'unsubscribe' && <UnsubscribePage onHome={() => setCurrentPage('home')} />}
            </Suspense>
            {!v2 && variantChosen() && <VariantSwitch variant={variant} />}
            <FinishSignup />
            <PasswordRecovery />
        </Shell>
        </Suspense>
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
            // A calm page instead of a red error dump. The details stay one tap
            // away for whoever is helping, and Sentry already has them.
            return (
                <div role="alert" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px', background: '#f7f5f0', color: '#1d1b16', fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif' }}>
                    <div style={{ maxWidth: 440, textAlign: 'center' }}>
                        <img src={logo} alt="" width="56" height="56" style={{ borderRadius: 14 }} />
                        <h1 style={{ fontSize: 24, margin: '16px 0 8px' }}>Something went wrong on this page</h1>
                        <p style={{ margin: '0 0 20px', lineHeight: 1.5, color: '#4a463d' }}>
                            Sorry about that. We've been told about it. Reloading usually fixes it.
                        </p>
                        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                            <button type="button" onClick={() => window.location.reload()}
                                style={{ padding: '10px 18px', borderRadius: 999, border: 0, background: '#1d1b16', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                                Reload
                            </button>
                            <button type="button" onClick={() => { window.location.href = '/'; }}
                                style={{ padding: '10px 18px', borderRadius: 999, border: '1px solid #c9c3b5', background: 'transparent', color: '#1d1b16', fontWeight: 600, cursor: 'pointer' }}>
                                Go to the home page
                            </button>
                        </div>
                        {this.state.error && (
                            <details style={{ marginTop: 24, textAlign: 'left', fontSize: 12, color: '#6b665a' }}>
                                <summary style={{ cursor: 'pointer' }}>Details for the team</summary>
                                <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{String(this.state.error)}</pre>
                            </details>
                        )}
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

function App() {
    return (
        <ErrorBoundary>
            <I18nProvider>
                <AppProvider>
                    <PlansProvider>
                        <AppContent />
                    </PlansProvider>
                </AppProvider>
            </I18nProvider>
        </ErrorBoundary>
    );
}

export default App;
