// Library data on the server: For You preferences, saved items and member
// suggestions (supabase/migrations/20261231000000_library.sql). Everything also
// works signed out or before the migration runs: preferences and saves fall back
// to this browser's storage.
import { supabase } from '../supabaseClient';

const PREFS_KEY = 'woi_library_prefs_v1';
const SAVES_KEY = 'woi_library_saves_v1';
const OPENED_KEY = 'woi_library_opened_v1';

const readLocal = (key, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch { return fallback; }
};
const writeLocal = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

const clean = (error) => String(error?.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
// The tables are new; until the migration runs the API answers "relation does not exist".
const missingTable = (error) => /does not exist|schema cache|PGRST20[0-9]|42P01/i.test(`${error?.code || ''} ${error?.message || ''}`);

export async function loadPrefs(userId) {
    const local = readLocal(PREFS_KEY, { lenses: [], themes: [] });
    if (!userId) return local;
    const { data, error } = await supabase.from('library_prefs').select('lenses, themes').eq('user_id', userId).maybeSingle();
    if (error || !data) return local;
    return { lenses: data.lenses || [], themes: data.themes || [] };
}

export async function savePrefs(userId, prefs) {
    const value = { lenses: (prefs.lenses || []).slice(0, 4), themes: (prefs.themes || []).slice(0, 9) };
    writeLocal(PREFS_KEY, value);
    if (!userId) return value;
    const { error } = await supabase.from('library_prefs')
        .upsert({ user_id: userId, ...value, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error && !missingTable(error)) throw new Error(clean(error));
    return value;
}

export async function loadSaves(userId) {
    const local = new Set(readLocal(SAVES_KEY, []));
    if (!userId) return local;
    const { data, error } = await supabase.from('library_saves').select('item_id').eq('user_id', userId);
    if (error) return local;
    return new Set([...(data || []).map((r) => r.item_id), ...local]);
}

export async function toggleSave(userId, itemId, on) {
    const local = new Set(readLocal(SAVES_KEY, []));
    if (on) local.add(itemId); else local.delete(itemId);
    writeLocal(SAVES_KEY, [...local]);
    if (!userId) return;
    const q = on
        ? supabase.from('library_saves').upsert({ user_id: userId, item_id: itemId }, { onConflict: 'user_id,item_id', ignoreDuplicates: true })
        : supabase.from('library_saves').delete().eq('user_id', userId).eq('item_id', itemId);
    const { error } = await q;
    if (error && !missingTable(error)) throw new Error(clean(error));
}

export const loadOpened = () => new Set(readLocal(OPENED_KEY, []));
export function markOpened(itemId) {
    const list = readLocal(OPENED_KEY, []).filter((x) => x !== itemId);
    list.unshift(itemId);
    writeLocal(OPENED_KEY, list.slice(0, 200));
}

const SUGGESTION_COLUMNS = 'id, user_id, kind, title, url, summary, themes, license, status, review_note, reviewed_at, created_at';

/** Approved suggestions (everyone), plus your own and, for staff, everything pending. */
export async function loadSuggestions() {
    const { data, error } = await supabase.from('library_suggestions').select(SUGGESTION_COLUMNS)
        .order('created_at', { ascending: false }).limit(500);
    if (error) return [];
    return data || [];
}

export async function suggestResource(fields) {
    const row = {
        kind: fields.kind,
        title: String(fields.title || '').trim(),
        url: String(fields.url || '').trim(),
        summary: String(fields.summary || '').trim(),
        themes: fields.themes || [],
        license: String(fields.license || '').trim() || null,
    };
    if (!/^https:\/\//i.test(row.url)) throw new Error('Links must start with https://');
    const { data, error } = await supabase.from('library_suggestions').insert(row).select(SUGGESTION_COLUMNS).single();
    if (error) throw new Error(missingTable(error) ? 'Suggestions open once the Library update is switched on.' : clean(error));
    return data;
}

export async function reviewSuggestion(id, decision, note) {
    const { error } = await supabase.rpc('library_review_suggestion', { p_id: id, p_decision: decision, p_note: note || null });
    if (error) throw new Error(clean(error));
}

export async function withdrawSuggestion(id) {
    const { error } = await supabase.from('library_suggestions').delete().eq('id', id);
    if (error) throw new Error(clean(error));
}

/** Turn an approved suggestion into a Library item. */
export const suggestionToItem = (s) => ({
    id: `s:${s.id}`, kind: s.kind, title: s.title, summary: s.summary, url: s.url, themes: s.themes || [],
    audiences: [], level: 'start', weight: 1, tags: [], license: s.license || undefined, source: 'Suggested by a member', community: true,
});
