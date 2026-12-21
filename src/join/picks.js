// "What can you help with?": picks the three things to join at the top of Home.
// Only real, open things count: missions, volunteer days and ideas that people
// posted. Demo rows (is_seed) are never offered. Pure functions, no React, so
// `npm run test:join-first` runs the same code.
import { distanceKm } from '../utils/geo.js';

/** What people can say they'd help with, and the mission types each one covers. */
export const HELP_WITH = [
    { id: 'cleanup', emoji: '🧹', cats: ['cleanup', 'planting', 'water', 'wildlife'] },
    { id: 'neighbors', emoji: '🤝', cats: ['food', 'care', 'health', 'animals', 'teach'] },
    { id: 'town', emoji: '🔧', cats: ['repair', 'build', 'energy', 'civic', 'research'] },
    { id: 'home', emoji: '💻', cats: ['outreach', 'translate', 'design', 'other'] },
];
const GROUP_OF = Object.fromEntries(HELP_WITH.flatMap((h) => h.cats.map((c) => [c, h.id])));
export const helpGroupOf = (category, inPerson = false) => {
    const group = GROUP_OF[category] || 'home';
    return group === 'home' && inPerson ? 'neighbors' : group;
};

/** How close counts as "near you". Same as the Globe's list. */
export const NEAR_KM = 50;
const DAY = 864e5;
const TAKEN = ['claimed', 'submitted', 'approved', 'rejected'];

// Remote missions you still do with your hands, on your own street: a litter
// pick needs no meeting place, so it is posted as "remote".
const isHandsOn = (category) => helpGroupOf(category) !== 'home';

/** One mission as a pick, or null when it can't be joined (demo, full, over, mine). */
export function missionPick(m, { origin = null, userId = null, now = Date.now() } = {}) {
    if (!m || m.is_seed !== false || m.status !== 'open' || m.kind === 'paid') return null;
    if (userId && m.creator_id === userId) return null;
    if (TAKEN.includes(m.my_status)) return null;
    const spotsLeft = Math.max(0, (Number(m.slots) || 0) - (Number(m.taken) || 0));
    const ends = m.deadline ? new Date(m.deadline).getTime() : null;
    if (!spotsLeft || (ends && ends <= now)) return null;
    const km = !m.is_remote && origin ? distanceKm(origin, m) : null;
    const where = m.is_remote ? (isHandsOn(m.category) ? 'yours' : 'online') : km != null && km <= NEAR_KM ? 'near' : 'away';
    return {
        kind: 'mission', id: m.id, title: m.title, text: m.description || '', category: m.category, group: helpGroupOf(m.category, !m.is_remote),
        where, km, place: [m.place_name, m.city].filter(Boolean).join(', '), effort: m.effort, ends,
        startsAt: null, joined: Number(m.taken) || 0, by: m.creator_name || '', adultsOnly: !m.is_remote, slots: Number(m.slots) || 1,
    };
}

/** One volunteer day as a pick, or null. Rows come straight from volunteer_events. */
export function eventPick(e, { origin = null, userId = null, now = Date.now() } = {}) {
    if (!e || e.is_seed !== false || (e.status && e.status !== 'scheduled')) return null;
    if (userId && e.organizer_id === userId) return null;
    if (e.my_status && ['going', 'waitlist', 'attended'].includes(e.my_status)) return null;
    const starts = new Date(e.starts_at).getTime();
    if (!(starts > now)) return null;
    const km = !e.is_online && origin ? distanceKm(origin, e) : null;
    return {
        kind: 'event', id: e.id, title: e.title, text: e.description || '', category: e.kind, group: helpGroupOf(e.kind, !e.is_online),
        where: e.is_online ? 'online' : km != null && km <= NEAR_KM ? 'near' : 'away', km,
        place: [e.place_name, e.city].filter(Boolean).join(', '), effort: null, ends: e.ends_at ? new Date(e.ends_at).getTime() : null,
        startsAt: starts, joined: Number(e.going) || 0, by: '', adultsOnly: !e.is_online, slots: Number(e.spots) || 0,
    };
}

/** An idea to join in on. Only used when missions and volunteer days run short. */
export function ideaPick(i, { userId = null } = {}) {
    if (!i || i.is_seed !== false || i.held_at || i.stage === 'paused' || i.stage === 'done') return null;
    if (userId && String(i.author_id || '') === String(userId)) return null;
    return {
        kind: 'idea', id: i.id, title: i.title, text: i.body || i.description || i.problem || '', category: 'other', group: null,
        where: 'online', km: null, place: '', effort: null, ends: null, startsAt: null, joined: 0, by: i.author || i.author_name || '', adultsOnly: false, slots: 0,
        votes: Number(i.votes) || 0,
    };
}

/** Bigger is better: close by first, then small, then soon, then company. */
export function scorePick(p, now = Date.now()) {
    if (p.kind === 'idea') return -50 + Math.min(10, p.votes || 0);
    let s = { near: 100, yours: 60, online: 40, away: 0 }[p.where] || 0;
    if (p.kind === 'event') s += 15;
    if (p.km != null && p.where === 'near') s += 10 * (1 - p.km / NEAR_KM);
    s += { hour: 8, day: 3, week: 0 }[p.effort] ?? 4;
    const soon = p.startsAt || p.ends;
    if (soon) s += Math.max(0, 6 - (soon - now) / DAY / 7);
    return s + Math.min(6, Math.log(1 + p.joined) * 2);
}

/** Best first, but taking turns between kinds of help so three cards never look alike. */
export function orderPicks(picks, now = Date.now()) {
    const left = picks.map((p) => ({ p, s: scorePick(p, now) }))
        .sort((a, b) => b.s - a.s || String(a.p.title).localeCompare(String(b.p.title)));
    const out = [];
    const used = {};
    while (left.length) {
        let best = 0;
        const worth = (x) => x.s - 30 * (used[x.p.group] || 0);
        for (let i = 1; i < left.length; i += 1) if (worth(left[i]) > worth(left[best])) best = i;
        const [{ p }] = left.splice(best, 1);
        used[p.group] = (used[p.group] || 0) + 1;
        out.push(p);
    }
    return out;
}

/**
 * The three to show. `help` narrows to one kind; when that kind has fewer than
 * three, others fill the row and `matched` says how many really fit, so the page
 * can say so. `turn` walks through the rest ("Show three others").
 */
export function pickThree({ missions = [], events = [], ideas = [], origin = null, help = null, turn = 0, userId = null, now = Date.now() } = {}) {
    const opts = { origin, userId, now };
    let doable = [...missions.map((m) => missionPick(m, opts)), ...events.map((e) => eventPick(e, opts))].filter(Boolean);
    // "Near them or online": far-away in-person things only fill a gap once we know the town.
    const close = doable.filter((p) => p.where !== 'away');
    if (origin && close.length >= 3) doable = close;
    const spare = ideas.map((i) => ideaPick(i, opts)).filter(Boolean);
    const all = orderPicks(doable, now);
    const fit = help ? all.filter((p) => p.group === help) : all;
    const rest = help ? all.filter((p) => p.group !== help) : [];
    const list = [...fit, ...rest];
    if (list.length < 3) list.push(...orderPicks(spare, now).slice(0, 12));
    if (list.length <= 3) return { picks: list, matched: Math.min(fit.length, 3), total: list.length, more: false };
    const pages = Math.ceil(list.length / 3);
    const page = ((turn % pages) + pages) % pages;
    const picks = list.slice(page * 3, page * 3 + 3);
    for (let i = 0; picks.length < 3; i += 1) picks.push(list[i]);
    return { picks, matched: page === 0 ? Math.min(fit.length, 3) : picks.filter((p) => !help || p.group === help).length, total: list.length, more: true };
}

/** Members who signed up before this keep the full menu they already know. */
export const SHORT_MENU_FROM = Date.parse('2026-12-22T00:00:00Z');

/**
 * Who gets the short menu and the quiet Home (no banners or full feed): visitors, and
 * members who signed up after the change and have not joined anything yet.
 */
export function isNewcomer({ signedIn = false, createdAt = null, staff = false, joined = false, fullMenu = false } = {}) {
    if (fullMenu) return false;
    if (!signedIn) return true;
    if (staff || joined) return false;
    const born = createdAt ? new Date(createdAt).getTime() : NaN;
    return Number.isFinite(born) && born >= SHORT_MENU_FROM;
}

/** The next few days to offer for "pick a day": today, tomorrow, then the weekend. */
export function dayChoices(now = new Date(), until = null) {
    const at = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12);
    const days = [at(0), at(1)];
    for (let n = 2; n <= 8 && days.length < 4; n += 1) if ([0, 6].includes(at(n).getDay())) days.push(at(n));
    return days.filter((d) => !until || d.getTime() <= until);
}
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsStamp = (t) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, '');
/** A calendar file: an all-day entry for a picked day, or the real times of a volunteer day. */
export function calendarFile({ id, title, link, place, day = null, startsAt = null, endsAt = null, now = Date.now() }) {
    const next = (key) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + 1, 12)).replace(/-/g, ''); };
    const when = startsAt
        ? [`DTSTART:${icsStamp(startsAt)}`, `DTEND:${icsStamp(endsAt || startsAt + 36e5)}`]
        : [`DTSTART;VALUE=DATE:${day.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${next(day)}`];
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//World of Ideas//Join//EN', 'BEGIN:VEVENT', `UID:${id}@worldofideas.earth`, `DTSTAMP:${icsStamp(now)}`,
        ...when, `SUMMARY:${icsText(title)}`, ...(place ? [`LOCATION:${icsText(place)}`] : []), `DESCRIPTION:${icsText(link)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
