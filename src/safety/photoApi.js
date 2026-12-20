// Photo safety, member side: checking a photo right after it's uploaded to a
// post. The rules live in supabase/migrations/20270101000000_photo_safety.sql;
// Claude is reached only through the founder-ai Edge Function. The staff queue
// of held photos is in the private staff tools (src/admin/safety/PhotoQueue.jsx).
import { supabase } from '../supabaseClient';

// { status: 'ok' | 'pending' | 'held', message? }. If the check can't run
// (AI off, slow, not deployed) the photo stays pending and a sweep checks it
// within minutes, so posting is never blocked.
export async function checkUploadedPhoto(path) {
    const call = supabase.functions.invoke('founder-ai', { body: { job: 'photo_check', path } });
    const res = await Promise.race([call, new Promise((r) => setTimeout(() => r({ timedOut: true }), 25000))]);
    if (res.timedOut || res.error || res.data?.error) return { status: 'pending', checked: false };
    return res.data || { status: 'pending' };
}
