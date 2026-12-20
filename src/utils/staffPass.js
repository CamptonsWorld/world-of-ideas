// A staff pass for the files under /admin-assets (the staff screens).
//
// middleware.js serves those files only when the request carries a valid
// sign-in token for an admin or moderator. Module scripts can't send an
// Authorization header, so the token goes in a cookie that the browser sends
// to /admin-assets and nowhere else. It is the same token the app already keeps
// in local storage, it expires with the session, and it is cleared on sign-out.
import { supabase } from '../supabaseClient';

export const STAFF_COOKIE = 'woi_staff';
const COOKIE_PATH = '/admin-assets';

const secureFlag = () => (typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '');

export function writeStaffPass(session) {
    if (typeof document === 'undefined') return;
    const token = session?.access_token;
    if (!token) {
        document.cookie = `${STAFF_COOKIE}=; Path=${COOKIE_PATH}; Max-Age=0; SameSite=Strict${secureFlag()}`;
        return;
    }
    const expiresAt = Number(session.expires_at) || 0;
    const seconds = Math.max(60, Math.min(3600, Math.floor(expiresAt - Date.now() / 1000)));
    document.cookie = `${STAFF_COOKIE}=${encodeURIComponent(token)}; Path=${COOKIE_PATH}; Max-Age=${seconds}; SameSite=Strict${secureFlag()}`;
}

let watching = false;

// Resolves true once the pass is set for the current session.
export async function ensureStaffPass() {
    const { data } = await supabase.auth.getSession();
    const session = data?.session || null;
    writeStaffPass(session);
    if (!watching) {
        watching = true;
        supabase.auth.onAuthStateChange((_event, next) => writeStaffPass(next));
    }
    return !!session?.access_token;
}
