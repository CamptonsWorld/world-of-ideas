// Loads the real, open things a newcomer can join, and joins them.
import { supabase } from '../supabaseClient';
import { listMissions, claimMission, OPEN_MISSION_KEY } from '../components/missions/api';
import { signUp, OPEN_EVENT_KEY } from '../components/volunteer/api';
import { buildClubLink, buildIdeaLink, buildShareLink } from '../utils/deepLinks';

// Straight from the table, because list_events doesn't say which rows are demo.
const realEvents = async () => {
    const { data, error } = await supabase.from('volunteer_events')
        .select('id, title, description, kind, starts_at, ends_at, is_online, city, place_name, lat, lng, spots, status, organizer_id, is_seed')
        .eq('is_seed', false).eq('status', 'scheduled').gt('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true }).limit(60);
    if (error) throw error;
    return data || [];
};

/** { missions, events, failed }: `failed` only when neither could be read. */
export async function loadJoinables() {
    const [missions, events] = await Promise.allSettled([listMissions({ scope: 'open', limit: 200 }), realEvents()]);
    return {
        missions: missions.status === 'fulfilled' ? missions.value : [],
        events: events.status === 'fulfilled' ? events.value : [],
        failed: missions.status === 'rejected' && events.status === 'rejected',
    };
}

// --- Your town: kept on this device, never sent to us ------------------------------------
const TOWN_KEY = 'woi_my_town';
export const getMyTown = () => {
    try {
        const t = JSON.parse(localStorage.getItem(TOWN_KEY) || 'null');
        return t && Number.isFinite(t.lat) && Number.isFinite(t.lng) ? t : null;
    } catch { return null; }
};
export const setMyTown = (town) => {
    try { if (town) localStorage.setItem(TOWN_KEY, JSON.stringify(town)); else localStorage.removeItem(TOWN_KEY); } catch { /* private mode */ }
};

// --- The thing they tapped before they had an account ------------------------------------
const WANTED_KEY = 'woi_join_wanted';
const HOUR = 36e5;
const slim = ({ kind, id, title, place, startsAt, ends, adultsOnly }) => ({ kind, id, title, place, startsAt, ends, adultsOnly });
let wantedNow = false;
export const rememberWanted = (pick) => {
    wantedNow = true;
    try { sessionStorage.setItem(WANTED_KEY, JSON.stringify({ ...slim(pick), at: Date.now() })); } catch { /* private mode */ }
};
/** True when they tapped Join on something in this visit: that comes before the welcome. */
export const hasWanted = () => {
    try { return wantedNow || !!sessionStorage.getItem(WANTED_KEY); } catch { return wantedNow; }
};
/** What they wanted to join, once, if it was in the last hour. */
export const takeWanted = () => {
    try {
        const w = JSON.parse(sessionStorage.getItem(WANTED_KEY) || 'null');
        sessionStorage.removeItem(WANTED_KEY);
        return w && w.id && Date.now() - w.at < HOUR ? w : null;
    } catch { return null; }
};

// --- Joining -----------------------------------------------------------------------------
const PAGE_OF = { mission: ['missions', OPEN_MISSION_KEY, 'woi-open-mission'], event: ['volunteer', OPEN_EVENT_KEY, 'woi-open-event'] };
/** Opens a mission or volunteer day on its own page. */
export function openPick(pick, setCurrentPage) {
    const [page, key, event] = PAGE_OF[pick.kind] || [];
    if (!page) return;
    try { localStorage.setItem(key, pick.id); } catch { /* private mode */ }
    setCurrentPage(page);
    window.scrollTo(0, 0);
    setTimeout(() => window.dispatchEvent(new Event(event)), 0);
}

/** One tap is enough for things done online or on your own street. Meeting people in person has an age and safety step first. */
export const isOneTap = (pick, ageBand) => (pick.kind === 'mission' ? !pick.adultsOnly || ageBand === '18+' : pick.kind === 'event' && !pick.adultsOnly);
export const joinPick = (pick) => (pick.kind === 'event' ? signUp(pick.id) : claimMission(pick.id));

export const pickLink = (pick) => {
    if (pick.kind === 'mission') return buildShareLink('mission', pick.id);
    if (pick.kind === 'club') return buildClubLink(pick.id);
    if (pick.kind === 'idea') return buildIdeaLink(pick.id);
    return `${window.location.origin}/?event=${encodeURIComponent(pick.id)}`;
};

/** Opens the "You're in" sheet: pick a day, bring one friend. */
export const showAfterJoin = (pick) => window.dispatchEvent(new CustomEvent('woi-after-join', { detail: pick }));
