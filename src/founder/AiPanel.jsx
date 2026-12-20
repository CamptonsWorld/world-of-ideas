// AI spend and settings: on/off, the monthly cap, which Claude model each job
// uses, "run now" buttons and the recent call log. Claude is reached only
// through the founder-ai Edge Function; the API key never touches the browser.
import React, { useCallback, useEffect, useState } from 'react';
import { ago, dollars, fetchBudget, fetchUsage, runAiJob, setAiSettings, JOBS, MODELS } from './homeApi';
import { useFeatures } from '../features';
import HelperSettings from './HelperSettings';

const Err = ({ text }) => (text ? <div role="alert" className="fi-error fh-err">{text}</div> : null);
const RUNNABLE = ['post_review', 'summary', 'feed_review', 'fund_check'];
const SCHEDULE = {
    post_review: 'Every 15 minutes',
    ask: 'When you ask',
    summary: 'Daily, 7:10 AM Phoenix',
    feed_review: 'Mondays, 7:20 AM Phoenix',
    fund_check: 'Daily, 7:15 AM Phoenix',
};
const runResult = (d) => {
    if (!d) return 'Done.';
    if (d.skipped) return `Skipped: ${d.skipped}.`;
    if (d.reviewed != null) return `Read ${d.reviewed} post${d.reviewed === 1 ? '' : 's'}.`;
    if (d.saved === 'morning') return 'Morning summary saved. It shows on Today.';
    if (d.saved === 'feed_review') return `Feed review saved: ${d.weightsSuggested || 0} weight change${d.weightsSuggested === 1 ? '' : 's'} and ${d.actionsQueued || 0} feed action${d.actionsQueued === 1 ? '' : 's'} suggested.`;
    if (d.checked != null) return `Checked ${d.checked} grant request${d.checked === 1 ? '' : 's'}.`;
    return 'Done.';
};

const AiPanel = ({ onChanged }) => {
    const [b, setB] = useState(null);
    const [usage, setUsage] = useState([]);
    const [error, setError] = useState('');
    const [cap, setCap] = useState('');
    const [running, setRunning] = useState('');
    const [ran, setRan] = useState('');
    // Grant checks are money work: they wait for the Idea Fund wave.
    const fundOpen = useFeatures().stateOf('idea_fund') === 'on';
    const jobs = Object.keys(JOBS).filter((j) => j !== 'fund_check' || fundOpen);

    const load = useCallback(async () => {
        const [res, u] = await Promise.all([fetchBudget(), fetchUsage()]);
        if (res.success) { setB(res.data); setCap(String(Math.round(Number(res.data.cap_cents) / 100))); setError(''); } else setError(res.reason);
        if (u.success) setUsage(u.data);
    }, []);
    useEffect(() => { void load(); }, [load]);

    const save = async (patch) => {
        const res = await setAiSettings(patch);
        if (!res.success) { setError(res.reason); return; }
        setB(res.data); setError(''); onChanged?.();
    };
    const run = async (job) => {
        setRunning(job); setRan('');
        const res = await runAiJob(job);
        setRunning('');
        if (!res.success) { setError(res.reason); return; }
        setRan(`${JOBS[job]}: ${runResult(res.data)}`);
        void load(); onChanged?.();
    };

    if (!b) return <div className="fh-panel">{error ? <Err text={error} /> : <div className="fh-muted">Loading…</div>}</div>;
    const pct = Math.min(100, Math.round((Number(b.spent_cents) / Math.max(1, Number(b.cap_cents))) * 100));

    return (
        <div className="fh-panel">
            <Err text={error} />
            <section className="fh-card">
                <div className="fh-panel-head">
                    <div>
                        <h3 className="fh-h3">Claude on the site</h3>
                        <p className="fh-muted fh-small fh-lead">Claude reads posts, writes the morning summary{fundOpen ? ', reviews the feed and checks grant requests' : ' and reviews the feed'}. It only suggests: every action waits for a person.</p>
                    </div>
                    <button type="button" className={`fi-btn${b.enabled ? ' fi-btn-ghost' : ''}`} aria-pressed={!!b.enabled}
                        onClick={() => {
                            if (!b.enabled && !window.confirm(`Turn Claude on? It spends up to ${dollars(b.cap_cents)} a month, then stops until the next month.`)) return;
                            void save({ enabled: !b.enabled });
                        }}>
                        {b.enabled ? 'On · turn off' : 'Turn on'}
                    </button>
                </div>
                <div className="fh-spend">
                    <div className="fh-spend-top">
                        <span className="fh-spend-num">{dollars(b.spent_cents)}</span>
                        <span className="fh-muted">of {dollars(b.cap_cents)} this month{b.over_cap ? ', cap reached: Claude is paused until the 1st' : ''}</span>
                    </div>
                    <div className={`fh-bar${b.over_cap ? ' is-red' : pct > 80 ? ' is-amber' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${pct}% of the monthly cap`}>
                        <span style={{ width: `${pct}%` }} />
                    </div>
                    <form className="fh-row fh-cap" onSubmit={(e) => { e.preventDefault(); void save({ monthly_cap_cents: Math.round(Number(cap) * 100) }); }}>
                        <label className="fh-field fh-inline">Monthly cap $
                            <input className="fh-input fh-num-input" type="number" min={0} max={1000} step={5} value={cap} onChange={(e) => setCap(e.target.value)} />
                        </label>
                        <button type="submit" className="fi-btn fi-btn-ghost" disabled={!cap || Math.round(Number(cap) * 100) === Number(b.cap_cents)}>Save cap</button>
                        <span className="fh-muted fh-small">You get a notification when the cap is reached.</span>
                    </form>
                </div>
            </section>

            <section className="fh-card">
                <h3 className="fh-h3">Jobs</h3>
                <div className="fh-table-wrap">
                    <table className="fh-table">
                        <thead><tr><th>Job</th><th>When</th><th>Model</th><th>This month</th><th>On</th><th /></tr></thead>
                        <tbody>
                            {jobs.map((job) => {
                                const spent = b.by_job?.[job];
                                const on = b.jobs?.[job] !== false;
                                return (
                                    <tr key={job}>
                                        <th scope="row">{JOBS[job]}</th>
                                        <td className="fh-small">{SCHEDULE[job]}</td>
                                        <td>
                                            <select className="fh-input fh-select-sm" aria-label={`Model for ${JOBS[job]}`} value={b.models?.[job] || 'claude-opus-5-5'}
                                                onChange={(e) => save({ models: { [job]: e.target.value } })}>
                                                {Object.entries(MODELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                                            </select>
                                        </td>
                                        <td className="fh-small">{spent ? `${dollars(spent.cents)} · ${spent.calls} call${spent.calls === 1 ? '' : 's'}` : '–'}</td>
                                        <td><input type="checkbox" aria-label={`${JOBS[job]} on`} checked={on} onChange={(e) => save({ jobs: { [job]: e.target.checked } })} /></td>
                                        <td>{RUNNABLE.includes(job) && (
                                            <button type="button" className="fi-link" disabled={!!running || !b.enabled} onClick={() => run(job)}>
                                                {running === job ? 'Running…' : 'Run now'}
                                            </button>
                                        )}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {ran && <p className="fh-small" role="status">{ran}</p>}
                {!fundOpen && <p className="fh-muted fh-small">Grant checks for the Idea Fund are paused until the Idea Fund wave opens.</p>}
                <label className="fh-check fh-small fh-mode">
                    <input type="checkbox" checked={b.post_review_mode === 'haiku_first'} onChange={(e) => save({ post_review_mode: e.target.checked ? 'haiku_first' : 'single' })} />
                    Save money on post review: Claude Haiku 5.5 reads every post first, and the post review model double-checks only the ones that look wrong.
                </label>
            </section>

            <HelperSettings />

            <section className="fh-card">
                <h3 className="fh-h3">Recent calls</h3>
                {usage.length === 0 ? <p className="fh-muted">No calls yet.</p> : (
                    <div className="fh-table-wrap">
                        <table className="fh-table">
                            <thead><tr><th>When</th><th>Job</th><th>Model</th><th>Tokens in / out</th><th>Cost</th><th /></tr></thead>
                            <tbody>
                                {usage.map((u) => (
                                    <tr key={u.id} className={u.ok ? '' : 'is-bad'}>
                                        <td className="fh-small">{ago(u.created_at)}</td>
                                        <td>{JOBS[u.job] || u.job}</td>
                                        <td className="fh-small">{MODELS[u.model] || u.model}</td>
                                        <td className="fh-small">{Number(u.input_tokens + u.cache_read_tokens + u.cache_write_tokens).toLocaleString()} / {Number(u.output_tokens).toLocaleString()}</td>
                                        <td className="fh-small">{dollars(u.cost_cents)}</td>
                                        <td className="fh-small">{u.ok ? '' : (u.note || 'failed')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <details className="fh-card fh-setup">
                <summary className="fh-h3">Setting it up</summary>
                <ol className="fh-small">
                    <li>Make a Claude Console account at console.anthropic.com and create an API key. Never paste it in chat or in the code.</li>
                    <li>In Supabase, open Edge Functions, then Secrets, and add <code>ANTHROPIC_API_KEY</code> and <code>FOUNDER_AI_CRON_SECRET</code> (any long random text).</li>
                    <li>Deploy the function: <code>supabase functions deploy founder-ai</code>.</li>
                    <li>For the scheduled jobs, add two Vault secrets: <code>founder_ai_url</code> (the function&apos;s URL) and <code>founder_ai_cron_secret</code> (the same random text).</li>
                    <li>Turn Claude on above and keep the cap where you are comfortable.</li>
                </ol>
                <p className="fh-muted fh-small">Full steps: docs/FOUNDER_HOME.md in the repository.</p>
            </details>
        </div>
    );
};

export default AiPanel;
