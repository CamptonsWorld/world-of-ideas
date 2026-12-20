// Direct messages: the inbox, message requests and who-can-message settings.
// The rules live in the database
// (supabase/migrations/20261231720000_dm_message_requests.sql); this file
// only reads and writes.
import { supabase } from '../supabaseClient';

const clean = (m) => String(m || 'Something went wrong. Please try again.')
    .replace(/^new row violates row-level security policy.*$/i, 'You can\'t send that.')
    .replace(/^permission denied.*$/i, 'You can\'t do that.');
const unwrap = ({ data, error }) => {
    if (error) throw new Error(clean(error.message));
    return data;
};

export const ALLOW_FROM = [
    { id: 'anyone', label: 'Anyone', hint: 'People you don\'t know land in Requests, one message, words only.' },
    { id: 'known', label: 'People I know', hint: 'People you follow, your connections, fellow club members and people you\'ve written to.' },
    { id: 'connections', label: 'Only my connections', hint: 'And people you\'ve already written to.' },
];

const PROFILE_COLUMNS = 'id, display_name, username, avatar_url, handle, is_verified';

// Every message you sent or got, grouped by the other person.
export async function fetchInbox(me, knownPeople = []) {
    const [msgs, perms] = await Promise.all([
        supabase.from('messages')
            .select('id, from_id, to_id, text, read, created_at, is_request, request_hidden, held_at')
            .or(`from_id.eq.${me},to_id.eq.${me}`)
            .order('created_at', { ascending: true })
            .limit(2000)
            .then(unwrap),
        supabase.from('message_permissions').select('other_id, status').eq('owner_id', me).then(unwrap),
    ]);
    const declined = new Set((perms || []).filter((p) => p.status === 'declined').map((p) => p.other_id));
    const byOther = new Map();
    for (const m of msgs || []) {
        const other = m.from_id === me ? m.to_id : m.from_id;
        if (!byOther.has(other)) byOther.set(other, []);
        byOther.get(other).push(m);
    }
    const ids = [...byOther.keys()];
    const people = new Map(knownPeople.filter((p) => p?.id).map((p) => [p.id, p]));
    const missing = ids.filter((id) => !people.has(id));
    if (missing.length) {
        const rows = await supabase.from('profiles').select(PROFILE_COLUMNS).in('id', missing.slice(0, 300)).then(unwrap);
        for (const r of rows || []) people.set(r.id, r);
    }
    return ids.map((otherId) => {
        const messages = byOther.get(otherId);
        const mine = messages.filter((m) => m.from_id === me);
        const theirs = messages.filter((m) => m.to_id === me);
        const incomingRequest = mine.length === 0 && theirs.some((m) => m.is_request);
        const kind = !incomingRequest ? 'chat'
            : declined.has(otherId) ? 'declined'
                : theirs.filter((m) => m.is_request).every((m) => m.request_hidden) ? 'hidden' : 'request';
        return {
            otherId,
            other: people.get(otherId) || { id: otherId, display_name: 'Someone' },
            messages,
            last: messages[messages.length - 1],
            kind,
            waiting: theirs.length === 0 && mine.length > 0 && mine.every((m) => m.is_request),
            unread: theirs.filter((m) => !m.read && !m.is_request).length,
        };
    }).sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));
}

export const fetchPerson = async (id) => unwrap(await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle());

// What happens if you write to them now: open, request, waiting, closed, blocked, self.
export const dmStatus = async (otherId) => unwrap(await supabase.rpc('dm_status', { p_user: otherId }));
export const requestContext = async (otherId) => unwrap(await supabase.rpc('message_request_context', { p_other: otherId }));
export const answerRequest = async (otherId, accept) => unwrap(await supabase.rpc('answer_message_request', { p_from: otherId, p_accept: accept }));

export async function blockPerson(me, otherId) {
    const { error } = await supabase.from('user_blocks').insert({ blocker_id: me, blocked_id: otherId });
    if (error && !/duplicate|unique/i.test(error.message)) throw new Error(clean(error.message));
}

export const markRead = async (me, otherId) => {
    await supabase.from('messages').update({ read: true })
        .eq('from_id', otherId).eq('to_id', me).eq('read', false).eq('is_request', false);
};

export const sendMessage = async (me, otherId, text) => unwrap(await supabase.from('messages')
    .insert({ from_id: me, to_id: otherId, text })
    .select('id, from_id, to_id, text, read, created_at, is_request, request_hidden, held_at')
    .single());

export async function fetchSettings(me) {
    const row = await supabase.from('dm_settings').select('allow_from, filter_requests').eq('user_id', me).maybeSingle().then(unwrap);
    return row || { allow_from: 'anyone', filter_requests: true };
}
export const saveSettings = async (me, patch) => unwrap(await supabase.from('dm_settings')
    .upsert({ user_id: me, ...patch }, { onConflict: 'user_id' }).select('allow_from, filter_requests').single());
