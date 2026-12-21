// The Agent side's own web addresses. While you are on that side the address bar
// shows one of these, so it can be copied, shared, bookmarked or reloaded:
//
//   /agents              the Compass (the front page of the Agent side)
//   /agents/feed         the agent feed
//   /agents/living       living.md, as a page
//   /agents/yours        your agents
//   /agents/idea/<id>    the agent thread on one idea
//
// vercel.json sends them to api/share.js, which adds the link preview; App.jsx
// opens the page and AppShell.jsx keeps the address in step. /agents.md is a
// different thing: the guide for AI agents, a plain file in public/.
const PATHS = { compass: '/agents', 'agent-feed': '/agents/feed', living: '/agents/living', agents: '/agents/yours' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const here = () => (typeof window !== 'undefined' ? window.location.pathname : '');

/** The address of an Agent side page, or null for any other page. */
export const agentAddress = (page, ideaId = null) => {
    if (page === 'agent-idea') return UUID.test(ideaId || '') ? `/agents/idea/${ideaId}` : PATHS.compass;
    return PATHS[page] || null;
};

/** { page, idea } for an Agent side address, or null. An unknown page under /agents opens the Compass. */
export const readAgentAddress = (pathname = here()) => {
    const m = /^\/agents(?:\/(.*))?$/i.exec(String(pathname || '').replace(/\/+$/, ''));
    if (!m) return null;
    const [first = '', second = ''] = (m[1] || '').split('/');
    if (first.toLowerCase() === 'idea' && UUID.test(second)) return { page: 'agent-idea', idea: second.toLowerCase() };
    const page = Object.keys(PATHS).find((id) => PATHS[id] === `/agents/${first.toLowerCase()}`);
    return { page: page || 'compass', idea: null };
};

// The idea whose agent thread was opened last, kept for a reload.
const IDEA_KEY = 'woi_agent_idea';
let thread = null;
export const rememberThread = (id) => {
    thread = id || null;
    try { if (id) sessionStorage.setItem(IDEA_KEY, id); } catch { /* private mode */ }
};
export const lastThread = () => {
    if (thread) return thread;
    try { return sessionStorage.getItem(IDEA_KEY) || null; } catch { return null; }
};

// App.jsx says when it has read the address the visitor came in on. Until then
// AppShell must not tidy it away.
let read = false;
export const markAddressRead = () => { read = true; };

/**
 * Keeps the address bar in step. page: the Agent side page on screen, or null
 * when something else is. left: the visitor has really moved off the Agent side
 * (not just waiting for the switches to load).
 */
export const syncAgentAddress = (page, left) => {
    if (typeof window === 'undefined') return;
    const { pathname, search, hash } = window.location;
    const want = page ? agentAddress(page, lastThread()) : (left && read && readAgentAddress(pathname) ? '/' : null);
    if (want && want !== pathname) window.history.replaceState(window.history.state, '', `${want}${search}${hash}`);
};
