import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { buildIdeaLink, buildProfileLink } from '../utils/deepLinks';
import {
    LANES, LANE_ORDER, SIGNAL_LABELS, URGENCY,
    decideBrigade, fetchInbox, fetchLatestBriefing, protectTarget, refreshBriefing, waited,
} from './founderApi';
import './founder.css';

// One list of everything waiting for staff: reports and automatic flags,
// suspected report brigades, appeals, verification, new ideas from new
// accounts, feedback and requests, and (for admins) today's briefing.
// Rows open the existing tool for that item; brigade rows are decided here.
const FounderInbox = ({ onOpenTab, isAdmin, openableTabs = [], embedded = false }) => {
    const [items, setItems] = useState([]);
    const [summary, setSummary] = useState(null);
    const [briefing, setBriefing] = useState(null);
    const [lane, setLane] = useState('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        const [res, br] = await Promise.all([fetchInbox(), isAdmin ? fetchLatestBriefing() : Promise.resolve(null)]);
        setItems(res.items);
        setSummary(res.summary);
        setError(res.success ? '' : res.reason);
        if (br?.success) setBriefing(br.briefing);
        setLoading(false);
    }, [isAdmin]);

    useEffect(() => { void load(); }, [load]);

    const listed = useMemo(() => items.filter((i) => i.lane !== 'briefing'), [items]);
    const counts = useMemo(() => listed.reduce((acc, i) => ({ ...acc, [i.lane]: (acc[i.lane] || 0) + 1 }), {}), [listed]);
    const shown = lane === 'all' ? listed : listed.filter((i) => i.lane === lane);
    const urgent = listed.filter((i) => i.urgency >= 3).length;
    const oldest = listed.reduce((min, i) => (i.waiting_since && (!min || i.waiting_since < min) ? i.waiting_since : min), null);
    const removeItem = (it) => setItems((prev) => prev.filter((x) => !(x.lane === it.lane && x.item_id === it.item_id)));

    return (
        <section className="fi" aria-labelledby="fi-title">
            <header className="fi-head">
                <div>
                    <h2 id="fi-title" className={embedded ? 'fi-title fi-title-sm' : 'fi-title'}>{embedded ? 'Waiting for staff' : 'Founder inbox'}</h2>
                    <p className="fi-sub">Everything waiting for a decision, most urgent first.</p>
                </div>
                <button type="button" className="fi-btn" onClick={() => void load()} disabled={loading}>
                    {loading ? 'Refreshing…' : 'Refresh'}
                </button>
            </header>

            {isAdmin && <BriefingCard briefing={briefing} onRefreshed={(b) => { setBriefing(b); void load(); }} />}

            {embedded ? (
                <p className="fi-sub fi-inline-stats">
                    <strong className={urgent ? 'fi-bad' : undefined}>{urgent} urgent</strong> · {listed.length} waiting
                    {oldest ? ` · oldest ${waited(oldest)}` : ''} · {summary?.done_today ?? 0} done today
                </p>
            ) : (
                <div className="fi-stats" role="list">
                    <Stat label="Today" value={urgent} tone={urgent ? 'red' : 'calm'} />
                    <Stat label="Waiting" value={listed.length} />
                    <Stat label="Done today" value={summary?.done_today ?? '–'} tone="green" />
                    <Stat label="Oldest wait" value={oldest ? waited(oldest) : '–'} tone={oldest && Date.now() - new Date(oldest) > 48 * 36e5 ? 'red' : 'calm'} />
                </div>
            )}

            <nav className="fi-lanes" aria-label="Filter by kind">
                <LaneChip active={lane === 'all'} onClick={() => setLane('all')} label="All" count={listed.length} color="#2d3436" />
                {LANE_ORDER.filter((l) => l !== 'briefing' && counts[l]).map((l) => (
                    <LaneChip key={l} active={lane === l} onClick={() => setLane(l)} label={LANES[l].label} count={counts[l]} color={LANES[l].color} />
                ))}
            </nav>

            {error && <div role="alert" className="fi-error">{error}</div>}
            {!loading && !error && shown.length === 0 && (
                <div className="fi-empty">
                    <div className="fi-empty-mark" aria-hidden="true">✓</div>
                    <strong>Inbox zero.</strong> Nothing needs you right now.
                </div>
            )}

            <ol className="fi-list">
                {shown.map((it) => (
                    <InboxRow key={`${it.lane}:${it.item_id}`} it={it} canOpen={openableTabs.includes(it.open_tab)} onOpenTab={onOpenTab} onDone={() => { removeItem(it); void load(); }} onError={setError} />
                ))}
            </ol>
        </section>
    );
};

const Stat = ({ label, value, tone = 'calm' }) => (
    <div className={`fi-stat fi-tone-${tone}`} role="listitem">
        <div className="fi-stat-value">{value}</div>
        <div className="fi-stat-label">{label}</div>
    </div>
);

const LaneChip = ({ active, onClick, label, count, color }) => (
    <button type="button" className={`fi-chip${active ? ' is-active' : ''}`} style={{ '--lane': color }} onClick={onClick} aria-pressed={active}>
        <span className="fi-chip-dot" aria-hidden="true" />{label}<span className="fi-chip-count">{count}</span>
    </button>
);

const BriefingCard = ({ briefing, onRefreshed }) => {
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const run = async () => {
        setBusy(true);
        const res = await refreshBriefing();
        setBusy(false);
        if (res.success) { setErr(''); onRefreshed(res.briefing); } else setErr(res.reason);
    };
    const n = briefing?.numbers || {};
    const items = briefing?.items || [];
    const status = briefing?.status || 'none';
    const day = briefing ? new Date(`${String(briefing.for_date).slice(0, 10)}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) : '';
    return (
        <div className={`fi-brief fi-brief-${status}`}>
            <div className="fi-brief-head">
                <div>
                    <div className="fi-eyebrow">Daily briefing{day ? ` · ${day}` : ''}</div>
                    <div className="fi-brief-title">
                        {!briefing ? 'No briefing yet today.'
                            : status === 'green' ? 'All clear. Nothing needs you.'
                                : `${items.length} thing${items.length === 1 ? '' : 's'} need${items.length === 1 ? 's' : ''} you${status === 'red' ? ', some urgent' : ''}.`}
                    </div>
                </div>
                <button type="button" className="fi-btn fi-btn-ghost" onClick={() => void run()} disabled={busy}>{busy ? 'Checking…' : 'Run checks now'}</button>
            </div>
            {err && <div role="alert" className="fi-error">{err}</div>}
            {items.length > 0 && (
                <ul className="fi-brief-items">
                    {items.map((i, k) => (
                        <li key={k} className={`fi-brief-item fi-level-${i.level}`}>
                            <span className="fi-level">{i.level === 'red' ? 'Urgent' : 'Look'}</span>
                            <span className="fi-brief-area">{i.area}</span>
                            <span className="fi-brief-text"><strong>{i.title}.</strong> {i.detail}</span>
                        </li>
                    ))}
                </ul>
            )}
            {briefing && (
                <dl className="fi-numbers">
                    <Num label="Sign-ups (24h)" value={n.signups_24h} />
                    <Num label="New ideas (24h)" value={n.ideas_24h} />
                    <Num label="Reports (24h)" value={n.reports_24h} />
                    <Num label="Hidden for review" value={n.holds_24h} />
                    <Num label="Coins bought (24h)" value={n.coins_bought_24h} />
                    <Num label="Demo share of ideas" value={n.demo_share != null ? `${Math.round(n.demo_share * 100)}%` : '–'} />
                    <Num label="Admins / mods" value={n.admins != null ? `${n.admins} / ${n.moderators}` : '–'} />
                </dl>
            )}
        </div>
    );
};

const Num = ({ label, value }) => (
    <div className="fi-num"><dt>{label}</dt><dd>{value ?? '–'}</dd></div>
);

const InboxRow = ({ it, canOpen, onOpenTab, onDone, onError }) => {
    const laneInfo = LANES[it.lane] || LANES.people;
    const u = URGENCY[it.urgency] || URGENCY[1];
    const m = it.meta || {};
    const ideaLink = m.idea_id ? buildIdeaLink(m.idea_id) : null;
    const [busy, setBusy] = useState(false);
    const [confirm, setConfirm] = useState(null);
    const [showReporters, setShowReporters] = useState(false);

    const act = async (key, fn) => {
        if (confirm !== key) { setConfirm(key); return; }
        setBusy(true);
        const res = await fn();
        setBusy(false);
        setConfirm(null);
        if (res.success) onDone(); else onError(res.reason);
    };

    return (
        <li className="fi-row" style={{ '--lane': laneInfo.color }}>
            <div className="fi-row-main">
                <div className="fi-row-meta">
                    <span className="fi-lane">{laneInfo.label}</span>
                    <span className={`fi-urgency fi-tone-${u.tone}`}>{u.label}</span>
                    {m.held && <span className="fi-tag fi-tag-red">Hidden until reviewed</span>}
                    {m.protected_until && <span className="fi-tag">Protected until {new Date(m.protected_until).toLocaleDateString()}</span>}
                    <span className="fi-wait">waiting {waited(it.waiting_since)}</span>
                </div>
                <div className="fi-row-title">{it.title}</div>
                {it.preview && <div className="fi-row-preview">{it.preview}</div>}
                {it.about_name && (
                    <div className="fi-row-about">
                        {it.lane === 'brigade' || it.lane === 'safety' ? 'Posted by ' : 'From '}
                        {it.about_id
                            ? <a href={buildProfileLink(it.about_id)} target="_blank" rel="noreferrer">{it.about_name}</a>
                            : it.about_name}
                        {m.author_strikes ? ` · ${m.author_strikes} active strike${m.author_strikes === 1 ? '' : 's'}` : ''}
                    </div>
                )}

                {it.lane === 'brigade' && (
                    <div className="fi-brigade">
                        <ul className="fi-signals">
                            {(m.signals || []).map((s) => <li key={s}>{SIGNAL_LABELS[s] || s}</li>)}
                        </ul>
                        <button type="button" className="fi-link" onClick={() => setShowReporters((v) => !v)} aria-expanded={showReporters}>
                            {showReporters ? 'Hide reporters' : `See the ${(m.reporters || []).length} reporters`}
                        </button>
                        {showReporters && (
                            <table className="fi-reporters">
                                <thead><tr><th scope="col">Reporter</th><th scope="col">Upheld before</th><th scope="col">Account age</th></tr></thead>
                                <tbody>
                                    {(m.reporters || []).map((r) => (
                                        <tr key={r.id}>
                                            <td><a href={buildProfileLink(r.id)} target="_blank" rel="noreferrer">{r.name || 'Someone'}</a>{r.handle ? ` @${r.handle}` : ''}</td>
                                            <td className={Number(r.accuracy) < 0.35 ? 'fi-bad' : ''}>{Math.round(Number(r.accuracy) * 100)}%</td>
                                            <td className={r.days_old < 30 ? 'fi-bad' : ''}>{r.days_old} days</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                        {m.child_safety
                            ? <p className="fi-hint fi-hint-red">One report is about child safety, so the post is hidden and must be decided in the Safety Queue.</p>
                            : <p className="fi-hint">The post stays up until you decide. Keeping it up dismisses these reports, lowers each reporter's track record and protects the post for 30 days.</p>}
                    </div>
                )}
            </div>

            <div className="fi-actions">
                {it.lane === 'brigade' && !m.child_safety && (
                    <>
                        <button type="button" className="fi-btn" disabled={busy}
                            onClick={() => void act('protect', () => decideBrigade(m.brigade_id, 'protect', 'Report brigade: no rule broken'))}>
                            {confirm === 'protect' ? 'Confirm: keep up and protect' : 'Keep up and protect'}
                        </button>
                        <button type="button" className="fi-btn fi-btn-ghost" disabled={busy}
                            onClick={() => void act('not', () => decideBrigade(m.brigade_id, 'not_brigade', 'Reports look genuine'))}>
                            {confirm === 'not' ? 'Confirm: not a brigade' : 'Not a brigade'}
                        </button>
                    </>
                )}
                {it.lane === 'safety' && m.report_count > 0 && !m.protected_until && !m.held && (
                    <button type="button" className="fi-btn fi-btn-ghost" disabled={busy}
                        onClick={() => void act('shield', () => protectTarget(m.target_type, m.target_id, 30, 'Protected from the founder inbox'))}>
                        {confirm === 'shield' ? 'Confirm: protect 30 days' : 'Protect 30 days'}
                    </button>
                )}
                {ideaLink && <a className="fi-btn fi-btn-ghost" href={ideaLink} target="_blank" rel="noreferrer">View idea</a>}
                {canOpen && (
                    <button type="button" className="fi-btn fi-btn-ghost" onClick={() => onOpenTab?.(it.open_tab)}>Open</button>
                )}
                {confirm && <button type="button" className="fi-link" onClick={() => setConfirm(null)}>Cancel</button>}
            </div>
        </li>
    );
};

export default FounderInbox;
