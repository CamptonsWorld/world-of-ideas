// Missions and globe pins. Talks to the functions in
// supabase/migrations/20261227100000_missions_and_globe.sql.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

export const MISSION_KINDS = {
    volunteer: { label: 'Volunteer', color: '#00b894', blurb: 'Earn impact points, confirmed by the poster.' },
    reward: { label: 'Reward', color: '#fdcb6e', blurb: 'Earn coins. The bounty is set aside when it is posted.' },
    paid: { label: 'Paid', color: '#6c5ce7', blurb: 'Real pay, settled directly with the poster. Never pay to take part.' },
};

// Mission types. `site` is the matching idea category on the rest of the site
// (src/data/categories.js), whose color the type borrows.
export const MISSION_CATEGORIES = {
    cleanup: { label: 'Cleanup', emoji: '🧹', site: 'ecology' },
    planting: { label: 'Planting and gardens', emoji: '🌱', site: 'ecology' },
    water: { label: 'Water', emoji: '💧', site: 'sustainability' },
    wildlife: { label: 'Wildlife and habitat', emoji: '🐦', site: 'ecology' },
    food: { label: 'Food', emoji: '🥕', site: 'food' },
    repair: { label: 'Repair and reuse', emoji: '🔧', site: 'sustainability' },
    build: { label: 'Build', emoji: '🔨', site: 'infrastructure' },
    energy: { label: 'Energy', emoji: '⚡', site: 'energy' },
    teach: { label: 'Teach', emoji: '📚', site: 'education' },
    care: { label: 'Care and company', emoji: '🤝', site: 'community' },
    health: { label: 'Health', emoji: '🩺', site: 'health' },
    animals: { label: 'Animals', emoji: '🐾', site: 'philanthropy' },
    civic: { label: 'Civic', emoji: '🏛️', site: 'policy' },
    outreach: { label: 'Outreach', emoji: '📣', site: 'community' },
    research: { label: 'Research and mapping', emoji: '🔎', site: 'urban' },
    design: { label: 'Design', emoji: '🎨', site: 'arts' },
    translate: { label: 'Translate', emoji: '🌐', site: 'global' },
    other: { label: 'Other', emoji: '✨', site: 'wildcards' },
};

export const EFFORTS = { hour: 'About an hour', day: 'About a day', week: 'About a week' };
export const EFFORT_POINTS = { hour: 10, day: 30, week: 100 };

export const CLAIM_LABELS = {
    claimed: 'On it', submitted: 'Proof sent', approved: 'Confirmed', rejected: 'Not accepted',
    withdrawn: 'Dropped', expired: 'Closed',
};

export const REPORT_REASONS = [
    'Asks me to pay something',
    'Wants to move to WhatsApp, Telegram or text',
    'Unsafe place or activity',
    'Not a real mission',
    'Offensive',
];

export const PIN_COLORS = { idea: '#0984e3', event: '#e17055', mission: '#00b894', done: '#27ae60' };

export const globePins = async (types = null) =>
    unwrap(await supabase.rpc('globe_pins', { p_types: types && types.length ? types : null, p_limit: 1200 })) || [];

export const listMissions = async ({
    scope = 'open', kind = null, category = null, remote = null, city = null, query = null,
    ideaId = null, limit = 80, missionId = null,
} = {}) => unwrap(await supabase.rpc('list_missions', {
    p_scope: scope, p_kind: kind || null, p_category: category || null, p_remote: remote, p_city: city || null,
    p_query: query || null, p_idea_id: ideaId, p_limit: limit, p_mission_id: missionId,
})) || [];
export const getMission = async (missionId) => (await listMissions({ missionId, limit: 1 }))[0] || null;
export const listClaims = async (missionId) => unwrap(await supabase.rpc('list_mission_claims', { p_mission_id: missionId })) || [];

export const createMission = async (f) => unwrap(await supabase.rpc('create_mission', {
    p_title: f.title, p_description: f.description, p_kind: f.kind, p_category: f.category, p_effort: f.effort,
    p_is_remote: !!f.isRemote, p_city: f.isRemote ? null : f.city, p_place_name: f.isRemote ? null : f.placeName,
    p_lat: f.isRemote ? null : f.lat, p_lng: f.isRemote ? null : f.lng,
    p_slots: Number(f.slots) || 1, p_deadline: f.deadline, p_proof_hint: f.proofHint,
    p_reward_coins: f.kind === 'reward' ? Number(f.rewardCoins) || null : null,
    p_pay_amount: f.kind === 'paid' ? Number(f.payAmount) || null : null,
    p_pay_currency: f.kind === 'paid' ? f.payCurrency : null,
    p_pay_note: f.kind === 'paid' ? f.payNote : null,
    p_idea_id: f.ideaId || null, p_group_id: f.groupId || null, p_event_id: f.eventId || null,
}));
export const updateMission = async (id, f) => unwrap(await supabase.rpc('update_mission', {
    p_mission_id: id, p_title: f.title, p_description: f.description, p_proof_hint: f.proofHint,
    p_place_name: f.placeName || null, p_deadline: f.deadline || null, p_pay_note: f.payNote || null,
}));
export const cancelMission = async (id, reason) => unwrap(await supabase.rpc('cancel_mission', { p_mission_id: id, p_reason: reason || null }));
export const reviewMission = async (id, approve, note) => unwrap(await supabase.rpc('review_mission', { p_mission_id: id, p_approve: approve, p_note: note || null }));
export const reportMission = async (id, reason, details) => unwrap(await supabase.rpc('report_mission', { p_mission_id: id, p_reason: reason, p_details: details || null }));
export const claimMission = async (id) => unwrap(await supabase.rpc('claim_mission', { p_mission_id: id }));
export const dropMission = async (id) => unwrap(await supabase.rpc('drop_mission', { p_mission_id: id }));
export const submitProof = async (id, url, note) => unwrap(await supabase.rpc('submit_mission_proof', { p_mission_id: id, p_url: url || null, p_note: note || null }));
export const reviewClaim = async (claimId, decision, note) => unwrap(await supabase.rpc('review_mission_claim', { p_claim_id: claimId, p_decision: decision, p_note: note || null }));
export const runHousekeeping = async () => unwrap(await supabase.rpc('run_mission_housekeeping'));
export const setEventLocation = async (eventId, lat, lng) => unwrap(await supabase.rpc('set_event_location', { p_event_id: eventId, p_lat: lat, p_lng: lng }));

// "+30 points", "20 coins each", "$150 (paid off-site)".
export const formatReward = (m) => {
    if (m.kind === 'volunteer') return `+${m.points || EFFORT_POINTS[m.effort] || 10} points`;
    if (m.kind === 'reward') return `${Number(m.reward_coins).toLocaleString()} coins each`;
    if (m.pay_amount == null) return 'Paid';
    try {
        return new Intl.NumberFormat(undefined, { style: 'currency', currency: m.pay_currency || 'USD', maximumFractionDigits: Number(m.pay_amount) % 1 ? 2 : 0 }).format(Number(m.pay_amount));
    } catch { return `${m.pay_currency || ''} ${Number(m.pay_amount).toLocaleString()}`; }
};

export const daysLeft = (deadline) => {
    const ms = new Date(deadline).getTime() - Date.now();
    if (ms <= 0) return 'Ended';
    const d = Math.floor(ms / 864e5);
    if (d === 0) return 'Ends today';
    return d === 1 ? '1 day left' : `${d} days left`;
};

export const OPEN_MISSION_KEY = 'woi_open_mission_id';

// Kilometres between two points (haversine). For "near me" sorting only.
export const distanceKm = (a, b) => {
    if (!a || !b || a.lat == null || b.lat == null) return null;
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
};
export const formatKm = (km) => (km == null ? '' : km < 1 ? 'under 1 km away' : `${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString()} km away`);

// /mi/<id> unfurls as a share card on X, iMessage, WhatsApp and so on (api/share.js).
export const missionLink = (id) => `${window.location.origin}/mi/${id}`;
