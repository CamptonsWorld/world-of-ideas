// Open Work: every kind of good work in one place, the Work Record, and
// Listing Stewards. Talks to supabase/migrations/20270102000000_open_work.sql,
// and 20270102100000_open_work_outside.sql for work from other sites and alerts.
import { supabase } from '../supabaseClient';
import { THEMES, getTheme } from '../data/categories';

const clean = (m) => {
    const raw = String(m || 'Something went wrong').replace(/^ERROR:\s*/i, '');
    return raw.charAt(0).toUpperCase() + raw.slice(1);
};
const unwrap = ({ data, error }) => {
    if (error) throw new Error(clean(error.message));
    return data;
};
// Before the database upgrade runs, the functions are missing: read as empty.
const missingFunction = (error) => {
    const m = String(error?.message || '');
    return error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(m);
};
const softRead = async (call, fallback) => {
    const { data, error } = await call;
    if (error) {
        if (missingFunction(error)) return fallback;
        throw new Error(clean(error.message));
    }
    return data ?? fallback;
};

// The five kinds of work, with the colours the globe and list use.
export const WORK_KINDS = {
    task: { label: 'Task', plural: 'Tasks', color: '#2563c9', pin: '#60a5fa', blurb: 'A piece of an idea\'s plan' },
    mission: { label: 'Mission', plural: 'Missions', color: '#0f7f61', pin: '#34d399', blurb: 'Show up, do it, send proof' },
    shift: { label: 'Shift', plural: 'Shifts', color: '#4d7c0f', pin: '#bef264', blurb: 'A volunteer day with a crew' },
    role: { label: 'Role', plural: 'Roles', color: '#6d4ad8', pin: '#c4b5fd', blurb: 'An ongoing spot on a team' },
    gig: { label: 'Gig', plural: 'Gigs', color: '#a16207', pin: '#fbbf24', blurb: 'Paid work, settled with the poster' },
};
export const kindInfo = (k) => WORK_KINDS[k] || WORK_KINDS.task;

export { THEMES };
export const themeInfo = (id) => getTheme(id) || null;

export const STRENGTHS = {
    on_time: 'On time', skilled: 'Skilled', kind: 'Kind', clear: 'Clear', safe: 'Safe',
};

// Readable names for scan flags (shown to stewards and staff).
export const FLAG_LABELS = {
    asks_for_money: 'Asks workers for money',
    money_handling: 'Handling money or gift cards',
    off_site_contact: 'Moves the chat off the site',
    asks_for_personal_data: 'Asks for ID or bank details',
    too_good_to_be_true: 'Pay looks too good to be true',
    recruiting_scheme: 'Looks like a recruiting scheme',
    harmful_work: 'Harmful or illegal work',
    bad_taste: 'Bad taste',
    discriminatory: 'Shuts people out',
    first_in_person: 'New account, first in-person listing',
};
export const flagLabel = (f) => FLAG_LABELS[f] || String(f).replace(/_/g, ' ');

// --- reads ---------------------------------------------------------------------
export const listOpenWork = async ({ kind = null, theme = null, remote = null, limit = 300 } = {}) =>
    softRead(supabase.rpc('list_open_work', { p_kind: kind, p_theme: theme, p_remote: remote, p_limit: limit }), []);
export const getWorkRecord = async (userId) => softRead(supabase.rpc('get_work_record', { p_user_id: userId }), null);
export const myWorkTodo = async () => softRead(supabase.rpc('my_work_todo'), { confirm: [], review: [] });

// --- the Work Record -------------------------------------------------------------
export const confirmWorkDone = async (id, { paid = null, problem = null } = {}) =>
    unwrap(await supabase.rpc('confirm_work_done', { p_id: id, p_paid: paid, p_problem: problem || null }));
export const reviewWork = async (id, { wouldAgain, tags = [], note = '', safetyNote = '' }) =>
    unwrap(await supabase.rpc('review_work', {
        p_completion_id: id, p_would_again: wouldAgain, p_tags: tags, p_note: note || null, p_safety_note: safetyNote || null,
    }));
export const vouchCharacter = async (userId, note) => unwrap(await supabase.rpc('vouch_character', { p_user_id: userId, p_note: note }));
export const unvouchCharacter = async (userId) => unwrap(await supabase.rpc('unvouch_character', { p_user_id: userId }));
export const setListingGood = async (type, id, theme, helps) =>
    unwrap(await supabase.rpc('set_listing_good', { p_type: type, p_id: id, p_theme: theme || null, p_helps: helps || null }));

// --- Listing Stewards --------------------------------------------------------------
export const myStewardStatus = async () => softRead(supabase.rpc('my_steward_status'), null);
export const joinStewards = async (answers) => unwrap(await supabase.rpc('join_listing_stewards', { p_answers: answers }));
export const leaveStewards = async () => unwrap(await supabase.rpc('leave_listing_stewards'));
export const stewardQueue = async () => unwrap(await supabase.rpc('steward_queue', { p_limit: 20 })) || [];
export const stewardVote = async (type, id, choice, note) =>
    unwrap(await supabase.rpc('steward_vote', { p_type: type, p_id: id, p_choice: choice, p_note: note || null }));

// --- work from other sites (switch: open_work_outside) ----------------------------
// Outside listings carry outside: true, their credit and the link back.
export const listOutsideWork = async ({ kind = null, theme = null, remote = null, limit = 300 } = {}) =>
    (await softRead(supabase.rpc('list_outside_work', { p_kind: kind, p_theme: theme, p_remote: remote, p_limit: limit }), []))
        .map((w) => ({ ...w, outside: true, deadline: w.ends_at, reward: w.paid ? 'Paid, on their site' : 'Volunteer', poster_name: w.org_name || w.credit }));
export const reportOutside = async (id, reason, details) =>
    unwrap(await supabase.rpc('report_outside_listing', { p_id: id, p_reason: reason, p_details: details || null }));

// --- work alerts (saved searches) ----------------------------------------------------
export const myWorkAlerts = async () => softRead(supabase.rpc('my_work_alerts'), []);
export const saveWorkAlert = async ({ name, kinds = [], theme = null, place = 'any', words = null, near = null, radiusKm = 50 }) =>
    unwrap(await supabase.rpc('save_work_alert', {
        p_name: name, p_kinds: kinds, p_theme: theme, p_place: place, p_words: words || null,
        p_near_lat: near?.lat ?? null, p_near_lng: near?.lng ?? null, p_radius_km: radiusKm,
    }));
export const deleteWorkAlert = async (id) => unwrap(await supabase.rpc('delete_work_alert', { p_id: id }));

// --- finding work ------------------------------------------------------------------
// Distance on Earth in km (for "Near me").
export const kmBetween = (a, b) => {
    const r = (d) => (d * Math.PI) / 180;
    const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
};
// Words typed in the search box: every word must appear somewhere in the listing.
export const matchesWords = (w, query) => {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = [w.title, w.summary, w.helps, w.city, w.country, w.org_name, w.poster_name, ...(w.skills || [])].join(' ').toLowerCase();
    return words.every((x) => hay.includes(x));
};
// How many of a member's skills a listing asks for (or mentions).
export const skillMatches = (w, mySkills = []) => {
    const mine = (mySkills || []).map((s) => String(s).toLowerCase().trim()).filter((s) => s.length >= 2);
    if (!mine.length) return 0;
    const tags = (w.skills || []).map((s) => String(s).toLowerCase());
    const text = `${w.title} ${w.summary || ''}`.toLowerCase();
    return mine.filter((s) => tags.includes(s) || text.includes(s)).length;
};

export const reportListing = async (kind, id, reason, details) => (kind === 'role'
    ? unwrap(await supabase.rpc('report_role', { p_role_id: id, p_reason: reason, p_details: details || null }))
    : unwrap(await supabase.rpc('report_mission', { p_mission_id: id, p_reason: reason, p_details: details || null })));

// --- opening a listing in its own page ---------------------------------------------
// Missions, gigs, roles and shifts open on the page that already handles
// claiming, applying and signing up; tasks open on their idea's plan.
const ITEM_PAGE = {
    mission: { page: 'missions', key: 'woi_open_mission_id', event: 'woi-open-mission' },
    gig: { page: 'missions', key: 'woi_open_mission_id', event: 'woi-open-mission' },
    role: { page: 'opportunities', key: 'woi_open_role_id', event: 'woi-open-role' },
    shift: { page: 'volunteer', key: 'woi_open_event_id', event: 'woi-open-event' },
};
export const openListing = (item, setCurrentPage) => {
    if (item.kind === 'task') {
        if (!item.idea_id) return;
        try {
            window.history.pushState({}, '', `/?idea=${encodeURIComponent(item.idea_id)}`);
            window.dispatchEvent(new PopStateEvent('popstate'));
        } catch { /* ignore */ }
        return;
    }
    const link = ITEM_PAGE[item.kind];
    if (!link) return;
    try { localStorage.setItem(link.key, item.id); } catch { /* private mode */ }
    setCurrentPage(link.page);
    setTimeout(() => window.dispatchEvent(new Event(link.event)), 0);
};

// Pins for the shared globe (src/components/missions/MissionGlobe.jsx): it knows
// "mission" pins (coloured by volunteer / reward / paid) and "event" pins.
export const toPin = (w) => ({
    pin_type: w.kind === 'shift' ? 'event' : 'mission',
    id: w.id,
    title: w.title,
    subtitle: w.helps || w.summary || '',
    category: w.category,
    kind: w.kind === 'shift' ? w.category : (w.sub_kind || 'volunteer'),
    lat: w.lat,
    lng: w.lng,
    city: w.city,
    starts_at: w.starts_at,
    deadline: w.deadline,
    reward: w.reward,
    spots_left: w.spots_left,
    is_seed: w.is_seed,
    work: w,
});

// A portable copy of a Work Record, shaped like an Open Badges 3.0 /
// Verifiable Credential 2.0 document. Unsigned for now: signing comes with
// the decentralized wave.
export const exportRecord = (record) => ({
    '@context': ['https://www.w3.org/ns/credentials/v2', 'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json'],
    type: ['VerifiableCredential', 'OpenBadgeCredential'],
    issuer: { id: 'https://worldofideas.earth', type: ['Profile'], name: 'World of Ideas' },
    validFrom: new Date().toISOString(),
    name: `${record.name || 'Member'}'s Work Record`,
    credentialSubject: {
        type: ['AchievementSubject'],
        id: `https://worldofideas.earth/?profile=${record.user_id}`,
        achievement: {
            type: ['Achievement'],
            name: 'World of Ideas Work Record',
            description: `${record.stats?.jobs || 0} confirmed jobs, ${record.stats?.hours || 0} hours.`,
            criteria: { narrative: 'Each job was confirmed by the person who posted it and by the person who did it.' },
        },
        result: [
            { type: ['Result'], value: String(record.stats?.jobs || 0), resultDescription: 'confirmed jobs' },
            { type: ['Result'], value: `${record.would_again?.yes || 0} of ${record.would_again?.total || 0}`, resultDescription: 'would work with again' },
        ],
        skills: (record.skills || []).map((s) => ({ name: s.skill, vouches: s.vouches })),
        jobs: (record.jobs || []).map((j) => ({ kind: j.kind, title: j.title, date: j.done_at, place: j.city || null })),
    },
});
