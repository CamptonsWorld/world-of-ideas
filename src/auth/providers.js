// Sign-in providers and helpers shared by the sign-in sheet and the
// "Finish setting up" step.
//
// Which buttons show is read from Supabase itself (GET /auth/v1/settings lists
// the providers switched on in Authentication > Sign In / Providers), so turning
// a provider on or off in the dashboard is all it takes: no redeploy.
// VITE_AUTH_PROVIDERS (comma list, e.g. "google,github") overrides that.
import { supabase } from '../supabaseClient';
import { returnUrl } from './joinPrompt';

export const PROVIDERS = [
    { id: 'google', label: 'Google' },
    { id: 'apple', label: 'Apple' },
    { id: 'github', label: 'GitHub' },
    { id: 'discord', label: 'Discord' },
    { id: 'x', label: 'X' },
];

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const OVERRIDE = String(import.meta.env.VITE_AUTH_PROVIDERS || '').trim();

let settingsPromise = null;

// { providers: ['google', ...], email: true }
export function loadAuthOptions() {
    if (settingsPromise) return settingsPromise;
    settingsPromise = (async () => {
        if (OVERRIDE) {
            const ids = OVERRIDE.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
            return { providers: PROVIDERS.filter((p) => ids.includes(p.id)).map((p) => p.id), email: true };
        }
        try {
            const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
            if (!res.ok) throw new Error(`settings ${res.status}`);
            const json = await res.json();
            const ext = json?.external || {};
            return {
                providers: PROVIDERS.filter((p) => ext[p.id] === true).map((p) => p.id),
                email: ext.email !== false,
            };
        } catch {
            settingsPromise = null; // try again next time the sheet opens
            return { providers: [], email: true };
        }
    })();
    return settingsPromise;
}

// Where a provider or an email link sends people back to: the page they were
// on, with the same item open (src/auth/joinPrompt.js). Must be in the
// Supabase redirect allow-list (worldofideas.earth/**, localhost:5173/**).
export const authRedirectUrl = () => returnUrl();

// Age band chosen on the sign-up sheet, kept across the trip to the provider
// so "Finish setting up" can fill it in. Expires after an hour.
const PENDING_KEY = 'woi_pending_signup';
export function rememberPendingSignup(ageBand) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify({ ageBand, at: Date.now() })); } catch { /* private mode */ }
}
export function readPendingSignup() {
    try {
        const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
        if (!raw || Date.now() - Number(raw.at || 0) > 60 * 60 * 1000) return null;
        return raw;
    } catch { return null; }
}
export function clearPendingSignup() {
    try { localStorage.removeItem(PENDING_KEY); } catch { /* private mode */ }
}

export async function startProviderSignIn(provider, { returnTo } = {}) {
    const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: returnTo || authRedirectUrl() },
    });
    return error ? { success: false, reason: error.message } : { success: true };
}

// Magic link. For sign-up, the name and age band travel in the user metadata
// so the database sets them exactly like the password form does.
export async function sendEmailLink({ email, createUser, displayName, ageBand, captchaToken, returnTo }) {
    const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
            shouldCreateUser: !!createUser,
            emailRedirectTo: returnTo || authRedirectUrl(),
            ...(captchaToken ? { captchaToken } : {}),
            ...(createUser ? {
                data: {
                    display_name: displayName,
                    ...(ageBand === '13-17' || ageBand === '18+' ? { age_band: ageBand } : {}),
                },
            } : {}),
        },
    });
    if (!error) return { success: true };
    const msg = String(error.message || '');
    if (!createUser && /signups? not allowed|user not found/i.test(msg)) {
        return { success: false, reason: 'We couldn\'t find an account with that email. Try signing up instead.' };
    }
    return { success: false, reason: msg || 'Could not send the link.' };
}

// "Forgot password?": emails a link that signs the person in and opens the
// "Set a new password" sheet (src/auth/PasswordRecovery.jsx). Needs real email
// sending (custom SMTP in Supabase), so the sign-in sheet only offers it while
// the email_links switch is on.
export async function sendPasswordReset({ email, captchaToken }) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/`,
        ...(captchaToken ? { captchaToken } : {}),
    });
    if (!error) return { success: true };
    const msg = String(error.message || '');
    if (/rate limit|too many|seconds/i.test(msg)) return { success: false, reason: 'Too many reset emails just now. Please wait a minute and try again.' };
    return { success: false, reason: msg || 'Could not send the reset email.' };
}

// Errors a provider sends back in the address bar (?error=...&error_description=...).
export function takeAuthErrorFromUrl() {
    if (typeof window === 'undefined') return null;
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    const desc = url.searchParams.get('error_description') || hash.get('error_description');
    const code = url.searchParams.get('error') || hash.get('error');
    if (!desc && !code) return null;
    ['error', 'error_code', 'error_description'].forEach((k) => url.searchParams.delete(k));
    if (hash.get('error') || hash.get('error_description')) url.hash = '';
    window.history.replaceState(window.history.state, '', url.toString());
    const text = String(desc || code).replace(/\+/g, ' ');
    if (/paused/i.test(text)) return 'New sign-ups are paused for a short while. Please try again soon.';
    if (/access_denied/i.test(text) || /denied/i.test(text)) return 'Sign-in was cancelled.';
    return `Sign-in didn't finish: ${text}`;
}

export async function getMyAgeBand(userId) {
    if (!userId) return { band: null, ok: false };
    const { data, error } = await supabase.from('profile_private').select('age_band').eq('user_id', userId).maybeSingle();
    if (error) return { band: null, ok: false };
    return { band: data?.age_band || null, ok: true };
}

export async function setMyAgeBand(band) {
    const { data, error } = await supabase.rpc('set_my_age_band', { p_band: band });
    return error ? { success: false, reason: error.message } : { success: true, band: data };
}

export async function declineUnderage() {
    const { data, error } = await supabase.rpc('decline_underage_signup');
    return error ? { success: false, reason: error.message } : { success: true, deleted: !!data };
}
