// The volunteer program (Earth Corps). Talks to
// supabase/migrations/20270103400000_volunteer_program.sql.
import { supabase } from '../supabaseClient';

const clean = (m) => {
    const raw = String(m || 'Something went wrong').replace(/^ERROR:\s*/i, '');
    return raw.charAt(0).toUpperCase() + raw.slice(1);
};
const missingFunction = (error) => {
    const m = String(error?.message || '');
    return error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(m);
};
const call = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw new Error(clean(error.message));
    return data;
};
// Reads come back empty before the database upgrade runs.
const softCall = async (fn, args, fallback) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) {
        if (missingFunction(error)) return fallback;
        throw new Error(clean(error.message));
    }
    return data ?? fallback;
};

export const getProgress = () => softCall('program_progress', {}, { joined: false });
export const getMyCrew = () => softCall('program_my_crew', {}, null);

export const joinProgram = (f) => call('program_join', {
    p_tracks: f.tracks, p_goals: f.goals, p_hours_band: f.hours, p_town: f.onlineOnly ? null : f.town, p_online_only: !!f.onlineOnly,
    p_free_times: f.times || [], p_getting_around: f.getAround || [], p_wants_mentor: !!f.wantsMentor,
    p_wants_to_mentor: !!f.wantsToMentor, p_skills_have: f.skillsHave || [], p_skills_want: f.skillsWant || [], p_pledge: !!f.pledge,
});
export const pauseProgram = (paused) => call('program_pause', { p_paused: !!paused });
export const saveReflection = (text) => call('program_save_reflection', { p_text: text });
export const joinCrew = () => call('program_join_crew', {});
export const leaveCrew = () => call('program_leave_crew', {});
export const captainCrew = () => call('program_captain_crew', {});

export const makeLetter = () => call('program_make_letter', {});
export const myLetters = async () => {
    const { data, error } = await supabase.from('program_hour_letters')
        .select('id, code, name, hours, deeds, first_at, last_at, created_at, revoked_at').order('created_at', { ascending: false }).limit(20);
    if (error) return [];
    return data || [];
};
export const checkLetter = (code) => softCall('program_check_letter', { p_code: code }, { valid: false, found: false });

// 12 characters shown as ABCD-EF12-3456.
export const prettyCode = (c) => String(c || '').replace(/(.{4})(?=.)/g, '$1-');
export const letterLink = (code) => `${window.location.origin}/?page=hours-check&code=${encodeURIComponent(code)}`;
