// Volunteer events, sign-ups and check-in. Talks to the functions in
// supabase/migrations/20261222000000_volunteer_events.sql.
import { supabase } from '../../supabaseClient';
import { setEventLocation } from '../missions/api';
import { geocodeCity } from '../missions/geocode';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

// What each kind of event is called, and the starter text the host form fills
// in for "what to bring" and "safety notes". Organizers can change both.
export const EVENT_KINDS = {
    cleanup: {
        label: 'Cleanup', emoji: '🧹',
        bring: 'Water, closed shoes, sun protection. Gloves, bags and grabbers are provided.',
        safety: 'Gloves on the whole time. Leave needles, broken glass and anything that looks hazardous where it is and tell the organizer.',
        extra: [
            'Ask the city or park office whether you need a permit, and where full bags can be left for pickup.',
            'Bring a sharps container and a first-aid kit, and agree on who handles hazards (usually: nobody, call it in).',
            'Weigh or count the bags at the end. It makes great proof.',
        ],
    },
    planting: {
        label: 'Planting', emoji: '🌱',
        bring: 'Water, work gloves, closed shoes and clothes that can get muddy.',
        safety: 'Utility lines are marked before we dig. Lift with your legs, and take breaks in the shade.',
        extra: [
            'Get the landowner\u2019s permission in writing, and request utility locates (in the US, call 811) a few days before digging.',
            'Plan who waters the new plants for the first few weeks.',
            'Photograph before and after from the same spot.',
        ],
    },
    food: {
        label: 'Food share', emoji: '🥕',
        bring: 'A clean apron if you have one. Hair ties for long hair.',
        safety: 'Wash hands before handling food. Keep cold food cold, label allergens, and throw out anything you are unsure about.',
        extra: [
            'Check local food-handling rules. Many places allow sharing sealed or whole foods without a permit, but not cooked meals.',
            'Set up a handwashing station and keep a cooler with ice for perishables.',
            'Count how many people or households you served.',
        ],
    },
    repair: {
        label: 'Repair café', emoji: '🔧',
        bring: 'Your broken item and any parts or chargers that go with it. Fixers: your own tools.',
        safety: 'Unplug before opening anything. No repairs on mains wiring or gas appliances unless a qualified fixer is present.',
        extra: [
            'Ask owners to stay with their item and learn along the way.',
            'Have owners sign a simple note that repairs are done by volunteers at their own risk.',
            'Log each item: what it was, whether it was fixed, roughly how much it weighs.',
        ],
    },
    build: {
        label: 'Build day', emoji: '🔨',
        bring: 'Closed shoes, work gloves, water. Safety glasses are provided.',
        safety: 'Eye and ear protection with power tools. Only people who have been shown how use them.',
        extra: [
            'Name one person to run each power tool and keep everyone else out of the way.',
            'Check the plan with whoever owns the site and whether the build needs a permit.',
            'Keep a first-aid kit with bandages and eye wash at the work table.',
        ],
    },
    teach: {
        label: 'Workshop', emoji: '📚',
        bring: 'Something to take notes with. Laptops if you have one.',
        safety: 'Be kind, assume good faith, and ask before sharing anyone\u2019s photo or name.',
        extra: [
            'Share slides or notes on the idea afterwards so others can run it again.',
            'Leave time at the end for people to pick a task from the plan.',
        ],
    },
    care: {
        label: 'Community care', emoji: '🤝',
        bring: 'Comfortable clothes and patience.',
        safety: 'Work in pairs. Never be alone with a child or a vulnerable adult, and follow the host organization\u2019s rules.',
        extra: [
            'Partner with an organization that already serves the people you want to help, and follow their safeguarding rules.',
            'Check whether volunteers need a background check for this kind of work.',
            'Respect privacy: no photos of the people you help unless they clearly agree.',
        ],
    },
    outreach: {
        label: 'Outreach', emoji: '📣',
        bring: 'Comfortable shoes, water, a charged phone.',
        safety: 'Go in pairs, in daylight. Stay on the doorstep, respect "no" and no-soliciting signs, and never go inside a home.',
        extra: [
            'Make a short script and a one-page flyer with the idea\u2019s link.',
            'Split into pairs with a map of streets, and agree on a time to meet back.',
            'Count doors knocked and conversations had.',
        ],
    },
    other: {
        label: 'Other', emoji: '✨',
        bring: '',
        safety: 'Meet in a public place. You can leave at any time, for any reason.',
        extra: [],
    },
};
export const kindInfo = (id) => EVENT_KINDS[id] || EVENT_KINDS.other;

// The organizer kit's checklist for every event.
export const KIT_STEPS = [
    {
        heading: 'Two weeks before',
        items: [
            'Pick a public place (a park, library or community center) and check you\u2019re allowed to use it.',
            'Set a realistic number of spots. You can always add more.',
            'Write what to bring and the safety notes. Ask a co-organizer to help on the day.',
            'Post the event on World of Ideas so people can sign up.',
        ],
    },
    {
        heading: 'The week before',
        items: [
            'Confirm the place and time. If anything changes, edit the event: everyone who signed up is told.',
            'Check the weather and have a plan B.',
            'Pack a first-aid kit, water, supplies, and the printed sign-in sheet.',
        ],
    },
    {
        heading: 'On the day',
        items: [
            'Arrive 30 minutes early and set up a sign-in table.',
            'Give a two-minute safety talk: where first aid is, what not to touch, and that anyone can leave at any time.',
            'Ask before taking photos of people. No photos of children without a parent\u2019s permission.',
            'Take photos of the result. They are your proof.',
        ],
    },
    {
        heading: 'Afterwards',
        items: [
            'Check people in on the event page within 14 days. Each hour pays them 10 impact points.',
            'Mark the event complete. With 3 or more people checked in, you earn 20 points for organizing.',
            'Post an update with photos and numbers on the idea, thank everyone, and announce the next one.',
            'Shred the paper sign-in sheet once people are checked in.',
        ],
    },
];

export const listEvents = async ({ scope = 'upcoming', city = null, online = null, ideaId = null, groupId = null, limit = 50, eventId = null } = {}) => {
    const rows = unwrap(await supabase.rpc('list_events', {
        p_scope: scope, p_city: city || null, p_online: online, p_idea_id: ideaId, p_group_id: groupId, p_limit: limit, p_event_id: eventId,
    })) || [];
    if (!rows.length) return rows;
    // list_events doesn't say which rows are demo; the table does. Real ones come first.
    const { data } = await supabase.from('volunteer_events').select('id').eq('is_seed', true).in('id', rows.map((r) => r.id));
    const demo = new Set((data || []).map((r) => r.id));
    return rows.map((r) => ({ ...r, is_seed: demo.has(r.id) })).sort((a, b) => Number(a.is_seed) - Number(b.is_seed));
};
export const getEvent = async (eventId) => (await listEvents({ eventId, limit: 1 }))[0] || null;
export const getEventPrivate = async (eventId) => {
    const rows = unwrap(await supabase.rpc('get_event_private', { p_event_id: eventId }));
    return (Array.isArray(rows) ? rows[0] : rows) || null;
};
export const getRoster = async (eventId) => unwrap(await supabase.rpc('get_event_roster', { p_event_id: eventId })) || [];
export const listHostableSpaces = async () => unwrap(await supabase.rpc('list_hostable_spaces')) || [];

const eventArgs = (f) => ({
    p_idea_id: f.ideaId || null, p_group_id: f.groupId || null, p_title: f.title, p_description: f.description,
    p_kind: f.kind, p_starts_at: f.startsAt, p_ends_at: f.endsAt, p_is_online: !!f.isOnline,
    p_city: f.isOnline ? null : f.city, p_place_name: f.isOnline ? null : f.placeName, p_spots: Number(f.spots) || 20,
    p_bring: f.bring, p_safety_notes: f.safetyNotes,
    p_address: f.isOnline ? null : f.address, p_meeting_link: f.isOnline ? f.meetingLink : null, p_contact_note: f.contactNote,
});
// Posts the event, or sends a new host's in-person event to a person to check
// first (supabase/migrations/20270107100000_ready_made_clubs.sql). Returns
// { id } for an event that is open now, or { checkId } for one that waits.
export const hostEvent = async (f) => {
    let saved = await supabase.rpc('host_event', eventArgs(f));
    // Before that migration has run, the older function posts it (or says why it can't).
    if (saved.error?.code === 'PGRST202') {
        saved = await supabase.rpc('create_event', eventArgs(f));
        if (!saved.error) saved = { data: { event_id: (Array.isArray(saved.data) ? saved.data[0] : saved.data)?.id } };
    }
    const made = unwrap(saved);
    // Put an in-person event on the Missions globe (rounded to about 1 km).
    if (made?.event_id && !f.isOnline) void placeOnGlobe(made.event_id, f.city);
    return { id: made?.event_id || null, checkId: made?.check_id || null };
};
// Best effort: the event is saved either way.
const placeOnGlobe = async (eventId, city) => {
    try { const p = await geocodeCity(city); if (p) await setEventLocation(eventId, p.lat, p.lng); } catch { /* it still shows in lists */ }
};
export const listEventChecks = async (scope = 'mine', groupId = null) => unwrap(await supabase.rpc('list_event_checks', { p_scope: scope, p_group_id: groupId })) || [];
export const reviewEventCheck = async (check, approve, note = null) => {
    const made = unwrap(await supabase.rpc('review_event_check', { p_check_id: check.id, p_approve: approve, p_note: note }));
    if (made?.event_id) void placeOnGlobe(made.event_id, check.city);
    return made;
};
export const withdrawEventCheck = async (id) => unwrap(await supabase.rpc('withdraw_event_check', { p_check_id: id }));
export const updateEvent = async (eventId, f) => unwrap(await supabase.rpc('update_event', {
    p_event_id: eventId, p_title: f.title, p_description: f.description, p_starts_at: f.startsAt, p_ends_at: f.endsAt,
    p_place_name: f.isOnline ? null : f.placeName, p_spots: Number(f.spots) || 20, p_bring: f.bring, p_safety_notes: f.safetyNotes,
    p_address: f.isOnline ? null : f.address, p_meeting_link: f.isOnline ? f.meetingLink : null, p_contact_note: f.contactNote,
}));
export const cancelEvent = async (eventId, reason) => unwrap(await supabase.rpc('cancel_event', { p_event_id: eventId, p_reason: reason || null }));
export const signUp = async (eventId) => unwrap(await supabase.rpc('sign_up_event', { p_event_id: eventId }));
export const cancelSignup = async (eventId) => unwrap(await supabase.rpc('cancel_signup', { p_event_id: eventId }));
export const checkIn = async (eventId, userId, hours) => unwrap(await supabase.rpc('check_in_volunteer', { p_event_id: eventId, p_user_id: userId, p_hours: hours ?? null }));
export const markNoShow = async (eventId, userId) => unwrap(await supabase.rpc('mark_no_show', { p_event_id: eventId, p_user_id: userId }));
export const completeEvent = async (eventId) => unwrap(await supabase.rpc('complete_event', { p_event_id: eventId }));

// --- Formatting ---
const dayFmt = { weekday: 'short', month: 'short', day: 'numeric' };
const timeFmt = { hour: 'numeric', minute: '2-digit' };
export const formatWhen = (startsAt, endsAt) => {
    const s = new Date(startsAt);
    const e = new Date(endsAt);
    const sameDay = s.toDateString() === e.toDateString();
    const day = s.toLocaleDateString(undefined, dayFmt);
    const from = s.toLocaleTimeString(undefined, timeFmt);
    const to = sameDay ? e.toLocaleTimeString(undefined, timeFmt) : `${e.toLocaleDateString(undefined, dayFmt)} ${e.toLocaleTimeString(undefined, timeFmt)}`;
    return `${day} · ${from} to ${to}`;
};
export const eventHours = (ev) => {
    const h = (new Date(ev.ends_at) - new Date(ev.starts_at)) / 36e5;
    return Math.min(8, Math.max(0.5, Math.round(h * 2) / 2));
};
export const whereLabel = (ev) => (ev.is_online ? 'Online' : [ev.place_name, ev.city].filter(Boolean).join(', '));

// Opens an event on the Volunteer page from anywhere (App.jsx also reads /?event=<id>).
export const OPEN_EVENT_KEY = 'woi_open_event_id';
export const openEventById = (eventId) => {
    if (!eventId) return;
    try {
        window.history.pushState({}, '', `/?event=${encodeURIComponent(eventId)}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
    } catch (_) { /* ignore */ }
};

// "Host an event" from a club page: the Volunteer page opens its form for that club.
const HOST_FOR_KEY = 'woi_host_event_for';
export const hostForClub = (club) => { try { sessionStorage.setItem(HOST_FOR_KEY, JSON.stringify({ groupId: club.id, city: club.place || '' })); } catch { /* the form lets them pick */ } };
export const peekHostFor = () => { try { return JSON.parse(sessionStorage.getItem(HOST_FOR_KEY) || 'null'); } catch { return null; } };
export const clearHostFor = () => { try { sessionStorage.removeItem(HOST_FOR_KEY); } catch { /* nothing kept */ } };
/** What to say after hostEvent(). */
export const hostedNotice = (saved) => (saved?.checkId ? 'Sent. A person checks a new host’s first in-person events, and we’ll tell you when it opens.' : 'Your event is posted. People can sign up now.');
