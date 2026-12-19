import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';

// Admin console: tune the "For You" feed.
//   Weights  - the knobs in feed_ranking_weights (admins edit, moderators view)
//   Feed     - the live ranked feed with each idea's score parts, and
//              pin / boost / demote / hide per idea
//   Review   - suggestions waiting for a staff decision (from the AI pass)

const card = { padding: '1rem', border: '1px solid var(--color-border)', borderRadius: '10px', background: 'var(--bg-card)' };
const muted = { color: 'var(--color-text-muted)', fontSize: '0.85rem' };
const smallBtn = { padding: '0.3rem 0.6rem', borderRadius: '7px', border: '1px solid var(--color-border)', background: 'var(--bg-card)', color: 'var(--color-text-main)', cursor: 'pointer', fontSize: '0.8rem' };

const fmt = (v, digits = 1) => {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(digits) : '–';
};

const ACTION_LABEL = {
    pin: 'Pin to top',
    boost: 'Boost',
    demote: 'Demote',
    hide: 'Hide from For You',
    add_tags: 'Add tags',
};

const describePayload = (item) => {
    const p = item?.payload || {};
    if (item.action === 'pin') return `for ${p.days ?? 3} days`;
    if (item.action === 'boost' || item.action === 'demote') return `x${p.boost ?? (item.action === 'boost' ? 1.5 : 0.5)}`;
    if (item.action === 'add_tags') return (p.tags || []).join(', ');
    return '';
};

const FeedRankingPanel = () => {
    const {
        isAdmin,
        getFeedRankingWeights, setFeedRankingWeight, resetFeedRankingWeights,
        getFeedRankingPreview, setIdeaRankOverride, clearIdeaRankOverride,
        getRankingReviewQueue, decideRankingReview,
    } = useAppContext();

    const [section, setSection] = useState('feed');
    const [weights, setWeights] = useState([]);
    const [drafts, setDrafts] = useState({});
    const [preview, setPreview] = useState([]);
    const [queue, setQueue] = useState([]);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [expanded, setExpanded] = useState(null);

    const load = useCallback(async () => {
        const [w, p, rq] = await Promise.all([
            getFeedRankingWeights(),
            getFeedRankingPreview(80),
            getRankingReviewQueue('pending'),
        ]);
        setWeights(w);
        setDrafts({});
        setPreview(p);
        setQueue(rq);
    }, [getFeedRankingWeights, getFeedRankingPreview, getRankingReviewQueue]);

    // The context functions are recreated on every render, so load once on
    // open and after each change rather than on every identity change.
    useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const run = async (fn, okText) => {
        setBusy(true);
        setMessage('');
        const res = await fn();
        setBusy(false);
        if (res && res.success === false) {
            setMessage(res.reason || 'That did not work.');
            return;
        }
        if (okText) setMessage(okText);
        await load();
    };

    const groups = useMemo(() => {
        const out = new Map();
        for (const w of weights) {
            const g = w.group_name || 'Signals';
            if (!out.has(g)) out.set(g, []);
            out.get(g).push(w);
        }
        return [...out.entries()];
    }, [weights]);

    const changed = Object.keys(drafts).filter((k) => {
        const w = weights.find((x) => x.key === k);
        return w && Number(drafts[k]) !== Number(w.value);
    });

    const saveWeights = () => run(async () => {
        for (const key of changed) {
            const res = await setFeedRankingWeight(key, drafts[key]);
            if (!res.success) return res;
        }
        return { success: true };
    }, `Saved ${changed.length} weight${changed.length === 1 ? '' : 's'}. The feed uses them right away.`);

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {[
                    ['feed', 'Ranked feed'],
                    ['weights', 'Weights'],
                    ['review', `Review queue${queue.length ? ` (${queue.length})` : ''}`],
                ].map(([key, label]) => (
                    <button
                        key={key}
                        onClick={() => setSection(key)}
                        style={{ ...smallBtn, fontSize: '0.9rem', padding: '0.45rem 0.8rem', fontWeight: section === key ? 'bold' : 'normal', background: section === key ? 'var(--color-primary)' : 'var(--bg-card)', color: section === key ? 'white' : 'var(--color-text-main)', border: section === key ? 'none' : smallBtn.border }}
                    >
                        {label}
                    </button>
                ))}
                <button onClick={() => void load()} style={smallBtn} disabled={busy}>Refresh</button>
                {message && <span style={muted}>{message}</span>}
            </div>

            {section === 'weights' && (
                <div style={{ display: 'grid', gap: '1rem' }}>
                    <div style={{ ...card, ...muted }}>
                        Score = (base + engagement + AI quality + completeness + reputation + new voice + real progress)
                        ÷ (age in hours + offset)<sup>gravity</sup> × staff boost × spam factor × diversity.
                        Confirmed work turns an idea's age back toward its latest work, all the way once 3 or more people are doing it.
                        {!isAdmin && ' Only admins can change weights.'}
                    </div>
                    {groups.map(([group, rows]) => (
                        <div key={group} style={card}>
                            <h3 style={{ marginTop: 0 }}>{group}</h3>
                            <div style={{ display: 'grid', gap: '0.9rem' }}>
                                {rows.map((w) => {
                                    const value = drafts[w.key] ?? w.value;
                                    const max = Number(w.max_value);
                                    const step = max <= 1 ? 0.01 : max <= 3 ? 0.05 : max <= 10 ? 0.1 : 1;
                                    return (
                                        <label key={w.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 220px) 1fr 80px', gap: '0.8rem', alignItems: 'center' }}>
                                            <span>
                                                <strong>{w.label}</strong>
                                                <div style={muted}>{w.description}</div>
                                            </span>
                                            <input
                                                type="range"
                                                min={w.min_value}
                                                max={w.max_value}
                                                step={step}
                                                value={value}
                                                disabled={!isAdmin || busy}
                                                onChange={(e) => setDrafts((d) => ({ ...d, [w.key]: e.target.value }))}
                                            />
                                            <span style={{ textAlign: 'right' }}>
                                                {fmt(value, step < 0.1 ? 2 : 1)}
                                                {Number(value) !== Number(w.default_value) && (
                                                    <div style={muted}>default {fmt(w.default_value, step < 0.1 ? 2 : 1)}</div>
                                                )}
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                    {isAdmin && (
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button onClick={saveWeights} disabled={busy || changed.length === 0} style={{ ...smallBtn, background: 'var(--color-primary)', color: 'white', border: 'none', fontSize: '0.9rem', padding: '0.5rem 1rem' }}>
                                Save {changed.length || ''} change{changed.length === 1 ? '' : 's'}
                            </button>
                            <button onClick={() => setDrafts({})} disabled={busy || changed.length === 0} style={smallBtn}>Discard</button>
                            <button
                                onClick={() => { if (window.confirm('Put every weight back to its default?')) void run(resetFeedRankingWeights, 'Weights reset to defaults.'); }}
                                disabled={busy}
                                style={smallBtn}
                            >
                                Reset all to defaults
                            </button>
                        </div>
                    )}
                </div>
            )}

            {section === 'feed' && (
                <div style={{ display: 'grid', gap: '0.6rem' }}>
                    <div style={muted}>The For You feed as visitors see it now, top first. Hidden ideas are listed last. Click a row for its score breakdown.</div>
                    {preview.length === 0 && <div style={muted}>No ideas yet, or the ranking is not installed on this database.</div>}
                    {preview.map((r) => {
                        const open = expanded === r.idea_id;
                        const boosted = Number(r.boost) !== 1;
                        return (
                            <div key={r.idea_id} style={{ ...card, opacity: r.hidden ? 0.55 : 1 }}>
                                <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                    <span style={{ fontWeight: 'bold', width: '2.5rem' }}>{r.hidden ? '–' : `#${r.rank}`}</span>
                                    <button onClick={() => setExpanded(open ? null : r.idea_id)} style={{ flex: 1, minWidth: '200px', textAlign: 'left', background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }}>
                                        <strong>{r.title}</strong>
                                        <div style={muted}>
                                            {r.author_name || 'Unknown'} · {r.category} · {fmt(r.age_hours, 0)}h old · score {fmt(r.score, 3)}
                                            {r.pinned && ' · 📌 pinned'}
                                            {boosted && ` · x${fmt(r.boost, 2)}`}
                                            {r.hidden && ' · hidden'}
                                            {r.ai_spam_risk != null && Number(r.ai_spam_risk) >= 0.5 && ` · ⚠ spam risk ${fmt(r.ai_spam_risk, 2)}`}
                                        </div>
                                    </button>
                                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                                        {r.pinned
                                            ? <button style={smallBtn} disabled={busy} onClick={() => run(() => setIdeaRankOverride(r.idea_id, { pinned: false }), 'Unpinned.')}>Unpin</button>
                                            : <button style={smallBtn} disabled={busy} onClick={() => run(() => setIdeaRankOverride(r.idea_id, { pinned: true, pinUntil: new Date(Date.now() + 3 * 86400000).toISOString() }), 'Pinned for 3 days.')}>Pin 3d</button>}
                                        <button style={smallBtn} disabled={busy} onClick={() => run(() => setIdeaRankOverride(r.idea_id, { boost: Math.min(10, Number(r.boost || 1) * 1.5) }), 'Boosted.')}>Boost</button>
                                        <button style={smallBtn} disabled={busy} onClick={() => run(() => setIdeaRankOverride(r.idea_id, { boost: Number(r.boost || 1) / 2 }), 'Demoted.')}>Demote</button>
                                        {r.hidden
                                            ? <button style={smallBtn} disabled={busy} onClick={() => run(() => setIdeaRankOverride(r.idea_id, { hidden: false }), 'Back in the feed.')}>Unhide</button>
                                            : <button style={smallBtn} disabled={busy} onClick={() => run(() => setIdeaRankOverride(r.idea_id, { hidden: true }), 'Hidden from For You.')}>Hide</button>}
                                        {(r.pinned || boosted || r.hidden || r.pin_until) && (
                                            <button style={smallBtn} disabled={busy} onClick={() => run(() => clearIdeaRankOverride(r.idea_id), 'Override cleared.')}>Reset</button>
                                        )}
                                    </div>
                                </div>
                                {open && (
                                    <div style={{ marginTop: '0.8rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.4rem', ...muted }}>
                                        <span>Engagement: {fmt(r.engagement)}</span>
                                        <span>AI quality: {fmt(r.quality_pts)}</span>
                                        <span>Completeness: {fmt(r.completeness_pts)}</span>
                                        <span>Reputation: {fmt(r.reputation_pts)}</span>
                                        <span>New voice: {fmt(r.new_author_pts)}</span>
                                        {r.progress_pts !== undefined && (
                                            <span>Real progress: {fmt(r.progress_pts)} ({r.progress_people || 0} {Number(r.progress_people) === 1 ? 'person' : 'people'})</span>
                                        )}
                                        {r.last_work_hours != null && <span>Last confirmed work: {fmt(r.last_work_hours, 0)}h ago</span>}
                                        <span>Time decay: {fmt(r.time_decay, 5)}</span>
                                        <span>Staff boost: x{fmt(r.boost, 2)}</span>
                                        <span>Spam factor: x{fmt(r.spam_mult, 2)}</span>
                                        <span>Diversity: x{fmt(r.diversity_mult, 2)}</span>
                                        {r.pin_until && <span>Pinned until {new Date(r.pin_until).toLocaleString()}</span>}
                                        {r.override_note && <span>Note: {r.override_note}</span>}
                                        {r.ai_scanned_at
                                            ? <span style={{ gridColumn: '1 / -1' }}>AI ({new Date(r.ai_scanned_at).toLocaleString()}): quality {fmt(r.ai_quality, 2)}, spam {fmt(r.ai_spam_risk, 2)}{r.ai_flags?.length ? `, flags: ${r.ai_flags.join(', ')}` : ''}{r.ai_tags?.length ? `, tags: ${r.ai_tags.join(', ')}` : ''}{r.ai_reason ? `. ${r.ai_reason}` : ''}</span>
                                            : <span style={{ gridColumn: '1 / -1' }}>Not scanned by the AI pass yet.</span>}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {section === 'review' && (
                <div style={{ display: 'grid', gap: '0.8rem' }}>
                    <div style={muted}>Suggestions wait here until a staff member approves or rejects them. Nothing in this list has changed the feed yet.</div>
                    {queue.length === 0 && <div style={muted}>Nothing waiting for review.</div>}
                    {queue.map((item) => (
                        <div key={item.id} style={card}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                                <div>
                                    <strong>{ACTION_LABEL[item.action] || item.action}</strong> {describePayload(item)}
                                    <div>{item.idea?.title || String(item.idea_id).slice(0, 8)}</div>
                                    <div style={muted}>
                                        {item.idea?.author_name || 'Unknown'} · suggested by {item.source === 'ai' ? 'the AI pass' : 'staff'} · {new Date(item.created_at).toLocaleString()}
                                    </div>
                                    {item.reason && <div style={{ marginTop: '0.4rem' }}>{item.reason}</div>}
                                </div>
                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                                    <button style={{ ...smallBtn, background: 'var(--color-primary)', color: 'white', border: 'none' }} disabled={busy} onClick={() => run(() => decideRankingReview(item.id, true), 'Approved and applied.')}>Approve</button>
                                    <button style={smallBtn} disabled={busy} onClick={() => run(() => decideRankingReview(item.id, false), 'Rejected.')}>Reject</button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default FeedRankingPanel;
