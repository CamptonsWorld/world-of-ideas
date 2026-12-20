// Founder home > Claude: the member-facing AI idea helpers (src/commons). They
// have their own switch, model, monthly cap and daily allowance, separate from
// the founder jobs above, so members can never spend the founder budget.
import React, { useCallback, useEffect, useState } from 'react';
import { dollars, MODELS } from './homeApi';
import { helperAdminOverview, setHelperSettings } from '../commons/commonsApi';
import { useFeatures } from '../features';

const HelperSettings = () => {
    const [o, setO] = useState(null);
    const [error, setError] = useState('');
    const [form, setForm] = useState({ cap: '', daily: '', builder: '' });
    const page = useFeatures().stateOf('idea_helpers');

    const take = (data) => {
        setO(data);
        const s = data.settings;
        setForm({ cap: String(Math.round(Number(s.monthly_cap_cents) / 100)), daily: String(s.daily_turns), builder: String(s.builder_daily_turns) });
    };
    const load = useCallback(async () => {
        try { take(await helperAdminOverview()); setError(''); } catch (e) {
            setError(/does not exist|schema cache|404/i.test(e.message) ? 'Run the Commons database upgrade first (docs/COMMONS.md).' : e.message);
        }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const save = async (patch) => {
        try { take(await setHelperSettings(patch)); setError(''); } catch (e) { setError(e.message); }
    };

    if (!o) return <section className="fh-card"><h3 className="fh-h3">Idea helpers for members</h3>{error ? <div role="alert" className="fi-error fh-err">{error}</div> : <p className="fh-muted">Loading…</p>}</section>;
    const s = o.settings;
    const pct = Math.min(100, Math.round((Number(o.spent_cents) / Math.max(1, Number(s.monthly_cap_cents))) * 100));
    const over = Number(o.spent_cents) >= Number(s.monthly_cap_cents);
    return (
        <section className="fh-card">
            {error && <div role="alert" className="fi-error fh-err">{error}</div>}
            <div className="fh-panel-head">
                <div>
                    <h3 className="fh-h3">Idea helpers for members</h3>
                    <p className="fh-muted fh-small fh-lead">
                        Members develop ideas with Claude on the Idea helpers page. Its own budget, separate from the jobs above.
                        {' '}Page switch: <b>{page}</b> (Launch tab).
                    </p>
                </div>
                <button type="button" className={`fi-btn${s.enabled ? ' fi-btn-ghost' : ''}`} aria-pressed={!!s.enabled}
                    onClick={() => {
                        if (!s.enabled && !window.confirm(`Turn the idea helpers on? Members can spend up to ${dollars(s.monthly_cap_cents)} a month in total, then helpers pause until the 1st.`)) return;
                        void save({ enabled: !s.enabled });
                    }}>
                    {s.enabled ? 'On · turn off' : 'Turn on'}
                </button>
            </div>
            <div className="fh-spend">
                <div className="fh-spend-top">
                    <span className="fh-spend-num">{dollars(o.spent_cents)}</span>
                    <span className="fh-muted">of {dollars(s.monthly_cap_cents)} this month · {o.turns_month} replies for {o.people_month} {o.people_month === 1 ? 'person' : 'people'}{over ? ' · cap reached, helpers paused until the 1st' : ''}</span>
                </div>
                <div className={`fh-bar${over ? ' is-red' : pct > 80 ? ' is-amber' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${pct}% of the helper cap`}>
                    <span style={{ width: `${pct}%` }} />
                </div>
                <form className="fh-row fh-cap" onSubmit={(e) => {
                    e.preventDefault();
                    void save({ monthly_cap_cents: Math.round(Number(form.cap) * 100), daily_turns: Number(form.daily), builder_daily_turns: Number(form.builder) });
                }}>
                    <label className="fh-field fh-inline">Monthly cap $
                        <input className="fh-input fh-num-input" type="number" min={0} max={2000} step={5} value={form.cap} onChange={(e) => setForm((f) => ({ ...f, cap: e.target.value }))} />
                    </label>
                    <label className="fh-field fh-inline">Replies a day
                        <input className="fh-input fh-num-input" type="number" min={0} max={200} value={form.daily} onChange={(e) => setForm((f) => ({ ...f, daily: e.target.value }))} />
                    </label>
                    <label className="fh-field fh-inline">Builders (Trust 300+)
                        <input className="fh-input fh-num-input" type="number" min={0} max={500} value={form.builder} onChange={(e) => setForm((f) => ({ ...f, builder: e.target.value }))} />
                    </label>
                    <button type="submit" className="fi-btn fi-btn-ghost">Save</button>
                </form>
            </div>
            <div className="fh-row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                <label className="fh-field fh-inline">Model
                    <select className="fh-input fh-select-sm" value={s.model} onChange={(e) => save({ model: e.target.value })}>
                        {Object.entries(MODELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                </label>
                <label className="fh-check fh-small">
                    <input type="checkbox" checked={!!s.web_search} onChange={(e) => save({ web_search: e.target.checked })} />
                    Let the Research, Blueprint, Wiki, Policy and Red team helpers search the web (about 1 cent per search)
                </label>
            </div>
            {Object.keys(o.by_helper || {}).length > 0 && (
                <p className="fh-muted fh-small">This month by helper: {Object.entries(o.by_helper).map(([h, v]) => `${h} ${dollars(v.cents)} (${v.turns})`).join(' · ')}</p>
            )}
        </section>
    );
};

export default HelperSettings;
