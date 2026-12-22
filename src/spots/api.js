// "Spot something": talks to supabase/migrations/20270107000000_spots.sql.
import { supabase } from '../supabaseClient';

export const OPEN_SPOT_KEY = 'woi_open_spot_id';
export const spotLink = (id) => `${window.location.origin}/?spot=${encodeURIComponent(id)}`;

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

/** Spots near a town (about 50 km), the newest anywhere, one by id, or only mine. */
export const listSpots = async ({ near = null, id = null, mine = false, limit = 30 } = {}) => unwrap(await supabase.rpc('list_spots', {
    p_lat: near?.lat ?? null, p_lng: near?.lng ?? null, p_spot: id, p_mine: mine, p_limit: limit,
})) || [];
/** Gives { id, lane, held, mission_id, mission_status }. */
export const createSpot = async ({ kind, line, town, place, photoPath, ask, until }) => unwrap(await supabase.rpc('create_spot', {
    p_kind: kind, p_line: line, p_city: town.city, p_place_name: place, p_lat: town.lat, p_lng: town.lng,
    p_photo_path: photoPath || null, p_ask: ask || '', p_until: until ? new Date(until).toISOString() : null,
}));
export const startSpotMission = async (id, until) => unwrap(await supabase.rpc('start_spot_mission', { p_spot: id, p_ask: '', p_until: new Date(until).toISOString() }));
export const markSpot = async (id, mark, on = true) => unwrap(await supabase.rpc('mark_spot', { p_spot: id, p_mark: mark, p_on: on }));
export const deleteSpot = async (id) => unwrap(await supabase.rpc('delete_spot', { p_spot: id }));

// Photos use the same upload as every other post; a spot keeps the path inside the bucket.
const BUCKET = 'idea-images';
export const photoUrl = (path) => (path ? supabase.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl || null : null);
export const photoPathOf = (url) => decodeURIComponent(String(url || '').split(`/${BUCKET}/`)[1] || '').split('?')[0] || null;

// --- A spot written before they had an account ----------------------------------------------
// Kept in this tab, so signing up with Google and coming back doesn't lose it.
const DRAFT_KEY = 'woi_spot_draft';
const HOUR = 36e5;
const asDataUrl = (file) => new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result);
    reader.onerror = () => done(null);
    reader.readAsDataURL(file);
});
export async function saveDraft({ photo, ...draft }) {
    const put = (extra) => sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, ...extra, at: Date.now() }));
    try { put({ photo: photo ? await asDataUrl(photo) : null }); } catch {
        try { put({ photo: null }); } catch { /* private mode */ }
    }
}
/** The saved spot, once, if it was in the last hour. Its photo comes back as a file. */
export function takeDraft() {
    try {
        const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
        sessionStorage.removeItem(DRAFT_KEY);
        if (!d || Date.now() - d.at > HOUR) return null;
        const [, type, body] = /^data:(image\/\w+);base64,(.+)$/.exec(d.photo || '') || [];
        const photo = body ? new File([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], 'photo', { type }) : null;
        return { ...d, photo };
    } catch { return null; }
}
