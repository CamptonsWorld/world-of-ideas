// "Your to-dos" on the You screen: everything a member has on, from my_todos()
// (supabase/migrations/20270105800000_follow_through_nudges.sql). Proof waiting
// on them comes first, then whatever is due soonest.
import { supabase } from '../supabaseClient';

// Null when the database can't answer yet (for example before the migration
// runs), so the screen can fall back to the plan-task list.
export async function getMyTodos() {
    try {
        const { data, error } = await supabase.rpc('my_todos');
        if (error) return null;
        return Array.isArray(data) ? data : [];
    } catch {
        return null;
    }
}

const DAY = 864e5;

// A short "when" for one to-do, e.g. "Due in 2 days", "Starts Sat, Jan 16".
export function todoWhen(t, now = Date.now()) {
    if (!t?.due_at) return '';
    const at = new Date(t.due_at).getTime();
    if (Number.isNaN(at)) return '';
    if (t.kind === 'event' || t.kind === 'big_day') {
        return `Starts ${new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
    }
    if (String(t.kind).startsWith('confirm_')) return at < now ? 'Waiting more than 2 days' : 'Waiting on you';
    const days = Math.ceil((at - now) / DAY);
    if (at < now) return 'Past due';
    if (days <= 1) return 'Due within a day';
    return `Due in ${days} days`;
}
