// Counts visits for the launch gates (visits, sign-ups, week-2 return, which
// channels bring people). First-party and cookie-free:
//   - one random id per browser tab, kept in sessionStorage, gone when the tab closes
//   - sends only: first page, the referring site's name (not the full address),
//     a share code or utm_source/utm_campaign if the link had one, phone/tablet/
//     desktop, and the browser language
//   - no IP address or browser details are stored (see the site_visits table)
//   - skipped when the browser sends Do Not Track or Global Privacy Control
// Signing in re-sends the same visit so the server can attach the member.
import { supabase } from '../supabaseClient';

const KEY = 'woi_visit_session';
let sentFor = null;

const optedOut = () => {
    if (typeof navigator === 'undefined') return true;
    return navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
};

const sessionId = () => {
    try {
        let id = sessionStorage.getItem(KEY);
        if (!id) {
            const bytes = crypto.getRandomValues(new Uint8Array(16));
            id = `s${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
            sessionStorage.setItem(KEY, id);
        }
        return id;
    } catch {
        return null;
    }
};

const referrerSite = () => {
    try {
        if (!document.referrer) return '';
        const host = new URL(document.referrer).hostname.replace(/^www\./, '');
        return host === window.location.hostname.replace(/^www\./, '') ? '' : host;
    } catch {
        return '';
    }
};

const device = () => {
    const w = window.innerWidth || 1024;
    return w < 640 ? 'phone' : w < 1024 ? 'tablet' : 'desktop';
};

export const visitDetails = (loc = window.location) => {
    const params = new URLSearchParams(loc.search);
    const page = params.get('page') || (loc.pathname.split('/')[1] || 'home');
    return {
        p_page: page.slice(0, 40),
        p_source: (params.get('utm_source') || referrerSite()).slice(0, 60),
        p_ref: params.get('r') || null,
        p_campaign: (params.get('utm_campaign') || '').slice(0, 60),
        p_device: device(),
        p_lang: (navigator.language || '').slice(0, 12),
    };
};

// Safe to call more than once: the server keeps one row per tab per day.
export const logVisit = async (userId = null) => {
    if (typeof window === 'undefined' || optedOut()) return;
    const id = sessionId();
    if (!id) return;
    const marker = `${id}:${userId || ''}:${new Date().toISOString().slice(0, 10)}`;
    if (sentFor === marker) return;
    sentFor = marker;
    try {
        await supabase.rpc('log_visit', { p_session: id, ...visitDetails() });
    } catch {
        // Counting visits must never get in the way of the site.
    }
};

export const startVisitTracking = () => {
    if (typeof window === 'undefined') return;
    void logVisit();
    try {
        supabase.auth.onAuthStateChange((event, session) => {
            if (session?.user?.id && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) void logVisit(session.user.id);
        });
    } catch {
        // No auth client (mock mode): visits without a member are still counted.
    }
};
