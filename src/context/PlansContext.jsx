// Plans, tasks, proof of done and commitments (Phase 1).
// Talks to the tables and functions in
// supabase/migrations/20261220000000_plans_and_commitments.sql.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import { useAppContext } from './AppContext';
import { noteJoined } from '../join/joined';

const PlansContext = createContext(null);

const PROFILE_FIELDS = 'id, display_name, username, avatar_url';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong');
        // Friendlier wording for the messages people will actually see.
        if (/row-level security|permission denied/i.test(raw)) throw new Error('Only the stewards of this idea can do that.');
        throw new Error(raw.replace(/^ERROR:\s*/i, ''));
    }
    return data;
};

export const LEVELS = [
    { id: 'watch', label: 'Watch', active: 'Watching', says: 'Keep me posted', gets: 'Updates in your feed' },
    { id: 'support', label: 'Support', active: 'Supporting', says: 'I back this', gets: 'Your name counts toward support' },
    { id: 'contribute', label: 'Contribute', active: 'Contributing', says: "I'll do a task", gets: 'Take tasks and be listed as a contributor' },
    { id: 'crew', label: 'Join the crew', active: 'On the crew', says: "I'm on the team", gets: 'A named role, and you can confirm teammates\u2019 work. A steward accepts you.' },
    { id: 'steward', label: 'Steward', active: 'Steward', says: "I'll help lead", gets: 'Edit the plan and accept crew. Invited by a steward.' },
];
export const levelInfo = (id) => LEVELS.find((l) => l.id === id) || null;
export const levelRank = (id) => Math.max(0, LEVELS.findIndex((l) => l.id === id) + 1);

export function PlansProvider({ children }) {
    const { user } = useAppContext();
    const userId = user?.id || null;
    const [ageBand, setAgeBand] = useState(null);

    useEffect(() => {
        let active = true;
        setAgeBand(null);
        if (!userId) return undefined;
        // Only the owner can read this row (supabase/migrations/20261220100000_private_age_band.sql).
        supabase.from('profile_private').select('age_band').eq('user_id', userId).maybeSingle()
            .then(({ data }) => { if (active) setAgeBand(data?.age_band || null); });
        // Set during "Finish setting up" (src/auth/FinishSignup.jsx).
        const onBand = (e) => setAgeBand(e.detail || null);
        window.addEventListener('woi-age-band', onBand);
        return () => { active = false; window.removeEventListener('woi-age-band', onBand); };
    }, [userId]);

    const confirmAge = useCallback(async (birthDate) => {
        const band = unwrap(await supabase.rpc('confirm_age', { p_birth_date: birthDate }));
        setAgeBand(band || null);
        return band;
    }, []);

    const getPlan = useCallback(async (ideaId) => {
        const [plan, milestones, tasks, proofs, idea] = await Promise.all([
            supabase.from('plans').select('*').eq('idea_id', ideaId).maybeSingle(),
            supabase.from('plan_milestones').select('*').eq('idea_id', ideaId).order('position').order('created_at'),
            supabase.from('plan_tasks')
                .select(`*, claimer:profiles!plan_tasks_claimed_by_fkey(${PROFILE_FIELDS})`)
                .eq('idea_id', ideaId).order('position').order('created_at'),
            supabase.from('proofs')
                .select(`*, submitter:profiles!proofs_submitted_by_fkey(${PROFILE_FIELDS})`)
                .eq('idea_id', ideaId).order('created_at', { ascending: false }),
            supabase.from('ideas').select('stage').eq('id', ideaId).maybeSingle(),
        ]);
        return {
            stage: unwrap(idea)?.stage || 'spark',
            plan: unwrap(plan),
            milestones: unwrap(milestones) || [],
            tasks: unwrap(tasks) || [],
            proofs: unwrap(proofs) || [],
        };
    }, []);

    const savePlan = useCallback(async (ideaId, fields) => unwrap(await supabase.from('plans')
        .upsert({ idea_id: ideaId, ...fields }, { onConflict: 'idea_id' }).select().single()), []);

    const addMilestones = useCallback(async (ideaId, rows) => unwrap(await supabase.from('plan_milestones')
        .insert(rows.map((r) => ({ idea_id: ideaId, ...r }))).select()), []);
    const updateMilestone = useCallback(async (id, fields) => unwrap(await supabase.from('plan_milestones')
        .update(fields).eq('id', id).select().single()), []);
    const deleteMilestone = useCallback(async (id) => unwrap(await supabase.from('plan_milestones').delete().eq('id', id)), []);

    const addTasks = useCallback(async (ideaId, rows) => unwrap(await supabase.from('plan_tasks')
        .insert(rows.map((r) => ({ idea_id: ideaId, ...r }))).select()), []);
    const updateTask = useCallback(async (id, fields) => unwrap(await supabase.from('plan_tasks')
        .update(fields).eq('id', id).select().single()), []);
    const deleteTask = useCallback(async (id) => unwrap(await supabase.from('plan_tasks').delete().eq('id', id)), []);

    const claimTask = useCallback(async (taskId) => {
        const row = unwrap(await supabase.rpc('claim_task', { p_task_id: taskId }));
        noteJoined();
        return row;
    }, []);
    const releaseTask = useCallback(async (taskId) => unwrap(await supabase.rpc('release_task', { p_task_id: taskId })), []);
    // Follow-through: 'on_track', 'need_help' or 'let_go' (releases the task).
    const taskCheckin = useCallback(async (taskId, status, note = '') => unwrap(
        await supabase.rpc('task_checkin', { p_task_id: taskId, p_status: status, p_note: note || '' })), []);
    const getFollowThrough = useCallback(async (ideaId) => {
        const { data, error } = await supabase.rpc('fetch_idea_follow_through', { p_idea_id: ideaId });
        return error ? null : data;
    }, []);
    const submitProof = useCallback(async (targetType, targetId, { kind = 'note', url = '', note = '' } = {}) => unwrap(
        await supabase.rpc('submit_proof', {
            p_target_type: targetType, p_target_id: targetId, p_kind: kind, p_url: url || null, p_note: note || '',
        })), []);
    const reviewProof = useCallback(async (proofId, approve, note = null) => unwrap(
        await supabase.rpc('review_proof', { p_proof_id: proofId, p_approve: approve, p_note: note })), []);

    const getCommitments = useCallback(async (spaceType, spaceId) => unwrap(await supabase.from('commitments')
        .select(`*, profile:profiles!commitments_user_id_fkey(${PROFILE_FIELDS})`)
        .eq('space_type', spaceType).eq('space_id', spaceId)
        .order('updated_at', { ascending: false })) || [], []);

    const setCommitment = useCallback(async (spaceType, spaceId, level, extra = {}) => {
        const row = unwrap(await supabase.rpc('set_commitment', {
            p_space_type: spaceType,
            p_space_id: spaceId,
            p_level: level,
            p_role: extra.role || '',
            p_skills: Array.isArray(extra.skills) ? extra.skills : [],
            p_hours: Number.isFinite(extra.hours) ? extra.hours : null,
            p_message: extra.message || '',
        }));
        noteJoined();
        return row;
    }, []);
    const leaveSpace = useCallback(async (spaceType, spaceId) => unwrap(
        await supabase.rpc('leave_space', { p_space_type: spaceType, p_space_id: spaceId })), []);
    const reviewCommitment = useCallback(async (commitmentId, approve) => unwrap(
        await supabase.rpc('review_commitment', { p_commitment_id: commitmentId, p_approve: approve })), []);
    const setMemberLevel = useCallback(async (commitmentId, level) => unwrap(
        await supabase.rpc('set_member_level', { p_commitment_id: commitmentId, p_level: level })), []);

    const getNeedsYou = useCallback(async (limit = 12) => unwrap(
        await supabase.rpc('fetch_needs_you', { p_limit: limit })) || [], []);

    const getMyTasks = useCallback(async () => {
        if (!userId) return [];
        return unwrap(await supabase.from('plan_tasks')
            .select('id, title, status, size, is_remote, city, idea_id, idea:ideas(id, title, category)')
            .eq('claimed_by', userId).in('status', ['claimed', 'review'])
            .order('claimed_at', { ascending: false })) || [];
    }, [userId]);

    const value = useMemo(() => ({
        ageBand, confirmAge,
        getPlan, savePlan, addMilestones, updateMilestone, deleteMilestone,
        addTasks, updateTask, deleteTask,
        claimTask, releaseTask, taskCheckin, getFollowThrough, submitProof, reviewProof,
        getCommitments, setCommitment, leaveSpace, reviewCommitment, setMemberLevel,
        getNeedsYou, getMyTasks,
    }), [ageBand, confirmAge, getPlan, savePlan, addMilestones, updateMilestone, deleteMilestone, addTasks, updateTask,
        deleteTask, claimTask, releaseTask, taskCheckin, getFollowThrough, submitProof, reviewProof, getCommitments, setCommitment, leaveSpace,
        reviewCommitment, setMemberLevel, getNeedsYou, getMyTasks]);

    return <PlansContext.Provider value={value}>{children}</PlansContext.Provider>;
}

export const usePlans = () => {
    const ctx = useContext(PlansContext);
    if (!ctx) throw new Error('usePlans must be used inside PlansProvider');
    return ctx;
};
