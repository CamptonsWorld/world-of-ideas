import { supabase } from '../supabaseClient';

// Ids must match supabase/functions/_shared/catalog.ts, where the real prices live.
export const COIN_PACK_IDS = { 100: 'coins_100', 300: 'coins_300', 700: 'coins_700', 2000: 'coins_2000' };
export const PLAN_IDS = { Pro: 'plan_pro', Visionary: 'plan_visionary' };

export const paymentsEnabled = () => String(import.meta.env.VITE_PAYMENTS_ENABLED || '').toLowerCase() === 'true';

// Sends the person to Stripe Checkout. Returns { ok: false, reason } if it can't.
export async function startCheckout(itemId) {
    if (!paymentsEnabled()) {
        return { ok: false, reason: 'Payments are not switched on yet. Check back soon!' };
    }
    if (!itemId) return { ok: false, reason: 'That option is not for sale.' };
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return { ok: false, reason: 'Please log in first.' };

    const { data, error } = await supabase.functions.invoke('create-checkout', { body: { item: itemId } });
    if (error) {
        let reason = 'Could not start checkout. Please try again.';
        try {
            const body = await error.context?.json?.();
            if (body?.error) reason = body.error;
        } catch { /* keep the generic message */ }
        return { ok: false, reason };
    }
    if (!data?.url) return { ok: false, reason: 'Could not start checkout. Please try again.' };
    window.location.assign(data.url);
    return { ok: true };
}

// Reads ?checkout=success|cancelled from the address bar once, then removes it.
// Remembered so a second call (React StrictMode runs initialisers twice) agrees.
let checkoutResult;
export function consumeCheckoutResult() {
    if (checkoutResult !== undefined) return checkoutResult;
    if (typeof window === 'undefined') return null;
    const url = new URL(window.location.href);
    const result = url.searchParams.get('checkout');
    checkoutResult = result === 'success' || result === 'cancelled' ? result : null;
    if (!result) return null;
    url.searchParams.delete('checkout');
    url.searchParams.delete('session_id');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    return checkoutResult;
}
