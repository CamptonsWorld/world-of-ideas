// Oversight: the whole company on one screen. A map of every area with a
// traffic light and a way in, safety and growth numbers, the sign-up funnel,
// who holds staff tools and what they did, and the founder's checklist of
// contingencies (access reviews, key rotation, backup restores, drills).
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { ago, dollars } from './homeApi';

const clean = (e) => String(e?.message || 'Something went wrong. Please try again.').replace(/^forbidden:\s*/i, '').replace(/^./, (c) => c.toUpperCase());
const rpc = async (fn, args = {}) => {
    const { data, error } = await supabase.rpc(fn, args);
    return error ? { success: false, reason: clean(error) } : { success: true, data };
};
export const fetchOversight = () => rpc('founder_oversight');
const markCheck = (key, note) => rpc('mark_oversight_check', { p_key: key, p_note: note || null });
const setCheck = (key, patch) => rpc('set_oversight_check', { p_key: key, p_patch: patch });
const addCheck = (label, area, every) => rpc('add_oversight_check', { p_label: label, p_area: area, p_every_days: Number(every) || 30, p_how: '' });
const removeCheck = (key) => rpc('remove_oversight_check', { p_key: key });

const AREAS = { security: 'Security', safety: 'Safety', people: 'People', tech: 'Tech', money: 'Money', legal: 'Legal' };
const CHECK_STATE = { overdue: 'Overdue', never: 'Never done', soon: 'Due this week', ok: 'Up to date', paused: 'Paused' };
const hoursSince = (ts) => (ts ? (Date.now() - new Date(ts).getTime()) / 3600e3 : 0);
const fmtDay = (ts) => (ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const pct = (n, of) => (Number(of) > 0 ? Math.round((Number(n) / Number(of)) * 100) : 0);
const GITHUB = 'https://github.com/CamptonsWorld/world-of-ideas';
const many = (n, one, more = `${one}s`) => `${Number(n) || 0} ${Number(n) === 1 ? one : more}`;

const OversightPanel = ({ snap, go, onOpenTab, openableTabs = [], onChanged }) => {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const res = await fetchOversight();
        if (res.success) { setData(res.data); setError(''); } else setError(res.reason);
    }, []);
    useEffect(() => { void load(); }, [load]);
    const after = async (res) => {
        if (!res.success) { setError(res.reason); return false; }
        setError('');
        await load();
        onChanged?.();
        return true;
    };
    const canOpen = (t) => openableTabs.includes(t);

    if (!data) return <div className="fh-panel">{error ? <div role="alert" className="fi-error">{error}</div> : <div className="fh-muted">Loading…</div>}</div>;
    const s = data.safety || {};
    const c = data.content || {};
    const checks = data.checks || [];
    const due = (area) => checks.filter((k) => k.area === area && (k.state === 'overdue' || k.state === 'never'));
    const staff = data.staff || [];
    const staffFlags = staff.filter((p) => !p.tool_team || !p.last_action_at || hoursSince(p.last_action_at) > 30 * 24);
    const oldest = hoursSince(s.oldest_report_at);
    const team = snap?.team || {};
    const ai = snap?.ai || {};
    const next = snap?.next_milestone;

    const areas = [
        {
            key: 'safety', name: 'Safety',
            light: oldest > 48 || Number(s.open_brigades) > 0 ? 'red' : (Number(s.open_reports) > 0 && oldest > 24) || Number(s.appeals_pending) > 0 ? 'amber' : 'green',
            line: `${s.open_reports} open report${Number(s.open_reports) === 1 ? '' : 's'}${s.oldest_report_at ? `, oldest ${Math.round(oldest)}h` : ''} · ${s.appeals_pending} appeal${Number(s.appeals_pending) === 1 ? '' : 's'} · ${s.open_flags} automatic flag${Number(s.open_flags) === 1 ? '' : 's'}`,
            action: canOpen('reports') ? { label: 'Safety Queue', run: () => onOpenTab('reports') } : null,
        },
        {
            key: 'people', name: 'Team and helpers',
            light: Number(team.trials_ending) > 0 || Number(team.new) > 0 ? 'amber' : 'green',
            line: `${team.helpers ?? 0} helpers · ${team.new ?? 0} new offer${Number(team.new) === 1 ? '' : 's'} · ${team.open_seats ?? 0} open seats`,
            action: { label: 'Team', run: () => go('team') },
        },
        {
            key: 'growth', name: 'Growth and launch',
            light: Number(c.new_members_7d) < Number(c.new_members_prev_7d) ? 'amber' : 'green',
            line: `${snap?.members ?? 0} real members${next ? ` of ${next.member_target} for ${next.name}` : ''} · ${c.new_members_7d} joined this week (${c.new_members_prev_7d} the week before)`,
            action: { label: 'Launch', run: () => go('launch') },
        },
        {
            key: 'content', name: 'Content and feed',
            light: Number(ai.pending) > 0 || Number(ai.ranking_pending) > 0 ? 'amber' : 'green',
            line: `${many(c.ideas_7d, 'new idea')} and ${many(c.comments_7d, 'comment')} this week · ${many(ai.pending, 'Claude suggestion')} waiting`,
            action: { label: 'Waiting for your yes', run: () => go('yes') },
        },
        {
            key: 'security', name: 'Security and access',
            light: due('security').some((k) => k.state === 'overdue') ? 'red' : due('security').length || staffFlags.length ? 'amber' : 'green',
            line: `${staff.length} people hold staff tools${staffFlags.length ? `, ${staffFlags.length} to look at` : ''} · ${due('security').length} security check${due('security').length === 1 ? '' : 's'} due`,
            action: { label: 'Checklist', run: () => document.getElementById('fh-checklist')?.scrollIntoView({ behavior: 'smooth' }) },
        },
        {
            key: 'ai', name: 'AI',
            light: ai.over_cap ? 'red' : ai.enabled ? 'green' : 'grey',
            line: ai.enabled ? `On · ${dollars(ai.spent_cents)} of ${dollars(ai.cap_cents)} this month` : 'Off until you add the Anthropic key',
            action: { label: 'AI spend', run: () => go('ai') },
        },
        {
            key: 'tech', name: 'Build and tech',
            light: due('tech').some((k) => k.state === 'overdue') ? 'amber' : 'green',
            line: `Daily scan of deploys, pull requests and packages at 7:23 AM · ${due('tech').length} tech check${due('tech').length === 1 ? '' : 's'} due`,
            action: { label: 'Pull requests', href: `${GITHUB}/pulls` },
        },
        { key: 'money', name: 'Money', light: 'grey', line: 'Paused until its wave: coin store, sponsors and the Idea Fund.', action: null },
        { key: 'legal', name: 'Legal', light: 'grey', line: 'Paused until its wave. Drafts are in your Library.', action: { label: 'Library', run: () => go('library') } },
    ];

    const f = data.funnel || {};
    const steps = [
        { label: 'Joined', n: f.joined },
        { label: 'Did something in week 1', n: f.did_something },
        { label: 'Posted an idea or comment in week 1', n: f.posted },
        { label: 'Came back in week 2', n: f.back_week2 },
    ];

    return (
        <div className="fh-panel">
            {error && <div role="alert" className="fi-error fh-err">{error}</div>}

            <section className="fh-card">
                <h3 className="fh-h3">The whole company</h3>
                <p className="fh-muted fh-small fh-lead">Every area of World of Ideas, its state right now, and where to act. Red needs you today, amber this week, grey is paused.</p>
                <ul className="fh-map">
                    {areas.map((a) => (
                        <li key={a.key} className={`fh-map-item fh-map-${a.light}`}>
                            <div className="fh-map-top">
                                <span className={`fh-light fh-light-dot-${a.light}`} aria-hidden="true" />
                                <span className="fh-item-title">{a.name}</span>
                                <span className="fh-sr">{a.light === 'grey' ? 'paused' : a.light}</span>
                            </div>
                            <div className="fh-small fh-muted fh-map-line">{a.line}</div>
                            {a.action && (a.action.href
                                ? <a className="fi-link fh-small" href={a.action.href} target="_blank" rel="noopener noreferrer">{a.action.label}</a>
                                : <button type="button" className="fi-link fh-small" onClick={a.action.run}>{a.action.label}</button>)}
                        </li>
                    ))}
                </ul>
            </section>

            <div className="fh-two">
                <section className="fh-card">
                    <h3 className="fh-h3">Sign-up funnel</h3>
                    <p className="fh-muted fh-small fh-lead">People who joined 14 to 44 days ago, so their second week is over. The campaign aims for 30% back in week 2.</p>
                    {!Number(f.joined) ? <p className="fh-muted">Nobody in that window yet.</p> : (
                        <ol className="fh-funnel">
                            {steps.map((st) => (
                                <li key={st.label}>
                                    <div className="fh-funnel-label"><span>{st.label}</span><strong>{st.n} <span className="fh-muted fh-small">({pct(st.n, f.joined)}%)</span></strong></div>
                                    <div className="fh-bar"><span style={{ width: `${pct(st.n, f.joined)}%` }} /></div>
                                </li>
                            ))}
                        </ol>
                    )}
                </section>
                <section className="fh-card">
                    <h3 className="fh-h3">Safety this week</h3>
                    <dl className="fh-nums fh-nums-tight">
                        <div><dt>Reports</dt><dd>{s.reports_7d}</dd></div>
                        <div><dt>Strikes given</dt><dd>{s.strikes_7d}</dd></div>
                        <div><dt>Open now</dt><dd>{s.open_reports}</dd></div>
                        <div><dt>Suspected brigades</dt><dd>{s.open_brigades}</dd></div>
                    </dl>
                    {canOpen('appeals') && Number(s.appeals_pending) > 0 && <button type="button" className="fi-link" onClick={() => onOpenTab('appeals')}>Open {s.appeals_pending} appeal{Number(s.appeals_pending) === 1 ? '' : 's'}</button>}
                </section>
            </div>

            <section className="fh-card">
                <h3 className="fh-h3">Who holds staff tools</h3>
                <p className="fh-muted fh-small fh-lead">Everyone who can moderate or change settings, the team that gave them tools, and their last staff action. Take tools back in Team.</p>
                {staff.length === 0 ? <p className="fh-muted">Nobody.</p> : (
                    <div className="fh-table-wrap">
                        <table className="fh-table">
                            <thead><tr><th scope="col">Person</th><th scope="col">Tools</th><th scope="col">Teams</th><th scope="col">Actions, 30 days</th><th scope="col">Last action</th><th scope="col">Look at</th></tr></thead>
                            <tbody>
                                {staff.map((p) => {
                                    const flags = [
                                        !p.tool_team && 'Not on a team that gives these tools',
                                        (!p.last_action_at || hoursSince(p.last_action_at) > 30 * 24) && 'No staff action in 30 days',
                                        p.adult !== true && 'Age not confirmed 18+',
                                    ].filter(Boolean);
                                    return (
                                        <tr key={p.user_id}>
                                            <td><strong>{p.name}</strong></td>
                                            <td>{p.role === 'admin' ? 'Admin' : 'Moderator'}</td>
                                            <td>{(p.teams || []).join(', ') || <span className="fh-muted">None</span>}</td>
                                            <td>{p.actions_30d}</td>
                                            <td>{p.last_action_at ? ago(p.last_action_at) : <span className="fh-muted">Never</span>}</td>
                                            <td>{flags.length ? <span className="fh-flag">{flags.join(' · ')}</span> : <span className="fh-muted">Fine</span>}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
                <button type="button" className="fi-link" onClick={() => go('team')}>Open Team</button>
            </section>

            <Checklist checks={checks} after={after} />

            <section className="fh-card">
                <h3 className="fh-h3">What staff did</h3>
                <p className="fh-muted fh-small fh-lead">The last 30 days of staff actions the database records, newest first.</p>
                {(data.actions || []).length === 0 ? <p className="fh-muted">No staff actions yet.</p> : (
                    <ul className="fh-log">
                        {data.actions.map((a, i) => (
                            <li key={i}><span className="fh-muted fh-small">{ago(a.at)}</span><span><strong>{a.who || 'Someone'}</strong> {a.what}</span></li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
};

const Checklist = ({ checks, after }) => {
    const [noteFor, setNoteFor] = useState(null);
    const [note, setNote] = useState('');
    const [adding, setAdding] = useState(false);
    const [nf, setNf] = useState({ label: '', area: 'security', every: 30 });
    const areas = Object.keys(AREAS).filter((a) => checks.some((k) => k.area === a));
    return (
        <section className="fh-card" id="fh-checklist">
            <div className="fh-panel-head">
                <div>
                    <h3 className="fh-h3">Contingency checklist</h3>
                    <p className="fh-muted fh-small fh-lead">Jobs that keep the company safe if something goes wrong. Each one comes due again after its interval. Tick it when done.</p>
                </div>
                {!adding && <button type="button" className="fi-btn" onClick={() => setAdding(true)}>Add a check</button>}
            </div>
            {adding && (
                <form className="fh-change" onSubmit={async (e) => {
                    e.preventDefault();
                    if (await after(await addCheck(nf.label, nf.area, nf.every))) { setAdding(false); setNf({ label: '', area: 'security', every: 30 }); }
                }}>
                    <div className="fh-grid3">
                        <label className="fh-field">What<input className="fh-input" required maxLength={80} value={nf.label} onChange={(e) => setNf({ ...nf, label: e.target.value })} /></label>
                        <label className="fh-field">Area
                            <select className="fh-input" value={nf.area} onChange={(e) => setNf({ ...nf, area: e.target.value })}>
                                {Object.entries(AREAS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                            </select>
                        </label>
                        <label className="fh-field">Every (days)<input className="fh-input" type="number" min={1} max={366} value={nf.every} onChange={(e) => setNf({ ...nf, every: e.target.value })} /></label>
                    </div>
                    <div className="fh-row">
                        <button type="submit" className="fi-btn" disabled={!nf.label.trim()}>Add</button>
                        <button type="button" className="fi-btn fi-btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
                    </div>
                </form>
            )}
            {areas.map((area) => (
                <div key={area}>
                    <h4 className="fh-h4">{AREAS[area]}</h4>
                    <ul className="fh-checks-list">
                        {checks.filter((k) => k.area === area).map((k) => (
                            <li key={k.key} className={`fh-check-row is-${k.state}`}>
                                <div className="fh-check-text">
                                    <div className="fh-item-title">{k.label}</div>
                                    <div className="fh-muted fh-small">{k.paused ? k.paused_note : k.how}</div>
                                    <div className="fh-small fh-muted">
                                        Every {k.every_days} days
                                        {k.last_done_at ? ` · last done ${fmtDay(k.last_done_at)}${k.by ? ` by ${k.by}` : ''}` : ''}
                                        {k.last_note ? ` · "${k.last_note}"` : ''}
                                        {k.due_at && !k.paused ? ` · next ${fmtDay(k.due_at)}` : ''}
                                    </div>
                                    {noteFor === k.key && (
                                        <form className="fh-row fh-check-note" onSubmit={async (e) => {
                                            e.preventDefault();
                                            if (await after(await markCheck(k.key, note))) { setNoteFor(null); setNote(''); }
                                        }}>
                                            <input className="fh-input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you found (optional)" aria-label={`Note for ${k.label}`} autoFocus />
                                            <button type="submit" className="fi-btn">Mark done</button>
                                            <button type="button" className="fi-link" onClick={() => setNoteFor(null)}>Cancel</button>
                                        </form>
                                    )}
                                </div>
                                <div className="fh-check-side">
                                    <span className={`fh-status fh-ck-${k.state}`}>{CHECK_STATE[k.state]}</span>
                                    {!k.paused && noteFor !== k.key && <button type="button" className="fi-link" onClick={() => { setNoteFor(k.key); setNote(''); }}>Mark done</button>}
                                    <details className="fh-check-more">
                                        <summary className="fi-link">More</summary>
                                        <div className="fh-row">
                                            <button type="button" className="fi-link" onClick={async () => {
                                                const v = window.prompt(`Repeat "${k.label}" every how many days?`, String(k.every_days));
                                                if (v && Number(v) > 0) await after(await setCheck(k.key, { every_days: Number(v) }));
                                            }}>Change interval</button>
                                            <button type="button" className="fi-link" onClick={async () => after(await setCheck(k.key, { paused: !k.paused }))}>{k.paused ? 'Resume' : 'Pause'}</button>
                                            <button type="button" className="fi-link fh-danger" onClick={async () => {
                                                if (window.confirm(`Remove "${k.label}" from the checklist?`)) await after(await removeCheck(k.key));
                                            }}>Remove</button>
                                        </div>
                                    </details>
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </section>
    );
};

export default OversightPanel;
