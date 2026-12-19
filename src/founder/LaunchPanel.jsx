// Launch: the wave plan in one place. Member milestones and their gates, the
// feature switches each wave turns on, the campaign board, and the emergency
// switches (pause sign-ups, pause posting, read-only, a site banner).
import React, { useCallback, useEffect, useState } from 'react';
import {
    deleteCampaignItem, fetchLaunch, saveCampaignItem, setFeature, setMilestoneGate, setSiteControls,
    CAMPAIGN_STATUS, PHASES,
} from './homeApi';
import { refreshFeatures } from '../features';
import { refreshSiteControls } from '../SiteNotice';

const Err = ({ text }) => (text ? <div role="alert" className="fi-error fh-err">{text}</div> : null);
const fmtDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const STATE_LABEL = { off: 'Off', staff: 'Staff only', on: 'On' };

// The phase the campaign is in follows the gates that have been met.
const currentPhase = (milestones) => {
    const met = (key) => milestones.find((m) => m.key === key)?.gate_met;
    if (met('m4')) return 4;
    if (met('m3')) return 3;
    if (met('m2')) return 2;
    if (met('m0')) return 1;
    return 0;
};

const LaunchPanel = ({ onChanged }) => {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const res = await fetchLaunch();
        if (res.success) { setData(res.data); setError(''); } else setError(res.reason);
    }, []);
    useEffect(() => { void load(); }, [load]);
    const after = async (res) => {
        if (!res.success) { setError(res.reason); return false; }
        setError('');
        await Promise.all([load(), refreshFeatures(), refreshSiteControls()]);
        onChanged?.();
        return true;
    };

    if (!data) return <div className="fh-panel">{error ? <Err text={error} /> : <div className="fh-muted">Loading…</div>}</div>;
    const m = data.members || {};
    const phase = currentPhase(data.milestones || []);
    const growth = Number(m.new_prev_7d) > 0 ? Math.round(((Number(m.new_7d) - Number(m.new_prev_7d)) / Number(m.new_prev_7d)) * 100) : null;

    return (
        <div className="fh-panel">
            <Err text={error} />
            <div className="fh-card fh-phase">
                <div>
                    <div className="fh-eyebrow">Campaign phase {phase} of 4</div>
                    <div className="fh-phase-name">{PHASES[phase]}</div>
                    <div className="fh-phase-steps" aria-hidden="true">
                        {PHASES.map((p, i) => <span key={p} className={i < phase ? 'is-done' : i === phase ? 'is-now' : ''} title={p} />)}
                    </div>
                </div>
                <dl className="fh-nums">
                    <div><dt>Real members</dt><dd>{m.real ?? 0}</dd></div>
                    <div><dt>New this week</dt><dd>{m.new_7d ?? 0}{growth != null && <span className={`fh-delta${growth < 0 ? ' is-down' : ''}`}>{growth >= 0 ? '+' : ''}{growth}%</span>}</dd></div>
                    <div><dt>Active this week</dt><dd>{m.weekly_active ?? 0}</dd></div>
                    <div><dt>Real ideas</dt><dd>{m.real_ideas ?? 0}</dd></div>
                    <div><dt>Example posts in the top 50</dt><dd>{data.example_share?.top50 ?? 0}<span className="fh-muted fh-small"> of {data.example_share?.of ?? 0}</span></dd></div>
                </dl>
                <p className="fh-muted fh-small">Real members have a confirmed email and are not example accounts. Example accounts ({m.example ?? 0}) never count.</p>
            </div>

            <Milestones milestones={data.milestones || []} members={Number(m.real) || 0}
                onGate={async (key, met) => after(await setMilestoneGate(key, met))} />
            <Switches features={data.features || []} milestones={data.milestones || []}
                onSet={async (key, state, ready) => after(await setFeature(key, state, ready))} />
            <Campaign items={data.campaign || []} onSaved={load} onError={setError} />
            <Controls controls={data.controls || {}} onSave={async (patch) => after(await setSiteControls(patch))} />
        </div>
    );
};

// ---------------------------------------------------------------------------
const Milestones = ({ milestones, members, onGate }) => (
    <section className="fh-card">
        <h3 className="fh-h3">Milestones</h3>
        <p className="fh-muted fh-small fh-lead">A wave opens when real members reach the target and, for a gate, you tick &quot;gate met&quot; after checking the other numbers. Features also need to be marked ready below.</p>
        <ol className="fh-ms-list">
            {milestones.map((ms) => {
                const pct = Math.min(100, Math.round((members / Math.max(1, Number(ms.member_target))) * 100));
                const reached = members >= Number(ms.member_target) || ms.reached;
                return (
                    <li key={ms.key} className={`fh-ms${ms.unlocked_at ? ' is-open' : reached ? ' is-reached' : ''}`}>
                        <div className="fh-ms-top">
                            <div>
                                <div className="fh-ms-name">{ms.name}{ms.is_gate ? <span className="fh-pill">Gate</span> : null}</div>
                                <div className="fh-muted fh-small">{members} of {Number(ms.member_target).toLocaleString()} real members{ms.target_date ? ` · target ${fmtDate(ms.target_date)}` : ''}</div>
                            </div>
                            {ms.unlocked_at ? <span className="fh-status fh-status-live">Open since {fmtDate(ms.unlocked_at)}</span>
                                : ms.is_gate ? (
                                    <label className="fh-check fh-small">
                                        <input type="checkbox" checked={!!ms.gate_met} onChange={(e) => {
                                            if (e.target.checked && !window.confirm(`Mark "${ms.name}" as met? Its features open as soon as members reach ${ms.member_target} and each is marked ready.`)) return;
                                            void onGate(ms.key, e.target.checked);
                                        }} /> Gate met
                                    </label>
                                ) : null}
                        </div>
                        <div className="fh-bar" role="progressbar" aria-valuemin={0} aria-valuemax={ms.member_target} aria-valuenow={members} aria-label={`${ms.name}: ${pct}%`}>
                            <span style={{ width: `${pct}%` }} />
                        </div>
                        {ms.gate_checks && <p className="fh-small fh-gate">Also check: {ms.gate_checks}</p>}
                        {(ms.unlocks || []).length > 0 && (
                            <div className="fh-unlocks">
                                Opens: {ms.unlocks.map((u) => (
                                    <span key={u.feature} className={`fh-tag is-static${u.applied ? ' is-on' : ''}`} title={u.applied ? 'Applied' : 'Waiting'}>
                                        {u.label}{u.state === 'staff' ? ' (staff)' : ''}{u.applied ? ' ✓' : ''}
                                    </span>
                                ))}
                            </div>
                        )}
                    </li>
                );
            })}
        </ol>
    </section>
);

// ---------------------------------------------------------------------------
const Switches = ({ features, milestones, onSet }) => {
    const waveOf = (key) => milestones.find((ms) => (ms.unlocks || []).some((u) => u.feature === key && u.state === 'on'))?.name;
    return (
        <section className="fh-card">
            <h3 className="fh-h3">Feature switches</h3>
            <p className="fh-muted fh-small fh-lead">Off hides a feature from everyone. Staff only lets moderators and admins try it. Ready lets its milestone turn it on by itself. A switch you set by hand stays as you set it.</p>
            <ul className="fh-switches">
                {features.map((f) => (
                    <li key={f.key} className="fh-switch">
                        <div className="fh-switch-text">
                            <div className="fh-item-title">{f.label}</div>
                            <div className="fh-muted fh-small">{f.description}{waveOf(f.key) ? ` Opens with: ${waveOf(f.key)}.` : ''}</div>
                        </div>
                        <div className="fh-seg" role="radiogroup" aria-label={`${f.label} switch`}>
                            {['off', 'staff', 'on'].map((st) => (
                                <button key={st} type="button" role="radio" aria-checked={f.state === st} className={`fh-seg-btn${f.state === st ? ' is-on' : ''} fh-seg-${st}`}
                                    onClick={() => {
                                        if (f.state === st) return;
                                        if (st === 'on' && !window.confirm(`Turn on ${f.label} for every member now?`)) return;
                                        void onSet(f.key, st, null);
                                    }}>{STATE_LABEL[st]}</button>
                            ))}
                        </div>
                        <label className="fh-check fh-small"><input type="checkbox" checked={!!f.ready} onChange={(e) => onSet(f.key, null, e.target.checked)} /> Ready</label>
                    </li>
                ))}
            </ul>
        </section>
    );
};

// ---------------------------------------------------------------------------
const BLANK_ITEM = { title: '', channel: 'X', owner: '', status: 'idea', phase: 0, due_date: '', link: '', share_code: '', notes: '' };

const ItemForm = ({ item, onSaved, onCancel, onError }) => {
    const [f, setF] = useState({ ...BLANK_ITEM, ...item, due_date: item?.due_date ? String(item.due_date).slice(0, 10) : '' });
    const [busy, setBusy] = useState(false);
    const set = (p) => setF((x) => ({ ...x, ...p }));
    const save = async () => {
        if (f.link && !/^https:\/\//i.test(f.link)) { onError('Links must start with https://'); return; }
        if (f.share_code && !/^[a-z0-9]{6,16}$/.test(f.share_code)) { onError('Share codes are 6 to 16 lowercase letters and numbers.'); return; }
        setBusy(true);
        const res = await saveCampaignItem(f);
        setBusy(false);
        if (!res.success) { onError(res.reason); return; }
        onError(''); onSaved();
    };
    return (
        <form className="fh-change" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <div className="fh-grid2">
                <label className="fh-field">What<input className="fh-input" required maxLength={140} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Founding builders thread on X" /></label>
                <label className="fh-field">Channel<input className="fh-input" maxLength={40} value={f.channel} onChange={(e) => set({ channel: e.target.value })} /></label>
                <label className="fh-field">Phase
                    <select className="fh-input" value={f.phase} onChange={(e) => set({ phase: Number(e.target.value) })}>
                        {PHASES.map((p, i) => <option key={p} value={i}>{i}. {p}</option>)}
                    </select>
                </label>
                <label className="fh-field">Status
                    <select className="fh-input" value={f.status} onChange={(e) => set({ status: e.target.value })}>
                        {Object.entries(CAMPAIGN_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                </label>
                <label className="fh-field">Who<input className="fh-input" maxLength={60} value={f.owner} onChange={(e) => set({ owner: e.target.value })} /></label>
                <label className="fh-field">Due<input className="fh-input" type="date" value={f.due_date} onChange={(e) => set({ due_date: e.target.value })} /></label>
                <label className="fh-field">Link (https)<input className="fh-input" type="url" value={f.link || ''} onChange={(e) => set({ link: e.target.value })} /></label>
                <label className="fh-field">Share code<input className="fh-input" maxLength={16} value={f.share_code || ''} onChange={(e) => set({ share_code: e.target.value.toLowerCase() })} placeholder="counts sign-ups" /></label>
            </div>
            <label className="fh-field">Notes<textarea className="fh-input" rows={2} maxLength={2000} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
            <div className="fh-row">
                <button type="submit" className="fi-btn" disabled={busy || !f.title.trim()}>{item?.id ? 'Save' : 'Add'}</button>
                <button type="button" className="fi-btn fi-btn-ghost" onClick={onCancel}>Cancel</button>
            </div>
        </form>
    );
};

const Campaign = ({ items, onSaved, onError }) => {
    const [editing, setEditing] = useState(null);
    const byPhase = PHASES.map((p, i) => ({ p, i, rows: items.filter((x) => Number(x.phase) === i) })).filter((g) => g.rows.length);
    return (
        <section className="fh-card">
            <div className="fh-panel-head">
                <div>
                    <h3 className="fh-h3">Campaign board</h3>
                    <p className="fh-muted fh-small fh-lead">Posts, invites and pushes for each phase. Give an item a share code to count the members it brings in.</p>
                </div>
                {!editing && <button type="button" className="fi-btn" onClick={() => setEditing({})}>Add an item</button>}
            </div>
            {editing && !editing.id && <ItemForm item={editing} onError={onError} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onSaved(); }} />}
            {byPhase.length === 0 && !editing && <p className="fh-muted">Nothing on the board yet.</p>}
            {byPhase.map((g) => (
                <div key={g.p} className="fh-campaign-phase">
                    <h4 className="fh-h4">{g.i}. {g.p}</h4>
                    <ul className="fh-list">
                        {g.rows.map((c) => (
                            <li key={c.id} className="fh-doc">
                                {editing?.id === c.id ? (
                                    <ItemForm item={c} onError={onError} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onSaved(); }} />
                                ) : (
                                    <>
                                        <div className="fh-doc-head">
                                            <span className="fh-item-title">{c.link ? <a href={c.link} target="_blank" rel="noopener noreferrer">{c.title}</a> : c.title}</span>
                                            <span className={`fh-status fh-status-c-${c.status}`}>{CAMPAIGN_STATUS[c.status] || c.status}</span>
                                        </div>
                                        <div className="fh-note-foot">
                                            <span className="fh-small">{c.channel}</span>
                                            {c.owner && <span className="fh-muted fh-small">· {c.owner}</span>}
                                            {c.due_date && <span className="fh-muted fh-small">· due {fmtDate(c.due_date)}</span>}
                                            {c.share_code && <span className="fh-small">· code <code>{c.share_code}</code>, {c.signups ?? 0} sign-up{Number(c.signups) === 1 ? '' : 's'}</span>}
                                            <span className="fh-push" />
                                            <button type="button" className="fi-link" onClick={() => setEditing(c)}>Edit</button>
                                            <button type="button" className="fi-link fh-danger" onClick={async () => {
                                                if (!window.confirm(`Delete "${c.title}"?`)) return;
                                                const res = await deleteCampaignItem(c.id); if (!res.success) onError(res.reason); else onSaved();
                                            }}>Delete</button>
                                        </div>
                                        {c.notes && <p className="fh-doc-sum">{c.notes}</p>}
                                    </>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </section>
    );
};

// ---------------------------------------------------------------------------
const toLocalInput = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const SWITCHES = [
    { key: 'signups_paused', label: 'Pause sign-ups', on: 'New accounts cannot be made. Everyone else carries on.', ask: 'Pause sign-ups now? New visitors will see that sign-ups are paused.' },
    { key: 'posting_paused', label: 'Pause new posts', on: 'Members cannot post ideas, comments, chats or messages. Votes, joins and reports still work.', ask: 'Pause all new posts now? Staff can still post.' },
    { key: 'read_only', label: 'Read-only', on: 'Members can read but not post, vote or join. Reports and appeals still work.', ask: 'Make the whole site read-only for members now?' },
];

const Controls = ({ controls, onSave }) => {
    const [text, setText] = useState(controls.banner_text || '');
    const [tone, setTone] = useState(controls.banner_tone || 'info');
    const [starts, setStarts] = useState(toLocalInput(controls.banner_starts_at));
    const [ends, setEnds] = useState(toLocalInput(controls.banner_ends_at));
    useEffect(() => {
        setText(controls.banner_text || ''); setTone(controls.banner_tone || 'info');
        setStarts(toLocalInput(controls.banner_starts_at)); setEnds(toLocalInput(controls.banner_ends_at));
    }, [controls.banner_text, controls.banner_tone, controls.banner_starts_at, controls.banner_ends_at]);
    return (
        <section className="fh-card fh-controls">
            <h3 className="fh-h3">Emergency switches</h3>
            <p className="fh-muted fh-small fh-lead">For a spam wave, a bug or a traffic spike. Every change is logged. Staff are never blocked.</p>
            <ul className="fh-switches">
                {SWITCHES.map((s) => {
                    const on = !!controls[s.key];
                    return (
                        <li key={s.key} className={`fh-switch${on ? ' is-alert' : ''}`}>
                            <div className="fh-switch-text">
                                <div className="fh-item-title">{s.label}</div>
                                <div className="fh-muted fh-small">{s.on}</div>
                            </div>
                            <button type="button" className={`fi-btn${on ? '' : ' fi-btn-ghost'}`} aria-pressed={on}
                                onClick={() => { if (!on && !window.confirm(s.ask)) return; void onSave({ [s.key]: !on }); }}>
                                {on ? 'On · turn off' : 'Turn on'}
                            </button>
                        </li>
                    );
                })}
            </ul>
            <h4 className="fh-h4">Site banner</h4>
            <form className="fh-change" onSubmit={(e) => {
                e.preventDefault();
                void onSave({
                    banner_text: text, banner_tone: tone,
                    banner_starts_at: starts ? new Date(starts).toISOString() : null,
                    banner_ends_at: ends ? new Date(ends).toISOString() : null,
                });
            }}>
                <label className="fh-field">Message (leave empty for no banner)
                    <input className="fh-input" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. We're doing maintenance at 9 PM Phoenix time." />
                </label>
                <div className="fh-grid3">
                    <label className="fh-field">Tone
                        <select className="fh-input" value={tone} onChange={(e) => setTone(e.target.value)}>
                            <option value="info">Info</option><option value="good">Good news</option><option value="warning">Warning</option>
                        </select>
                    </label>
                    <label className="fh-field">Starts (optional)<input className="fh-input" type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} /></label>
                    <label className="fh-field">Ends (optional)<input className="fh-input" type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} /></label>
                </div>
                <div className="fh-row">
                    <button type="submit" className="fi-btn">Save banner</button>
                    {controls.banner_text && <button type="button" className="fi-btn fi-btn-ghost" onClick={() => onSave({ banner_text: '' })}>Clear banner</button>}
                </div>
            </form>
        </section>
    );
};

export default LaunchPanel;
