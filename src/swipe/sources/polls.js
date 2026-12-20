// Poll cards for the swipe feed. Polls come from the polls feature (rpcs
// polls_feed, poll_results and poll_vote, behind the "polls" switch). Until that
// lands these calls fail quietly and the feed simply has no polls.
// The server leaves out removed and held polls and hides counts until you vote.
import { supabase } from '../../supabaseClient';

const SHOWN_KINDS = ['choice', 'yes_no'];

const toCard = (p, results) => ({
    id: p.id,
    question: p.question || '',
    details: p.details || '',
    kind: p.kind,
    options: (results?.options || p.options || []).map((o) => ({ id: o.id, label: o.label, votes: o.votes ?? null })),
    total: Number(results?.voters ?? p.voters ?? 0) || 0,
    myChoice: (results?.my_votes || [])[0] || null,
    canSee: Boolean(results?.can_see),
    canVote: results ? results.can_vote !== false : true,
    whyNot: results?.why_not || null,
    closesAt: p.closes_at || null,
    category: p.topic || null,
    ideaId: p.idea_id || null,
    voted: Boolean(p.voted),
});

/** Open polls worth a look, as plain objects for PollCard. */
export async function loadPolls({ limit = 12 } = {}) {
    try {
        const { data, error } = await supabase.rpc('polls_feed', { p_tab: 'trending', p_topic: null, p_bill: null, p_limit: limit, p_offset: 0 });
        if (error || !Array.isArray(data)) return [];
        return data
            .filter((p) => p && p.id && SHOWN_KINDS.includes(p.kind) && (p.status || 'open') === 'open')
            .map((p) => toCard(p, null));
    } catch { return []; }
}

/** Results for one poll (counts only after voting, or when the poll shows them). */
export async function pollResults(poll) {
    try {
        const { data, error } = await supabase.rpc('poll_results', { p_poll: poll.id });
        if (error || !data) return poll;
        return toCard({ ...poll, closes_at: poll.closesAt, topic: poll.category, idea_id: poll.ideaId }, data);
    } catch { return poll; }
}

/** Vote for one option (or pass null to take the vote back). Returns the updated poll or { error }. */
export async function votePoll(poll, optionId) {
    try {
        const { data, error } = await supabase.rpc('poll_vote', { p_poll: poll.id, p_options: optionId ? [optionId] : [] });
        if (error) return { error: error.message || 'That vote did not go through.' };
        return toCard({ ...poll, closes_at: poll.closesAt, topic: poll.category, idea_id: poll.ideaId }, data);
    } catch (e) { return { error: e?.message || 'That vote did not go through.' }; }
}
