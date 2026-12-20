// Helps moderators spot a banned person coming back with a new account.
// The browser keeps a random mark (nothing about the device itself) and the
// app sends it once a session. The database stores only a salted hash of it,
// plus the network address and sign-in email, also hashed
// (supabase/migrations/20261231950000_ban_evasion.sql).
import { supabase } from '../supabaseClient';

const MARK_KEY = 'woi_device_mark';
const NOTED_KEY = 'woi_noted_at';
const EVERY_MS = 6 * 60 * 60 * 1000;

const randomMark = () => {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export function deviceMark() {
    try {
        let mark = localStorage.getItem(MARK_KEY);
        if (!/^[A-Za-z0-9_-]{16,80}$/.test(mark || '')) {
            mark = randomMark();
            localStorage.setItem(MARK_KEY, mark);
        }
        return mark;
    } catch {
        return null; // private mode or storage blocked: the server notes the rest
    }
}

// Fire and forget; never blocks sign-in.
export async function noteSignIn(userId) {
    if (!userId) return;
    try {
        const key = `${NOTED_KEY}:${userId}`;
        const last = Number(localStorage.getItem(key) || 0);
        if (Date.now() - last < EVERY_MS) return;
        localStorage.setItem(key, String(Date.now()));
    } catch { /* still try once */ }
    try {
        await supabase.rpc('note_sign_in', { p_device: deviceMark() });
    } catch { /* the database may not have this yet */ }
}
