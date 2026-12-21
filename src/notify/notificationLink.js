// Where a notification takes you when it is tapped (bell list, phone alert,
// email). Links are saved by the database as "/?idea=<id>", "/?founder=<tool>",
// "/rules", "/admin" and so on; this turns every one of them into a link the
// app can open in place, so a tap always lands on the right page.

// Staff alerts saved with the bare "/admin" link: the staff console tool that
// handles each kind (the tool ids live in the admin repo's console/sections.js).
export const STAFF_TOOL_BY_TYPE = {
    safety_urgent: 'reports',
    safety: 'reports',
    brigade: 'reports',
    appeal: 'appeals',
    raid_shield: 'raids',
    signup_surge: 'raids',
    briefing: 'today',
    verification_request: 'identity',
    impersonation_report: 'identity',
    marketing: 'marketing',
    ai: 'ai',
    launch: 'launch',
    daily_question: 'questions',
    team_application: 'team',
    form: 'signups',
    causes: 'causes',
    exec: 'board',
    feedback: 'feedback',
};

// Old names a saved link may still use for a console tab.
const TAB_NAMES = { safety: 'reports', staff: 'reports', moderation: 'reports' };
const staffTool = (tab, type) => {
    const t = String(tab || '').trim().toLowerCase();
    if (t) return TAB_NAMES[t] || t;
    return STAFF_TOOL_BY_TYPE[type] || 'today';
};

const OWN_HOSTS = ['worldofideas.earth', 'www.worldofideas.earth', 'world-of-ideas.vercel.app'];
const origin = () => (typeof window !== 'undefined' ? window.location.origin : 'https://worldofideas.earth');

// Returns { href, inApp } or null when there is nowhere to go.
export const notificationTarget = (n) => {
    if (!n) return null;
    const type = n.type || '';
    let link = typeof n.link === 'string' ? n.link.trim() : '';
    // Older rows (and the demo data) carry an idea id instead of a link.
    const ideaId = n.ideaId || n.idea_id;
    if (!link && ideaId) link = `/?idea=${encodeURIComponent(ideaId)}`;
    if (!link && STAFF_TOOL_BY_TYPE[type]) link = '/admin';
    if (!link) return null;

    let url;
    try { url = new URL(link, origin()); } catch { return null; }
    // Our own addresses (share links are saved with the full site address).
    if (url.origin !== origin() && OWN_HOSTS.includes(url.hostname)) url = new URL(`${url.pathname}${url.search}${url.hash}`, origin());
    if (url.origin !== origin()) {
        return url.protocol === 'https:' ? { href: url.href, inApp: false } : null;
    }
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const sp = url.searchParams;
    // "/admin", "/admin?tab=safety" and "/?page=admin" open the staff console
    // on the tool that handles this alert.
    if (path === '/admin' || (path === '/' && sp.get('page') === 'admin')) {
        return { href: `/?founder=${encodeURIComponent(staffTool(sp.get('tab'), type))}`, inApp: true };
    }
    if (path === '/' && sp.has('founder')) {
        const tool = staffTool(sp.get('founder'), type);
        sp.set('founder', tool);
    }
    return { href: `${path}${url.search}${url.hash}`, inApp: true };
};

// Opens a notification's page. Returns true when it went somewhere.
export const openNotification = (n) => {
    const target = notificationTarget(n);
    if (!target) return false;
    if (!target.inApp) {
        window.open(target.href, '_blank', 'noopener,noreferrer');
        return true;
    }
    window.history.pushState({}, '', target.href);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo(0, 0);
    return true;
};
