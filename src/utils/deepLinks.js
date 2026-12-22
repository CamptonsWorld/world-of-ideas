// Share links use short paths: /i/<idea>, /u/<profile>, /c/<club>, /m/<flagship mission>,
// /p/<poll>, /b/<bill>, /q/<daily question>, /ch/<challenge> and /go/<core campaign>.
// The server answers those paths with index.html plus the og:/twitter: tags
// for that item, so the link unfurls as a rich card on X, LinkedIn, iMessage,
// Discord and so on. The app then opens the item itself (see App.jsx).
// Older links (/?idea=, /idea/<id>, #idea=) keep working.

export const SHARE_PATHS = { idea: 'i', profile: 'u', club: 'c', flagship: 'm', mission: 'mi', poll: 'p', bill: 'b', question: 'q', challenge: 'ch', core: 'go' };

const getOrigin = () => (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
    ? window.location.origin
    : '');

export const buildShareLink = (kind, id) => {
    const origin = getOrigin();
    const prefix = SHARE_PATHS[kind];
    if (!id || !prefix) return origin || '';
    return `${origin}/${prefix}/${encodeURIComponent(String(id))}`;
};

export const buildIdeaLink = (ideaId) => buildShareLink('idea', ideaId);
export const buildProfileLink = (userId) => buildShareLink('profile', userId);
export const buildClubLink = (clubId) => buildShareLink('club', clubId);

// Where the server serves the 1200x630 card image for a link.
export const buildShareImageUrl = (kind, id) => {
    const origin = getOrigin();
    const prefix = SHARE_PATHS[kind];
    if (!id || !prefix) return '';
    return `${origin}/og/${prefix}/${encodeURIComponent(String(id))}.png`;
};

const PATH_ALIASES = {
    idea: ['i', 'idea'],
    profile: ['u', 'profile'],
    club: ['c', 'club'],
    poll: ['p'],
    bill: ['b'],
};

const extractIdFromLocation = (kind, href = null) => {
    try {
        const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
        const url = new URL(href || (typeof window !== 'undefined' ? window.location.href : base), base);

        const query = url.searchParams.get(kind);
        if (query) return decodeURIComponent(query);

        const pathname = url.pathname || '';
        for (const alias of PATH_ALIASES[kind]) {
            const match = pathname.match(new RegExp(`^/${alias}/([^/?#]+)`, 'i'));
            if (match?.[1]) return decodeURIComponent(match[1]);
        }

        const hash = String(url.hash || '').replace(/^#/, '');
        if (hash.startsWith(`${kind}=`)) return decodeURIComponent(hash.slice(kind.length + 1));
        if (hash.startsWith(`${kind}/`)) return decodeURIComponent(hash.slice(kind.length + 1));

        return null;
    } catch {
        return null;
    }
};

export const extractIdeaIdFromLocation = (href = null) => extractIdFromLocation('idea', href);
export const extractProfileIdFromLocation = (href = null) => extractIdFromLocation('profile', href);
export const extractClubIdFromLocation = (href = null) => extractIdFromLocation('club', href);
// Only the /p/<id> and /b/<id> paths: the pages read ?poll= and ?bill= themselves.
export const extractPollPath = (pathname = (typeof window !== 'undefined' ? window.location.pathname : '')) => (/^\/p\/([0-9a-f-]{36})\/?$/i.exec(pathname || '') || [])[1] || null;
export const extractBillPath = (pathname = (typeof window !== 'undefined' ? window.location.pathname : '')) => (/^\/b\/([0-9a-f-]{36})\/?$/i.exec(pathname || '') || [])[1] || null;

// True when the current path is a share path (/i/..., /idea/..., ...), which
// App.jsx swaps for "/" once it has read the id, so closing the item and
// reloading does not reopen it.
export const isSharePath = (pathname = (typeof window !== 'undefined' ? window.location.pathname : '')) => (
    /^\/(i|u|c|m|mi|p|b|q|ch|idea|profile|club)\/[^/]+\/?$/i.test(pathname || '')
);

// /m/<slug> (a flagship mission share link) or /?flagship=<slug>.
export const extractFlagshipSlugFromLocation = (href = null) => {
    try {
        const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
        const url = new URL(href || (typeof window !== 'undefined' ? window.location.href : base), base);
        const slug = url.searchParams.get('flagship') || (url.pathname.match(/^\/m\/([^/?#]+)\/?$/i) || [])[1] || '';
        return /^[a-z0-9-]{3,40}$/.test(slug) ? slug : null;
    } catch {
        return null;
    }
};

// /q/<uuid> (a daily question share link) or /?question=<uuid>.
export const extractQuestionIdFromLocation = (href = null) => {
    try {
        const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
        const url = new URL(href || (typeof window !== 'undefined' ? window.location.href : base), base);
        const id = url.searchParams.get('question') || (url.pathname.match(/^\/q\/([^/?#]+)\/?$/i) || [])[1] || '';
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id.toLowerCase() : null;
    } catch {
        return null;
    }
};

// /ch/<slug> (a challenge share link) or /?challenge=<slug>.
export const extractChallengeSlugFromLocation = (href = null) => {
    try {
        const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
        const url = new URL(href || (typeof window !== 'undefined' ? window.location.href : base), base);
        const slug = url.searchParams.get('challenge') || (url.pathname.match(/^\/ch\/([^/?#]+)\/?$/i) || [])[1] || '';
        return /^[a-z0-9-]{3,40}$/.test(slug) ? slug : null;
    } catch {
        return null;
    }
};

// /go/<slug> (a core campaign's share link).
export const extractCoreSlug = (path = window.location.pathname) => (path.match(/^\/go\/([a-z0-9-]{3,40})\/?$/i) || [])[1]?.toLowerCase() || null;

// /mi/<id> (a mission's share link).
export const extractMissionIdFromLocation = (href = null) => {
    try {
        const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
        const url = new URL(href || (typeof window !== 'undefined' ? window.location.href : base), base);
        const id = (url.pathname.match(/^\/mi\/([^/?#]+)\/?$/i) || [])[1] || '';
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
    } catch {
        return null;
    }
};
