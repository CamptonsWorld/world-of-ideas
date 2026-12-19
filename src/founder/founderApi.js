// Founder inbox, report-brigade decisions and the daily briefing. The rules
// live in the database: supabase/migrations/20261224100000_founder_inbox.sql.
import { supabase } from '../supabaseClient';

const clean = (error) => String(error?.message || 'Something went wrong. Please try again.')
    .replace(/^forbidden:\s*/i, '')
    .replace(/^./, (c) => c.toUpperCase());

const rpc = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};

export const LANES = {
    briefing: { label: 'Briefing', color: '#6c5ce7' },
    brigade: { label: 'Report brigades', color: '#c44a35' },
    safety: { label: 'Safety', color: '#d63031' },
    appeals: { label: 'Appeals', color: '#e17055' },
    identity: { label: 'Identity', color: '#0984e3' },
    roles: { label: 'Paid roles', color: '#00a37a' },
    ideas: { label: 'Ideas to review', color: '#b8860b' },
    people: { label: 'People', color: '#636e72' },
};
export const LANE_ORDER = ['briefing', 'brigade', 'safety', 'appeals', 'identity', 'roles', 'ideas', 'people'];

export const URGENCY = {
    3: { label: 'Today', tone: 'red' },
    2: { label: 'This week', tone: 'amber' },
    1: { label: 'When you can', tone: 'calm' },
};

// Plain-language reasons a burst of reports looks coordinated.
export const SIGNAL_LABELS = {
    burst: 'Many reports in a short burst',
    new_accounts: 'Mostly accounts under 30 days old',
    low_accuracy: 'Reporters whose reports are usually dismissed',
    targets_author: 'Same people reported this author\'s other posts',
    connected: 'Reporters follow each other or share a club',
};

export async function fetchInbox(limit = 300) {
    const [inbox, summary] = await Promise.all([
        rpc('founder_inbox', { p_limit: limit }),
        rpc('founder_inbox_summary', {}),
    ]);
    if (!inbox.success) return { success: false, reason: inbox.reason, items: [], summary: null };
    const items = (inbox.data || []).slice().sort((a, b) => (b.urgency - a.urgency)
        || (new Date(a.waiting_since || 0) - new Date(b.waiting_since || 0)));
    return { success: true, items, summary: summary.success ? summary.data : null };
}

export async function fetchLatestBriefing() {
    const { data, error } = await supabase.from('daily_briefings')
        .select('*').order('for_date', { ascending: false }).limit(1).maybeSingle();
    if (error) return { success: false, reason: clean(error), briefing: null };
    return { success: true, briefing: data };
}

export async function refreshBriefing() {
    const res = await rpc('refresh_daily_briefing', {});
    return res.success ? { success: true, briefing: res.data } : res;
}

// decision: 'protect' (keep it up, dismiss the reports, shield it) | 'not_brigade'
export const decideBrigade = (brigadeId, decision, notes = null, days = 30) =>
    rpc('decide_brigade', { p_brigade_id: brigadeId, p_decision: decision, p_notes: notes, p_days: days });

export const protectTarget = (targetType, targetId, days = 30, reason = null) =>
    rpc('protect_target', { p_target_type: targetType, p_target_id: String(targetId), p_days: days, p_reason: reason });

export const waited = (ts) => {
    if (!ts) return '';
    const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
    if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
};
