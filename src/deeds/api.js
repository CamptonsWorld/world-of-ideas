// Good deeds: talks to supabase/migrations/20270108000000_good_deeds.sql.
import { supabase } from '../supabaseClient';

export const OPEN_DEED_KEY = 'woi_open_deed_id';
export const deedLink = (id) => `${window.location.origin}/?deed=${encodeURIComponent(id)}`;

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

/** scope: 'town' (needs town), 'check', 'mine' or 'one' (needs id). */
export const listDeeds = async (scope, { town = null, id = null, limit = 12 } = {}) => unwrap(await supabase.rpc('list_deeds', {
    p_scope: scope, p_city: town?.city ?? null, p_deed: id, p_lat: town?.lat ?? null, p_lng: town?.lng ?? null, p_limit: limit,
})) || [];
/** { places: { water: 3, ... }, deeds, people } for the last 90 days. */
export const deedTown = async (city) => unwrap(await supabase.rpc('deed_town', { p_city: city })) || { places: {}, deeds: 0, people: 0 };
export const deedBoard = async ({ period, scope, city = null }) => unwrap(await supabase.rpc('deed_board', { p_period: period, p_scope: scope, p_city: city, p_limit: 20 })) || [];
/** Gives { id, place, held }. */
export const logDeed = async ({ kind, town, photoPath, note }) => unwrap(await supabase.rpc('log_deed', {
    p_kind: kind, p_city: town.city, p_lat: town.lat, p_lng: town.lng, p_photo_path: photoPath || null, p_note: note || null,
}));
/** Gives { status, points } or { status, needs }. */
export const checkDeed = async (id, answer) => unwrap(await supabase.rpc('check_deed', { p_deed: id, p_answer: answer }));
export const deleteDeed = async (id) => unwrap(await supabase.rpc('delete_deed', { p_deed: id }));
