// The shared events calendar. Talks to the functions in
// supabase/migrations/20261231880000_events_calendar.sql.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

// /?cal=<id> links land on the Calendar page with this entry open.
export const OPEN_CAL_KEY = 'woi_open_cal_id';

export const ENTRY_KINDS = {
    meeting: { label: 'Meeting', emoji: '🗓️' },
    call: { label: 'Call', emoji: '📞' },
    workshop: { label: 'Workshop', emoji: '🛠️' },
    social: { label: 'Social', emoji: '🎉' },
    launch: { label: 'Launch', emoji: '🚀' },
    deadline: { label: 'Deadline', emoji: '⏳' },
    other: { label: 'Other', emoji: '✨' },
};

// What each row of the feed is, with the section colour it wears.
export const SOURCES = {
    calendar: { label: 'Club or team', plural: 'Clubs and teams', tone: 'clubs' },
    volunteer: { label: 'Volunteer day', plural: 'Volunteer days', tone: 'volunteer' },
    mission: { label: 'Mission deadline', plural: 'Mission deadlines', tone: 'ranks' },
};

export const REPEATS = {
    none: 'Does not repeat',
    weekly: 'Every week',
    biweekly: 'Every 2 weeks',
    monthly: 'Every month',
};

export const listFeed = async ({ from, to, scope = 'all', groupId, missionId, ideaId, sources, eventId } = {}) =>
    unwrap(await supabase.rpc('calendar_feed', {
        p_from: from.toISOString(), p_to: to.toISOString(), p_scope: scope,
        p_group_id: groupId || null, p_mission_id: missionId || null, p_idea_id: ideaId || null,
        p_sources: sources && sources.length ? sources : null, p_event_id: eventId || null,
    })) || [];

export const getEntry = async (id) => {
    const now = Date.now();
    const rows = await listFeed({ from: new Date(now - 400 * 864e5), to: new Date(now + 400 * 864e5), eventId: id });
    // Repeating entries come back once per date: the next one is the useful one.
    return rows.find((r) => new Date(r.ends_at).getTime() >= now) || rows[rows.length - 1] || null;
};

export const listSchedulableSpaces = async () => unwrap(await supabase.rpc('list_schedulable_spaces')) || [];
export const getDetails = async (id) => (unwrap(await supabase.rpc('calendar_event_details', { p_event_id: id })) || [])[0] || null;
export const rsvp = async (id, status) => unwrap(await supabase.rpc('rsvp_calendar_event', { p_event_id: id, p_status: status }));
export const cancelEntry = async (id, reason) => unwrap(await supabase.rpc('cancel_calendar_event', { p_event_id: id, p_reason: reason || null }));
export const reportEntry = async (id, reason) => unwrap(await supabase.rpc('report_calendar_event', { p_event_id: id, p_reason: reason || '' }));

const fields = (f) => ({
    p_title: f.title, p_description: f.description, p_kind: f.kind,
    p_starts_at: f.startsAt, p_ends_at: f.endsAt, p_all_day: !!f.allDay, p_time_zone: f.timeZone || null,
    p_is_online: !!f.isOnline, p_city: f.isOnline ? null : f.city, p_place_name: f.isOnline ? null : f.placeName,
    p_spots: f.spots ? Number(f.spots) : null,
    p_repeat_rule: f.repeat || 'none', p_repeat_until: f.repeat && f.repeat !== 'none' ? f.repeatUntil : null,
    p_address: f.isOnline ? null : f.address, p_meeting_link: f.isOnline ? f.meetingLink : null,
});

export const createEntry = async (f) => unwrap(await supabase.rpc('create_calendar_event', {
    p_group_id: f.groupId || null, p_mission_id: f.missionId || null, p_idea_id: f.ideaId || null, ...fields(f),
}));
export const updateEntry = async (id, f) => unwrap(await supabase.rpc('update_calendar_event', { p_event_id: id, ...fields(f) }));

// --- Dates ---------------------------------------------------------------------------------
export const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// The 6-week grid a month view shows, Monday first.
export const monthGrid = (month) => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = addDays(first, -offset);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
};

const timeFmt = { hour: 'numeric', minute: '2-digit' };
export const timeLabel = (row) => {
    if (row.all_day || row.source === 'mission') return row.source === 'mission' ? 'Closes' : 'All day';
    return new Date(row.starts_at).toLocaleTimeString(undefined, timeFmt);
};
export const whenLabel = (row) => {
    const s = new Date(row.starts_at);
    const e = new Date(row.ends_at);
    const day = s.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    if (row.source === 'mission') return `Closes ${day}, ${s.toLocaleTimeString(undefined, timeFmt)}`;
    if (row.all_day) return `${day}, all day`;
    const to = sameDay(s, e) ? e.toLocaleTimeString(undefined, timeFmt) : e.toLocaleString(undefined, { ...timeFmt, weekday: 'short', month: 'short', day: 'numeric' });
    return `${day}, ${s.toLocaleTimeString(undefined, timeFmt)} to ${to}`;
};
export const whereLabel = (row) => {
    if (row.source === 'mission') return row.is_online ? 'Remote' : [row.place_name, row.city].filter(Boolean).join(', ');
    return row.is_online ? 'Online' : [row.place_name, row.city].filter(Boolean).join(', ');
};
// A club call is 'Club or team'; one made for a mission says so.
export const sourceLabel = (row) => (row.source === 'calendar' && row.mission_id && !row.group_id ? 'Mission' : SOURCES[row.source].label);

export const ownerLabel = (row) => row.group_name || row.mission_title || row.idea_title || '';

export const linkFor = (row) => {
    if (row.source === 'volunteer') return `/?event=${row.source_id}`;
    if (row.source === 'mission') return `/?mission=${row.source_id}`;
    return `/?cal=${row.source_id}`;
};

// --- Add to your own calendar (.ics) ------------------------------------------------------
const icsDate = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
const fold = (line) => {
    const out = [];
    for (let i = 0; i < line.length; i += 73) out.push((i ? ' ' : '') + line.slice(i, i + 73));
    return out.join('\r\n');
};

export const toIcs = (rows) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://worldofideas.earth';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//World of Ideas//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    rows.forEach((r) => {
        const end = r.source === 'mission' ? new Date(new Date(r.starts_at).getTime() + 30 * 60e3) : r.ends_at;
        lines.push('BEGIN:VEVENT',
            `UID:${r.item_key}@worldofideas.earth`,
            `DTSTAMP:${icsDate(new Date())}`,
            `DTSTART:${icsDate(r.starts_at)}`,
            `DTEND:${icsDate(end)}`,
            `SUMMARY:${icsText(r.source === 'mission' ? `Mission closes: ${r.title}` : r.title)}`,
            `DESCRIPTION:${icsText([ownerLabel(r), (r.description || '').slice(0, 500), origin + linkFor(r)].filter(Boolean).join('\n\n'))}`,
            `LOCATION:${icsText(whereLabel(r))}`,
            `URL:${origin}${linkFor(r)}`,
            'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n');
};

export const downloadIcs = (rows, name = 'world-of-ideas') => {
    const blob = new Blob([toIcs(rows)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.replace(/[^a-z0-9-]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'event'}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
