// Spread: points for bringing people to ideas. Talks to the functions in
// supabase/migrations/20261225000000_spread_score.sql.
//
// Share links carry the sharer's code (?r=<code>). When someone opens one, the
// code is kept in this browser until they are signed in, then recorded once.
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { extractClubIdFromLocation, extractIdeaIdFromLocation, extractProfileIdFromLocation } from '../../utils/deepLinks';

const unwrap = ({ data, error }) => {
    if (error) throw new Error(String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, ''));
    return data;
};

export const SPREAD_RULES = [
    { points: 3, text: 'A member who opened your share link votes for, comments on or joins that idea or club within a week.' },
    { points: 25, text: 'Someone who signed up through your link finishes their first task, confirmed by someone else.' },
    { points: 1, text: 'A member upvotes your comment (up to 10 a comment).' },
];
export const SPREAD_KIND_LABELS = {
    share_engaged: 'Someone you shared with joined in',
    member_brought: 'A new member you brought did their first task',
    comment_upvoted: 'Your comment was upvoted',
};

export const getSpreadBoard = async ({ period = 'week', limit = 50 } = {}) =>
    unwrap(await supabase.rpc('get_spread_board', { p_period: period, p_limit: limit })) || [];
export const getMySpread = async (period = 'week') => unwrap(await supabase.rpc('get_my_spread', { p_period: period }));

// --- The signed-in person's code, added to every link they share ------------------
const CODE_KEY = 'woi_share_code_v1';
const readCode = (userId) => {
    try {
        const saved = JSON.parse(localStorage.getItem(CODE_KEY) || 'null');
        return saved?.user === userId ? saved.code : null;
    } catch { return null; }
};
export const useShareCode = (userId) => {
    const [code, setCode] = useState(() => (userId ? readCode(userId) : null));
    useEffect(() => {
        let active = true;
        if (!userId) { setCode(null); return undefined; }
        const cached = readCode(userId);
        if (cached) { setCode(cached); return undefined; }
        supabase.rpc('get_my_share_code').then(({ data }) => {
            if (!active || !data) return;
            try { localStorage.setItem(CODE_KEY, JSON.stringify({ user: userId, code: data })); } catch { /* private mode */ }
            setCode(data);
        });
        return () => { active = false; };
    }, [userId]);
    return code;
};
export const withShareCode = (url, code) => {
    if (!url || !code) return url;
    try {
        const u = new URL(url);
        u.searchParams.set('r', code);
        return u.toString();
    } catch { return url; }
};

// --- Arriving through someone's link -------------------------------------------------------
const REF_KEY = 'woi_share_ref_v1';
const WEEK = 7 * 24 * 60 * 60 * 1000;

// Called by App.jsx while it reads the address: keeps ?r=<code> with the item it
// points at, and takes it out of the address bar.
export const captureShareRef = () => {
    try {
        const url = new URL(window.location.href);
        const code = (url.searchParams.get('r') || '').trim().toLowerCase();
        if (!code) return;
        url.searchParams.delete('r');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        if (!/^[a-z0-9]{6,16}$/.test(code)) return;
        const ideaId = extractIdeaIdFromLocation();
        const clubId = extractClubIdFromLocation();
        const profileId = extractProfileIdFromLocation();
        const target = ideaId ? ['idea', ideaId] : clubId ? ['club', clubId] : profileId ? ['profile', profileId] : null;
        if (!target) return;
        localStorage.setItem(REF_KEY, JSON.stringify({ code, kind: target[0], id: String(target[1]), at: new Date().toISOString() }));
    } catch { /* bad address or private mode */ }
};

// Records a kept link once someone is signed in (straight away, or after they sign up).
export const useRecordShareArrival = (userId) => {
    useEffect(() => {
        if (!userId) return;
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(REF_KEY) || 'null'); } catch { saved = null; }
        if (!saved?.code) return;
        try { localStorage.removeItem(REF_KEY); } catch { /* private mode */ }
        if (Date.now() - new Date(saved.at).getTime() > WEEK) return;
        supabase.rpc('record_share_arrival', { p_code: saved.code, p_kind: saved.kind, p_target: saved.id, p_seen_at: saved.at })
            .then(() => {}, () => {});
    }, [userId]);
};
