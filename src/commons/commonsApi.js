// The Commons: AI idea helpers, wiki, forum, vote board, Top ideas and the
// policy desk. Talks to supabase/migrations/20261231500000_commons.sql and the
// idea-helpers Edge Function (see docs/COMMONS.md).
//
// Reads fall back to the examples in demoData.js when the database can't be
// reached or hasn't been upgraded yet, so the pages still show what they're for.
import { supabase } from '../supabaseClient';
import * as demo from './demoData';

const PROFILE = 'id, display_name, username, avatar_url';

const friendly = (raw) => {
    const msg = String(raw || 'Something went wrong').replace(/^ERROR:\s*/i, '');
    if (/row-level security|permission denied/i.test(msg)) return 'You can\u2019t do that here.';
    if (/^rate limit:/i.test(msg)) return msg.replace(/^rate limit:\s*/i, 'Slow down: you can add ');
    return msg;
};
const unwrap = ({ data, error }) => {
    if (error) { const e = new Error(friendly(error.message)); e.code = error.code; throw e; }
    return data;
};
const rpc = async (fn, args) => unwrap(await supabase.rpc(fn, args));

// Missing tables (before the upgrade) or no network: use the examples.
const isMissing = (e) => !e || /fetch|network|Load failed|does not exist|schema cache|PGRST20[0-9]|42P01|42883|404/i.test(`${e.message} ${e.code}`);
const withDemo = async (fn, fallback) => {
    try {
        return await fn();
    } catch (e) {
        if (isMissing(e)) return typeof fallback === 'function' ? fallback() : fallback;
        throw e;
    }
};
export const isDemo = (row) => !!row?.is_seed || String(row?.id || '').startsWith('demo-');

// ---------------------------------------------------------------------------
// AI idea helpers
// ---------------------------------------------------------------------------
export const HELPERS = [
    { id: 'blueprint', name: 'Blueprint', emoji: '🛠️', tone: 'ranks', tagline: 'Parts, build steps, a first prototype and how to test it.', starters: ['Turn my idea into a buildable blueprint', 'What is the cheapest prototype I could build this month?', 'Make a parts list with rough costs'], publish: 'wiki' },
    { id: 'plan', name: 'Plan', emoji: '🗺️', tone: 'needs', tagline: 'Goal, milestones and small tasks volunteers can pick up.', starters: ['Make a 90-day plan for my idea', 'Break the first milestone into tasks for volunteers'], publish: 'doc' },
    { id: 'research', name: 'Research', emoji: '🔎', tone: 'inbox', tagline: 'What already exists: products, studies, patents, laws. With links.', starters: ['Has anyone built this already?', 'Find studies or pilots that support this idea', 'Which laws or standards apply?'], publish: 'wiki' },
    { id: 'critic', name: 'Red team', emoji: '🧯', tone: 'ideas', tagline: 'Kind but honest: how it could fail and how to test cheaply.', starters: ['What are the biggest risks?', 'Who would object, and why?'], publish: 'forum' },
    { id: 'doc', name: 'Docs', emoji: '📄', tone: 'guide', tagline: 'Briefs, specs, READMEs, FAQs and how-tos from your notes.', starters: ['Write a one-page brief for my idea', 'Turn my notes into a how-to guide', 'Write an FAQ for volunteers'], publish: 'wiki' },
    { id: 'wiki', name: 'Wiki', emoji: '📚', tone: 'wiki', tagline: 'Neutral, well-organised wiki pages with sources to check.', starters: ['Draft a wiki page about my idea', 'Write a reference page on this topic'], publish: 'wiki' },
    { id: 'policy', name: 'Policy', emoji: '🏛️', tone: 'civic', tagline: 'Model bills, ordinances, resolutions, petitions and letters.', starters: ['Draft a local ordinance for this idea', 'Write a petition asking the city for this', 'Write an open letter to our school board'], publish: 'policy' },
    { id: 'pitch', name: 'Pitch', emoji: '📣', tone: 'you', tagline: 'One-liners, short pitches and posts that bring people in.', starters: ['Give me a one-line pitch and a 50-word pitch', 'Write a post asking for volunteers'], publish: 'forum' },
    { id: 'team', name: 'Team', emoji: '🤝', tone: 'clubs', tagline: 'The roles and skills you need, and posts to find them.', starters: ['Which roles does this idea need?', 'Write a friendly post for a hardware volunteer'], publish: 'forum' },
    { id: 'brainstorm', name: 'Spark', emoji: '✨', tone: 'ai', tagline: 'Sharpen the problem and find better angles.', starters: ['Help me sharpen the problem', 'Give me five variations, including a smaller first version'], publish: 'forum' },
];
export const helperById = (id) => HELPERS.find((h) => h.id === id) || HELPERS[0];

export const getHelperStatus = () => withDemo(() => rpc('helper_status'),
    { can_use: false, reason: 'The idea helpers aren\u2019t connected yet.', used_today: 0, daily_limit: 0, demo: true });

export const listHelperSessions = (userId) => withDemo(async () => {
    if (!userId) return [];
    return unwrap(await supabase.from('helper_sessions').select('id, helper, idea_id, title, archived, turns, updated_at')
        .eq('user_id', userId).eq('archived', false).order('updated_at', { ascending: false }).limit(40));
}, []);

export const getHelperMessages = (sessionId) =>
    supabase.from('helper_messages').select('id, role, content, sources, created_at').eq('session_id', sessionId).order('id').then(unwrap);

export const renameHelperSession = (id, title, archived = null) => rpc('helper_rename_session', { p_session: id, p_title: title, p_archived: archived });
export const deleteHelperSession = async (id) => unwrap(await supabase.from('helper_sessions').delete().eq('id', id));

export const myIdeasForHelpers = (userId) => withDemo(async () => {
    if (!userId) return [];
    return unwrap(await supabase.from('ideas').select('id, title, category').eq('author_id', userId).order('created_at', { ascending: false }).limit(50));
}, []);

// Streams one helper reply. Calls onMeta({session_id}), onDelta(text) as text
// arrives, then onDone({message_id, sources}) or onError(message).
export const streamHelperTurn = async ({ sessionId, helper, ideaId, message, onMeta, onDelta, onDone, onError, signal }) => {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) { onError?.('Sign in to use the idea helpers.'); return; }
    let res;
    try {
        res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/idea-helpers`, {
            method: 'POST', signal,
            headers: { Authorization: `Bearer ${token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: sessionId || null, helper, idea_id: ideaId || null, message }),
        });
    } catch {
        onError?.('Couldn\u2019t reach the idea helpers. Check your connection and try again.');
        return;
    }
    if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        onError?.(j.error || 'The idea helpers aren\u2019t available right now.');
        return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let finished = false;
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            const event = (chunk.match(/^event: (.*)$/m) || [])[1];
            const raw = (chunk.match(/^data: (.*)$/m) || [])[1];
            if (!event || !raw) continue;
            let payload;
            try { payload = JSON.parse(raw); } catch { continue; }
            if (event === 'meta') onMeta?.(payload);
            else if (event === 'delta') onDelta?.(payload.text || '');
            else if (event === 'done') { finished = true; onDone?.(payload); }
            else if (event === 'error') { finished = true; onError?.(payload.message); }
        }
    }
    if (!finished) onError?.('The reply was cut off. Your message is saved; try again.');
};

// Admin: helper settings and spend.
export const helperAdminOverview = () => rpc('helper_admin_overview');
export const setHelperSettings = (patch) => rpc('set_helper_settings', { p_patch: patch });

// ---------------------------------------------------------------------------
// Wiki and docs
// ---------------------------------------------------------------------------
export const WIKI_KINDS = [
    { id: 'article', label: 'Article', emoji: '📰' },
    { id: 'blueprint', label: 'Blueprint', emoji: '🛠️' },
    { id: 'how_to', label: 'How-to', emoji: '🧭' },
    { id: 'reference', label: 'Reference', emoji: '📖' },
    { id: 'policy_brief', label: 'Policy brief', emoji: '🏛️' },
];
export const wikiKind = (id) => WIKI_KINDS.find((k) => k.id === id) || WIKI_KINDS[0];

const WIKI_COLS = `id, slug, title, kind, category, idea_id, summary, status, locked, revisions, ai_assisted, is_seed, updated_at, created_by,
    current_revision_id, last_editor,
    creator:profiles!wiki_pages_created_by_fkey(${PROFILE}), editor:profiles!wiki_pages_last_editor_fkey(${PROFILE})`;

export const listWikiPages = ({ kind = 'all', search = '' } = {}) => withDemo(async () => {
    let qy = supabase.from('wiki_pages').select(WIKI_COLS).eq('status', 'published').order('updated_at', { ascending: false }).limit(100);
    if (kind !== 'all') qy = qy.eq('kind', kind);
    if (search.trim()) qy = qy.or(`title.ilike.%${search.trim().replace(/[%,()]/g, ' ')}%,summary.ilike.%${search.trim().replace(/[%,()]/g, ' ')}%`);
    return unwrap(await qy);
}, () => demo.DEMO_WIKI.filter((w) => (kind === 'all' || w.kind === kind)
    && (!search.trim() || `${w.title} ${w.summary}`.toLowerCase().includes(search.trim().toLowerCase()))));

export const getWikiPage = (slug) => withDemo(async () =>
    unwrap(await supabase.from('wiki_pages').select(`${WIKI_COLS}, body`).eq('slug', slug).maybeSingle()),
() => demo.DEMO_WIKI.find((w) => w.slug === slug) || null);

export const getWikiHistory = (pageId) => withDemo(async () =>
    unwrap(await supabase.from('wiki_revisions').select(`id, title, note, status, ai_assisted, created_at, review_note, author:profiles!wiki_revisions_author_id_fkey(${PROFILE})`)
        .eq('page_id', pageId).order('created_at', { ascending: false }).limit(50)), []);

export const getWikiRevision = async (id) => unwrap(await supabase.from('wiki_revisions').select('*').eq('id', id).maybeSingle());

export const wikiReviewQueue = () => withDemo(async () =>
    unwrap(await supabase.from('wiki_revisions').select(`id, page_id, title, summary, body, note, ai_assisted, created_at, base_revision_id,
        author:profiles!wiki_revisions_author_id_fkey(${PROFILE}), page:wiki_pages!wiki_revisions_page_id_fkey(slug, title, status, current_revision_id)`)
        .eq('status', 'pending').order('created_at').limit(50)), []);

// Staff and members with Trust 300+ review edits; their own edits go live.
export const amWikiReviewer = (userId) => (userId ? withDemo(() => rpc('woi_wiki_reviewer', { p_user: userId }), false) : Promise.resolve(false));
export const WIKI_CATEGORIES = ['community', 'climate', 'energy', 'water', 'food', 'health', 'education', 'housing', 'transport', 'tech', 'rights', 'policy', 'other'];

export const submitWiki = ({ pageId = null, title, body, summary = '', kind = 'article', category = 'community', note = '', ai = false, ideaId = null }) =>
    rpc('wiki_submit', { p_page: pageId, p_title: title, p_body: body, p_summary: summary, p_kind: kind, p_category: category, p_note: note, p_ai: ai, p_idea: ideaId });
export const reviewWiki = (revId, approve, note = null) => rpc('wiki_review', { p_rev: revId, p_approve: approve, p_note: note });
export const moderateWiki = (pageId, action) => rpc('wiki_moderate', { p_page: pageId, p_action: action });

// ---------------------------------------------------------------------------
// Forum
// ---------------------------------------------------------------------------
export const getBoards = () => withDemo(async () => {
    const [boards, stats] = await Promise.all([
        supabase.from('forum_boards').select('*').eq('is_archived', false).order('sort').then(unwrap),
        supabase.rpc('forum_board_stats').then(unwrap),
    ]);
    const by = new Map((stats || []).map((s) => [s.board, s]));
    return boards.map((b) => ({ ...b, threads: Number(by.get(b.id)?.threads || 0), last_activity_at: by.get(b.id)?.last_activity_at || null }));
}, () => demo.DEMO_BOARDS.map((b) => ({ ...b, ...(demo.DEMO_BOARD_STATS.find((s) => s.board === b.id) || {}) })));

const THREAD_COLS = `id, board, title, body, votes, comments, pinned, locked, answered_comment_id, ai_assisted, idea_id, is_seed, created_at, last_activity_at, author_id,
    author_profile:profiles!discussions_author_id_fkey(${PROFILE})`;

export const listThreads = ({ board = 'all', sort = 'active', search = '' } = {}) => withDemo(async () => {
    let qy = supabase.from('discussions').select(THREAD_COLS).limit(60);
    if (board !== 'all') qy = qy.eq('board', board);
    if (search.trim()) qy = qy.ilike('title', `%${search.trim().replace(/[%]/g, ' ')}%`);
    qy = qy.order('pinned', { ascending: false });
    qy = sort === 'top' ? qy.order('votes', { ascending: false }) : sort === 'new' ? qy.order('created_at', { ascending: false }) : qy.order('last_activity_at', { ascending: false });
    return unwrap(await qy);
}, () => {
    const rows = demo.DEMO_THREADS.filter((t) => (board === 'all' || t.board === board)
        && (!search.trim() || t.title.toLowerCase().includes(search.trim().toLowerCase())));
    const key = sort === 'top' ? (t) => t.votes : sort === 'new' ? (t) => +new Date(t.created_at) : (t) => +new Date(t.last_activity_at);
    return rows.sort((a, b) => (b.pinned - a.pinned) || key(b) - key(a));
});

export const getThread = (id) => withDemo(async () => {
    const [thread, comments] = await Promise.all([
        supabase.from('discussions').select(THREAD_COLS).eq('id', id).maybeSingle().then(unwrap),
        supabase.from('discussion_comments').select(`id, user_id, content, votes, created_at, parent_id, author_profile:profiles!discussion_comments_user_id_fkey(${PROFILE})`)
            .eq('discussion_id', id).order('created_at').limit(300).then(unwrap),
    ]);
    return { thread, comments: comments || [] };
}, () => ({ thread: demo.DEMO_THREADS.find((t) => t.id === id) || null, comments: demo.DEMO_COMMENTS[id] || [] }));

export const getMyThreadVotes = (userId, threadIds) => withDemo(async () => {
    if (!userId || !threadIds.length) return new Map();
    const rows = unwrap(await supabase.from('discussion_votes').select('discussion_id, direction').eq('user_id', userId).in('discussion_id', threadIds));
    return new Map(rows.map((r) => [r.discussion_id, r.direction]));
}, new Map());

export const createThread = async ({ userId, author, avatar, board, title, body, ideaId = null, ai = false }) =>
    unwrap(await supabase.from('discussions').insert({
        author_id: userId, author, authorAvatar: avatar, board, title, body, category: board === 'policy' ? 'policy' : board === 'inventions' ? 'invention' : 'general',
        idea_id: ideaId, ai_assisted: ai,
    }).select(THREAD_COLS).single());
export const replyToThread = async (threadId, userId, content) =>
    unwrap(await supabase.from('discussion_comments').insert({ discussion_id: threadId, user_id: userId, content }).select('id').single());
export const deleteReply = async (id) => unwrap(await supabase.from('discussion_comments').delete().eq('id', id));
export const voteThread = (threadId, userId, direction) => rpc('set_discussion_vote', { p_discussion_id: threadId, p_user_id: userId, p_direction: direction });
export const markAnswer = (threadId, commentId) => rpc('forum_mark_answer', { p_thread: threadId, p_comment: commentId });
export const moderateThread = (threadId, action, board = null) => rpc('forum_moderate', { p_thread: threadId, p_action: action, p_board: board });

// ---------------------------------------------------------------------------
// Vote board
// ---------------------------------------------------------------------------
export const POLL_KINDS = {
    feature: { label: 'Feature', tone: 'inbox' },
    rule: { label: 'Community rule', tone: 'staff' },
    priority: { label: 'Priority', tone: 'ranks' },
    choice: { label: 'Choice', tone: 'clubs' },
    general: { label: 'General', tone: 'votes' },
};

export const listPolls = () => withDemo(async () =>
    unwrap(await supabase.from('board_polls').select(`*, options:board_poll_options(id, label, sort), creator:profiles!board_polls_created_by_fkey(${PROFILE})`)
        .order('created_at', { ascending: false }).limit(60)),
() => demo.DEMO_POLLS);

export const pollResults = (pollId) => withDemo(() => rpc('board_poll_results', { p_poll: pollId }), () => {
    const p = demo.DEMO_POLLS.find((x) => x.id === pollId);
    return p ? { poll_id: p.id, status: p.status, voters: p.voter_count, options: p.options, my_votes: [], can_see: p.status === 'closed' || p.results_visibility === 'live', can_vote: false, why_not: 'Sign in to vote.' } : null;
});
export const votePoll = (pollId, optionIds) => rpc('board_poll_vote', { p_poll: pollId, p_options: optionIds });
export const proposePoll = ({ title, body, options, kind, method, maxChoices, days, results, open = false }) =>
    rpc('board_poll_propose', { p_title: title, p_body: body, p_options: options, p_kind: kind, p_method: method, p_max_choices: maxChoices, p_days: days, p_results: results, p_open: open });
export const openPoll = (pollId, days = null) => rpc('board_poll_open', { p_poll: pollId, p_days: days });
export const declinePoll = (pollId, reason) => rpc('board_poll_decline', { p_poll: pollId, p_reason: reason });
export const respondPoll = (pollId, response, close = false) => rpc('board_poll_respond', { p_poll: pollId, p_response: response, p_close: close });

// ---------------------------------------------------------------------------
// Top ideas, the People's Agenda and the policy desk
// ---------------------------------------------------------------------------
export const AGENDA_STAGES = [
    { id: 'nominated', label: 'Nominated', says: 'Collecting endorsements' },
    { id: 'shortlisted', label: 'Shortlisted', says: 'Enough support to draft' },
    { id: 'drafting', label: 'Drafting', says: 'Being written on the policy desk' },
    { id: 'ready', label: 'Ready', says: 'Checked and ready to send' },
    { id: 'sent', label: 'Sent', says: 'Delivered to decision makers' },
    { id: 'won', label: 'Adopted', says: 'Became a real rule or policy' },
    { id: 'closed', label: 'Closed', says: 'No longer active' },
];
export const stageOf = (id) => AGENDA_STAGES.find((s) => s.id === id) || AGENDA_STAGES[0];
export const SCOPES = { local: 'Local', state: 'State or region', national: 'National', global: 'Global', organization: 'An organisation' };
export const POLICY_KINDS = {
    bill: 'Model bill', ordinance: 'Local ordinance', resolution: 'Resolution', petition: 'Petition', open_letter: 'Open letter', org_policy: 'Organisation policy',
};
export const POLICY_STATUS = {
    draft: { label: 'Drafting', says: 'Open for editing' },
    review: { label: 'In review', says: 'Collecting signatures and comments' },
    ready: { label: 'Ready', says: 'Checked by moderators' },
    sent: { label: 'Sent', says: 'Delivered' },
    archived: { label: 'Archived', says: 'No longer active' },
};

export const topIdeas = (period = 'week', category = null) => withDemo(() => rpc('top_ideas', { p_period: period, p_category: category, p_limit: 30 }), demo.DEMO_TOP);

export const listAgenda = () => withDemo(async () =>
    unwrap(await supabase.from('agenda_items').select('*, idea:ideas(id, title, category, author_name, author_id)')
        .order('endorsements', { ascending: false }).limit(100)), demo.DEMO_AGENDA);
export const myEndorsements = (userId) => withDemo(async () => {
    if (!userId) return new Set();
    return new Set(unwrap(await supabase.from('agenda_endorsements').select('item_id').eq('user_id', userId)).map((r) => r.item_id));
}, new Set());
export const nominate = (ideaId, why, scope, place) => rpc('agenda_nominate', { p_idea: ideaId, p_why: why, p_scope: scope, p_place: place });
export const endorse = (itemId, on) => rpc('agenda_endorse', { p_item: itemId, p_on: on });
export const setAgendaStage = (itemId, stage, note = null, url = null) => rpc('agenda_set_stage', { p_item: itemId, p_stage: stage, p_note: note, p_url: url });
export const searchIdeas = (text) => withDemo(async () =>
    unwrap(await supabase.from('ideas').select('id, title, category').ilike('title', `%${String(text || '').replace(/[%]/g, ' ')}%`).order('votes', { ascending: false }).limit(8)), []);

const POLICY_COLS = `id, agenda_item_id, idea_id, title, kind, scope, place, summary, status, version, signatures, ai_assisted, is_seed, updated_at, created_at, author_id, staff_note, sent_to,
    author:profiles!policy_drafts_author_id_fkey(${PROFILE})`;
// Ranked: fuller drafts with more signatures first, thin ones lower (see
// policy_drafts_ranked in supabase/migrations/20270104950000_civic_ranking.sql).
// Before that migration runs, the newest edits come first as before.
export const listPolicies = () => withDemo(async () => {
    const [rows, ranked] = await Promise.all([
        supabase.from('policy_drafts').select(POLICY_COLS).order('updated_at', { ascending: false }).limit(60).then(unwrap),
        supabase.rpc('policy_drafts_ranked', { p_limit: 200 }).then(({ data, error }) => (error ? [] : data || [])),
    ]);
    if (!ranked.length) return rows;
    const place = new Map(ranked.map((r, i) => [r.id, i]));
    return [...rows].sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity));
}, demo.DEMO_POLICIES);
export const getPolicy = (id, userId) => withDemo(async () => {
    const [draft, editors, versions, mine, signers] = await Promise.all([
        supabase.from('policy_drafts').select(`${POLICY_COLS}, body`).eq('id', id).maybeSingle().then(unwrap),
        supabase.from('policy_editors').select(`user_id, profile:profiles!policy_editors_user_id_fkey(${PROFILE})`).eq('draft_id', id).then(unwrap),
        supabase.from('policy_versions').select(`id, version, created_at, editor:profiles!policy_versions_edited_by_fkey(${PROFILE})`).eq('draft_id', id).order('version', { ascending: false }).limit(30).then(unwrap),
        userId ? supabase.from('policy_signatures').select('show_name, comment').eq('draft_id', id).eq('user_id', userId).maybeSingle().then(unwrap) : Promise.resolve(null),
        supabase.rpc('policy_public_signers', { p_draft: id, p_limit: 30 }).then(unwrap),
    ]);
    return { draft, editors: editors || [], versions: versions || [], mySignature: mine, signers: signers || [] };
}, () => ({ draft: demo.DEMO_POLICIES.find((d) => d.id === id) || null, editors: [], versions: [], mySignature: null, signers: [] }));
export const savePolicy = ({ id = null, title, summary, body, kind, scope, place, agendaItemId = null, ideaId = null, ai = false }) =>
    rpc('policy_save', { p_id: id, p_title: title, p_summary: summary, p_body: body, p_kind: kind, p_scope: scope, p_place: place, p_agenda_item: agendaItemId, p_idea: ideaId, p_ai: ai });
export const setPolicyStatus = (id, status, note = null, sentTo = null) => rpc('policy_set_status', { p_draft: id, p_status: status, p_note: note, p_sent_to: sentTo });
export const signPolicy = (id, on, showName = false, comment = null) => rpc('policy_sign', { p_draft: id, p_on: on, p_show_name: showName, p_comment: comment });
export const addPolicyEditor = async (id, username) => {
    const prof = unwrap(await supabase.from('profiles').select('id').eq('username', String(username || '').replace(/^@/, '')).maybeSingle());
    if (!prof) throw new Error('No one has that username.');
    return rpc('policy_add_editor', { p_draft: id, p_user: prof.id, p_on: true });
};

export { stashDraft, takeDraft, takeLinkParam, draftSource, isAiDraft, HELPER_IDEA_KEY } from './drafts';
