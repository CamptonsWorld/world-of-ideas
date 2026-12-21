// Reports from the app. The rules (one open report per person per thing, rate
// limits, escalation, who can act) live in the database:
// supabase/migrations/20261219150000_moderation_queue.sql and
// 20261221000000_trust_and_safety.sql. The staff side is src/safety/.
import { supabase } from '../supabaseClient';

// The database maps each reason to a rule category by its wording
// (woi_report_category in 20261221000000_trust_and_safety.sql), so keep the
// key words (threat, doxxing, child, self-harm...) when renaming.
export const REPORT_REASONS = [
    'Spam',
    'Harassment or bullying',
    'Hate speech',
    'Threat of violence',
    'Sharing private info (doxxing)',
    'Scam or fraud',
    'Outside fundraising or money ask',
    'Sexual content',
    'Child safety',
    'Self-harm or suicide concern',
    'Misinformation',
    'Copyright or stolen idea',
    'Banned person back with a new account',
    'Something else',
];

// Extra words shown under a reason when it is picked.
export const REASON_NOTES = {
    'Threat of violence': 'If someone is in immediate danger, call 911 or your local emergency number first.',
    'Outside fundraising or money ask': 'For links to GoFundMe-style pages or asks to send money by Venmo, Cash App, PayPal or Zelle. If it looks like a fake cause, pick Scam or fraud instead.',
    'Child safety': 'We hide the post at once and staff are alerted. If a child is in danger, call 911. You can also report to NCMEC at report.cybertip.org.',
    'Self-harm or suicide concern': "We'll privately send them support resources. This never counts against them. If they're in immediate danger, call 911.",
    'Sharing private info (doxxing)': "If it's your own information, say so in the details and we'll act faster.",
    'Banned person back with a new account': 'Say who you think they were before, and why, in the details.',
};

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
    clubPost: 'group_post',
    clubChat: 'group_chat_message',
    ideaChat: 'chat_message',
    directMessage: 'message',
    agent: 'agent',
    agentPost: 'agent_post',
    agentSignal: 'agent_signal',
    agentSuggestion: 'agent_suggestion',
    agentMessage: 'agent_message',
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
