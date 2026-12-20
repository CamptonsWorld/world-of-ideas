// Cause campaigns and category leads. Talks to
// supabase/migrations/20270104100000_cause_campaigns.sql and
// 20270104200000_category_leads.sql (see docs/EXEC_BOARD.md).
import { supabase } from '../supabaseClient';

const friendly = (raw) => {
    const msg = String(raw || 'Something went wrong').replace(/^ERROR:\s*/i, '');
    if (/row-level security|permission denied/i.test(msg)) return 'You can\u2019t do that here.';
    if (/function .* does not exist|could not find the function/i.test(msg)) return 'Cause campaigns aren\u2019t set up on this server yet.';
    return msg.charAt(0).toUpperCase() + msg.slice(1);
};
const unwrap = ({ data, error }) => {
    if (error) throw new Error(friendly(error.message));
    return data;
};
const rpc = async (name, args) => unwrap(await supabase.rpc(name, args));

export const overview = () => rpc('causes_overview');
export const campaign = (id) => rpc('cause_campaign', { p_id: id });
export const logAction = ({ campaignId, amount, didOn, place, note, proofLink }) => rpc('log_cause_action', {
    p_campaign: campaignId, p_amount: Number(amount), p_did_on: didOn || null, p_place: place || null,
    p_note: note || '', p_proof_link: proofLink || null,
});
export const removeMine = (id) => rpc('remove_my_cause_action', { p_id: id });
export const confirmAction = (id) => rpc('confirm_cause_action', { p_id: id });
export const fork = ({ parentId, place, title, target, goal }) => rpc('fork_cause_campaign', {
    p_parent: parentId, p_place: place, p_title: title || null, p_target: target ? Number(target) : null, p_goal: goal || null,
});
export const postUpdate = (campaignId, body, kind = 'update') => rpc('post_cause_update', { p_campaign: campaignId, p_body: body, p_kind: kind });

export const leads = () => rpc('lead_directory');
export const askLead = (lead, question) => rpc('ask_category_lead', { p_agent: lead, p_question: question });
export const myQuestions = () => rpc('my_lead_questions');

// /?page=causes&campaign=<id> or &tab=leads (links in notifications).
export const readLink = () => {
    try {
        const url = new URL(window.location.href);
        const out = { campaign: url.searchParams.get('campaign'), tab: url.searchParams.get('tab') };
        if (out.campaign || out.tab) {
            url.searchParams.delete('campaign');
            url.searchParams.delete('tab');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
        return out;
    } catch { return {}; }
};

export const MOODS = {
    excited: { label: 'Excited', emoji: '🤩' },
    positive: { label: 'Positive', emoji: '🙂' },
    mixed: { label: 'Mixed', emoji: '🤔' },
    worried: { label: 'Worried', emoji: '😟' },
    negative: { label: 'Unhappy', emoji: '😞' },
    quiet: { label: 'Quiet week', emoji: '🌙' },
};

export const UPDATE_KINDS = {
    update: 'Update', milestone: 'Milestone', ask: 'Ask', fork_invite: 'Bring it to your town', thanks: 'Thank you',
};

export const fmt = (n) => Number(n || 0).toLocaleString();
export const pct = (n, target) => (target ? Math.min(100, Math.round((Number(n || 0) / target) * 100)) : 0);
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Phoenix' }).format(new Date());
