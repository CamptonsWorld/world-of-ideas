// Club team spaces and connections: talks to the tables and functions in
// supabase/migrations/20261226100000_team_spaces.sql and
// 20261231600000_club_types_and_protections.sql (see docs/TEAM_SPACES.md).
import { supabase } from '../supabaseClient';

const PROFILE = 'id, display_name, username, avatar_url, skills, location, open_to';
const FILE_BUCKET = 'club-files';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong');
        if (/row-level security|permission denied/i.test(raw)) throw new Error('You can\u2019t do that in this club.');
        if (/^rate limit:/i.test(raw)) throw new Error(raw.replace(/^rate limit:\s*/i, 'Slow down: you can add '));
        throw new Error(raw.replace(/^ERROR:\s*/i, ''));
    }
    return data;
};
const rpc = async (fn, args) => unwrap(await supabase.rpc(fn, args));
const one = (row) => (Array.isArray(row) ? row[0] : row) || null;

export const GOVERNANCE = {
    led: { label: 'Led', says: 'Leads decide. Votes are polls that guide them.' },
    council: { label: 'Council', says: 'Leads run the club. Votes on rules, roles and settings bind them.' },
    member_run: { label: 'Member-run', says: 'Members decide by vote. The leader is elected.' },
};
export const JOIN_POLICY = {
    open: { label: 'Open', says: 'Anyone can join.' },
    request: { label: 'Request to join', says: 'Leads approve new members.' },
    invite: { label: 'Invite only', says: 'Only invited people can join.' },
};
// Club types (groups.kind). Rules for each are checked by the database.
export const CLUB_KINDS = {
    idea_team: { label: 'Idea team', icon: '💡', says: 'Runs one idea from plan to done. Started by the person who posted the idea.' },
    cause: { label: 'Cause', icon: '🌱', says: 'People working on the same cause or interest.' },
    local: { label: 'Local', icon: '📍', says: 'Neighbours in one town, city or area.' },
    org: { label: 'Organization', icon: '🏛️', says: 'A school, nonprofit, company or group. Needs a verified account.' },
    official: { label: 'Official', icon: '✅', says: 'Run by the World of Ideas team.' },
};
// Who can post (groups.posting).
export const POSTING = {
    members: { label: 'Members post', says: 'Members chat, post, add files and propose. Anyone can read.' },
    leads: { label: 'Leads post', says: 'Only leads and moderators post. Members read, upvote and vote. Good for announcements.' },
    closed: { label: 'Read-only', says: 'Nobody posts or joins; everything stays readable. Members can still vote to reopen.' },
};
export const LINK_KINDS = {
    website: { label: 'Website', icon: '🌐' },
    code: { label: 'Code', icon: '💻' },
    docs: { label: 'Docs', icon: '📄' },
    chat: { label: 'Chat', icon: '💬' },
    meeting: { label: 'Meeting', icon: '📅' },
    map: { label: 'Map', icon: '🗺️' },
    social: { label: 'Social', icon: '📣' },
    other: { label: 'Link', icon: '🔗' },
};
export const ROLE_LABEL = { leader: 'Leader', co_lead: 'Co-lead', moderator: 'Moderator', member: 'Member' };
export const ROLE_RANK = { leader: 4, co_lead: 3, moderator: 2, member: 1 };
export const OPEN_TO = [
    { id: 'team', label: 'Looking for a team' },
    { id: 'cofounder', label: 'Co-founder' },
    { id: 'volunteers', label: 'Looking for volunteers' },
    { id: 'mentoring', label: 'Open to mentoring' },
    { id: 'mentee', label: 'Looking for a mentor' },
    { id: 'hiring', label: 'Hiring' },
    { id: 'paid_work', label: 'Open to paid work' },
];
export const THREAD_CATEGORIES = [
    { id: 'general', label: 'General' },
    { id: 'question', label: 'Question' },
    { id: 'idea', label: 'Idea' },
    { id: 'event', label: 'Event' },
    { id: 'resource', label: 'Resource' },
    { id: 'decision', label: 'Decision' },
];
export const PROPOSAL_KINDS = {
    general: { label: 'Decision', needs: 'More than half' },
    rule_add: { label: 'Add a rule', needs: 'Two thirds' },
    rule_change: { label: 'Change a rule', needs: 'Two thirds' },
    rule_remove: { label: 'Remove a rule', needs: 'Two thirds' },
    charter: { label: 'Change the charter', needs: 'Two thirds' },
    governance: { label: 'Change how the club decides', needs: 'Two thirds' },
    settings: { label: 'Change settings', needs: 'More than half' },
    role: { label: 'Elect or change a role', needs: 'More than half' },
    remove_member: { label: 'Remove a member', needs: 'Two thirds' },
    fund_request: { label: 'Ask the Idea Fund', needs: 'More than half (advisory)' },
};
export const FILE_TYPES = {
    'application/pdf': 'PDF', 'image/png': 'Image', 'image/jpeg': 'Image', 'image/gif': 'Image', 'image/webp': 'Image',
    'text/plain': 'Text', 'text/markdown': 'Markdown', 'text/csv': 'CSV',
    'application/msword': 'Word', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
    'application/vnd.ms-excel': 'Excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
    'application/vnd.ms-powerpoint': 'PowerPoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint',
    'application/vnd.oasis.opendocument.text': 'Document', 'application/vnd.oasis.opendocument.spreadsheet': 'Spreadsheet',
    'application/vnd.oasis.opendocument.presentation': 'Presentation',
};
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

// ---------------------------------------------------------------- club ----
export const getClub = async (groupId) => unwrap(await supabase.from('groups').select('*').eq('id', groupId).maybeSingle());

export const getMembers = async (groupId) => {
    const rows = unwrap(await supabase.from('group_members')
        .select(`user_id, role, title, joined_at, muted_until, rules_accepted_at, profile:profiles!group_members_user_id_fkey(${PROFILE})`)
        .eq('group_id', groupId));
    return (rows || []).map((r) => ({ ...r, profile: one(r.profile) }))
        .sort((a, b) => (ROLE_RANK[b.role] || 0) - (ROLE_RANK[a.role] || 0) || String(a.joined_at).localeCompare(String(b.joined_at)));
};

// Checks a club name and type before creating it: { problem, similar: [{ id, name, kind }] }.
export const checkNewClub = (name, kind = 'cause', ideaId = null, place = null) => rpc('club_creation_check', {
    p_name: name, p_kind: kind, p_idea_id: ideaId || null, p_place: place || null,
});
export const createClub = async (userId, { name, description = '', kind = 'cause', ideaId = null, place = null, badge = '🏠', color = '#7d5fff', category = 'Community', posting, joinPolicy }) => {
    const row = {
        name: String(name || '').trim(), description: String(description || '').trim(), kind, leader_id: userId,
        idea_id: kind === 'idea_team' ? ideaId : null, place: place ? String(place).trim() : null,
        badge, color, category,
    };
    if (posting) row.posting = posting;
    if (joinPolicy) row.join_policy = joinPolicy;
    const club = unwrap(await supabase.from('groups').insert(row).select().single());
    await supabase.from('group_members').upsert({ group_id: club.id, user_id: userId, role: 'leader' }, { onConflict: 'group_id,user_id' });
    return club;
};
// The ideas someone posted, for starting an idea team.
export const getMyIdeas = async (userId) => unwrap(await supabase.from('ideas')
    .select('id, title').eq('author_id', userId).order('created_at', { ascending: false }).limit(50)) || [];
// The plan behind an idea team: goal, and how many tasks are done.
export const getIdeaPlan = async (ideaId) => {
    const [idea, plan, tasks] = await Promise.all([
        supabase.from('ideas').select('id, title').eq('id', ideaId).maybeSingle(),
        supabase.from('plans').select('goal, target_date, paused').eq('idea_id', ideaId).maybeSingle(),
        supabase.from('plan_tasks').select('id, status').eq('idea_id', ideaId),
    ]);
    const list = unwrap(tasks) || [];
    return {
        idea: unwrap(idea), plan: unwrap(plan),
        open: list.filter((t) => t.status === 'open').length,
        done: list.filter((t) => t.status === 'done').length,
        total: list.length,
    };
};
export const updateClub = async (groupId, patch) => unwrap(await supabase.from('groups').update(patch).eq('id', groupId).select().single());
export const joinClub = (groupId, message = '') => rpc('request_to_join_club', { p_group_id: groupId, p_message: message });
export const withdrawJoinRequest = (groupId) => rpc('withdraw_club_join_request', { p_group_id: groupId });
export const leaveClub = async (groupId, userId) => unwrap(await supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId));
export const acceptRules = (groupId) => rpc('accept_club_rules', { p_group_id: groupId });
export const getMyJoinRequest = async (groupId, userId) => one(unwrap(await supabase.from('group_join_requests')
    .select('*').eq('group_id', groupId).eq('user_id', userId).order('created_at', { ascending: false }).limit(1)));
export const getJoinRequests = async (groupId) => unwrap(await supabase.from('group_join_requests')
    .select(`*, profile:profiles!group_join_requests_user_id_fkey(${PROFILE})`)
    .eq('group_id', groupId).eq('status', 'pending').order('created_at'));
export const decideJoinRequest = (requestId, approve) => rpc('decide_club_join_request', { p_request_id: requestId, p_approve: approve });

export const setMemberRole = async (groupId, userId, role) => unwrap(await supabase.from('group_members')
    .update({ role }).eq('group_id', groupId).eq('user_id', userId).select().single());
export const setMemberTitle = async (groupId, userId, title) => unwrap(await supabase.from('group_members')
    .update({ title: title ? String(title).slice(0, 40) : null }).eq('group_id', groupId).eq('user_id', userId).select().single());
export const removeMember = (groupId, userId) => leaveClub(groupId, userId);
export const muteMember = (groupId, userId, hours = 24, ruleId = null) => rpc('mute_club_member', { p_group_id: groupId, p_user_id: userId, p_hours: hours, p_rule_id: ruleId });
export const handOver = (groupId, userId) => rpc('hand_over_club', { p_group_id: groupId, p_new_leader: userId });

// --------------------------------------------------------------- rules ----
export const getRules = async (groupId) => unwrap(await supabase.from('group_rules').select('*').eq('group_id', groupId).order('position').order('created_at'));
export const addRule = async (groupId, title, body, position) => unwrap(await supabase.from('group_rules')
    .insert({ group_id: groupId, title, body, position }).select().single());
export const updateRule = async (ruleId, patch) => unwrap(await supabase.from('group_rules').update(patch).eq('id', ruleId).select().single());
export const deleteRule = async (ruleId) => unwrap(await supabase.from('group_rules').delete().eq('id', ruleId));

// ---------------------------------------------------------------- chat ----
export const getChannels = async (groupId) => unwrap(await supabase.from('group_channels')
    .select('*').eq('group_id', groupId).eq('archived', false).order('position').order('created_at'));
export const createChannel = async (groupId, name, topic = '', leadsOnly = false) => unwrap(await supabase.from('group_channels')
    .insert({ group_id: groupId, name: String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30), topic, leads_only: leadsOnly })
    .select().single());
export const getChat = async (channelId, limit = 80) => {
    const rows = unwrap(await supabase.from('group_chat_messages')
        .select(`id, text, created_at, user_id, reply_to, channel_id, author:profiles!group_chat_messages_user_id_fkey(${PROFILE})`)
        .eq('channel_id', channelId).order('created_at', { ascending: false }).limit(limit));
    return (rows || []).map((r) => ({ ...r, author: one(r.author) })).reverse();
};
export const sendChat = async (groupId, channelId, text, replyTo = null) => unwrap(await supabase.from('group_chat_messages')
    .insert({ group_id: groupId, channel_id: channelId, text, reply_to: replyTo }).select().single());
export const deleteChat = async (messageId) => unwrap(await supabase.from('group_chat_messages').delete().eq('id', messageId));

// --------------------------------------------------------------- forum ----
export const getThreads = async (groupId) => {
    const rows = unwrap(await supabase.from('group_posts')
        .select(`*, author:profiles!group_posts_author_id_fkey(${PROFILE})`)
        .eq('group_id', groupId).order('pinned', { ascending: false }).order('last_activity_at', { ascending: false }).limit(100));
    return (rows || []).map((r) => ({ ...r, author: one(r.author) }));
};
export const getThread = async (postId) => {
    const [post, replies] = await Promise.all([
        supabase.from('group_posts').select(`*, author:profiles!group_posts_author_id_fkey(${PROFILE})`).eq('id', postId).maybeSingle(),
        supabase.from('group_post_replies').select(`*, author:profiles!group_post_replies_author_id_fkey(${PROFILE})`).eq('post_id', postId).order('created_at'),
    ]);
    const p = unwrap(post);
    return { post: p ? { ...p, author: one(p.author) } : null, replies: (unwrap(replies) || []).map((r) => ({ ...r, author: one(r.author) })) };
};
export const getMyUpvotes = async (groupId, userId) => {
    if (!userId) return new Set();
    const rows = unwrap(await supabase.from('group_post_votes').select('post_id, reply_id').eq('group_id', groupId).eq('user_id', userId));
    return new Set((rows || []).map((r) => r.post_id || r.reply_id));
};
export const createThread = async (groupId, userId, title, body, category = 'general') => unwrap(await supabase.from('group_posts')
    .insert({ group_id: groupId, author_id: userId, title, body, category }).select().single());
export const replyToThread = async (postId, body, parentId = null) => unwrap(await supabase.from('group_post_replies')
    .insert({ post_id: postId, body, parent_id: parentId }).select().single());
export const deleteReply = async (replyId) => unwrap(await supabase.from('group_post_replies').delete().eq('id', replyId));
export const upvote = async ({ postId = null, replyId = null }, on) => {
    if (on) return unwrap(await supabase.from('group_post_votes').insert({ post_id: postId, reply_id: replyId }));
    const q = supabase.from('group_post_votes').delete();
    return unwrap(await (postId ? q.eq('post_id', postId) : q.eq('reply_id', replyId)));
};
export const moderateThread = (postId, action, replyId = null) => rpc('moderate_club_thread', { p_post_id: postId, p_action: action, p_reply_id: replyId });

// --------------------------------------------------------------- files ----
export const getFiles = async (groupId) => {
    const rows = unwrap(await supabase.from('group_files')
        .select(`*, uploader:profiles!group_files_uploaded_by_fkey(${PROFILE})`)
        .eq('group_id', groupId).order('folder').order('created_at', { ascending: false }));
    return (rows || []).map((r) => ({ ...r, uploader: one(r.uploader) }));
};
export const addLink = async (groupId, { name, url, folder = '', description = '', linkKind = 'other', pinned = false }) => unwrap(await supabase.from('group_files')
    .insert({ group_id: groupId, kind: 'link', name, url, folder, description, link_kind: linkKind, pinned }).select().single());
export const pinLink = async (fileId, pinned) => unwrap(await supabase.from('group_files').update({ pinned }).eq('id', fileId).select().single());
export const uploadFile = async (groupId, file, { folder = '', description = '' } = {}) => {
    if (!FILE_TYPES[file.type]) throw new Error('That file type isn\u2019t allowed. Use PDF, images, Office files, CSV, text or Markdown.');
    if (file.size > MAX_FILE_BYTES) throw new Error('Files can be up to 10 MB.');
    const safe = String(file.name || 'file').replace(/[^\w.-]+/g, '_').slice(-80);
    const key = `${groupId}/${crypto.randomUUID()}-${safe}`;
    unwrap(await supabase.storage.from(FILE_BUCKET).upload(key, file, { contentType: file.type, upsert: false }));
    try {
        return unwrap(await supabase.from('group_files').insert({
            group_id: groupId, kind: 'file', name: file.name, storage_path: key, mime_type: file.type,
            size_bytes: file.size, folder, description,
        }).select().single());
    } catch (e) {
        await supabase.storage.from(FILE_BUCKET).remove([key]);
        throw e;
    }
};
export const updateFile = async (fileId, patch) => unwrap(await supabase.from('group_files').update(patch).eq('id', fileId).select().single());
export const fileUrl = async (row) => {
    if (row.kind === 'link') return row.url;
    const { data, error } = await supabase.storage.from(FILE_BUCKET).createSignedUrl(row.storage_path, 300);
    if (error) throw new Error('Could not open the file.');
    return data.signedUrl;
};
export const deleteFile = async (row) => {
    unwrap(await supabase.from('group_files').delete().eq('id', row.id));
    if (row.storage_path) await supabase.storage.from(FILE_BUCKET).remove([row.storage_path]);
};

// ----------------------------------------------------------- moderation ----
export const removeContent = (type, id, ruleId, note = '') => rpc('remove_club_content', { p_type: type, p_id: id, p_rule_id: ruleId, p_note: note });
// Names are looked up separately: the log doesn't link to profiles, so it can keep
// its entries unchanged when someone deletes their account (they show as Former member).
export const getLog = async (groupId, limit = 60) => {
    const rows = unwrap(await supabase.from('group_audit_log').select('*')
        .eq('group_id', groupId).order('id', { ascending: false }).limit(limit)) || [];
    const ids = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))];
    const people = ids.length ? unwrap(await supabase.from('profiles').select(PROFILE).in('id', ids)) || [] : [];
    const byId = new Map(people.map((p) => [p.id, p]));
    return rows.map((r) => ({ ...r, actor: r.actor_id ? byId.get(r.actor_id) || { display_name: 'Former member' } : null }));
};

// The whole log, oldest first, with the fields the browser check needs
// (src/team/logCheck.js). Up to 5,000 entries.
export const getLogForCheck = async (groupId) => {
    const out = [];
    for (let from = 0; from < 5000; from += 1000) {
        const rows = unwrap(await supabase.from('group_audit_log')
            .select('id, seq, group_id, actor_id, action, target_id, detail_text:detail::text, created_at, prev_hash, hash')
            .eq('group_id', groupId).order('seq').range(from, from + 999)) || [];
        out.push(...rows);
        if (rows.length < 1000) break;
    }
    return out;
};

// --------------------------------------------------------------- votes ----
export const getProposals = async (groupId) => {
    try { await supabase.rpc('close_due_club_proposals', { p_group_id: groupId }); } catch { /* best effort */ }
    const rows = unwrap(await supabase.from('group_proposals')
        .select(`*, author:profiles!group_proposals_author_id_fkey(${PROFILE})`)
        .eq('group_id', groupId).order('created_at', { ascending: false }).limit(100));
    return (rows || []).map((r) => ({ ...r, author: one(r.author) }));
};
export const getProposalDetail = async (proposalId) => {
    const [votes, sponsors, voters] = await Promise.all([
        supabase.from('group_proposal_votes').select(`*, voter:profiles!group_proposal_votes_user_id_fkey(${PROFILE})`).eq('proposal_id', proposalId).order('updated_at'),
        supabase.from('group_proposal_sponsors').select('user_id').eq('proposal_id', proposalId),
        supabase.from('group_proposal_voters').select('user_id').eq('proposal_id', proposalId),
    ]);
    return {
        votes: (unwrap(votes) || []).map((v) => ({ ...v, voter: one(v.voter) })),
        sponsors: (unwrap(sponsors) || []).map((s) => s.user_id),
        voters: new Set((unwrap(voters) || []).map((v) => v.user_id)),
    };
};
export const isEligible = (groupId, userId) => rpc('woi_group_eligible', { p_group_id: groupId, p_user_id: userId });
export const propose = (groupId, kind, title, body = '', payload = {}) => rpc('propose_in_club', { p_group_id: groupId, p_kind: kind, p_title: title, p_body: body, p_payload: payload });
export const sponsor = (proposalId) => rpc('sponsor_club_proposal', { p_id: proposalId });
export const vote = (proposalId, choice, reason = '') => rpc('vote_on_club_proposal', { p_id: proposalId, p_choice: choice, p_reason: reason });
export const cancelProposal = (proposalId, reason = '') => rpc('cancel_club_proposal', { p_id: proposalId, p_reason: reason });

// -------------------------------------------------------------- people ----
export const suggestPeople = async (limit = 12) => {
    const rows = await rpc('suggest_people', { p_limit: limit });
    if (!rows?.length) return [];
    const profiles = unwrap(await supabase.from('profiles').select(PROFILE).in('id', rows.map((r) => r.profile_id)));
    const byId = new Map((profiles || []).map((p) => [p.id, p]));
    return rows.map((r) => ({ ...r, profile: byId.get(r.profile_id) })).filter((r) => r.profile);
};
export const suggestClubs = async (limit = 6) => {
    const rows = await rpc('suggest_clubs', { p_limit: limit });
    if (!rows?.length) return [];
    const clubs = unwrap(await supabase.from('groups').select('*').in('id', rows.map((r) => r.group_id)));
    const byId = new Map((clubs || []).map((c) => [c.id, c]));
    return rows.map((r) => ({ ...r, club: byId.get(r.group_id) })).filter((r) => r.club);
};
export const requestConnection = (userId, note = '') => rpc('request_connection', { p_user_id: userId, p_note: note });
export const respondConnection = (id, accept) => rpc('respond_connection', { p_id: id, p_accept: accept });
export const removeConnection = async (id) => unwrap(await supabase.from('connections').delete().eq('id', id));
export const getConnections = async (userId) => {
    if (!userId) return [];
    const rows = unwrap(await supabase.from('connections')
        .select(`*, requester:profiles!connections_requester_id_fkey(${PROFILE}), addressee:profiles!connections_addressee_id_fkey(${PROFILE})`)
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`).order('created_at', { ascending: false }));
    return (rows || []).map((r) => {
        const mine = r.requester_id === userId;
        return { ...r, incoming: !mine, other: one(mine ? r.addressee : r.requester) };
    });
};
export const setOpenTo = async (userId, tags) => unwrap(await supabase.from('profiles').update({ open_to: tags }).eq('id', userId).select('open_to').single());
export const getMessageRequests = async (userId) => {
    if (!userId) return [];
    const rows = unwrap(await supabase.from('messages')
        .select(`id, from_id, text, created_at, read, sender:profiles!messages_from_id_fkey(${PROFILE})`)
        .eq('to_id', userId).eq('is_request', true).eq('read', false).order('created_at', { ascending: false }).limit(100));
    const bySender = new Map();
    for (const r of rows || []) if (!bySender.has(r.from_id)) bySender.set(r.from_id, { ...r, sender: one(r.sender) });
    return [...bySender.values()];
};
export const answerMessageRequest = (fromId, accept) => rpc('answer_message_request', { p_from: fromId, p_accept: accept });
