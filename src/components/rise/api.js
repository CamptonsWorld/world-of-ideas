// "Best ideas rise": who built an idea and what it builds on. Talks to the
// functions in supabase/migrations/20261226000000_best_ideas_rise.sql.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) throw new Error(String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, ''));
    return data;
};

export const WORK_KIND_LABELS = {
    task_done: 'tasks',
    milestone_done: 'milestones',
    volunteer_hours: 'volunteer shifts',
    role_completed: 'volunteer roles',
};

// Everyone whose work on the idea someone else confirmed, most points first.
export const getIdeaCredits = async (ideaId, limit = 50) =>
    unwrap(await supabase.rpc('get_idea_credits', { p_idea_id: ideaId, p_limit: limit })) || [];

// The ideas this one was forked from, nearest first.
export const getIdeaLineage = async (ideaId) =>
    unwrap(await supabase.rpc('get_idea_lineage', { p_idea_id: ideaId })) || [];

export const isRealIdeaId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''));
