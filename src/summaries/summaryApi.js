// AI discussion summaries ("What people are saying"). Talks to
// supabase/migrations/20261231970000_ai_summaries.sql; Claude's side runs in
// the founder-ai Edge Function (job idea_summary). See docs/AI_SUMMARIES.md.
//
// When the database can't be reached, reads fall back to the examples in
// demoSummaries.js so the card still shows what it is for.
import { supabase } from '../supabaseClient';
import { demoSummary } from './demoSummaries';

const friendly = (raw) => {
    const msg = String(raw || 'Something went wrong').replace(/^ERROR:\s*/i, '');
    if (/row-level security|permission denied/i.test(msg)) return 'You can\u2019t do that here.';
    if (/^rate limit:/i.test(msg)) return msg.replace(/^rate limit:\s*/i, 'You can refresh ');
    return msg;
};
const rpc = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) { const e = new Error(friendly(error.message)); e.code = error.code; throw e; }
    return data;
};
const isMissing = (e) => !e || /fetch|network|Load failed|does not exist|schema cache|PGRST20[0-9]|42P01|42883|404/i.test(`${e.message} ${e.code}`);

export const MOODS = {
    positive: { label: 'Positive', tone: 'go' },
    mostly_positive: { label: 'Mostly positive', tone: 'go' },
    mixed: { label: 'Mixed', tone: 'gold' },
    mostly_critical: { label: 'Mostly critical', tone: 'stop' },
    critical: { label: 'Critical', tone: 'stop' },
    quiet: { label: 'Quiet so far', tone: 'neutral' },
};

export const getSummary = async (type, id, title) => {
    if (!id || String(id).startsWith('demo-')) return demoSummary(title);
    try {
        return await rpc('summary_get', { p_type: type, p_id: id });
    } catch (e) {
        if (isMissing(e)) return demoSummary(title);
        throw e;
    }
};
export const setSummaryOn = (type, id, on) => rpc('summary_set', { p_type: type, p_id: id, p_on: on });
export const refreshSummary = (type, id) => rpc('summary_refresh', { p_type: type, p_id: id });
export const giveFeedback = (summaryId, accurate) => rpc('summary_feedback', { p_summary: summaryId, p_accurate: accurate });
export const hideSummary = (summaryId, hide, reason) => rpc('summary_hide', { p_summary: summaryId, p_hide: hide, p_reason: reason || null });

// Staff (Founder home > Claude).
export const summaryOverview = () => rpc('summary_overview');
export const saveSummarySettings = (patch) => rpc('set_summary_settings', { p_patch: patch });
