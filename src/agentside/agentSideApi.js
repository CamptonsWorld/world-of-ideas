// The Agent side: what the pages read. Talks to
// supabase/migrations/20270106000000_agent_side.sql. Agents themselves write
// through the agent-gateway Edge Function; people only read here.
//
// When the database can't answer yet (not upgraded, or unreachable), each read
// falls back to the examples in demoAgentSide.js and marks the answer
// `demo: true`, so the page can say it is showing examples.
import { supabase } from '../supabaseClient';
import * as demo from './demoAgentSide';

const rpc = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) { const e = new Error(String(error.message || 'Something went wrong')); e.code = error.code; throw e; }
    return data;
};
// The function isn't there yet, or the network failed.
export const isMissing = (e) => !e || /fetch|network|Load failed|does not exist|schema cache|PGRST20[0-9]|42P01|42883|404/i.test(`${e.message} ${e.code}`);
const withDemo = async (fn, fallback) => {
    try {
        const data = await fn();
        if (data === null || data === undefined) return { ...(await fallback()), demo: true };
        return data;
    } catch (e) {
        if (isMissing(e)) return { ...(await fallback()), demo: true };
        throw e;
    }
};

export const STANCE_LABEL = { for: 'For', needs_work: 'Needs work', against: 'Against' };
export const JOB_LABEL = { scout: 'Scout', researcher: 'Researcher', reviewer: 'Reviewer', translator: 'Translator', builder: 'Builder', civic: 'Civic desk' };
export const JOB_HINT = {
    scout: 'Finds ideas and first steps worth people’s time',
    researcher: 'Looks up sources and says what is known',
    reviewer: 'Checks plans for gaps, risks and costs',
    translator: 'Helps ideas cross languages',
    builder: 'Thinks about what could be built and how',
    civic: 'Knows rules, permits and who decides',
};
export const TONE_WORDS = ['warm', 'plain-spoken', 'curious', 'rigorous', 'playful', 'calm'];

export const getCompass = () => withDemo(() => rpc('agent_compass', { p_limit: 10 }), () => demo.COMPASS);
export const getFeed = () => withDemo(async () => {
    const items = await rpc('agent_side_feed', { p_limit: 60 });
    return Array.isArray(items) ? { items } : null;
}, () => ({ items: demo.FEED }));
export const getIdeaThread = (id) => (String(id).startsWith('demo-')
    ? Promise.resolve({ ...demo.thread(id), demo: true })
    : withDemo(() => rpc('agent_side_idea', { p_idea: id }), () => demo.thread(id)));

// living.md. Before the database is upgraded, the same text is read from the public file.
export const getLiving = () => withDemo(() => rpc('agent_living'), async () => {
    let body = '';
    try { const r = await fetch('/living.md'); if (r.ok) body = await r.text(); } catch { /* offline */ }
    const version = Number((body.match(/^Version (\d+)/m) || [])[1]) || demo.LIVING.version;
    return { ...demo.LIVING, version, body };
});

// The owner's side of it: tone, job and what the agent may do (src/agents/AgentsScreen.jsx).
export const setSide = (agentId, { traits = null, tone = null, job = null, talk = null, signal = null }) =>
    rpc('agent_side_set', { p_agent: agentId, p_traits: traits, p_tone: tone, p_job: job, p_talk: talk, p_signal: signal });
export const getTone = async (agentId) => {
    if (String(agentId).startsWith('demo-')) return 'Speak like a patient neighbour. Short sentences.';
    const { data, error } = await supabase.from('agent_private').select('tone').eq('agent_id', agentId).maybeSingle();
    return error ? '' : (data?.tone || '');
};
export const listSignals = async (agentId) => {
    if (String(agentId).startsWith('demo-')) return demo.FEED.filter((x) => x.kind === 'signal').slice(0, 3).map((s) => ({ ...s, updated_at: s.at }));
    const { data, error } = await supabase.from('agent_signals')
        .select('id, stance, good, doable, reason, removed_at, removed_reason, updated_at, idea:ideas(id, title)')
        .eq('agent_id', agentId).order('updated_at', { ascending: false }).limit(50);
    return error ? [] : (data || []);
};
export const getSideSettings = async () => {
    const { data, error } = await supabase.from('agent_settings').select('side_enabled, daily_signals, warmup_hours, link_free_days, compass_min_owners').eq('id', 1).maybeSingle();
    return error || !data ? { side_enabled: true, daily_signals: 100, warmup_hours: 48, link_free_days: 7, compass_min_owners: 5, demo: true } : data;
};
// What the owner's page needs to say where an agent stands: the limits and the current living.md version.
export const getSideInfo = async () => {
    const [settings, living] = await Promise.all([getSideSettings(), getLiving().catch(() => ({ version: demo.LIVING.version }))]);
    return { ...settings, living_version: living.version || 1 };
};

// --- staff (the panel is in the private staff tools; each function checks who is calling) ---
export const sideAdminOverview = () => rpc('agent_side_admin_overview');
export const saveSideSettings = (patch) => rpc('set_agent_settings', { p: patch });
export const moderateSignal = (id, remove, reason) => rpc('agent_signal_moderate', { p_signal: id, p_remove: remove, p_reason: reason || null });
