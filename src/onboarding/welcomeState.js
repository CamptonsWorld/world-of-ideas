// What the welcome knows, shared by the welcome and Home: the topics someone
// picked, whether they have been through it, and (for a visitor) the ideas,
// groups and people they chose before they had an account.
//
// A visitor's choices stay on this device and are never sent anywhere. Once they
// join, Onboarding.jsx makes them real (applyGuestPicks in api.js) and clears them.
import { useSyncExternalStore } from 'react';

const KEY = 'woi_welcome_guest_v1';
const BLANK = { interests: [], finished: false, ideas: [], clubs: [], people: [] };
const readGuest = () => {
    try { return { ...BLANK, ...(JSON.parse(localStorage.getItem(KEY) || 'null') || {}) }; } catch { return BLANK; }
};

let state = readGuest();
const listeners = new Set();
const set = (next) => { state = next; listeners.forEach((fn) => fn()); };
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export const useWelcome = () => useSyncExternalStore(subscribe, () => state);

/** A visitor's change: kept on this device. */
export function updateGuest(patch) {
    set({ ...state, ...patch });
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

/** Adds or removes one idea, club or person from a visitor's list. */
export function toggleGuest(list, item) {
    const have = state[list].some((x) => String(x.id) === String(item.id));
    updateGuest({ [list]: have ? state[list].filter((x) => String(x.id) !== String(item.id)) : [...state[list], { id: item.id, name: item.name }].slice(-12) });
}

/** A member's topics and whether they are done, from their account. */
export const setMember = ({ interests = [], finished = false }) => set({ ...BLANK, interests, finished });
/** Signed out: back to what this device remembers. */
export const setVisitor = () => set(readGuest());

/** The choices waiting to be made real, or null. */
export function pendingGuest() {
    const g = readGuest();
    return g.interests.length || g.ideas.length || g.clubs.length || g.people.length ? g : null;
}
export const clearGuest = () => { try { localStorage.removeItem(KEY); } catch { /* private mode */ } };
