import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, ExternalLink, Sprout, Landmark, Scale, ShieldCheck, Users } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import {
    loadFund, dollars, toCents, entriesToCsv, CATEGORY_LABEL, IN_CATEGORIES, OUT_CATEGORIES, GRANT_STATUS, SOURCE_LABEL,
    recordEntry, reverseEntry, requestGrant, withdrawGrant, decideGrant, linkVote, syncVote, payGrant,
} from './fundApi';
import './idea-fund.css';

const today = () => new Date().toISOString().slice(0, 10);
const monthLabel = (ym) => new Date(`${ym}-15T00:00:00`).toLocaleDateString('en-US', { month: 'short' });
const nameOf = (p) => p?.display_name || p?.username || 'Member';
const day = (d) => new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

// ---------------------------------------------------------------------------
export default function IdeaFundPage() {
    const { user, ideas, setSelectedIdea, setCurrentPage } = useAppContext();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [tab, setTab] = useState('overview');

    const refresh = useCallback(async () => {
        try { setData(await loadFund()); setError(''); } catch (e) { setError(e.message); }
    }, []);
    useEffect(() => { refresh(); }, [refresh]);

    const me = data?.council.find((c) => c.user_id === user?.id);
    const isCouncil = !!me;
    const isTreasurer = me?.role === 'treasurer';
    const openIdea = (id) => {
        const idea = (ideas || []).find((i) => String(i.id) === String(id));
        if (idea) { setCurrentPage('home'); setSelectedIdea(idea); window.scrollTo(0, 0); }
    };

    if (error) return <div className="fund-page"><p className="fund-error" role="alert">Could not load the Idea Fund: {error}</p></div>;
    if (!data) return <div className="fund-page"><p className="fund-muted">Loading the Idea Fund…</p></div>;
    const { summary, settings, demo } = data;

    return (
        <div className="fund-page">
            <div className="fund-header">
                <div>
                    <h1><Sprout size={26} aria-hidden /> Idea Fund</h1>
                    <p className="fund-lede">Money given to help ideas happen. Every dollar in and every dollar out is listed here, for anyone to check.</p>
                </div>
                {settings.donate_url ? (
                    <a className="fund-btn fund-btn-primary" href={settings.donate_url} target="_blank" rel="noopener noreferrer">
                        Give to the fund <ExternalLink size={14} aria-hidden />
                    </a>
                ) : (
                    <span className="fund-chip">Donations open after legal setup</span>
                )}
            </div>

            {demo && (
                <div className="fund-banner fund-banner-demo" role="note">
                    <strong>Demo figures.</strong> The fund has not received real money yet, so this page shows sample entries marked “Demo” to show how it will work. They disappear when the first real entry is recorded.
                </div>
            )}
            <div className="fund-banner" role="note"><Scale size={16} aria-hidden /> {settings.legal_status}{settings.fiscal_sponsor ? ` Held by ${settings.fiscal_sponsor}.` : ''}</div>

            <nav className="fund-tabs" aria-label="Idea Fund sections">
                {[['overview', 'Overview'], ['ledger', `Ledger (${data.entries.length})`], ['grants', `Grants (${data.grants.length})`], ['how', 'How it works']].map(([id, label]) => (
                    <button key={id} className={tab === id ? 'active' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
                ))}
            </nav>

            {tab === 'overview' && <Overview summary={summary} entries={data.entries} grants={data.grants} demo={demo} openIdea={openIdea} goTo={setTab} />}
            {tab === 'ledger' && <Ledger entries={data.entries} demo={demo} isTreasurer={isTreasurer && !demo} ideas={ideas} onChange={refresh} openIdea={openIdea} />}
            {tab === 'grants' && (
                <Grants grants={data.grants} settings={settings} user={user} ideas={ideas} demo={demo}
                    isCouncil={isCouncil} isTreasurer={isTreasurer} onChange={refresh} openIdea={openIdea} council={data.council} />
            )}
            {tab === 'how' && <HowItWorks settings={settings} council={data.council} audit={data.audit} />}
        </div>
    );
}

// ---------------------------------------------------------------------------
function Overview({ summary, entries, grants, demo, openIdea, goTo }) {
    const recent = entries.slice(0, 6);
    return (
        <>
            <div className="fund-stats" role="region" aria-label="Fund totals">
                <Stat label="In the fund now" value={dollars(summary.balance_cents)} hint={summary.committed_cents ? `${dollars(summary.committed_cents)} promised to approved grants` : 'Nothing promised yet'} big />
                <Stat label="Total given" value={dollars(summary.total_in_cents)} hint={`${summary.entry_count} ledger lines`} />
                <Stat label="Granted to ideas" value={dollars(summary.granted_cents)} hint={`${summary.grants_paid} grants paid`} />
                <Stat label="Fees" value={dollars(summary.fees_cents)} hint="Payment and sponsor fees" />
            </div>

            <div className="fund-card">
                <h2>Money in and out, by month</h2>
                <FlowChart months={summary.by_month || []} />
            </div>

            <div className="fund-two">
                <div className="fund-card">
                    <h2>Latest entries</h2>
                    {recent.length === 0 ? <p className="fund-muted">No money has moved yet.</p> : (
                        <ul className="fund-mini-list">
                            {recent.map((e) => <EntryLine key={e.id} e={e} demo={demo} openIdea={openIdea} />)}
                        </ul>
                    )}
                    <button className="fund-link" onClick={() => goTo('ledger')}>See the full ledger</button>
                </div>
                <div className="fund-card">
                    <h2>Set aside for ideas</h2>
                    <p className="fund-muted fund-small">Gifts earmarked for one idea, less what has gone to it.</p>
                    {(summary.earmarks || []).length === 0 ? <p className="fund-muted">No earmarked money yet.</p> : (
                        <ul className="fund-mini-list">
                            {summary.earmarks.map((m) => (
                                <li key={m.idea_id}>
                                    <button className="fund-link-inline" onClick={() => openIdea(m.idea_id)}>{m.idea_title || 'Idea'}</button>
                                    <span className="fund-amount">{dollars(m.balance_cents)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <h2 className="fund-mt">Open grant requests</h2>
                    {grants.filter((g) => ['requested', 'community_vote', 'approved'].includes(g.status)).length === 0
                        ? <p className="fund-muted">None right now.</p>
                        : <ul className="fund-mini-list">{grants.filter((g) => ['requested', 'community_vote', 'approved'].includes(g.status)).map((g) => (
                            <li key={g.id}><span>{g.title}{demo && <DemoTag />}</span><span className="fund-amount">{dollars(g.amount_cents)}</span></li>
                        ))}</ul>}
                    <button className="fund-link" onClick={() => goTo('grants')}>See all grants</button>
                </div>
            </div>
        </>
    );
}

const Stat = ({ label, value, hint, big }) => (
    <div className={`fund-stat${big ? ' fund-stat-big' : ''}`}>
        <span className="fund-stat-label">{label}</span>
        <span className="fund-stat-value">{value}</span>
        {hint && <span className="fund-stat-hint">{hint}</span>}
    </div>
);

const DemoTag = () => <span className="fund-demo-tag">Demo</span>;

// Two series (in, out) per month as paired bars on one dollar axis.
function FlowChart({ months }) {
    const [hover, setHover] = useState(null);
    if (!months.length) return <p className="fund-muted">The chart fills in once money moves.</p>;
    const max = Math.max(1, ...months.map((m) => Math.max(m.in_cents || 0, m.out_cents || 0)));
    const top = niceCeil(max / 100) * 100;
    const ticks = [0, 0.5, 1].map((f) => f * top);
    return (
        <div className="fund-chart">
            <div className="fund-legend" aria-hidden>
                <span><i className="fund-swatch fund-in" /> In</span>
                <span><i className="fund-swatch fund-out" /> Out</span>
            </div>
            <div className="fund-chart-plot">
                <div className="fund-chart-axis" aria-hidden>
                    {ticks.slice().reverse().map((t) => <span key={t}>{dollars(t)}</span>)}
                </div>
                <div className="fund-chart-bars" role="list" aria-label="Monthly money in and out">
                    {ticks.map((t) => <div key={t} className="fund-gridline" style={{ bottom: `${(t / top) * 100}%` }} />)}
                    {months.map((m) => (
                        <div key={m.month} className="fund-month" role="listitem" tabIndex={0}
                            aria-label={`${monthLabel(m.month)}: ${dollars(m.in_cents)} in, ${dollars(m.out_cents)} out`}
                            onMouseEnter={() => setHover(m.month)} onMouseLeave={() => setHover(null)}
                            onFocus={() => setHover(m.month)} onBlur={() => setHover(null)}>
                            <div className="fund-month-bars">
                                <div className="fund-bar fund-in" style={{ height: `${((m.in_cents || 0) / top) * 100}%` }} />
                                <div className="fund-bar fund-out" style={{ height: `${((m.out_cents || 0) / top) * 100}%` }} />
                            </div>
                            <span className="fund-month-label">{monthLabel(m.month)}</span>
                            {hover === m.month && (
                                <div className="fund-tooltip" role="tooltip">
                                    <strong>{new Date(`${m.month}-15T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong>
                                    <span><i className="fund-swatch fund-in" /> In {dollars(m.in_cents)}</span>
                                    <span><i className="fund-swatch fund-out" /> Out {dollars(m.out_cents)}</span>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
function niceCeil(raw) {
    const p = 10 ** Math.floor(Math.log10(raw || 1));
    const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function EntryLine({ e, demo, openIdea }) {
    const isIn = e.direction === 'in';
    return (
        <li>
            <span className={`fund-dir ${isIn ? 'fund-dir-in' : 'fund-dir-out'}`} aria-label={isIn ? 'In' : 'Out'}>
                {isIn ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}
            </span>
            <span className="fund-entry-text">
                <span>{CATEGORY_LABEL[e.category]} · {e.counterparty}{demo && <DemoTag />}</span>
                {e.idea_title && <button className="fund-link-inline fund-small" onClick={() => openIdea(e.idea_id)}>for {e.idea_title}</button>}
            </span>
            <span className={`fund-amount ${isIn ? 'fund-pos' : 'fund-neg'}`}>{isIn ? '+' : '−'}{dollars(e.amount_cents, { exact: true })}</span>
        </li>
    );
}

// ---------------------------------------------------------------------------
function Ledger({ entries, demo, isTreasurer, ideas, onChange, openIdea }) {
    const [dir, setDir] = useState('all');
    const [query, setQuery] = useState('');
    const shown = useMemo(() => entries.filter((e) => (dir === 'all' || e.direction === dir)
        && (!query || `${e.counterparty} ${e.memo} ${e.idea_title || ''} ${CATEGORY_LABEL[e.category]}`.toLowerCase().includes(query.toLowerCase()))), [entries, dir, query]);
    const download = () => {
        const blob = new Blob([entriesToCsv(shown)], { type: 'text/csv' });
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `idea-fund-ledger-${today()}.csv` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const reverse = async (e) => {
        const reason = window.prompt(`Why reverse entry #${e.id}? Both lines stay visible.`);
        if (!reason) return;
        try { await reverseEntry(e.id, reason); onChange(); } catch (err) { window.alert(err.message); }
    };
    return (
        <>
            {isTreasurer && <RecordMoney ideas={ideas} onDone={onChange} />}
            <div className="fund-card">
                <div className="fund-toolbar">
                    <div className="fund-seg" role="group" aria-label="Show">
                        {[['all', 'All'], ['in', 'In'], ['out', 'Out']].map(([id, l]) => (
                            <button key={id} className={dir === id ? 'active' : ''} aria-pressed={dir === id} onClick={() => setDir(id)}>{l}</button>
                        ))}
                    </div>
                    <input className="fund-input" type="search" placeholder="Search names, ideas, notes" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the ledger" />
                    <button className="fund-btn" onClick={download}><Download size={14} aria-hidden /> CSV</button>
                </div>
                <div className="fund-table-wrap">
                    <table className="fund-table">
                        <thead><tr><th>#</th><th>Date</th><th>What</th><th>Who</th><th>Idea</th><th className="num">Amount</th><th>Proof</th>{isTreasurer && <th />}</tr></thead>
                        <tbody>
                            {shown.map((e) => {
                                const isIn = e.direction === 'in';
                                const reversed = entries.some((x) => x.reverses_id === e.id);
                                return (
                                    <tr key={e.id} className={reversed ? 'fund-reversed' : ''}>
                                        <td className="fund-c-id fund-muted">{e.id}</td>
                                        <td className="fund-c-date">{day(e.occurred_on)}</td>
                                        <td className="fund-c-what">{CATEGORY_LABEL[e.category]}{demo && <DemoTag />}<div className="fund-small fund-muted">{e.memo}</div></td>
                                        <td className="fund-c-who">{e.counterparty}</td>
                                        <td className="fund-c-idea">{e.idea_title ? <button className="fund-link-inline" onClick={() => openIdea(e.idea_id)}>{e.idea_title}</button> : <span className="fund-muted">General</span>}</td>
                                        <td className={`fund-c-amt num ${isIn ? 'fund-pos' : 'fund-neg'}`}>{isIn ? '+' : '−'}{dollars(e.amount_cents, { exact: true })}</td>
                                        <td className="fund-c-proof fund-small">
                                            {e.receipt_url ? <a href={e.receipt_url} target="_blank" rel="noopener noreferrer">Receipt</a> : SOURCE_LABEL[e.source]}
                                        </td>
                                        {isTreasurer && <td className="fund-c-act">{!reversed && e.category !== 'reversal' && <button className="fund-link" onClick={() => reverse(e)}>Reverse</button>}</td>}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {shown.length === 0 && <p className="fund-muted">Nothing matches.</p>}
                </div>
                <p className="fund-small fund-muted">Lines are never edited or deleted. A mistake is fixed with a reversal that points at the line it cancels; both stay listed. Private donor details stay with the payment processor and are never stored here.</p>
            </div>
        </>
    );
}

function RecordMoney({ ideas, onDone }) {
    const blank = { direction: 'in', category: 'donation', amount: '', counterparty: '', occurredOn: today(), ideaId: '', source: 'fiscal_sponsor', externalRef: '', receiptUrl: '', memo: '' };
    const [f, setF] = useState(blank);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value, ...(k === 'direction' ? { category: e.target.value === 'in' ? 'donation' : 'processing_fee' } : {}) }));
    const cats = f.direction === 'in' ? IN_CATEGORIES : Object.fromEntries(Object.entries(OUT_CATEGORIES).filter(([k]) => k !== 'grant_paid'));
    const submit = async (e) => {
        e.preventDefault();
        const amountCents = toCents(f.amount);
        if (!amountCents) { setMsg('Enter an amount.'); return; }
        setBusy(true); setMsg('');
        try { await recordEntry({ ...f, amountCents }); setF(blank); setMsg('Recorded.'); onDone(); } catch (err) { setMsg(err.message); } finally { setBusy(false); }
    };
    return (
        <details className="fund-card fund-tool">
            <summary><Landmark size={16} aria-hidden /> Record money (treasurer)</summary>
            <form className="fund-form" onSubmit={submit}>
                <label>Direction<select value={f.direction} onChange={set('direction')}><option value="in">Money in</option><option value="out">Money out (not a grant)</option></select></label>
                <label>Kind<select value={f.category} onChange={set('category')}>{Object.entries(cats).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label>Amount (USD)<input className="fund-input" inputMode="decimal" value={f.amount} onChange={set('amount')} placeholder="25.00" required /></label>
                <label>Date<input className="fund-input" type="date" max={today()} value={f.occurredOn} onChange={set('occurredOn')} required /></label>
                <label>Public name<input className="fund-input" value={f.counterparty} onChange={set('counterparty')} placeholder="Blank shows “Anonymous”" maxLength={120} /></label>
                <label>Earmarked for<select value={f.ideaId} onChange={set('ideaId')}><option value="">General fund</option>{(ideas || []).slice(0, 400).map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></label>
                <label>Where it came through<select value={f.source} onChange={set('source')}>{Object.entries(SOURCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label>Transaction id<input className="fund-input" value={f.externalRef} onChange={set('externalRef')} placeholder="From the sponsor, bank or Stripe" /></label>
                <label>Receipt link<input className="fund-input" type="url" pattern="https://.*" value={f.receiptUrl} onChange={set('receiptUrl')} placeholder="https://…" /></label>
                <label className="fund-wide">Note<input className="fund-input" value={f.memo} onChange={set('memo')} maxLength={1000} placeholder={f.direction === 'out' ? 'Required: what it was for' : 'Optional'} /></label>
                <div className="fund-wide fund-form-actions"><button className="fund-btn fund-btn-primary" disabled={busy}>Record</button>{msg && <span className="fund-small" role="status">{msg}</span>}</div>
            </form>
        </details>
    );
}

// ---------------------------------------------------------------------------
function Grants({ grants, settings, user, ideas, demo, isCouncil, isTreasurer, onChange, openIdea, council }) {
    const myIdeas = (ideas || []).filter((i) => user?.id && i.author_id === user.id);
    return (
        <>
            {settings.accepting_requests && user && myIdeas.length > 0 && <RequestGrant ideas={myIdeas} settings={settings} onDone={onChange} />}
            {!settings.accepting_requests && <p className="fund-banner">Grant requests open once the fund’s legal setup is done. Idea leaders will be able to ask for up to {dollars(settings.max_grant_cents)}.</p>}
            {grants.length === 0 && <p className="fund-muted">No grant requests yet.</p>}
            <div className="fund-grants">
                {grants.map((g) => <GrantCard key={g.id} g={g} user={user} demo={demo} isCouncil={isCouncil && !demo} isTreasurer={isTreasurer && !demo} onChange={onChange} openIdea={openIdea} council={council} />)}
            </div>
        </>
    );
}

function GrantCard({ g, user, demo, isCouncil, isTreasurer, onChange, openIdea, council }) {
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const yes = g.decisions.filter((d) => d.decision === 'approve');
    const no = g.decisions.filter((d) => d.decision === 'decline');
    const open = ['requested', 'community_vote'].includes(g.status);
    const mine = user?.id && g.requested_by === user.id;
    const myDecision = g.decisions.find((d) => d.user_id === user?.id);
    const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); onChange(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
    const vote = g.community_vote_result;
    const who = (id) => nameOf(council.find((c) => c.user_id === id)?.profile);
    return (
        <article className="fund-card fund-grant">
            <div className="fund-grant-head">
                <div>
                    <h3>{g.title}{demo && <DemoTag />}</h3>
                    <button className="fund-link-inline fund-small" onClick={() => openIdea(g.idea_id)}>{g.idea_title}</button>
                </div>
                <div className="fund-grant-amount">{dollars(g.amount_cents)}</div>
            </div>
            <span className={`fund-status fund-status-${g.status}`}>{GRANT_STATUS[g.status]}</span>
            <p>{g.purpose}</p>
            {Array.isArray(g.budget) && g.budget.length > 0 && (
                <ul className="fund-budget">{g.budget.map((b, i) => <li key={i}><span>{b.item}</span><span>{dollars(b.cents)}</span></li>)}</ul>
            )}
            <div className="fund-grant-meta fund-small">
                <span><Users size={13} aria-hidden /> Community vote: {vote ? `${vote.status || 'counted'}: ${vote.yes ?? 0} yes, ${vote.no ?? 0} no${vote.turnout != null ? `, ${Math.round(vote.turnout <= 1 ? vote.turnout * 100 : vote.turnout)}% turnout` : ''}` : g.community_vote_ref ? 'open' : 'not started'}</span>
                <span><ShieldCheck size={13} aria-hidden /> Council: {yes.length} of {g.approvals_needed} approvals{no.length ? `, ${no.length} declined` : ''}</span>
            </div>
            {g.decisions.length > 0 && (
                <ul className="fund-decisions fund-small">
                    {g.decisions.map((d) => <li key={d.user_id}>{who(d.user_id)} {d.decision === 'approve' ? 'approved' : 'declined'}{d.note ? `: “${d.note}”` : ''}</li>)}
                </ul>
            )}
            {g.decline_reason && <p className="fund-small">Declined because: {g.decline_reason}</p>}

            <div className="fund-grant-actions">
                {mine && ['requested', 'community_vote', 'approved'].includes(g.status) && !demo && (
                    <button className="fund-btn" disabled={busy} onClick={() => window.confirm('Withdraw this request?') && run(() => withdrawGrant(g.id))}>Withdraw</button>
                )}
                {isCouncil && open && !mine && (
                    <>
                        <button className="fund-btn fund-btn-primary" disabled={busy || myDecision?.decision === 'approve'} onClick={() => run(() => decideGrant(g.id, 'approve', window.prompt('Optional note for the public record') || ''))}>Approve</button>
                        <button className="fund-btn" disabled={busy} onClick={() => { const n = window.prompt('Why decline? This is shown publicly.'); if (n) run(() => decideGrant(g.id, 'decline', n)); }}>Decline</button>
                        {!g.community_vote_ref && (
                            <button className="fund-btn" disabled={busy} onClick={() => { const id = window.prompt('Community vote: paste the proposal id (from the club vote)'); if (id) run(() => linkVote(g.id, `proposal:${id.trim()}`)); }}>Link community vote</button>
                        )}
                    </>
                )}
                {g.community_vote_ref && user && !demo && open && <button className="fund-link" disabled={busy} onClick={() => run(() => syncVote(g.id))}>Refresh vote count</button>}
                {isTreasurer && g.status === 'approved' && <PayGrant g={g} onDone={onChange} />}
            </div>
            {err && <p className="fund-error fund-small" role="alert">{err}</p>}
        </article>
    );
}

function PayGrant({ g, onDone }) {
    const [f, setF] = useState({ occurredOn: today(), source: 'fiscal_sponsor', externalRef: '', receiptUrl: '', payee: '' });
    const [msg, setMsg] = useState('');
    const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
    const submit = async (e) => {
        e.preventDefault();
        try { await payGrant(g.id, f); onDone(); } catch (err) { setMsg(err.message); }
    };
    return (
        <details className="fund-tool">
            <summary>Record payment of {dollars(g.amount_cents)}</summary>
            <form className="fund-form" onSubmit={submit}>
                <label>Paid on<input className="fund-input" type="date" max={today()} value={f.occurredOn} onChange={set('occurredOn')} /></label>
                <label>Paid through<select value={f.source} onChange={set('source')}>{Object.entries(SOURCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label>Public payee name<input className="fund-input" value={f.payee} onChange={set('payee')} placeholder={`Team behind ${g.idea_title}`} /></label>
                <label>Transaction id<input className="fund-input" value={f.externalRef} onChange={set('externalRef')} required /></label>
                <label className="fund-wide">Receipt link<input className="fund-input" type="url" pattern="https://.*" value={f.receiptUrl} onChange={set('receiptUrl')} placeholder="https://…" /></label>
                <div className="fund-wide fund-form-actions"><button className="fund-btn fund-btn-primary">Record payment</button>{msg && <span className="fund-small fund-error">{msg}</span>}</div>
            </form>
        </details>
    );
}

function RequestGrant({ ideas, settings, onDone }) {
    const [f, setF] = useState({ ideaId: ideas[0]?.id || '', title: '', purpose: '', lines: [{ item: '', amount: '' }] });
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const total = f.lines.reduce((s, l) => s + (toCents(l.amount) || 0), 0);
    const setLine = (i, k) => (e) => setF((p) => ({ ...p, lines: p.lines.map((l, j) => (j === i ? { ...l, [k]: e.target.value } : l)) }));
    const submit = async (e) => {
        e.preventDefault();
        const budget = f.lines.filter((l) => l.item && toCents(l.amount)).map((l) => ({ item: l.item.trim(), cents: toCents(l.amount) }));
        if (!budget.length) { setMsg('Add at least one budget line.'); return; }
        setBusy(true); setMsg('');
        try {
            await requestGrant({ ideaId: f.ideaId, title: f.title, purpose: f.purpose, amountCents: total, budget });
            setMsg('Sent. The council will look at it, and it may go to a community vote first.');
            onDone();
        } catch (err) { setMsg(err.message); } finally { setBusy(false); }
    };
    return (
        <details className="fund-card fund-tool">
            <summary><Sprout size={16} aria-hidden /> Ask the fund for a grant</summary>
            <form className="fund-form" onSubmit={submit}>
                <label className="fund-wide">For which idea<select value={f.ideaId} onChange={(e) => setF((p) => ({ ...p, ideaId: e.target.value }))}>{ideas.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></label>
                <label className="fund-wide">Short title<input className="fund-input" value={f.title} onChange={(e) => setF((p) => ({ ...p, title: e.target.value }))} minLength={4} maxLength={120} required placeholder="Fridges for three pantries" /></label>
                <label className="fund-wide">What the money will do<textarea className="fund-input" rows={4} value={f.purpose} onChange={(e) => setF((p) => ({ ...p, purpose: e.target.value }))} minLength={20} maxLength={4000} required placeholder="Who it helps, what you will buy, and how people can see it worked." /></label>
                <fieldset className="fund-wide fund-budget-edit">
                    <legend>Budget (adds up to the amount you ask for)</legend>
                    {f.lines.map((l, i) => (
                        <div key={i} className="fund-budget-row">
                            <input className="fund-input" value={l.item} onChange={setLine(i, 'item')} placeholder="Item" aria-label={`Budget item ${i + 1}`} />
                            <input className="fund-input" inputMode="decimal" value={l.amount} onChange={setLine(i, 'amount')} placeholder="$" aria-label={`Budget amount ${i + 1}`} />
                        </div>
                    ))}
                    <button type="button" className="fund-link" onClick={() => setF((p) => ({ ...p, lines: [...p.lines, { item: '', amount: '' }] }))}>Add a line</button>
                </fieldset>
                <div className="fund-wide fund-form-actions">
                    <span>Total: <strong>{dollars(total, { exact: true })}</strong> (up to {dollars(settings.max_grant_cents)})</span>
                    <button className="fund-btn fund-btn-primary" disabled={busy || !total}>Send request</button>
                </div>
                {msg && <p className="fund-wide fund-small" role="status">{msg}</p>}
            </form>
        </details>
    );
}

// ---------------------------------------------------------------------------
function HowItWorks({ settings, council, audit }) {
    return (
        <div className="fund-two">
            <div className="fund-card fund-prose">
                <h2>How the fund works</h2>
                <ol>
                    <li><strong>Money comes in</strong> as donations, grants from foundations and brand sponsorships. It is held by {settings.fiscal_sponsor || 'a nonprofit fiscal sponsor (being chosen)'}, not by World of Ideas or any person.</li>
                    <li><strong>Idea leaders ask</strong> for a grant with a clear budget, up to {dollars(settings.max_grant_cents)}.</li>
                    <li><strong>The community weighs in.</strong> A request can go to a members’ vote in a club. The vote is advice the council must see; it does not move money by itself.</li>
                    <li><strong>The council decides.</strong> At least {settings.approvals_needed} different council members must approve ({settings.large_approvals_needed} for {dollars(settings.large_grant_cents)} or more). Nobody can decide on a grant for an idea they run. Every decision and reason is public.</li>
                    <li><strong>The treasurer pays</strong> an approved grant and records it here with the transaction id and a receipt. The ledger cannot be edited; mistakes are reversed in the open.</li>
                </ol>
                <h3>What the fund is not</h3>
                <ul>
                    <li>Coins are site credit. They are never turned into dollars, never paid out, and cannot be given to the fund.</li>
                    <li>Giving to the fund is a gift, not an investment. Nobody gets a share, a return or a vote in exchange for money.</li>
                    <li>Votes are one member, one vote. They cannot be bought with coins or dollars.</li>
                </ul>
            </div>
            <div className="fund-card">
                <h2>Council</h2>
                {council.length === 0 ? <p className="fund-muted">Not appointed yet.</p> : (
                    <ul className="fund-mini-list">
                        {council.map((c) => <li key={c.user_id}><span>{nameOf(c.profile)}</span><span className="fund-chip">{c.role === 'treasurer' ? 'Treasurer' : 'Council'}</span></li>)}
                    </ul>
                )}
                <h2 className="fund-mt">Public log</h2>
                <p className="fund-small fund-muted">Every change to the council, the rules and each grant.</p>
                {audit.length === 0 ? <p className="fund-muted">Nothing yet.</p> : (
                    <ul className="fund-log fund-small">
                        {audit.map((a) => <li key={a.id}><time>{new Date(a.created_at).toLocaleDateString()}</time> {a.action.replace(/_/g, ' ')} {a.subject}</li>)}
                    </ul>
                )}
            </div>
        </div>
    );
}
