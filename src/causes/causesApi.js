// Cause campaigns and category leads. Talks to
// supabase/migrations/20270104100000_cause_campaigns.sql and
// 20270104200000_category_leads.sql (see docs/EXEC_BOARD.md), and to
// 20270107200000_campaign_builder.sql for core campaigns and the builder.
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

// --- Core campaigns and the builder ---------------------------------------------------------
export const coreCampaigns = async () => (await rpc('core_campaigns')) || [];
export const startCampaign = ({ starter, place, title, goal, target, thing, fixed, hours, id }) => rpc('start_cause_campaign', {
    p_starter: starter, p_place: place, p_title: title, p_goal: goal, p_target: Number(target), p_thing: thing, p_fixed: fixed, p_hours: Number(hours) || 2, p_id: id || null,
});
export const myGuide = (id) => rpc('my_cause_guide', { p_id: id });
export const markStep = (id, step, on = true) => rpc('mark_cause_step', { p_id: id, p_step: step, p_on: on });
export const setDay = (id, day) => rpc('set_cause_day', { p_id: id, p_day: day || null });
export const joined = (id) => rpc('cause_campaign_joined', { p_id: id });
export const join = (id, job = null) => rpc('join_cause_campaign', { p_id: id, p_job: job });
export const leave = (id) => rpc('leave_cause_campaign', { p_id: id });

// --- A group's project (src/redesign/club/ProjectTab.jsx) --------------------------------------
export const groupProject = (group) => rpc('group_project', { p_group: group });
export const setGroupProject = (group, project) => rpc('set_group_project', { p_group: group, p_project: project });
export const markStage = (group, stage, on = true) => rpc('mark_group_stage', { p_group: group, p_stage: stage, p_on: on });
export const linkGroupCampaign = (group, id) => rpc('link_group_campaign', { p_group: group, p_campaign: id });
export const openClub = (id, tab) => {
    try { localStorage.setItem('woi_open_club_id', String(id)); if (tab) sessionStorage.setItem(`woi_club_tab:${id}`, tab); } catch { /* private mode */ }
};
// Opens the form that makes a group for a project (src/redesign/club/ReadyMade.jsx).
export const startGroup = (kind) => { try { localStorage.setItem('woi_open_start', kind); } catch { /* private mode */ } };

// What someone typed in the builder, and the friends they mean to ask. Kept on this
// device only: friends' names never go to the server.
const DRAFT_KEY = 'woi_campaign_draft';
const NAMES_KEY = 'woi_campaign_names';
const readJson = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const writeJson = (key, value) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* private mode */ } };
export const readDraft = () => readJson(DRAFT_KEY);
export const saveDraft = (draft) => writeJson(DRAFT_KEY, draft);
export const namesFor = (id) => { const n = (readJson(NAMES_KEY) || {})[id]; return Array.isArray(n) ? n : []; };
export const saveNames = (id, names) => writeJson(NAMES_KEY, { ...(readJson(NAMES_KEY) || {}), [id]: names });

export const campaignLink = (id) => `${window.location.origin}/?page=causes&campaign=${encodeURIComponent(id)}`;

// /?page=causes with &campaign=<id> or &tab=leads (links in notifications),
// &core=<slug> (a core campaign), &build=1 (start one) or &run=<id> (the guide).
const LINK_KEYS = ['campaign', 'tab', 'core', 'build', 'run', 'starter'];
export const readLink = () => {
    try {
        const url = new URL(window.location.href);
        const out = Object.fromEntries(LINK_KEYS.map((k) => [k, url.searchParams.get(k)]));
        if (LINK_KEYS.some((k) => out[k])) {
            LINK_KEYS.forEach((k) => url.searchParams.delete(k));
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
