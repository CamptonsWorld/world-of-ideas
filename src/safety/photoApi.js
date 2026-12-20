// Photo safety: checking a photo right after upload, and the staff queue of
// held photos. The rules live in supabase/migrations/20270101000000_photo_safety.sql;
// Claude is reached only through the founder-ai Edge Function.
import { supabase } from '../supabaseClient';

const invoke = async (body, timeoutMs = 0) => {
    const call = supabase.functions.invoke('founder-ai', { body });
    const res = timeoutMs
        ? await Promise.race([call, new Promise((r) => setTimeout(() => r({ timedOut: true }), timeoutMs))])
        : await call;
    if (res.timedOut) return { success: false, timedOut: true, reason: 'The check took too long.' };
    if (res.error) {
        let reason = 'The photo check could not be reached.';
        try {
            const detail = await res.error.context?.json?.();
            if (detail?.error) reason = detail.error;
        } catch { /* keep the plain message */ }
        return { success: false, reason };
    }
    if (res.data?.error) return { success: false, reason: res.data.error };
    return { success: true, data: res.data };
};

// Right after upload. { status: 'ok' | 'pending' | 'held', message? }. If the
// check can't run (AI off, slow, not deployed) the photo stays pending and the
// sweep checks it within minutes, so posting isn't blocked.
export async function checkUploadedPhoto(path) {
    const res = await invoke({ job: 'photo_check', path }, 25000);
    if (!res.success) return { status: 'pending', checked: false };
    return res.data || { status: 'pending' };
}

export async function fetchPhotoQueue() {
    const { data, error } = await supabase.rpc('photo_review_queue', { p_limit: 100 });
    if (error) return { success: false, reason: String(error.message || 'Could not load photos.').replace(/^forbidden:\s*/i, ''), data: null };
    return { success: true, data };
}

// A short-lived link for staff to look at a held photo.
export async function heldPhotoUrl(item) {
    if (!item.quarantined) return supabase.storage.from('idea-images').getPublicUrl(item.path).data?.publicUrl || null;
    const { data, error } = await supabase.storage.from('held-photos').createSignedUrl(item.path, 120);
    return error ? null : data?.signedUrl || null;
}

export const decidePhoto = ({ id, decision, strike = 'none', note = '' }) =>
    invoke({ job: 'photo_review', id, decision, strike, note: note || null });
