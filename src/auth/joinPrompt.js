// "Join to do that": when a visitor taps something that needs an account (vote,
// comment, follow, take a mission, join a club...), they get the Join sheet with
// one line saying why, instead of a browser alert or grey "Log in to..." text.
// After they sign up or log in, even through Google or an email link that
// leaves the site, they land back on the same page with the same item open.
//
//   askToJoin('Join to vote for ideas you like.')
//   askToJoin('Join to take this mission.', { mission: mission.id })
//
// The second argument adds link parameters for the trip back (any key App.jsx
// reads: mission, event, role, club, idea, profile...).

// Link parameters a page reads for itself, kept on the way back.
const KEPT_PARAMS = ['idea', 'profile', 'club', 'thread', 'wiki', 'poll', 'bill', 'mini', 'campaign', 'core', 'build', 'run', 'policy', 'tab'];
// Pages a link cannot reopen (staff, email settings) or that need no page param.
const NO_RETURN_PAGES = ['home', 'admin', 'unsubscribe', 'dashboard'];

let where = { page: 'home' };
let pending = null; // { reason, extra }

/** The shell tells us which page is showing, so the way back can return to it. */
export function noteJoinPage(page) {
    where = { page: page || 'home' };
}

/** Opens the Join sheet with a reason. Returns nothing, like the alert() it replaces. */
export function askToJoin(reason = '', extra = {}) {
    pending = { reason: String(reason || ''), extra: extra && typeof extra === 'object' ? extra : {} };
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'signup' }));
    }
}

/** What the open Join sheet was asked for: { reason, extra } or null. */
export function peekJoinPrompt() {
    return pending;
}

export function clearJoinPrompt() {
    pending = null;
}

/**
 * Where a sign-in that leaves the site (Google, GitHub, Discord, an email link)
 * comes back to: this page with the same idea, profile or thread open.
 * Must stay inside the Supabase redirect allow-list (worldofideas.earth/**).
 */
export function returnUrl(extra = (pending && pending.extra) || {}, { href, page } = {}) {
    const loc = href ? new URL(href) : (typeof window !== 'undefined' ? new URL(window.location.href) : null);
    if (!loc) return '/';
    const out = new URLSearchParams();
    for (const key of KEPT_PARAMS) {
        const value = loc.searchParams.get(key);
        if (value) out.set(key, value);
    }
    const current = page || where.page;
    if (current && !NO_RETURN_PAGES.includes(current)) out.set('page', current);
    for (const [key, value] of Object.entries(extra || {})) {
        if (value === null || value === undefined || value === '') continue;
        if (!/^[a-z_]+$/.test(key)) continue;
        out.set(key, String(value));
    }
    const query = out.toString();
    return `${loc.origin}/${query ? `?${query}` : ''}`;
}
