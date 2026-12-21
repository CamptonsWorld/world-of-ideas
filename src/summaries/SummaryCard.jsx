// "What people are saying": an AI summary of the discussion on an idea or a
// long forum thread. The post's author chooses to show it; Claude reads the
// public comments and writes the summary, the mood, themes, open questions,
// suggestions and concerns (founder-ai, job idea_summary).
//
// compact: the short version (mood + summary) with a button for the rest.
// setup={false}: show nothing until there is a summary (no "turn it on" box).
import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, HelpCircle, Lightbulb, AlertTriangle, ThumbsUp, ThumbsDown, RefreshCw, EyeOff, Eye, ListPlus, ChevronDown, CheckCircle2, Power, Share2, MessageSquareText } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useFeature } from '../features';
import { timeAgo } from '../redesign/ui';
import * as api from './summaryApi';
import './summaries.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';

const MOOD_TEXT = api.MOODS;
const pct = (n, total) => (total > 0 ? Math.round((100 * n) / total) : 0);

const MoodBar = ({ counts = {}, mood }) => {
    const p = Number(counts.positive) || 0;
    const n = Number(counts.neutral) || 0;
    const c = Number(counts.critical) || 0;
    const total = p + n + c;
    const m = MOOD_TEXT[mood] || MOOD_TEXT.mixed;
    return (
        <div className="sm-mood">
            <div className="sm-mood-head">
                <span className={`sm-mood-label is-${m.tone}`}>{m.label}</span>
                {total > 0 && <span className="sm-muted">{p} positive · {n} neutral · {c} critical</span>}
            </div>
            {total > 0 && (
                <div className="sm-bar" role="img" aria-label={`${pct(p, total)}% positive, ${pct(n, total)}% neutral, ${pct(c, total)}% critical`}>
                    <span className="is-pos" style={{ width: `${pct(p, total)}%` }} />
                    <span className="is-neu" style={{ width: `${pct(n, total)}%` }} />
                    <span className="is-crit" style={{ width: `${pct(c, total)}%` }} />
                </div>
            )}
        </div>
    );
};

// Mood over time: one small stacked bar per summary run.
const MoodTrend = ({ history = [] }) => {
    if (history.length < 2) return null;
    return (
        <div className="sm-trend">
            <span className="sm-muted">Mood over time</span>
            <div className="sm-trend-bars" role="img" aria-label={`Mood over the last ${history.length} summaries: ${history.map((h) => (MOOD_TEXT[h.mood] || MOOD_TEXT.mixed).label.toLowerCase()).join(', then ')}`}>
                {history.map((h, i) => {
                    const p = Number(h.counts?.positive) || 0; const n = Number(h.counts?.neutral) || 0; const c = Number(h.counts?.critical) || 0;
                    const t = p + n + c || 1;
                    return (
                        <span key={i} className="sm-trend-col" title={`${new Date(h.at).toLocaleDateString()}: ${(MOOD_TEXT[h.mood] || MOOD_TEXT.mixed).label}`}>
                            <span className="sm-trend-bar">
                                <i className="is-crit" style={{ height: `${pct(c, t)}%` }} />
                                <i className="is-neu" style={{ height: `${pct(n, t)}%` }} />
                                <i className="is-pos" style={{ height: `${pct(p, t)}%` }} />
                            </span>
                            <span className="sm-trend-date" aria-hidden="true">{new Date(h.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                        </span>
                    );
                })}
            </div>
        </div>
    );
};

const jumpTo = (commentId) => {
    const el = document.getElementById(`comment-${commentId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('sm-flash');
    setTimeout(() => el.classList.remove('sm-flash'), 2200);
};

const List = ({ icon: Icon, title, items, render }) => (items?.length ? (
    <section className="sm-list">
        <h4><Icon size={15} aria-hidden="true" /> {title}</h4>
        <ul>{items.map((it, i) => <li key={i}>{render(it, i)}</li>)}</ul>
    </section>
) : null);

const SummaryCard = ({ type = 'idea', id, title, compact = false, example = false, setup = true, onOpenFull }) => {
    const on = useFeature('idea_summaries');
    const { user } = useAppContext();
    const plans = usePlans();
    const [data, setData] = useState(null);
    const [open, setOpen] = useState(!compact);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const [added, setAdded] = useState({});
    const [present, setPresent] = useState({});

    const load = useCallback(async () => {
        try { setData(await api.getSummary(type, id, title)); } catch { setData(null); }
    }, [type, id, title]);
    useEffect(() => { if (on && id) void load(); }, [on, id, load]);

    // Which linked comments are on this page (so "See comment" can scroll to them).
    useEffect(() => {
        if (!data?.summary) return undefined;
        const ids = [...(data.questions || []), ...(data.suggestions || []), ...(data.concerns || [])].map((x) => x.comment_id).filter(Boolean);
        if (!ids.length) return undefined;
        const check = () => setPresent(Object.fromEntries(ids.map((c) => [c, !!document.getElementById(`comment-${c}`)])));
        const t1 = setTimeout(check, 600); const t2 = setTimeout(check, 2500);
        return () => { clearTimeout(t1); clearTimeout(t2); };
    }, [data]);

    if (!on || !data || data.feature === false || data.found === false) return null;
    const demo = !!data.demo;
    const run = async (fn, done) => {
        setBusy(true); setNote('');
        try { const r = await fn(); if (done) setNote(done); return r; } catch (e) { setNote(e.message || 'Something went wrong.'); return null; } finally { setBusy(false); }
    };
    const setOn = async (v) => { const r = await run(() => api.setSummaryOn(type, id, v)); if (r) setData(r); };
    const refresh = async () => { const r = await run(() => api.refreshSummary(type, id), 'Asked for a fresh summary. It usually arrives within 10 minutes.'); if (r) setData(r); };
    const feedback = async (v) => {
        if (!user) { window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'login' })); return; }
        if (demo) return;
        const next = data.my_feedback === v ? null : v;
        const r = await run(() => api.giveFeedback(data.id, next), 'Thanks. This helps us check the summaries are fair.');
        if (r) setData((d) => ({ ...d, ...r }));
    };
    const hide = async (v) => {
        const reason = v ? window.prompt('Why hide this summary? The author will see this.') : null;
        if (v && !reason) return;
        if (await run(() => api.hideSummary(data.id, v, reason), v ? 'Hidden.' : 'Showing again.')) await load();
    };
    const addTask = async (s, i) => {
        const r = await run(() => plans.addTasks(id, [{ title: s.text.slice(0, 200), details: 'Suggested in the discussion (from the AI summary).', size: 'hour', skills: [], is_remote: true, position: 999 }]),
            'Added to the plan as an open task.');
        if (r) setAdded((a) => ({ ...a, [i]: true }));
    };
    const label = type === 'thread' ? 'replies' : 'comments';

    // Not showing yet: only the author and staff see these states.
    if (data.status !== 'ready' && !(data.status === 'hidden' && data.summary)) {
        if (!data.can_manage || !setup) return null;
        const intro = type === 'thread' ? 'Long thread? Show a short AI summary at the top so newcomers can catch up.' : 'Show an AI summary of the discussion on your idea: the overall mood, open questions and suggestions people made.';
        return (
            <div className="sm-card is-setup" data-tone="ai">
                <div className="sm-head"><Sparkles size={16} aria-hidden="true" /> <b>What people are saying</b> <span className="sm-chip">AI summary</span></div>
                {data.status === 'off' && <>
                    <p>{intro} It updates as new {label} come in, and you can turn it off at any time.</p>
                    <p className="sm-muted">Claude reads only public {label}, never names anyone, and doesn&rsquo;t change votes or rankings. It starts once there are {data.min_comments} {label}{data.comments < data.min_comments ? ` (${data.comments} so far)` : ''}.</p>
                    <button type="button" className="sm-btn is-primary" disabled={busy} onClick={() => setOn(true)}><Power size={14} /> Show an AI summary</button>
                </>}
                {data.status === 'too_few' && <p>On. The first summary starts once there are {data.min_comments} {label} ({data.comments} so far).</p>}
                {data.status === 'waiting' && <p>On. The first summary is on its way and usually shows within 10 minutes.</p>}
                {data.status === 'failed' && <p>The last try didn&rsquo;t work{data.fail_note ? ` (${data.fail_note})` : ''}. It will try again in a few hours.</p>}
                {data.status === 'held' && <p>The newest summary is waiting for a moderator to check it{data.hidden_reason ? ` (${data.hidden_reason})` : ''}.</p>}
                {data.status === 'hidden' && <p>A moderator hid this summary{data.hidden_reason ? `: ${data.hidden_reason}` : '.'}</p>}
                {data.status !== 'off' && <button type="button" className="sm-btn" disabled={busy} onClick={() => setOn(false)}>Turn off</button>}
                {note && <p className="sm-note" role="status">{note}</p>}
            </div>
        );
    }

    const s = data;
    const hidden = s.status === 'hidden';
    return (
        <div className={`sm-card${compact ? ' is-compact' : ''}${hidden ? ' is-hidden' : ''}`} data-tone="ai">
            <div className="sm-head">
                <Sparkles size={16} aria-hidden="true" /> <b>What people are saying</b>
                <span className="sm-chip">AI summary</span>
                {SHOW_EXAMPLE_LABELS && (s.example || example) && <span className="sm-chip is-example">Example</span>}
                {hidden && <span className="sm-chip is-stop">Hidden by a moderator</span>}
                <span className="sm-muted sm-when">From {s.source_count} {label} · {timeAgo(s.generated_at)}</span>
            </div>

            <MoodBar counts={s.counts} mood={s.mood} />
            <p className="sm-summary" dir="auto">{s.summary}</p>

            {!!s.themes?.length && (
                <div className="sm-themes" aria-label="What people keep talking about">
                    {s.themes.map((t, i) => <span key={i} className={`sm-theme is-${t.mood || 'neutral'}`}>{t.label}{t.count ? <em>{t.count}</em> : null}</span>)}
                </div>
            )}

            {compact && !open && (s.questions?.length || s.suggestions?.length || s.concerns?.length) ? (
                <button type="button" className="sm-btn is-link" onClick={() => (onOpenFull ? onOpenFull() : setOpen(true))}>
                    <ChevronDown size={14} /> Open questions, suggestions and concerns
                </button>
            ) : null}

            {open && <>
                <div className="sm-cols">
                    <List icon={HelpCircle} title="Open questions" items={s.questions} render={(x) => <>
                        <span dir="auto">{x.text}</span>
                        <span className="sm-item-meta">
                            {x.answered ? <span className="sm-tag is-go"><CheckCircle2 size={12} /> Answered</span> : <span className="sm-tag">Not answered yet</span>}
                            {x.comment_id && present[x.comment_id] && <button type="button" className="sm-btn is-link" onClick={() => jumpTo(x.comment_id)}>See comment</button>}
                        </span>
                    </>} />
                    <List icon={Lightbulb} title="Suggestions" items={s.suggestions} render={(x, i) => <>
                        <span dir="auto">{x.text}</span>
                        <span className="sm-item-meta">
                            {x.count > 1 && <span className="sm-tag">Backed by {x.count}</span>}
                            {x.comment_id && present[x.comment_id] && <button type="button" className="sm-btn is-link" onClick={() => jumpTo(x.comment_id)}>See comment</button>}
                            {type === 'idea' && s.can_manage && !s.example && !demo && (added[i]
                                ? <span className="sm-tag is-go"><CheckCircle2 size={12} /> In your plan</span>
                                : <button type="button" className="sm-btn is-link" disabled={busy} onClick={() => addTask(x, i)}><ListPlus size={13} /> Add to plan</button>)}
                        </span>
                    </>} />
                    <List icon={AlertTriangle} title="Concerns" items={s.concerns} render={(x) => <>
                        <span dir="auto">{x.text}</span>
                        {x.comment_id && present[x.comment_id] && <span className="sm-item-meta"><button type="button" className="sm-btn is-link" onClick={() => jumpTo(x.comment_id)}>See comment</button></span>}
                    </>} />
                </div>
                <div className="sm-foot-row">
                    <MoodTrend history={s.history} />
                    {s.reach && (
                        <div className="sm-reach sm-muted">
                            <span><MessageSquareText size={13} aria-hidden="true" /> {s.reach.comments_7d} new {label} this week</span>
                            {type === 'idea' && <span><Share2 size={13} aria-hidden="true" /> {s.reach.share_visits_7d} visits from shared links</span>}
                        </div>
                    )}
                </div>
            </>}

            <div className="sm-foot">
                <span className="sm-muted">Written by AI from public {label}. It can miss things, so read the {label} for the full picture.</span>
                <div className="sm-actions">
                    <span className="sm-muted">Fair summary?</span>
                    <button type="button" className="sm-btn is-icon" aria-pressed={s.my_feedback === true} disabled={busy} onClick={() => feedback(true)} aria-label="Yes, it is fair"><ThumbsUp size={14} /> {s.accurate || 0}</button>
                    <button type="button" className="sm-btn is-icon" aria-pressed={s.my_feedback === false} disabled={busy} onClick={() => feedback(false)} aria-label="No, it misses things"><ThumbsDown size={14} /> {s.inaccurate || 0}</button>
                    {s.can_manage && !demo && !hidden && s.new_since > 0 && s.refreshes_left !== 0 && (
                        <button type="button" className="sm-btn" disabled={busy || s.requested} onClick={refresh}>
                            <RefreshCw size={14} /> {s.requested ? 'Refresh asked' : `Refresh (${s.new_since} new)`}
                        </button>
                    )}
                    {s.can_manage && !demo && <button type="button" className="sm-btn" disabled={busy} onClick={() => setOn(false)}>Turn off</button>}
                    {s.can_hide && !demo && (hidden
                        ? <button type="button" className="sm-btn" disabled={busy} onClick={() => hide(false)}><Eye size={14} /> Show</button>
                        : <button type="button" className="sm-btn" disabled={busy} onClick={() => hide(true)}><EyeOff size={14} /> Hide</button>)}
                </div>
            </div>
            {note && <p className="sm-note" role="status">{note}</p>}
        </div>
    );
};

export default SummaryCard;
