// Founder home: everything the screen reads and writes. The rules live in the
// database (supabase/migrations/20261228000000_founder_home.sql) and Claude is
// reached only through the founder-ai Edge Function.
import { supabase } from '../supabaseClient';

const clean = (error) => String(error?.message || 'Something went wrong. Please try again.')
    .replace(/^forbidden:\s*/i, '')
    .replace(/^./, (c) => c.toUpperCase());

const rpc = async (fn, args = {}) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};
const table = async (query) => {
    const { data, error } = await query;
    if (error) return { success: false, reason: clean(error), data: [] };
    return { success: true, data: data || [] };
};

// --- Claude (Edge Function) ------------------------------------------------------
const callAi = async (body) => {
    const { data, error } = await supabase.functions.invoke('founder-ai', { body });
    if (error) {
        let reason = 'Claude could not be reached. Please try again.';
        try {
            const detail = await error.context?.json?.();
            if (detail?.error) reason = detail.error;
        } catch { /* keep the plain message */ }
        return { success: false, reason };
    }
    if (data?.error) return { success: false, reason: data.error };
    return { success: true, data };
};
export const askClaude = (question, history = []) => callAi({ job: 'ask', question, history });
export const runAiJob = (job) => callAi({ job });

// --- Snapshot, launch, budget -------------------------------------------------------
export const fetchSnapshot = () => rpc('founder_home_snapshot');
export const fetchLaunch = () => rpc('launch_overview');
export const fetchBudget = () => rpc('founder_ai_budget');
export const setAiSettings = (patch) => rpc('set_ai_settings', { p_patch: patch });
export const fetchUsage = () => table(supabase.from('ai_usage').select('*').order('created_at', { ascending: false }).limit(20));

// --- Suggestions --------------------------------------------------------------------
export const fetchSuggestions = () => table(supabase.from('ai_suggestions').select('*')
    .eq('status', 'pending').order('created_at', { ascending: false }).limit(100));
export const decideSuggestion = (id, approve, note = null, payload = null) =>
    rpc('decide_ai_suggestion', { p_id: id, p_approve: approve, p_note: note, p_payload: payload });

// --- Questions ----------------------------------------------------------------------
export const fetchQuestions = () => table(supabase.from('ai_questions').select('*').order('created_at', { ascending: false }).limit(20));

// --- Notes ----------------------------------------------------------------------------
export const fetchNotes = () => table(supabase.from('founder_notes').select('*')
    .order('done').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(300));
export const addNote = (body, tags = []) => table(supabase.from('founder_notes').insert({ body, tags }).select().single());
export const updateNote = (id, patch) => table(supabase.from('founder_notes').update(patch).eq('id', id).select().single());
export const deleteNote = (id) => table(supabase.from('founder_notes').delete().eq('id', id));

// --- Library and pitch -------------------------------------------------------------------
export const fetchLibrary = () => table(supabase.from('founder_library').select('*').order('sort').order('title'));
export const saveLibraryItem = (item) => (item.id
    ? table(supabase.from('founder_library').update({
        section: item.section, title: item.title, status: item.status, location: item.location || null,
        url: item.url || null, summary: item.summary || '',
    }).eq('id', item.id).select().single())
    : table(supabase.from('founder_library').insert({
        section: item.section, title: item.title, status: item.status || 'draft', location: item.location || null,
        url: item.url || null, summary: item.summary || '', sort: 500,
    }).select().single()));
export const deleteLibraryItem = (id) => table(supabase.from('founder_library').delete().eq('id', id));
export const fetchPitch = () => table(supabase.from('site_pitch').select('*'));
export const savePitch = (key, body) => table(supabase.from('site_pitch').update({ body }).eq('key', key).select().single());

// --- Launch controls --------------------------------------------------------------------
export const setFeature = (key, state = null, ready = null) => rpc('set_feature', { p_key: key, p_state: state, p_ready: ready });
export const setMilestoneGate = (key, met) => rpc('set_milestone_gate', { p_key: key, p_met: met });
export const setSiteControls = (patch) => rpc('set_site_controls', { p_patch: patch });
export const saveCampaignItem = (item) => {
    const row = {
        title: item.title, channel: item.channel || 'X', owner: item.owner || '', status: item.status || 'idea',
        phase: Number(item.phase) || 0, due_date: item.due_date || null, link: item.link || null,
        share_code: item.share_code || null, notes: item.notes || '',
    };
    return item.id
        ? table(supabase.from('launch_campaign_items').update(row).eq('id', item.id).select().single())
        : table(supabase.from('launch_campaign_items').insert(row).select().single());
};
export const deleteCampaignItem = (id) => table(supabase.from('launch_campaign_items').delete().eq('id', id));

// --- Labels ---------------------------------------------------------------------------------
export const JOBS = {
    post_review: 'Post review',
    ask: 'Ask box',
    summary: 'Morning summary',
    feed_review: 'Weekly feed review',
    fund_check: 'Fund checks',
};
export const MODELS = {
    'claude-opus-5-5': 'Claude Opus 5.5',
    'claude-sonnet-5-5': 'Claude Sonnet 5.5',
    'claude-haiku-5-5': 'Claude Haiku 5.5',
};
export const NOTE_TAGS = ['brand', 'legal', 'product', 'people', 'launch', 'money'];
export const LIBRARY_SECTIONS = { legal: 'Legal', safety: 'Safety', fund: 'Idea Fund', brand: 'Brand', product: 'Product', launch: 'Launch' };
export const DOC_STATUS = { draft: 'Draft', lawyer_review: 'Lawyer review', live: 'Live', reference: 'Reference' };
export const CAMPAIGN_STATUS = { idea: 'Idea', drafting: 'Drafting', scheduled: 'Scheduled', live: 'Live', done: 'Done' };
export const PHASES = ['Private alpha', 'Invite waves', 'Public launch', 'Viral moment', 'Scale'];
export const SAFETY_CATEGORIES = {
    spam: 'Spam', scam: 'Scams and fraud', harassment: 'Harassment', hate: 'Hate', violence: 'Threats and violence',
    doxxing: 'Private information', sexual: 'Sexual content', dangerous: 'Dangerous instructions', graphic: 'Graphic content',
    impersonation: 'Impersonation', misinformation: 'Misinformation', civic: 'Voting information', copyright: 'Copyright',
    self_harm: 'Self-harm', child_safety: 'Child safety',
};

export const dollars = (cents) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
export const ago = (ts) => {
    if (!ts) return '';
    const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
};
