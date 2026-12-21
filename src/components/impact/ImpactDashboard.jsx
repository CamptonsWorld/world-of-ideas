// The public impact dashboard: what everyone on World of Ideas has done together.
// Totals, a 12-month trend for each measure (small multiples, one scale each),
// top themes and places, and recent wins. No names and no exact places.
// Reads impact_dashboard() in supabase/migrations/20261231870000_impact_dashboard.sql.
import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Target, CalendarCheck, Users, MapPin, Info } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { categoryLabel } from '../../data/categories';
import { Page, PageHeader, Section, Stat, Card, List, Item, Lead, Empty, Chip, compact, timeAgo } from '../../redesign/ui';
import './impact-dashboard.css';
import { SHOW_EXAMPLE_LABELS } from '../../data/exampleLabels.js';

export const loadImpact = async (groupId = null, examples = false) => {
    const { data, error } = await supabase.rpc('impact_dashboard', { p_group_id: groupId, p_examples: examples });
    if (error) throw new Error(String(error.message || 'Could not load the numbers').replace(/^ERROR:\s*/i, ''));
    return data;
};

const isEmpty = (d) => !d || (d.tasks_done + d.missions_completed + d.events_held + d.roles_completed + d.mission_jobs_approved === 0
    && Number(d.volunteer_hours) === 0);
const num = (v) => compact(Math.round(Number(v || 0) * 10) / 10);
const monthName = (ym, long) => new Date(`${ym}-15T12:00:00`).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' });

// One measure over 12 months: thin bars on one baseline, a hover/focus readout,
// the latest value labelled. Every bar is a button, so it works by keyboard too.
const Trend = ({ title, unit, series }) => {
    const [hover, setHover] = useState(null);
    const max = Math.max(1, ...series.map((s) => s.value));
    const total = series.reduce((a, s) => a + s.value, 0);
    const shown = hover ?? series.length - 1;
    const pick = series[shown];
    return (
        <Card className="imp-trend">
            <div className="imp-trend-head">
                <h3>{title}</h3>
                <span className="imp-trend-read" aria-live="polite">
                    <b>{num(pick.value)}</b> {unit} in {monthName(pick.month, true)}
                </span>
            </div>
            <div className="imp-bars" role="group" aria-label={`${title}, last 12 months: ${num(total)} ${unit} in all`} onMouseLeave={() => setHover(null)}>
                {series.map((s, i) => (
                    <button key={s.month} type="button" className={`imp-bar${i === shown ? ' is-on' : ''}`}
                        aria-label={`${monthName(s.month, true)}: ${num(s.value)} ${unit}`}
                        onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                        <span style={{ height: `${s.value ? Math.max(4, (s.value / max) * 100) : 0}%` }} />
                    </button>
                ))}
            </div>
            <div className="imp-axis" aria-hidden="true">
                <span>{monthName(series[0].month)}</span><span>{monthName(series[series.length - 1].month)}</span>
            </div>
        </Card>
    );
};

// Horizontal bars for a ranked list (themes, places), labelled directly.
const Ranked = ({ rows, unit }) => {
    const max = Math.max(1, ...rows.map((r) => r.value));
    return (
        <div className="imp-ranked">
            {rows.map((r) => (
                <div key={r.label} className="imp-ranked-row">
                    <span className="imp-ranked-label">{r.label}</span>
                    <span className="imp-ranked-track" aria-hidden="true"><span style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} /></span>
                    <span className="imp-ranked-value">{num(r.value)}<span className="sr-only"> {unit}</span></span>
                </div>
            ))}
        </div>
    );
};

const WIN = {
    task: { icon: '✅', label: 'Task finished on', tone: 'needs' },
    mission: { icon: '🎯', label: 'Mission completed:', tone: 'volunteer' },
    event: { icon: '🙌', label: 'Volunteer day held:', tone: 'clubs' },
};

export default function ImpactDashboard({ groupId = null, embedded = false }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [asTable, setAsTable] = useState(false);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const real = await loadImpact(groupId, false);
                // Until there is real work to count, show the demo numbers, clearly labelled.
                const d = isEmpty(real) ? await loadImpact(groupId, true) : real;
                if (active) setData(d);
            } catch (e) { if (active) setError(e.message); }
        })();
        return () => { active = false; };
    }, [groupId]);

    const months = useMemo(() => data?.by_month || [], [data]);
    if (error) return embedded ? <p className="ds-muted">{error}</p> : <Page><Empty icon="📊" title="The numbers didn't load">{error}</Empty></Page>;
    if (!data) return embedded ? <div className="ds-muted">Counting…</div> : <Page><div className="ds-muted">Counting…</div></Page>;

    const examples = data.examples;
    const empty = isEmpty(data);
    const series = (k) => months.map((m) => ({ month: m.month, value: Number(m[k] || 0) }));

    const body = (
        <div data-tone="ranks" className="imp">
            {SHOW_EXAMPLE_LABELS && examples && (
                <div className="imp-example" role="note">
                    <Info size={16} aria-hidden="true" />
                    <span><b>Example numbers.</b> Nothing real has been counted here yet, so this shows the demo community. It switches to real totals on its own once members finish tasks, missions and volunteer days.</span>
                </div>
            )}
            {empty && !examples ? (
                <Empty icon="🌱" title="Nothing counted yet">Finished tasks, missions and volunteer days will show up here.</Empty>
            ) : (
                <>
                    <div className="ds-stats">
                        <Stat tone="needs" icon={CheckCircle2} label="Tasks done" value={num(data.tasks_done + data.mission_jobs_approved)}
                            hint={`${num(data.tasks_done)} plan tasks, ${num(data.mission_jobs_approved)} mission jobs`} />
                        <Stat tone="volunteer" icon={Clock} label="Volunteer hours" value={num(data.volunteer_hours)}
                            hint={`Checked in at events. About ${num(data.task_hours_estimate)} more on tasks`} />
                        <Stat tone="ranks" icon={Target} label="Missions completed" value={num(data.missions_completed)} hint="Every spot filled and approved" />
                        <Stat tone="clubs" icon={CalendarCheck} label="Volunteer days held" value={num(data.events_held)} hint="With people checked in" />
                        <Stat tone="people" icon={Users} label="People helping" value={num(data.people_helping)} hint={`On ${num(data.ideas_moving)} ideas`} />
                        <Stat tone="guide" icon={MapPin} label="Places" value={num(data.places)} hint="Cities with 3+ helpers" />
                    </div>

                    <Section title="The last 12 months" action={asTable ? 'Show charts' : 'Show as a table'} onAction={() => setAsTable((v) => !v)}>
                        {asTable ? (
                            <div className="imp-table-wrap">
                                <table className="imp-table">
                                    <caption className="sr-only">Tasks done, volunteer hours and missions completed by month</caption>
                                    <thead><tr><th scope="col">Month</th><th scope="col">Tasks done</th><th scope="col">Volunteer hours</th><th scope="col">Missions completed</th></tr></thead>
                                    <tbody>
                                        {months.map((m) => (
                                            <tr key={m.month}><th scope="row">{monthName(m.month, true)}</th><td>{num(m.tasks)}</td><td>{num(m.hours)}</td><td>{num(m.missions)}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="imp-trends">
                                <Trend title="Tasks done" unit="tasks" series={series('tasks')} />
                                <Trend title="Volunteer hours" unit="hours" series={series('hours')} />
                                <Trend title="Missions completed" unit="missions" series={series('missions')} />
                            </div>
                        )}
                    </Section>

                    <div className="ds-two-col imp-two">
                        {data.by_theme.length > 0 && (
                            <Section title="Where the work goes">
                                <Card><Ranked unit="tasks" rows={data.by_theme.map((t) => ({ label: categoryLabel(t.category), value: t.count }))} /></Card>
                            </Section>
                        )}
                        {data.top_places.length > 0 && (
                            <Section title="Top places">
                                <Card><Ranked unit="helpers" rows={data.top_places.map((p) => ({ label: p.city, value: p.people }))} />
                                    <p className="ds-small" style={{ marginBottom: 0 }}>Helpers per city. A city shows once 3 or more people have helped there.</p></Card>
                            </Section>
                        )}
                    </div>

                    {data.recent.length > 0 && (
                        <Section title="Recent wins">
                            <List>
                                {data.recent.map((w) => (
                                    <Item key={`${w.kind}-${w.ref_id}-${w.at}`} lead={<Lead tone={WIN[w.kind]?.tone} icon={WIN[w.kind]?.icon} />}
                                        title={<>{WIN[w.kind]?.label} {w.title}</>} meta={timeAgo(w.at)} />
                                ))}
                            </List>
                        </Section>
                    )}
                    <p className="ds-small imp-foot">
                        How we count: tasks and mission jobs count once their proof is confirmed. Volunteer hours are the hours organizers checked people in for.
                        Task hours are estimated from each task&apos;s size (an hour, a day = 6, a week = 20). Updated every 10 minutes
                        {data.computed_at ? `, last at ${new Date(data.computed_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}.
                    </p>
                </>
            )}
        </div>
    );

    if (embedded) return body;
    return (
        <Page>
            <PageHeader icon={BarChart3} eyebrow="Impact" title="What we've done together"
                subtitle="Public totals from every idea, club and mission on World of Ideas."
                actions={SHOW_EXAMPLE_LABELS && examples ? <Chip tone="gold">Example numbers</Chip> : null} />
            {body}
        </Page>
    );
}

