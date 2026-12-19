// The site banner and the emergency-switch notices, set from Admin > Founder
// home > Launch (site_controls in supabase/migrations/20261228000000_founder_home.sql).
// Everyone can read the switches; the database enforces them, this just explains.
import React, { useEffect, useSyncExternalStore } from 'react';
import { useAppContext } from './context/AppContext';
import { supabase } from './supabaseClient';

let snapshot = null;
let loadedAt = 0;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const getSnapshot = () => snapshot;

export const refreshSiteControls = async () => {
    loadedAt = Date.now();
    try {
        const { data, error } = await supabase.from('site_controls').select('*').eq('id', 1).maybeSingle();
        snapshot = error ? null : data;
    } catch { snapshot = null; }
    emit();
    return snapshot;
};

// Sign-up forms ask first, so a paused sign-up gets a plain message instead of
// the auth server's generic error.
export const signupsPaused = async () => Boolean((await refreshSiteControls())?.signups_paused);

const useSiteControls = () => {
    const c = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    useEffect(() => {
        if (Date.now() - loadedAt > 60_000) void refreshSiteControls();
        const t = setInterval(() => { void refreshSiteControls(); }, 5 * 60_000);
        return () => clearInterval(t);
    }, []);
    return c;
};

const inWindow = (c) => {
    const now = Date.now();
    if (c.banner_starts_at && new Date(c.banner_starts_at).getTime() > now) return false;
    if (c.banner_ends_at && new Date(c.banner_ends_at).getTime() < now) return false;
    return true;
};

const SiteNotice = () => {
    const c = useSiteControls();
    const { user, canModerate } = useAppContext();
    if (!c) return null;
    const lines = [];
    if (c.banner_text && inWindow(c)) lines.push({ tone: c.banner_tone || 'info', text: c.banner_text });
    if (c.read_only) {
        lines.push({ tone: 'warning', text: canModerate ? 'Read-only is on for members. Staff can still post.' : 'World of Ideas is read-only for a short while. You can still read everything.' });
    } else if (c.posting_paused) {
        lines.push({ tone: 'warning', text: canModerate ? 'New posts are paused for members. Staff can still post.' : 'New posts are paused for a short while. You can still read, vote and join.' });
    }
    if (c.signups_paused && (!user || canModerate)) {
        lines.push({ tone: 'info', text: canModerate ? 'Sign-ups are paused.' : 'New sign-ups are paused for a short while. Please check back soon.' });
    }
    if (!lines.length) return null;
    return (
        <div className="ds-site-notices" role="status" aria-live="polite">
            {lines.map((l, i) => <div key={i} className={`ds-site-notice is-${l.tone}`}>{l.text}</div>)}
        </div>
    );
};

export default SiteNotice;
