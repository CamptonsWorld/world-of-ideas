// Who sees the short menu and the quiet Home: only the top part and a few real
// ideas (rules in picks.js isNewcomer). One answer for the whole page: App runs
// useNewcomerWatch once, everything else reads useNewcomer().
//
// Nothing is locked: links to a hidden page still open it, and "Show everything
// now" in More switches to the full menu for good on this device.
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from '../supabaseClient';
import { getGoingStatus } from '../launch/api';
import { isNewcomer } from './picks';

const FULL_KEY = 'woi_full_menu';
const joinedKey = (uid) => `woi_joined:${uid}`;
const read = (key) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const write = (key) => { try { localStorage.setItem(key, '1'); } catch { /* private mode */ } };

// The saved sign-in, read straight from this browser, so an existing member
// never sees the newcomer page flash by while the app starts.
function savedSignUpDate() {
    try {
        const key = Object.keys(localStorage).find((k) => /^sb-.+-auth-token$/.test(k));
        return key ? JSON.parse(localStorage.getItem(key))?.user?.created_at || null : null;
    } catch { return null; }
}

const born = savedSignUpDate();
let newcomer = isNewcomer({ signedIn: Boolean(born), createdAt: born, fullMenu: read(FULL_KEY) });
const listeners = new Set();
const set = (value) => { if (value === newcomer) return; newcomer = value; listeners.forEach((fn) => fn()); };
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** true while someone should see the short menu and the quiet Home. */
export const useNewcomer = () => useSyncExternalStore(subscribe, () => newcomer);

/** "Show everything now": the full menu, remembered on this device. */
export function showEverything() { write(FULL_KEY); set(false); }

const countMine = async (table, uid, column = 'user_id') => {
    const { count, error } = await supabase.from(table).select(column, { count: 'exact', head: true }).eq(column, uid);
    if (error) throw error;
    return count || 0;
};
async function hasJoinedAnything(uid) {
    const status = await getGoingStatus();
    if (status && (status.club || status.idea || status.big_day || status.challenge)) return true;
    // Spots and good deeds came later than this check: a database without them counts as none.
    const counts = await Promise.all([...['mission_claims', 'event_signups', 'commitments'].map((table) => countMine(table, uid)), countMine('spots', uid, 'creator_id').catch(() => 0), countMine('deeds', uid, 'creator_id').catch(() => 0)]);
    return counts.some((n) => n > 0);
}

export function useNewcomerWatch(user, staff) {
    const uid = user?.id || null;
    useEffect(() => {
        let live = true;
        const full = () => { write(FULL_KEY); if (uid) write(joinedKey(uid)); set(false); };
        const onJoined = () => { if (uid) full(); };
        window.addEventListener('woi-joined', onJoined);
        (async () => {
            if (!uid) { set(isNewcomer({ signedIn: Boolean(savedSignUpDate()), createdAt: savedSignUpDate(), fullMenu: read(FULL_KEY) })); return; }
            const createdAt = (await supabase.auth.getSession()).data?.session?.user?.created_at || null;
            if (!live) return;
            if (!isNewcomer({ signedIn: true, createdAt, staff, joined: read(joinedKey(uid)), fullMenu: read(FULL_KEY) })) { full(); return; }
            // If we can't tell, show everything rather than hide something they use.
            const joined = await hasJoinedAnything(uid).catch(() => true);
            if (!live) return;
            // They may have joined something while we were asking.
            if (joined || read(FULL_KEY)) full(); else set(true);
        })();
        return () => { live = false; window.removeEventListener('woi-joined', onJoined); };
    }, [uid, staff]);
}
