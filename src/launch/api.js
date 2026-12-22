// Launch season: talks to supabase/migrations/20270105300000_launch_season.sql.
// The words live in src/data/challenges.js, src/data/flagshipMissions.js and
// src/data/usStates.js.
import { supabase } from '../supabaseClient';
import { US_STATE_BY_CODE } from '../data/usStates';
import { noteJoined } from '../join/joined';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

// The browser's own date, so each person's question changes at their midnight.
export const localDay = (d = new Date()) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// --- your state (kept on this device only) ---------------------------------------------
const STATE_KEY = 'woi_my_state';
export const getMyState = () => {
    try { const s = localStorage.getItem(STATE_KEY); return US_STATE_BY_CODE[s] ? s : ''; } catch { return ''; }
};
export const setMyState = (code) => {
    try { if (code && US_STATE_BY_CODE[code]) localStorage.setItem(STATE_KEY, code); else localStorage.removeItem(STATE_KEY); } catch { /* private mode */ }
};

// --- daily question ------------------------------------------------------------------------
export const getDailyQuestion = async () => unwrap(await supabase.rpc('daily_question', { p_day: localDay() }));
export const getQuestionById = async (id) => unwrap(await supabase.rpc('daily_question_get', { p_id: id }));
export const answerQuestion = async (id, choice, state) => unwrap(await supabase.rpc('daily_answer', { p_question: id, p_choice: choice, p_state: state || null }));
export const getQuestionArchive = async (limit = 14) => unwrap(await supabase.rpc('daily_archive', { p_limit: limit })) || [];
export const suggestQuestion = async (question, choices, theme) => unwrap(await supabase.rpc('daily_suggest', { p_question: question, p_choices: choices, p_theme: theme }));

export const QUESTION_THEMES = {
    neighbors: 'Neighbors', planet: 'Planet', city: 'Your city', ideas: 'Ideas',
    fun: 'Just for fun', learning: 'Learning', work: 'Work and helping', civic: 'Local government',
};

// --- challenges ----------------------------------------------------------------------------
export const challengeOverview = async () => unwrap(await supabase.rpc('challenge_overview')) || [];
export const joinChallenge = async (slug) => {
    const row = unwrap(await supabase.rpc('challenge_join', { p_slug: slug }));
    noteJoined();
    return row;
};
export const tickStep = async (slug, step, done) => unwrap(await supabase.rpc('challenge_step', { p_slug: slug, p_step: step, p_done: done }));
export const leaveChallenge = async (slug) => unwrap(await supabase.rpc('challenge_leave', { p_slug: slug }));

// Real totals once anyone real is in; until then the demo set, labelled Example.
export const shownCounts = (o) => {
    const real = o?.real || { people: 0, finished: 0 };
    if ((real.people || 0) > 0) return { ...real, example: false };
    const ex = o?.example || { people: 0, finished: 0 };
    return (ex.people || 0) > 0 ? { ...ex, example: true } : { ...real, example: false };
};

// --- big days: the every-state board -------------------------------------------------------
export const flagshipStates = async (slug) => unwrap(await supabase.rpc('flagship_states', { p_slug: slug }));

// --- Start here ----------------------------------------------------------------------------
export const getGoingStatus = async () => unwrap(await supabase.rpc('get_going_status'));

// Links into the launch pages (share links land here too).
export const OPEN_QUESTION_KEY = 'woi_open_question';
export const OPEN_CHALLENGE_KEY = 'woi_open_challenge';
