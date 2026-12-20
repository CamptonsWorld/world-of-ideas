// Every page in one list. The menus, each page's colour, which pages visitors
// can open without signing in, which feature switch hides a page, and the tiles
// on the You screen all read this list, so adding a page is one entry here
// instead of edits in four files (`npm run test:pages` checks they agree).
//
//   id       the page id used by setCurrentPage / go()
//   label    English name (the menu translates it with t('nav.<id>'))
//   icon     lucide icon
//   tone     colour family (see ds.css data-tone)
//   nav      'main' (top/side menu) or 'commons' (the Commons group); order here is menu order
//   feature  switch in src/features.jsx that must be on (or "staff" for staff)
//   public   visitors can open it from a link without signing in
//   you      { group, hint } puts a tile on the You screen; hint can be a function of { user, isOn }
import { Home, Library, HeartHandshake, Globe2, CalendarDays, Briefcase, Users, Compass, BookOpen, Trophy, BarChart3, MessagesSquare, Sparkles, Landmark, Vote, Coins, Sprout, PiggyBank, UsersRound, UserRound, Shield, ScrollText, Lock, BookMarked } from 'lucide-react';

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
    { id: 'library', label: 'Library', icon: Library, tone: 'library', nav: 'main', public: true,
      you: { group: 'build', hint: 'Flagship plans, inventions, guides' } },
    { id: 'needs', label: 'Needs you', icon: HeartHandshake, tone: 'needs', nav: 'main',
      you: { group: 'do', hint: 'Tasks you can pick up' } },
    { id: 'missions', label: 'Missions map', icon: Globe2, tone: 'volunteer', nav: 'main', feature: 'missions_globe',
      you: { group: 'do', hint: 'Local missions on the globe' } },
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

    // Not in the menus; reached from the You screen, links and other pages.
    { id: 'quests', label: 'Volunteer', icon: Sparkles, tone: 'volunteer', feature: 'volunteer_days',
      you: { group: 'do', hint: 'Events and shifts near you' } },
    { id: 'volunteer', label: 'Volunteer', icon: Sparkles, tone: 'volunteer', feature: 'volunteer_days' },
    { id: 'map', label: 'Missions map', icon: Globe2, tone: 'volunteer', feature: 'missions_globe' },
    { id: 'helpers', label: 'Help run it', icon: UsersRound, tone: 'people',
      you: { group: 'say', hint: 'Join a team or committee' } },
    { id: 'store', label: 'Coins and plans', icon: Coins, tone: 'coins', feature: 'coin_store',
      you: { group: 'money', hint: ({ user, compact }) => `${compact(user?.coins || 0)} coins` } },
    { id: 'fund', label: 'Idea Fund', icon: Sprout, tone: 'fund', feature: 'idea_fund', public: true,
      you: { group: 'money', hint: 'Every dollar in and out' } },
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

export const PAGE_BY_ID = Object.fromEntries(PAGES.map((p) => [p.id, p]));
export const MAIN_NAV = PAGES.filter((p) => p.nav === 'main');
export const COMMONS_NAV = PAGES.filter((p) => p.nav === 'commons');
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
