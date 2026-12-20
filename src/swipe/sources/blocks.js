// People you blocked, so the swipe feed can leave them out. Row access is
// limited to your own blocks by the user_blocks_own policy. Fails quietly.
import { supabase } from '../../supabaseClient';

export async function loadBlocked(uid) {
    if (!uid) return new Set();
    try {
        const { data, error } = await supabase
            .from('user_blocks')
            .select('blocked_id')
            .eq('blocker_id', uid)
            .limit(2000);
        if (error || !Array.isArray(data)) return new Set();
        return new Set(data.map((r) => String(r.blocked_id)));
    } catch {
        return new Set();
    }
}
