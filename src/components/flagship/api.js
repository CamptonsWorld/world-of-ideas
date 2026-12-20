// Flagship missions: talks to supabase/migrations/20261231962000_flagship_missions.sql.
// The words (kits, lessons, partners) live in src/data/flagshipMissions.js.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

export const OPEN_FLAGSHIP_KEY = 'woi_open_flagship';

export const WAYS = {
    crew: { label: 'Join a crew near me', short: 'In a crew' },
    host: { label: 'Host a crew', short: 'Hosting a crew' },
    own: { label: 'Go with my own people', short: 'With my own people' },
};

export const flagshipOverview = async (slug = null) => unwrap(await supabase.rpc('flagship_overview', { p_slug: slug })) || [];
export const flagshipCrews = async (slug) => unwrap(await supabase.rpc('flagship_crews', { p_slug: slug, p_limit: 60 })) || [];
export const joinFlagship = async (slug, way, city) => unwrap(await supabase.rpc('flagship_join', { p_slug: slug, p_way: way, p_city: city || null }));
export const leaveFlagship = async (slug) => unwrap(await supabase.rpc('flagship_leave', { p_slug: slug }));
export const logFlagship = async (slug, tally) => unwrap(await supabase.rpc('flagship_done', { p_slug: slug, p_tally: Number(tally) }));
export const linkMissionToFlagship = async (missionId, slug) => unwrap(await supabase.rpc('link_mission_to_flagship', { p_mission_id: missionId, p_slug: slug }));

// Real totals once anyone real is in; until then the demo set, labelled Example.
export const shownTotals = (o) => {
    if (!o) return { numbers: { people: 0, crews: 0, cities: 0, done: 0, tally: 0, top_cities: [] }, example: false };
    const real = o.real || {};
    if ((real.people || 0) > 0 || (real.crews || 0) > 0) return { numbers: real, example: false };
    const ex = o.example || {};
    return (ex.people || 0) > 0 || (ex.crews || 0) > 0 ? { numbers: ex, example: true } : { numbers: real, example: false };
};
