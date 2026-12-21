// Hours That Count. Talks to supabase/migrations/20270106000000_hours_that_count.sql.
// Door, card and record calls need no account. They answer {ok: false, error}
// for a wrong code; words.js has the sentence for each error.
import { supabase } from '../supabaseClient';

const clean = (m) => {
    const raw = String(m || 'Something went wrong').replace(/^ERROR:\s*/i, '');
    return raw.charAt(0).toUpperCase() + raw.slice(1);
};
const call = async (fn, args = {}) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw new Error(clean(error.message));
    return data;
};

// Coordinators (signed in)
export const myGroups = async () => (await call('hours_my_groups')) || [];
export const saveGroup = (id, p) => call('hours_group_save', { p_id: id || null, p });
export const groupBoard = (group, month) => call('hours_group_board', { p_group: group, p_month: month || null });
export const addCoordinator = (group, handle) => call('hours_add_coordinator', { p_group: group, p_handle: handle });
export const removeCoordinator = (group, user) => call('hours_remove_coordinator', { p_group: group, p_user: user });
export const newDoorCode = (group) => call('hours_new_door_code', { p_group: group });
export const addVolunteer = (group, name) => call('hours_add_volunteer', { p_group: group, p_name: name });
export const newCard = (volunteer) => call('hours_new_card', { p_volunteer: volunteer });
export const addEntry = (volunteer, date, minutes, activity) => call('hours_add_entry', { p_volunteer: volunteer, p_date: date, p_minutes: minutes, p_activity: activity });
export const setMinutes = (entry, minutes) => call('hours_set_minutes', { p_entry: entry, p_minutes: minutes });
export const confirmHours = (entries, saw) => call('hours_confirm', { p_entries: entries, p_saw: saw });
export const voidEntry = (entry, reason) => call('hours_void', { p_entry: entry, p_reason: reason });

// Anyone
export const places = async (state) => (await call('hours_places', { p_state: state || null })) || [];
export const door = (code) => call('hours_door', { p_code: code });
export const doorJoin = (code, name) => call('hours_door_join', { p_code: code, p_name: name });
export const doorTap = (code, card, activity) => call('hours_door_tap', { p_code: code, p_card: card, p_activity: activity || '' });
export const cardHours = (card) => call('hours_card', { p_card: card });
export const makeRecord = (card, month) => call('hours_make_record', { p_card: card, p_month: month });
export const checkRecord = (code) => call('hours_check_record', { p_code: code });
export const forgetMe = (card) => call('hours_forget_me', { p_card: card, p_sure: true });

export const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// 8 to 12 characters in groups of four, easier to read out loud.
export const prettyCode = (c) => cleanCode(c).replace(/(.{4})(?=.)/g, '$1-');

const base = () => `${window.location.origin}/?page=hours`;
export const doorLink = (code) => `${base()}&door=${encodeURIComponent(code)}`;
export const checkLink = (code) => `${base()}&check=${encodeURIComponent(code)}`;
// After the #, so a card code never reaches a server log or our analytics.
export const cardLink = (code) => `${base()}#card=${encodeURIComponent(code)}`;

// Cards a volunteer chose to keep on their own phone.
const KEY = 'woi_hours_cards';
export const savedCards = () => {
    try {
        const list = JSON.parse(localStorage.getItem(KEY) || '[]');
        return Array.isArray(list) ? list.filter((c) => typeof c === 'string') : [];
    } catch { return []; }
};
export const saveCard = (code) => {
    const next = [...new Set([...savedCards(), cleanCode(code)])].slice(-10);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
};
export const dropCard = (code) => {
    const next = savedCards().filter((c) => c !== cleanCode(code));
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
};
