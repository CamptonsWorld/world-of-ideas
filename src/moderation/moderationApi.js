// Reports from the app and the staff moderation queue. The rules (one open
// report per person per thing, rate limits, who can act) live in the database:
// supabase/migrations/20261219150000_moderation_queue.sql.
import { supabase } from '../supabaseClient';

export const REPORT_REASONS = [
    'Spam',
    'Harassment or bullying',
    'Hate speech',
    'Sexual content',
    'Scam or fraud',
    'Misinformation',
    'Copyright or stolen idea',
    'Something else',
];

export const REPORT_DETAILS_MAX = 1000;

// Kinds of things people can report, as the database names them.
export const REPORTABLE = {
    idea: 'idea',
    ideaComment: 'idea_comment',
    discussion: 'discussion',
    discussionComment: 'discussion_comment',
    guide: 'guide',
    guideComment: 'guide_comment',
    club: 'group',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only saved rows (real ids) can be reported; optimistic local items can't yet.
export const isReportableId = (id) => UUID_RE.test(String(id || ''));

export async function submitContentReport({ targetType, targetId, reason, details }) {
    if (!isReportableId(targetId)) {
        return { success: false, reason: 'This is still saving. Try again in a moment.' };
    }
    const row = {
        target_type: targetType,
        target_id: String(targetId),
        reason: String(reason || '').trim(),
        details: details ? String(details).trim().slice(0, REPORT_DETAILS_MAX) : null,
        status: 'open',
    };
    if (!row.reason) return { success: false, reason: 'Pick a reason.' };
    const { error } = await supabase.from('reports').insert(row);
    if (!error) return { success: true };
    if (error.code === '23505') return { success: true, duplicate: true };
    if (error.code === 'P0429') return { success: false, reason: error.message.replace(/^rate limit:\s*/i, '') };
    return { success: false, reason: 'Could not send the report. Please try again.' };
}

export async function fetchModerationQueue(limit = 100) {
    const { data, error } = await supabase.rpc('moderation_queue', { p_limit: limit });
    if (error) return { success: false, reason: error.message, items: [] };
    return { success: true, items: data || [] };
}

export async function moderateTarget(targetType, targetId, action, notes = null) {
    const { data, error } = await supabase.rpc('moderate_target', {
        p_target_type: targetType,
        p_target_id: String(targetId),
        p_action: action,
        p_notes: notes || null,
    });
    if (error) return { success: false, reason: error.message };
    return { success: true, closed: data || 0 };
}
