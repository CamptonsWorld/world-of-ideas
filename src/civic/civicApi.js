// Mini ideas, polls, and laws and bills. Talks to
// supabase/migrations/20270104900000_idea_bar_polls_and_bills.sql (see
// docs/IDEA_BAR_POLLS_BILLS.md).
//
// Reads fall back to the examples in demoData.js when the database can't be
// reached or hasn't been upgraded yet, so the pages still show what they're for.
import { supabase } from '../supabaseClient';
import * as demo from './demoData';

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
const demoOnly = () => { throw new Error('This is an example. Real ones open with the next update.'); };

export const TOPICS = [
    { id: 'general', label: 'General' }, { id: 'infrastructure', label: 'Streets and buildings' }, { id: 'ecology', label: 'Climate and nature' },
    { id: 'education', label: 'Learning' }, { id: 'health', label: 'Health' }, { id: 'policy', label: 'Laws and policy' },
    { id: 'business', label: 'Work and business' }, { id: 'apps', label: 'Apps and tech' }, { id: 'philanthropy', label: 'Helping others' },
    { id: 'arts', label: 'Arts and culture' },
];
export const topicLabel = (id) => TOPICS.find((t) => t.id === id)?.label || (id ? id.charAt(0).toUpperCase() + id.slice(1) : 'General');

export const report = (type, id, reason) => rpc('civic_report', { p_type: type, p_id: id, p_reason: reason });

// ---------------------------------------------------------------------------
// Mini ideas
// ---------------------------------------------------------------------------
export const listMinis = ({ sort = 'hot', topic = null } = {}) => withDemo(async () =>
    (await rpc('mini_ideas_feed', { p_sort: sort, p_topic: topic, p_limit: 60, p_offset: 0 })) || [],
() => {
    let rows = demo.DEMO_MINIS.filter((m) => !topic || m.topic === topic);
    if (sort === 'ready') rows = rows.filter((m) => m.ready_at && !m.promoted_idea_id);
    if (sort === 'grown') rows = rows.filter((m) => m.promoted_idea_id);
    if (sort === 'mine') rows = [];
    if (sort === 'new') rows = [...rows].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    else rows = [...rows].sort((a, b) => (b.sparks + 3 * b.grows) - (a.sparks + 3 * a.grows));
    return rows;
});

export const getMini = (id) => withDemo(async () => {
    const rows = unwrap(await supabase.from('mini_ideas').select('*').eq('id', id).limit(1));
    return rows?.[0] || null;
}, () => demo.DEMO_MINIS.find((m) => m.id === id) || null);

export const listMiniReplies = (id) => withDemo(async () =>
    unwrap(await supabase.from('mini_idea_replies').select('id, author_id, author_name, body, held_at, is_seed, created_at').eq('mini_id', id).order('created_at')) || [],
() => demo.DEMO_MINI_REPLIES[id] || []);

export const postMini = (body, topic) => rpc('mini_idea_post', { p_body: body, p_topic: topic || 'general' });
export const replyMini = (id, body) => (isDemo({ id }) ? demoOnly() : rpc('mini_idea_reply', { p_mini: id, p_body: body }));
export const reactMini = (id, kind, on) => (isDemo({ id }) ? demoOnly() : rpc('mini_idea_react', { p_mini: id, p_kind: kind, p_on: on }));
export const promoteMini = (id, ideaId) => rpc('mini_idea_promote', { p_mini: id, p_idea: ideaId });
export const deleteMini = (id) => rpc('mini_idea_delete', { p_mini: id });

// ---------------------------------------------------------------------------
// Polls
// ---------------------------------------------------------------------------
export const POLL_KINDS = {
    choice: { label: 'One choice', hint: 'People pick one answer.' },
    multi: { label: 'Several choices', hint: 'People pick up to a number you set.' },
    yes_no: { label: 'Yes or no', hint: 'Yes, No and Not sure.' },
    scale: { label: 'Agree or disagree', hint: 'Five steps from strongly disagree to strongly agree.' },
};

const demoResults = (p, mine = []) => {
    const see = p.status !== 'open' || p.results_mode === 'live' || mine.length > 0;
    const options = p.demo_options || [];
    return {
        poll_id: p.id, status: p.status, kind: p.kind, voters: p.voters, voters_established: p.voters_established,
        closes_at: p.closes_at, my_votes: mine, can_see: see, can_vote: false, why_not: 'This is an example poll.',
        options: see ? options.map(({ id, label, votes }) => ({ id, label, votes })) : options.map(({ id, label }) => ({ id, label })),
        established: see ? options.map(({ id, label, votes_established }) => ({ id, label, votes: votes_established })) : null,
        gap: 0,
        countries: see ? (p.demo_countries || []).map((c) => ({
            country: c.country, voters: c.voters,
            options: Object.fromEntries(options.map((o, i) => [o.id, Math.round((c.split[i] || 0) * c.voters)])),
        })) : null,
        countries_hidden: see ? 9 : 0,
    };
};

export const listPolls = ({ tab = 'trending', topic = null, bill = null } = {}) => withDemo(async () =>
    (await rpc('polls_feed', { p_tab: tab, p_topic: topic, p_bill: bill, p_limit: 40, p_offset: 0 })) || [],
() => {
    let rows = demo.DEMO_POLLS.filter((p) => !topic || p.topic === topic);
    if (tab === 'world') rows = rows.filter((p) => p.scope === 'world');
    else if (tab === 'featured') rows = rows.filter((p) => p.is_featured);
    else if (tab === 'results') rows = rows.filter((p) => p.status === 'closed');
    else if (tab === 'bill') rows = rows.filter((p) => p.bill_id === bill);
    else if (tab === 'mine' || tab === 'held') rows = [];
    else rows = rows.filter((p) => p.status === 'open');
    return rows;
});

export const getPoll = (id) => withDemo(async () => {
    const rows = unwrap(await supabase.from('polls').select('*, options:poll_options(id, label, sort)').eq('id', id).limit(1));
    const p = rows?.[0];
    if (p) p.options = (p.options || []).sort((a, b) => a.sort - b.sort);
    return p || null;
}, () => demo.DEMO_POLLS.find((p) => p.id === id) || null);

export const pollResults = (poll) => withDemo(() => rpc('poll_results', { p_poll: poll.id }), () => demoResults(poll));
export const demoVote = (poll, ids) => demoResults(poll, ids);
export const votePoll = (id, optionIds, country) => rpc('poll_vote', { p_poll: id, p_options: optionIds, p_country: country || null });
export const createPoll = (p) => rpc('poll_create', {
    p_question: p.question, p_options: p.options || [], p_kind: p.kind, p_details: p.details || '', p_scope: p.scope,
    p_topic: p.topic, p_days: p.days, p_results: p.results, p_max_choices: p.maxChoices || 2, p_bill: p.billId || null, p_idea: p.ideaId || null,
});
export const closePoll = (id) => rpc('poll_close', { p_poll: id });
export const deletePoll = (id) => rpc('poll_delete', { p_poll: id });
export const moderatePoll = (id, action, note) => rpc('poll_moderate', { p_poll: id, p_action: action, p_note: note || null });
export const pollShared = (id) => (isDemo({ id }) ? Promise.resolve(null) : rpc('poll_shared', { p_poll: id }).catch(() => null));

// Voters can add their country for the world view. Remembered on this device only.
const COUNTRY_KEY = 'woi_vote_country';
export const savedCountry = () => { try { return localStorage.getItem(COUNTRY_KEY) || ''; } catch { return ''; } };
export const saveCountry = (c) => { try { if (c) localStorage.setItem(COUNTRY_KEY, c); else localStorage.removeItem(COUNTRY_KEY); } catch { /* private mode */ } };

// ---------------------------------------------------------------------------
// Laws and bills
// ---------------------------------------------------------------------------
export const STANCES = {
    support: { label: 'Support', tone: 'needs' },
    oppose: { label: 'Oppose', tone: 'ideas' },
    unsure: { label: 'Not sure', tone: 'night' },
};
export const LEVELS = { local: 'Local', state: 'State or province', national: 'National', international: 'International' };
export const STAGES = [
    ['introduced', 'Introduced'], ['committee', 'In committee'], ['floor', 'Up for a vote'], ['passed_one', 'Passed one chamber'],
    ['passed_both', 'Passed both chambers'], ['signed', 'Signed into law'], ['enacted', 'In force'], ['vetoed', 'Vetoed'],
    ['failed', 'Failed'], ['withdrawn', 'Withdrawn'], ['ballot', 'On the ballot'],
];
export const stageLabel = (s) => (STAGES.find(([id]) => id === s) || [s, s])[1];

export const listBills = ({ tab = 'active', level = null, topic = null } = {}) => withDemo(async () =>
    (await rpc('bills_list', { p_tab: tab, p_level: level, p_topic: topic })) || [],
() => demo.DEMO_BILLS.filter((b) => (!level || b.level === level) && (!topic || b.topic === topic) && tab !== 'following' && tab !== 'drafts' && tab !== 'decided')
    .map((b) => ({ ...b, supports: null, opposes: null, unsures: null })));

export const getBill = (id) => withDemo(() => rpc('bill_get', { p_bill: id }), () => demo.DEMO_BILLS.find((b) => b.id === id) || null);

const demoBillResults = (b, stance = null) => {
    const see = !!stance;
    const split = (k) => Math.round(b[k] * 0.8);
    return {
        bill_id: b.id, voters: b.voters, can_see: see, my_stance: stance, following: false, can_vote: false, why_not: 'This is an example bill.',
        all: see ? { support: b.supports, oppose: b.opposes, unsure: b.unsures } : null,
        established: see ? { support: split('supports'), oppose: split('opposes'), unsure: split('unsures'), voters: Math.round(b.voters * 0.8) } : null,
        local: see ? { support: Math.round(b.supports / 3), oppose: Math.round(b.opposes / 3), unsure: Math.round(b.unsures / 3), voters: b.voters_local } : null,
        local_voters: b.voters_local, countries: see ? [] : null,
    };
};
export const billResults = (bill) => withDemo(() => rpc('bill_results', { p_bill: bill.id }), () => demoBillResults(bill));
export const demoBillVote = (bill, stance) => demoBillResults(bill, stance);
export const billReasons = (id, stance = null) => withDemo(async () => (await rpc('bill_reasons', { p_bill: id, p_stance: stance, p_limit: 30 })) || [],
    () => (demo.DEMO_REASONS[id] || []).filter((r) => !stance || r.stance === stance));
export const voteBill = (id, stance, { reason = null, isLocal = false, country = null } = {}) =>
    rpc('bill_vote', { p_bill: id, p_stance: stance, p_reason: reason || null, p_is_local: !!isLocal, p_country: country || null });
export const followBill = (id, on) => rpc('bill_follow', { p_bill: id, p_on: on });

// ---------------------------------------------------------------------------
// The idea bar
// ---------------------------------------------------------------------------
export const ideaBarCheck = (input, ideaId = null) => rpc('idea_bar_check', {
    p_title: input.title || '', p_pitch: input.pitch || '', p_body: input.body || '', p_tags: input.tags || 0,
    p_media: !!input.media, p_place: !!input.place, p_asks: input.asks || 0, p_idea: ideaId,
});
export const ideaBarLog = (score, choice) => supabase.rpc('idea_bar_log', { p_score: Math.round(score || 0), p_choice: choice }).then(() => null, () => null);
export const getBarSettings = () => withDemo(async () => {
    const rows = unwrap(await supabase.from('idea_bar_settings').select('bar, mini_grow_goal, mini_adopt_days').limit(1));
    return rows?.[0] || { bar: 50, mini_grow_goal: 5, mini_adopt_days: 14 };
}, { bar: 50, mini_grow_goal: 5, mini_adopt_days: 14 });

// Share links: /p/<poll> and /b/<bill> unfurl as cards (api/share.js).
export const pollLink = (id) => `${typeof window !== 'undefined' ? window.location.origin : 'https://worldofideas.earth'}/p/${id}`;
export const billLink = (id) => `${typeof window !== 'undefined' ? window.location.origin : 'https://worldofideas.earth'}/b/${id}`;
export const miniLink = (id) => `${typeof window !== 'undefined' ? window.location.origin : 'https://worldofideas.earth'}/?page=mini&mini=${id}`;

// Staff: release, remove or hold a mini idea, reply, poll or bill reason.
export const civicModerate = (type, id, action, note = null) => rpc('civic_moderate', { p_type: type, p_id: id, p_action: action, p_note: note });
