// Impact points, Trust and the scoreboard. Talks to the functions in
// supabase/migrations/20261220200000_impact_and_trust.sql.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) throw new Error(String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, ''));
    return data;
};

export const TRUST_LEVELS = {
    newcomer: { label: 'Newcomer', color: '#636e72', at: 0, hint: 'Just getting started.' },
    helper: { label: 'Helper', color: '#00b894', at: 50, hint: 'Has finished confirmed work.' },
    builder: { label: 'Builder', color: '#0984e3', at: 300, hint: 'Reliable across many confirmed tasks.' },
    pillar: { label: 'Pillar', color: '#6c5ce7', at: 1000, hint: 'A steady part of several projects.' },
    mentor: { label: 'Mentor', color: '#e17055', at: 3000, hint: 'Years of confirmed work. Helps others start.' },
};
export const trustLevel = (id) => TRUST_LEVELS[id] || TRUST_LEVELS.newcomer;
// The level for a Trust score (the thresholds above, in order).
export const levelForScore = (score = 0) => Object.entries(TRUST_LEVELS)
    .reduce((best, [id, l]) => (Number(score) >= l.at ? id : best), 'newcomer');

export const KIND_LABELS = {
    task_done: 'Task confirmed',
    milestone_done: 'Milestone reached',
    review: 'Confirmed someone\u2019s work',
    volunteer_hours: 'Volunteered',
    event_organized: 'Organized an event',
    role_completed: 'Role completed',
    mission_done: 'Mission done',
    deed_done: 'Good deed checked',
    adjustment: 'Adjustment',
};

export const getTrust = async (userId) => unwrap(await supabase.rpc('get_trust', { p_user_id: userId }));
export const vouchSkill = async (userId, skill) => unwrap(await supabase.rpc('vouch_skill', { p_user_id: userId, p_skill: skill }));
export const unvouchSkill = async (userId, skill) => unwrap(await supabase.rpc('unvouch_skill', { p_user_id: userId, p_skill: skill }));
export const reverseImpact = async (eventId, reason) => unwrap(await supabase.rpc('reverse_impact', { p_event_id: eventId, p_reason: reason }));
export const getScoreboard = async ({ period = 'week', scope = 'people', category = null, limit = 50 } = {}) =>
    unwrap(await supabase.rpc('get_scoreboard', { p_period: period, p_scope: scope, p_category: category, p_limit: limit })) || [];
export const getMyImpact = async (period = 'week') => unwrap(await supabase.rpc('get_my_impact', { p_period: period }));

// Opens an idea from anywhere through the app's own deep-link handling
// (App.jsx reads /?idea=<id> on popstate, closes any open profile, and opens it).
export const openIdeaById = (ideaId) => {
    if (!ideaId) return;
    try {
        window.history.pushState({}, '', `/?idea=${encodeURIComponent(ideaId)}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
    } catch (_) { /* ignore */ }
};
