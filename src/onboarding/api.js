// Saves the welcome (supabase/migrations/20261231700000_onboarding_and_search.sql).
// This browser also remembers it, so the welcome never shows twice, even before
// the migration runs or when the network is down.
import { supabase } from '../supabaseClient';
import * as libraryApi from '../library/api';
import { cleanPicks } from './picks';
import { clearGuest } from './welcomeState';

const localKey = (userId) => `woi_onboarding_v1:${userId}`;
const readLocal = (userId) => {
    try { return JSON.parse(localStorage.getItem(localKey(userId)) || 'null'); } catch { return null; }
};
const writeLocal = (userId, value) => {
    try { localStorage.setItem(localKey(userId), JSON.stringify({ ...(readLocal(userId) || {}), ...value })); } catch { /* private mode */ }
};
const missingTable = (error) => /does not exist|schema cache|PGRST20[0-9]|42P01/i.test(`${error?.code || ''} ${error?.message || ''}`);

/** { finished, interests, ways } for this member. finished = completed or skipped. */
export async function loadOnboarding(userId) {
    if (!userId) return { finished: true, interests: [], ways: [] };
    const local = readLocal(userId);
    let row = null;
    try {
        const { data, error } = await supabase.from('member_onboarding')
            .select('interests, ways, completed_at, skipped_at').eq('user_id', userId).maybeSingle();
        if (!error) row = data;
    } catch { /* offline: go by this browser */ }
    const finished = Boolean(row?.completed_at || row?.skipped_at || local?.completed_at || local?.skipped_at);
    return { finished, interests: row?.interests || local?.interests || [], ways: row?.ways || local?.ways || [] };
}

/**
 * Save progress. `done` is 'completed' or 'skipped' at the end. Also copies the
 * themes and ways into the Library's For you settings, so the Library follows them.
 */
export async function saveOnboarding(userId, { interests = [], ways = [], first = {}, took = {}, done = null, seconds = null } = {}) {
    if (!userId) return;
    const picks = cleanPicks({ interests, ways });
    const now = new Date().toISOString();
    const row = {
        user_id: userId,
        interests: picks.interests,
        ways: picks.ways,
        first_club_id: first.club || null,
        first_idea_id: first.idea || null,
        first_task_id: first.task || null,
        took,
        ...(done === 'completed' ? { completed_at: now } : {}),
        ...(done === 'skipped' ? { skipped_at: now } : {}),
        ...(Number.isFinite(seconds) ? { seconds_taken: Math.max(0, Math.min(86400, Math.round(seconds))) } : {}),
    };
    writeLocal(userId, { interests: row.interests, ways: row.ways, ...(row.completed_at ? { completed_at: now } : {}), ...(row.skipped_at ? { skipped_at: now } : {}) });
    try {
        const { error } = await supabase.from('member_onboarding').upsert(row, { onConflict: 'user_id' });
        if (error && !missingTable(error)) console.warn('[onboarding] save failed:', error.message);
    } catch { /* offline: this browser still remembers */ }
    if (picks.interests.length || picks.ways.length) {
        try {
            const prefs = await libraryApi.loadPrefs(userId);
            await libraryApi.savePrefs(userId, {
                lenses: [...new Set([...picks.ways, ...(prefs.lenses || [])])].slice(0, 4),
                themes: [...new Set([...picks.interests, ...(prefs.themes || [])])].slice(0, 9),
            });
        } catch { /* the Library can be tuned later */ }
    }
}

const mine = async (table, column, uid, who = 'user_id') => {
    const { data, error } = await supabase.from(table).select(column).eq(who, uid);
    if (error) throw error;
    return new Set((data || []).map((r) => String(r[column])));
};
/**
 * Makes real what a visitor chose before they had an account: follows the ideas
 * and people, joins the groups. Following again would undo it, so what they
 * already have (an old account signing back in) is left alone. One that fails is
 * skipped. Returns how many of each now count.
 */
export async function applyGuestPicks(userId, guest, { saveIdea, joinGroup, followUser }) {
    clearGuest();
    const count = { ideas: 0, clubs: 0, people: 0 };
    const [saved, following] = await Promise.all([
        mine('saved_ideas', 'idea_id', userId).catch(() => null), mine('follows', 'following_id', userId, 'follower_id').catch(() => null),
    ]);
    const each = async (kind, items, have, act) => {
        if (!have) return;
        for (const item of items) {
            try {
                if (!have.has(String(item.id))) { const res = await act(item.id); if (!res || res.success === false) continue; }
                count[kind] += 1;
            } catch { /* one that is gone or full doesn't stop the rest */ }
        }
    };
    await each('ideas', guest.ideas, saved, saveIdea);
    await each('people', guest.people.filter((p) => String(p.id) !== String(userId)), following, followUser);
    await each('clubs', guest.clubs, new Set(), (id) => joinGroup(id, userId));
    return count;
}
