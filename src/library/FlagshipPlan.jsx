// One flagship plan, in full: overview, blueprint, budget, five-year financials,
// timeline, risks and team, and sources. Used on the Library page and in the
// Blueprint tab of the idea it belongs to. All money comes from utils/planMath.
import React, { useMemo, useState } from 'react';
import { Download, Bookmark, BookmarkCheck, Link2, Lightbulb, ExternalLink, Code2 } from 'lucide-react';
import { Tabs, Button, Chip, Card } from '../redesign/ui';
import { getTheme } from '../data/categories';
import { READINESS } from '../data/library/flagships';
import { getLibraryEntry, TRIBECODE_URL } from '../data/library/entries';
import { planSummary, outcomesAt, money, number, budgetCsv, financialsCsv, downloadText, YEARS } from '../utils/planMath';
import { LENSES } from '../utils/libraryForYou';
import './library.css';

const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'blueprint', label: 'Blueprint' },
    { id: 'budget', label: 'Budget' },
    { id: 'financials', label: 'Financials' },
    { id: 'timeline', label: 'Timeline' },
    { id: 'risks', label: 'Risks and team' },
    { id: 'sources', label: 'Sources' },
];
const TYPE_LABEL = { earned: 'Earned', grant: 'Grant', public: 'Public', members: 'Members', savings: 'Savings' };
const LENS_LABEL = Object.fromEntries(LENSES.map((l) => [l.id, l.short]));

const Ext = ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="lib-link">{children}<ExternalLink size={12} aria-hidden="true" /></a>;

function SizeSlider({ plan, size, onChange }) {
    const { min, max, step, unit } = plan.scale;
    return (
        <div className="lib-size">
            <label htmlFor={`size-${plan.slug}`}>
                <span className="ds-eyebrow" style={{ display: 'block' }}>Plan size</span>
                <strong>{number(size)}</strong> {unit}
                {size !== plan.scale.base && <button type="button" className="ds-link" style={{ marginLeft: 8 }} onClick={() => onChange(plan.scale.base)}>Reset to pilot ({number(plan.scale.base)})</button>}
            </label>
            <input id={`size-${plan.slug}`} type="range" min={min} max={max} step={step} value={size} onChange={(e) => onChange(Number(e.target.value))} />
            <div className="ds-small ds-row" style={{ justifyContent: 'space-between' }}><span>{number(min)}</span><span>{number(max)}</span></div>
        </div>
    );
}

function YearChart({ s }) {
    const top = Math.max(1, ...s.incomeByYear, ...s.opexByYear);
    return (
        <figure className="lib-chart" aria-label="Income and running costs by year">
            <div className="lib-legend" aria-hidden="true">
                <span><i className="lib-sw is-in" />Income</span><span><i className="lib-sw is-out" />Running costs</span>
            </div>
            <div className="lib-bars">
                {s.incomeByYear.map((inc, i) => (
                    <div key={i} className="lib-bar-group">
                        <div className="lib-bar-pair">
                            <span className="lib-bar is-in" style={{ height: `${(inc / top) * 100}%` }} title={`Year ${i + 1} income ${money(inc)}`} />
                            <span className="lib-bar is-out" style={{ height: `${(s.opexByYear[i] / top) * 100}%` }} title={`Year ${i + 1} running costs ${money(s.opexByYear[i])}`} />
                        </div>
                        <span className="lib-bar-label">Year {i + 1}</span>
                        <span className={`lib-bar-net${s.netByYear[i] < 0 ? ' is-neg' : ''}`}>{s.netByYear[i] >= 0 ? '+' : ''}{money(s.netByYear[i], { compact: true })}</span>
                    </div>
                ))}
            </div>
            <figcaption className="ds-small">Net per year under each pair of bars. The table below has every number.</figcaption>
        </figure>
    );
}

function Overview({ plan, s, size }) {
    const outcomes = outcomesAt(plan, size);
    const ready = READINESS[plan.readiness.level] || {};
    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
            <p className="lib-lead">{plan.summary}</p>
            <div className="lib-stats">
                <div><span>Raise up front</span><strong>{money(s.raise, { compact: true })}</strong><em>start-up plus reserve</em></div>
                <div><span>Running costs, year 3</span><strong>{money(s.opexByYear[2], { compact: true })}</strong><em>{Math.round(s.selfFundingShare * 100)}% covered by income over 5 years</em></div>
                <div><span>Five-year cost per {plan.scale.one}</span><strong>{money(s.costPerUnit, { compact: true })}</strong><em>start-up and running costs</em></div>
                <div><span>Pays its way</span><strong>{s.breakEvenYear ? `Year ${s.breakEvenYear}` : 'Needs grants'}</strong><em>{s.breakEvenYear ? 'income covers running costs' : 'running costs stay grant funded'}</em></div>
            </div>
            <section>
                <h3 className="ds-h3">What it delivers at {number(size)} {plan.scale.unit}</h3>
                <ul className="lib-outcomes">
                    {outcomes.map((o) => <li key={o.label}><strong>{number(o.value)}</strong>{o.label}</li>)}
                </ul>
            </section>
            <section>
                <h3 className="ds-h3">Why this matters</h3>
                <ul className="lib-list">{plan.why.map((w) => <li key={w}>{w}</li>)}</ul>
            </section>
            <Card quiet>
                <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                    <Chip tone={ready.tone === 'go' ? 'go' : undefined} hue={ready.tone === 'go' ? undefined : 'library'}>{plan.readiness.level}</Chip>
                    <span className="ds-muted">{plan.readiness.note}</span>
                </div>
            </Card>
            <p className="ds-small">Planning estimates in US dollars for the pilot ({plan.place}), from the sources on the Sources tab. Get local quotes before raising money.</p>
        </div>
    );
}

function Blueprint({ plan }) {
    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s5)' }}>
            <section>
                <h3 className="ds-h3">How it works</h3>
                <ol className="lib-flow">{plan.blueprint.flow.map((step, i) => <li key={i}>{step}</li>)}</ol>
            </section>
            <section>
                <h3 className="ds-h3">The parts</h3>
                <div className="ds-grid" style={{ '--min': '260px', marginTop: 'var(--s3)' }}>
                    {plan.blueprint.components.map((c) => {
                        const brief = c.build ? getLibraryEntry(c.build) : null;
                        return (
                            <Card key={c.name} className="lib-part">
                                <h4>{c.name}</h4>
                                <p>{c.what}</p>
                                <p className="ds-small"><strong>Spec:</strong> {c.spec}</p>
                                <div className="ds-row ds-wrap" style={{ '--gap': '10px' }}>
                                    {c.open?.url && <Ext href={c.open.url}>{c.open.label}</Ext>}
                                    {c.open?.idea && <span className="ds-small">See the idea "{c.open.idea}"</span>}
                                    {brief && <a className="lib-link" href={TRIBECODE_URL} target="_blank" rel="noopener noreferrer"><Code2 size={12} aria-hidden="true" />Build "{brief.title}" with TribeCode</a>}
                                </div>
                            </Card>
                        );
                    })}
                </div>
            </section>
            <section>
                <h3 className="ds-h3">Build steps</h3>
                <ol className="lib-steps">{plan.blueprint.build.map((b) => <li key={b.title}><strong>{b.title}.</strong> {b.detail}</li>)}</ol>
            </section>
        </div>
    );
}

function Budget({ plan, s }) {
    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
            <div className="lib-table-wrap">
                <table className="lib-table">
                    <caption>Start-up costs (paid once)</caption>
                    <thead><tr><th scope="col">Item</th><th scope="col" className="num">Qty</th><th scope="col" className="num lib-hide-sm">Each</th><th scope="col" className="num">Total</th></tr></thead>
                    <tbody>
                        {s.capex.map((l) => (
                            <tr key={l.item}>
                                <th scope="row">{l.item}{l.scales === false && <span className="lib-fixed">fixed</span>}{l.note && <span className="lib-note">{l.note}</span>}</th>
                                <td className="num">{number(l.qty)} <span className="lib-unit">{l.unit}</span></td>
                                <td className="num lib-hide-sm">{money(l.unitCost)}</td>
                                <td className="num">{money(l.total)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot><tr><th scope="row" colSpan={2}>Total start-up</th><td className="lib-hide-sm" /><td className="num">{money(s.capexTotal)}</td></tr></tfoot>
                </table>
            </div>
            <div className="lib-table-wrap">
                <table className="lib-table">
                    <caption>Running costs (every year)</caption>
                    <thead><tr><th scope="col">Item</th><th scope="col" className="num">Year 1</th><th scope="col" className="num">Year 3</th><th scope="col" className="num">Year 5</th></tr></thead>
                    <tbody>
                        {s.opex.map((l) => (
                            <tr key={l.item}>
                                <th scope="row">{l.item}{l.scales === false && <span className="lib-fixed">fixed</span>}</th>
                                <td className="num">{money(l.years[0])}</td><td className="num">{money(l.years[2])}</td><td className="num">{money(l.years[4])}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot><tr><th scope="row">Total running costs</th><td className="num">{money(s.opexByYear[0])}</td><td className="num">{money(s.opexByYear[2])}</td><td className="num">{money(s.opexByYear[4])}</td></tr></tfoot>
                </table>
            </div>
        </div>
    );
}

function Financials({ s }) {
    const yrs = Array.from({ length: YEARS }, (_, i) => i);
    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
            <YearChart s={s} />
            <div className="lib-table-wrap">
                <table className="lib-table is-years">
                    <caption>Five years, in US dollars</caption>
                    <thead><tr><th scope="col">Line</th>{yrs.map((i) => <th key={i} scope="col" className="num">Year {i + 1}</th>)}</tr></thead>
                    <tbody>
                        <tr className="lib-group"><th scope="row" colSpan={YEARS + 1}>Income</th></tr>
                        {s.income.map((l) => (
                            <tr key={l.source}><th scope="row">{l.source}<span className="lib-fixed">{TYPE_LABEL[l.type] || l.type}</span></th>{l.years.map((v, i) => <td key={i} className="num">{money(v)}</td>)}</tr>
                        ))}
                        <tr className="lib-sum"><th scope="row">Total income</th>{s.incomeByYear.map((v, i) => <td key={i} className="num">{money(v)}</td>)}</tr>
                        <tr className="lib-sum"><th scope="row">Total running costs</th>{s.opexByYear.map((v, i) => <td key={i} className="num">{money(v)}</td>)}</tr>
                        <tr className="lib-sum"><th scope="row">Net</th>{s.netByYear.map((v, i) => <td key={i} className={`num${v < 0 ? ' is-neg' : ''}`}>{money(v)}</td>)}</tr>
                        <tr><th scope="row">Running total</th>{s.cumulative.map((v, i) => <td key={i} className={`num${v < 0 ? ' is-neg' : ''}`}>{money(v)}</td>)}</tr>
                    </tbody>
                </table>
            </div>
            <Card quiet>
                <h3 className="ds-h3" style={{ marginBottom: 'var(--s2)' }}>Raise up front: {money(s.raise)}</h3>
                <p className="ds-muted" style={{ margin: '0 0 var(--s3)' }}>Start-up costs of {money(s.capexTotal)}{s.reserve ? ` plus a reserve of ${money(s.reserve)} for the years before income catches up` : ''}.</p>
                <ul className="lib-mix">
                    {s.startup.map((x) => (
                        <li key={x.source}><span className="lib-mix-bar" style={{ width: `${Math.round(x.share * 100)}%` }} /><span>{x.source}</span><strong>{Math.round(x.share * 100)}% · {money(x.amount, { compact: true })}</strong></li>
                    ))}
                </ul>
            </Card>
        </div>
    );
}

function Timeline({ plan }) {
    return (
        <ol className="lib-timeline">
            {plan.timeline.map((t) => <li key={t.when}><span className="lib-when">{t.when}</span><strong>{t.title}</strong><span>{t.detail}</span></li>)}
        </ol>
    );
}

function Risks({ plan }) {
    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s5)' }}>
            <div className="lib-table-wrap">
                <table className="lib-table">
                    <caption>Risks and what we do about them</caption>
                    <thead><tr><th scope="col">Risk</th><th scope="col">What we do</th></tr></thead>
                    <tbody>{plan.risks.map((r) => <tr key={r.risk}><th scope="row">{r.risk}</th><td>{r.mitigation}</td></tr>)}</tbody>
                </table>
            </div>
            <section>
                <h3 className="ds-h3">Team</h3>
                <ul className="lib-outcomes">{plan.team.map((t) => <li key={t.role}><strong>{t.count}</strong>{t.role}</li>)}</ul>
            </section>
            <section>
                <h3 className="ds-h3">How we know it is working</h3>
                <ul className="lib-list">{plan.kpis.map((k) => <li key={k}>{k}</li>)}</ul>
            </section>
            <p className="ds-small">Most useful for: {plan.audiences.map((a) => LENS_LABEL[a] || a).join(', ')}.</p>
        </div>
    );
}

function Sources({ plan }) {
    return (
        <div className="ds-stack">
            <ul className="lib-list">{plan.sources.map((src) => <li key={src.url}><Ext href={src.url}>{src.label}</Ext></li>)}</ul>
            <p className="ds-small">Figures are rounded planning estimates from these and similar published sources, current in late 2026. If you find a better number, fork the idea and post your version, or suggest a source in the Library.</p>
        </div>
    );
}

/**
 * props: plan, saved, onToggleSave, onOpenIdea (optional), compact (inside an idea page)
 */
export default function FlagshipPlan({ plan, saved, onToggleSave, onOpenIdea, compact }) {
    const [tab, setTab] = useState('overview');
    const [size, setSize] = useState(plan.scale.base);
    const s = useMemo(() => planSummary(plan, size), [plan, size]);
    const theme = getTheme(plan.theme);
    const [copied, setCopied] = useState(false);

    const shareLink = async () => {
        const url = `${window.location.origin}/?page=library&plan=${plan.slug}`;
        try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt('Copy this link', url); }
    };
    const fileBase = `${plan.slug}-${size}-${plan.scale.unit.replace(/\s+/g, '-')}`;

    return (
        <article className={`lib-plan${compact ? ' is-compact' : ''}`} data-tone="library">
            {!compact && (
                <header className="lib-plan-hero" style={{ '--theme': theme?.color }}>
                    <span className="lib-plan-icon" aria-hidden="true">{plan.icon}</span>
                    <div style={{ minWidth: 0 }}>
                        <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginBottom: 6 }}>
                            <span className="lib-badge">{plan.kind === 'invention' ? 'Flagship invention' : 'Flagship plan'}</span>
                            {theme && <span className="lib-badge is-quiet">{theme.icon} {theme.label}</span>}
                            <span className="lib-badge is-quiet">{plan.readiness.level}</span>
                        </div>
                        <h2 className="lib-plan-title">{plan.title}</h2>
                        <p className="lib-plan-tagline">{plan.tagline}</p>
                        <p className="lib-plan-place">Pilot: {plan.place}</p>
                    </div>
                </header>
            )}
            <div className="lib-plan-actions ds-row ds-wrap" style={{ '--gap': '8px' }}>
                {onOpenIdea && <Button kind="primary" size="sm" onClick={onOpenIdea}><Lightbulb size={15} aria-hidden="true" /> Open the idea and join</Button>}
                <Button size="sm" onClick={() => downloadText(`${fileBase}-budget.csv`, budgetCsv(plan, size))}><Download size={15} aria-hidden="true" /> Budget sheet</Button>
                <Button size="sm" onClick={() => downloadText(`${fileBase}-financials.csv`, financialsCsv(plan, size))}><Download size={15} aria-hidden="true" /> Five-year sheet</Button>
                {onToggleSave && <Button size="sm" kind="ghost" onClick={onToggleSave} aria-pressed={!!saved}>{saved ? <BookmarkCheck size={15} aria-hidden="true" /> : <Bookmark size={15} aria-hidden="true" />} {saved ? 'Saved' : 'Save'}</Button>}
                <Button size="sm" kind="ghost" onClick={shareLink}><Link2 size={15} aria-hidden="true" /> {copied ? 'Link copied' : 'Copy link'}</Button>
            </div>
            <SizeSlider plan={plan} size={size} onChange={setSize} />
            <Tabs tabs={TABS} value={tab} onChange={setTab} style={{ margin: 'var(--s4) 0' }} />
            <div className="lib-plan-body">
                {tab === 'overview' && <Overview plan={plan} s={s} size={size} />}
                {tab === 'blueprint' && <Blueprint plan={plan} />}
                {tab === 'budget' && <Budget plan={plan} s={s} />}
                {tab === 'financials' && <Financials s={s} />}
                {tab === 'timeline' && <Timeline plan={plan} />}
                {tab === 'risks' && <Risks plan={plan} />}
                {tab === 'sources' && <Sources plan={plan} />}
            </div>
        </article>
    );
}
