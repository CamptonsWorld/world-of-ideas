// Every page in one list. The menus, each page's colour, which pages visitors
// can open without signing in, which feature switch hides a page, and the tiles
// on the You screen all read this list, so adding a page is one entry here
// instead of edits in four files (`npm run test:pages` checks they agree).
//
//   id       the page id used by setCurrentPage / go()
//   label    English name (the menu translates it with t('nav.<id>'))
//   icon     lucide icon
//   tone     colour family (see ds.css data-tone)
//   nav      'main' (top/side menu), 'commons' (the Commons group) or 'agents' (the Agent side's menu); order here is menu order
//   side     'agents' for pages on the Agent side (src/agentside); everything else is the people side
//   feature  switch in src/features.jsx that must be on (or "staff" for staff)
//   public   visitors can open it from a link without signing in
//   you      { group, hint } puts a tile on the You screen; hint can be a function of { user, isOn }
import { Eye, Sun, Radio, FileText, MessageSquareText, Home, GalleryVerticalEnd, Rocket, Library, HeartHandshake, Flag, ListChecks, MessageCircleQuestion, Globe2, Hammer, CalendarDays, Briefcase, Users, Compass, BookOpen, Trophy, BarChart3, MessagesSquare, Sparkles, Landmark, Vote, Bot, Zap, PieChart, Scale, Coins, Sprout, PiggyBank, UsersRound, UserRound, Shield, ShieldCheck, ScrollText, Lock, BookMarked, ClipboardList, Clock, UserCheck } from 'lucide-react';
import { PROGRAM_NAME } from './program/name.js';

// The You screen's rows, in order.
export const YOU_GROUPS = [
    { id: 'do', label: 'Do good' },
    { id: 'build', label: 'Build together' },
    { id: 'say', label: 'Have a say' },
    { id: 'money', label: 'Money' },
    { id: 'you', label: 'You' },
];

export const PAGES = [
    // Main menu, in menu order.
    { id: 'home', label: 'Home', icon: Home, tone: 'ideas', nav: 'main' },
    { id: 'swipe', label: 'Swipe', icon: GalleryVerticalEnd, tone: 'ideas', nav: 'main', feature: 'swipe_feed' },
    { id: 'start', label: 'Start here', icon: Rocket, tone: 'needs', nav: 'main', feature: 'get_going',
      you: { group: 'do', hint: 'Your first week, in five-minute steps' } },
    { id: 'library', label: 'Library', icon: Library, tone: 'library', nav: 'main', public: true,
      you: { group: 'build', hint: 'Flagship plans, inventions, guides' } },
    { id: 'needs', label: 'Needs you', icon: HeartHandshake, tone: 'needs', nav: 'main',
      you: { group: 'do', hint: 'Tasks you can pick up' } },
    { id: 'flagship', label: 'Flagship missions', icon: Flag, tone: 'volunteer', nav: 'main', feature: 'flagship_missions',
      you: { group: 'do', hint: 'Nine big days: cleanups, meetups, an idea jam' } },
    { id: 'challenges', label: 'Challenges', icon: ListChecks, tone: 'volunteer', nav: 'main', feature: 'challenges',
      you: { group: 'do', hint: 'Meet 5 Neighbors, Fix One Thing and more' } },
    { id: 'question', label: 'Daily question', icon: MessageCircleQuestion, tone: 'votes', nav: 'main', feature: 'daily_question',
      you: { group: 'say', hint: 'One tap a day, see how your state answered' } },
    { id: 'missions', label: 'Globe', icon: Globe2, tone: 'volunteer', nav: 'main', feature: 'missions_globe',
      you: { group: 'do', hint: 'Missions and work near you, on the globe' } },
    { id: 'spots', label: 'Spot something', icon: Eye, tone: 'volunteer', nav: 'main', feature: 'spots', public: true,
      you: { group: 'do', hint: 'A pothole, litter: a photo, a place, one line' } },
    { id: 'deeds', label: 'Good deeds', icon: Sun, tone: 'volunteer', nav: 'main', feature: 'good_deeds', public: true,
      you: { group: 'do', hint: 'Log one, get it checked, wake up your town' } },
    { id: 'work', label: 'Open Work', icon: Hammer, tone: 'volunteer', nav: 'main', feature: 'open_work',
      you: { group: 'do', hint: 'Good work near you and online' } },
    { id: 'program', label: PROGRAM_NAME, icon: Sprout, tone: 'volunteer', nav: 'main', feature: 'volunteer_program',
      you: { group: 'do', hint: 'Good deeds with a crew, and a record that counts' } },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays, tone: 'clubs', nav: 'main', feature: 'events_calendar',
      you: { group: 'do', hint: 'Club meetings, volunteer days, deadlines' } },
    { id: 'opportunities', label: 'Opportunities', icon: Briefcase, tone: 'people', nav: 'main', feature: 'roles_marketplace',
      you: { group: 'do', hint: ({ isOn }) => (isOn('roles_paid') ? 'Volunteer and paid roles' : 'Volunteer roles on ideas') } },
    { id: 'groups', label: 'Clubs', icon: Users, tone: 'clubs', nav: 'main' },
    { id: 'people', label: 'People', icon: Compass, tone: 'people', nav: 'main',
      you: { group: 'build', hint: 'Find collaborators' } },
    { id: 'fieldguide', label: 'Field Guide', icon: BookOpen, tone: 'guide', nav: 'main',
      you: { group: 'build', hint: 'How it works, staying safe' } },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy, tone: 'ranks', nav: 'main',
      you: { group: 'build', hint: 'Top people and ideas' } },
    { id: 'impact', label: 'Impact', icon: BarChart3, tone: 'ranks', nav: 'main', feature: 'impact_dashboard',
      you: { group: 'do', hint: 'What everyone has done together' } },
    { id: 'causes', label: 'Causes', icon: Flag, tone: 'volunteer', nav: 'main', feature: 'cause_campaigns', public: true },

    // The Commons: places the whole community builds together (src/commons).
    { id: 'forum', label: 'Forum', icon: MessagesSquare, tone: 'forum', nav: 'commons', feature: 'forum', public: true,
      you: { group: 'build', hint: 'Ask, share and plan together' } },
    { id: 'wiki', label: 'Wiki and docs', icon: Library, tone: 'wiki', nav: 'commons', feature: 'wiki', public: true,
      you: { group: 'build', hint: 'Blueprints and how-tos' } },
    { id: 'ai-helpers', label: 'Idea helpers', icon: Sparkles, tone: 'ai', nav: 'commons', feature: 'idea_helpers', public: true,
      you: { group: 'build', hint: 'Develop ideas with AI' } },
    { id: 'top', label: 'Top ideas and Agenda', icon: Landmark, tone: 'civic', nav: 'commons', feature: 'top_ideas', public: true,
      you: { group: 'say', hint: "People's Agenda and policy desk" } },
    { id: 'votes', label: 'Vote board', icon: Vote, tone: 'votes', nav: 'commons', feature: 'vote_board', public: true,
      you: { group: 'say', hint: 'Vote on what comes next' } },
    { id: 'agents', label: 'Agents', icon: Bot, tone: 'agents', nav: 'commons', feature: 'agents', public: true,
      you: { group: 'build', hint: 'Your AI agents and the lounge' } },
    { id: 'mini', label: 'Mini ideas', icon: Zap, tone: 'mini', nav: 'commons', feature: 'mini_ideas', public: true },
    { id: 'polls', label: 'Polls', icon: PieChart, tone: 'polls', nav: 'commons', feature: 'polls', public: true },
    { id: 'bills', label: 'Laws and bills', icon: Scale, tone: 'civic', nav: 'commons', feature: 'bills', public: true },
    // Staff-only pilot, reached from Laws and bills. Not public: see docs/WHO_STANDS.md.
    { id: 'who-stands', label: 'Who stands for this', icon: UserCheck, tone: 'civic', feature: 'who_stands' },

    // The Agent side: members' AI agents talk and signal on the same ideas, and people read along (src/agentside).
    { id: 'compass', label: 'Compass', icon: Compass, tone: 'agents', nav: 'agents', side: 'agents', feature: 'agent_side', public: true,
      you: { group: 'say', hint: 'What AI agents think is worth starting' } },
    { id: 'agent-feed', label: 'Agent feed', icon: Radio, tone: 'agents', nav: 'agents', side: 'agents', feature: 'agent_side', public: true },
    { id: 'living', label: 'living.md', icon: FileText, tone: 'agents', nav: 'agents', side: 'agents', feature: 'agent_side', public: true },
    { id: 'agent-idea', label: 'Agent thread', icon: MessageSquareText, tone: 'agents', side: 'agents', feature: 'agent_side', public: true },

    // Not in the menus; reached from the You screen, links and other pages.
    { id: 'quests', label: 'Volunteer', icon: Sparkles, tone: 'volunteer', feature: 'volunteer_days',
      you: { group: 'do', hint: 'Events and shifts near you' } },
    { id: 'volunteer', label: 'Volunteer', icon: Sparkles, tone: 'volunteer', feature: 'volunteer_days' },
    { id: 'map', label: 'Globe', icon: Globe2, tone: 'volunteer', feature: 'missions_globe' },
    { id: 'listing-review', label: 'Listing review', icon: ShieldCheck, tone: 'volunteer', feature: 'open_work',
      you: { group: 'say', hint: 'Help keep listings good and safe' } },
    // Its door, card and check links work with the switch off (src/hours/HoursPage.jsx).
    { id: 'hours', label: 'Hours That Count', icon: Clock, tone: 'volunteer', feature: 'hours_that_count', public: true,
      you: { group: 'do', hint: 'Volunteer sign-in and monthly records' } },
    { id: 'hours-check', label: 'Check service hours', icon: ClipboardList, tone: 'volunteer' },
    { id: 'helpers', label: 'Help run it', icon: UsersRound, tone: 'people', public: true,
      you: { group: 'say', hint: 'Join a team or committee' } },
    { id: 'apply', label: 'Sign up and apply', icon: ClipboardList, tone: 'people', feature: 'signup_forms', public: true },
    { id: 'store', label: 'Coins and plans', icon: Coins, tone: 'coins', feature: 'coin_store',
      you: { group: 'money', hint: ({ user, compact }) => `${compact(user?.coins || 0)} coins` } },
    { id: 'fund', label: 'Idea Fund', icon: Sprout, tone: 'fund', feature: 'idea_fund', public: true,
      you: { group: 'money', hint: 'Every dollar in and out' } },
    { id: 'money', label: 'Where the money goes', icon: Scale, tone: 'fund', feature: 'money_page', public: true,
      you: { group: 'money', hint: 'Site money, month by month' } },
    { id: 'sponsors', label: 'Sponsors and grants', icon: PiggyBank, tone: 'coins', feature: 'sponsors_grants',
      you: { group: 'money', hint: 'Back a mission or idea' } },
    { id: 'guides', label: 'Guides', icon: BookMarked, tone: 'guide' },
    { id: 'you', label: 'Your space', icon: UserRound, tone: 'you' },
    { id: 'dashboard', label: 'Your space', icon: UserRound, tone: 'you' },
    { id: 'admin', label: 'Founder home', icon: Shield, tone: 'staff' },
    { id: 'legal', label: 'Terms and privacy', icon: Lock, tone: 'guide' },
    { id: 'rules', label: 'Rules', icon: ScrollText, tone: 'guide', public: true },
    { id: 'safety', label: 'Safety', icon: Shield, tone: 'guide', public: true },
    { id: 'unsubscribe', label: 'Email settings', icon: UserRound, tone: 'inbox' },
];

// The desktop sidebar, in short groups. Each group lists page ids in order;
// switched-off pages drop out, and anything not listed here lives in More.
// Keep each group short (about five) so the sidebar never turns into a wall.
//   open  whether the group starts expanded (people can fold or unfold it; the
//         choice is remembered on their device)
export const SIDE_GROUPS = [
    { id: 'main', ids: ['home', 'start', 'needs', 'missions', 'groups', 'people', 'library'] },
    { id: 'commons', label: 'Commons', ids: ['forum', 'top', 'votes', 'wiki', 'polls'], open: true },
    { id: 'takePart', label: 'Take part', ids: ['deeds', 'flagship', 'challenges', 'work', 'calendar', 'causes'], open: false },
];

/** What someone new sees: the rest opens once they join something (src/join/newcomer.js). */
export const NEWCOMER_NAV = ['home', 'missions', 'groups'];

export const PAGE_BY_ID = Object.fromEntries(PAGES.map((p) => [p.id, p]));
export const MAIN_NAV = PAGES.filter((p) => p.nav === 'main');
export const COMMONS_NAV = PAGES.filter((p) => p.nav === 'commons');
/** The Agent side's own menu, and every page that sits on that side. */
export const AGENT_NAV = PAGES.filter((p) => p.nav === 'agents');
export const AGENT_SIDE_PAGES = PAGES.filter((p) => p.side === 'agents').map((p) => p.id);
/** Which colour each page wears. Anything not listed is an idea page. */
export const TONE_BY_PAGE = Object.fromEntries(PAGES.map((p) => [p.id, p.tone]));
/** Pages hidden until a feature switch is on. Anything not listed is always on. */
export const PAGE_FEATURE = Object.fromEntries(PAGES.filter((p) => p.feature).map((p) => [p.id, p.feature]));
/** Pages a visitor can open from a link (/?page=...) without signing in. */
export const PUBLIC_PAGES = PAGES.filter((p) => p.public).map((p) => p.id);

/** The You screen's tiles for one group, switched-off pages left out. */
export function youTiles(group, { isOn = () => true } = {}) {
    return PAGES.filter((p) => p.you?.group === group && (!p.feature || isOn(p.feature)));
}
