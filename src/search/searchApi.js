// Talks to search_site() (supabase/migrations/20261231700000_onboarding_and_search.sql).
// Before that migration runs the function is missing; then search quietly uses
// only what the browser already has (see searchCore.js).
import { supabase } from '../supabaseClient';
import { KIND_IDS, RECENT_KEY, addRecent } from './searchCore';

let serverMissing = false;
const missingFunction = (error) => /does not exist|schema cache|PGRST202|42883/i.test(`${error?.code || ''} ${error?.message || ''}`);

export async function searchServer(query, { kinds = KIND_IDS, limit = 6 } = {}) {
    if (serverMissing) return { rows: [], offline: true };
    try {
        const { data, error } = await supabase.rpc('search_site', { p_query: query, p_kinds: kinds, p_limit: limit });
        if (error) {
            if (missingFunction(error)) serverMissing = true;
            return { rows: [], offline: true };
        }
        return { rows: Array.isArray(data) ? data : [], offline: false };
    } catch {
        return { rows: [], offline: true };
    }
}

export function loadRecent() {
    try {
        const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
        return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 6) : [];
    } catch { return []; }
}

export function saveRecent(q) {
    const next = addRecent(loadRecent(), q);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
}

export function clearRecent() {
    try { localStorage.removeItem(RECENT_KEY); } catch { /* private mode */ }
}
