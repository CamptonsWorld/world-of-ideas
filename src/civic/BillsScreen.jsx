// Laws and bills: real bills, picked and explained by staff in plain words,
// with the case for and against side by side and links to the sources. Members
// say where they stand (support, oppose or not sure), see how others stand once
// they have, follow a bill to hear when it moves, and get a nudge to tell their
// representative. Nonpartisan by design: staff explain, members decide.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Scale, ArrowLeft, Bell, BellOff, ExternalLink, Share2, Flag, Users, Globe2, MapPin, Copy, MessagesSquare, Lightbulb, UserCheck } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { Page, PageHeader, Card, Button, Chip, Empty, Tabs, timeAgo, compact } from '../redesign/ui';
import { useToast, useAction } from '../redesign/club/shared';
import ShareSheet from '../share/ShareSheet';
import useOpenIdea from '../redesign/useOpenIdea';
import { stashDraft, takeLinkParam } from '../commons/drafts';
import * as api from './civicApi';
import { PollCard } from './PollsScreen';
import { COUNTRIES, countryName, flag, guessCountry } from './countries';
import '../redesign/club/team.css';
import '../commons/commons.css';
import './civic.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import { askToJoin } from '../auth/joinPrompt';
import JoinLink from '../auth/JoinLink';

const needLogin = () => askToJoin('Join to weigh in on bills.');
const STANCE_COLORS = { support: '#0f7f61', oppose: '#c44a35', unsure: '#94a3b8' };
const STANCE_EMOJI = { support: '\u{1F44D}', oppose: '\u{1F44E}', unsure: '\u{1F914}' };
const STEPS = [['introduced', 'Introduced'], ['committee', 'Committee'], ['floor', 'Vote'], ['passed', 'Passed'], ['law', 'Law']];
const stepOf = (stage) => ({ introduced: 0, committee: 1, floor: 2, ballot: 2, passed_one: 3, passed_both: 3, signed: 4, enacted: 4 }[stage] ?? -1);
const ENDED = ['vetoed', 'failed', 'withdrawn'];
const pct = (n, total) => (total > 0 ? Math.round((Number(n || 0) * 100) / total) : 0);
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const textOf = (p) => (typeof p === 'string' ? p : p?.text || p?.title || '');

const StageSteps = ({ stage, label }) => {
    if (ENDED.includes(stage)) return <p className="ds-small" style={{ margin: 'var(--s2) 0', fontWeight: 700, color: 'var(--ink-2)' }}>{label || api.stageLabel(stage)}</p>;
    const at = stepOf(stage);
    return (
        <div className="cv-steps" role="img" aria-label={`Stage: ${label || api.stageLabel(stage)}`}>
            {STEPS.map(([id, l], i) => (
                <div key={id} className={`cv-step${i < at ? ' is-done' : ''}${i === at ? ' is-now' : ''}`}><i />{i === at && stage === 'ballot' ? 'On the ballot' : l}</div>
            ))}
        </div>
    );
};

const Split = ({ counts, total, label }) => {
    const rows = ['support', 'oppose', 'unsure'].map((k) => [k, Number(counts?.[k] || 0)]);
    return (
        <div>
            <div className="cv-stack" role="img" aria-label={`${label}: ${rows.map(([k, v]) => `${api.STANCES[k].label} ${pct(v, total)}%`).join(', ')}`}>
                {rows.map(([k, v]) => <span key={k} style={{ width: `${pct(v, total)}%`, background: STANCE_COLORS[k] }} />)}
            </div>
            <div className="cv-stack-legend">
                {rows.map(([k, v]) => <span key={k}><b>{pct(v, total)}%</b>{api.STANCES[k].label.toLowerCase()}</span>)}
            </div>
        </div>
    );
};

const BillRow = ({ bill, onOpen }) => {
    const hidden = bill.supports === null || bill.supports === undefined;
    return (
        <Card data-tone="civic" onClick={() => onOpen(bill)} style={{ cursor: 'pointer' }} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') onOpen(bill); }}>
            <div className="cm-meta">
                <Chip hue="civic">{[bill.bill_number, bill.jurisdiction].filter(Boolean).join(' \u00b7 ')}</Chip>
                <span>{api.LEVELS[bill.level] || bill.level}</span>
                <span>{api.topicLabel(bill.topic)}</span>
                {bill.my_stance && <Chip tone="go">You: {api.STANCES[bill.my_stance]?.label}</Chip>}
                {bill.following && <span><Bell size={12} style={{ verticalAlign: -2 }} /> Following</span>}
                {bill.pinned && <Chip tone="brand">Pinned</Chip>}
                {bill.completeness != null && bill.completeness < 60 && <span title="Staff only: how complete the write-up is. Thin write-ups rank lower.">Write-up {bill.completeness}%</span>}
                {SHOW_EXAMPLE_LABELS && api.isDemo(bill) && <span className="cm-example">Example</span>}
            </div>
            <h3 className="cm-title" style={{ fontSize: 'var(--t-lg)' }}>{bill.title}</h3>
            <p className="ds-small" style={{ margin: 0, color: 'var(--ink-2)', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{bill.summary}</p>
            <StageSteps stage={bill.stage} label={bill.stage_label} />
            <div className="cv-row" style={{ justifyContent: 'space-between' }}>
                <span className="cv-muted">
                    <Users size={12} style={{ verticalAlign: -2 }} /> {compact(bill.voters || 0)} weighed in · {compact(bill.followers || 0)} following
                    {bill.next_step_at ? ` · next step ${day(bill.next_step_at)}` : ''}
                </span>
                {hidden ? <span className="cv-muted">Weigh in to see where people stand</span>
                    : <span style={{ minWidth: 160, flex: '0 1 220px' }}><div className="cv-stack" style={{ height: 8 }}>
                        {['support', 'oppose', 'unsure'].map((k) => <span key={k} style={{ width: `${pct(bill[`${k}s`], bill.voters)}%`, background: STANCE_COLORS[k] }} />)}
                    </div></span>}
            </div>
        </Card>
    );
};

const letterFor = (bill, stance) => {
    const where = [bill.bill_number, bill.jurisdiction].filter(Boolean).join(', ');
    const verb = { support: 'support', oppose: 'oppose', unsure: 'have questions about' }[stance] || 'want to share my view on';
    return `Dear [your representative's name],\n\nI live in [your town] and I ${verb} ${bill.title}${where ? ` (${where})` : ''}.\n\n[In one or two sentences, say why it matters to you or your family.]\n\nThank you for reading this. I would appreciate knowing how you plan to vote.\n\nSincerely,\n[Your name]`;
};

const BillView = ({ id, ctx, onBack }) => {
    const { user, run, busy, toast, setCurrentPage, openIdea } = ctx;
    const [bill, setBill] = useState(null);
    const [res, setRes] = useState(null);
    const [reasons, setReasons] = useState([]);
    const [reasonTab, setReasonTab] = useState('all');
    const [polls, setPolls] = useState([]);
    const [stance, setStance] = useState(null);
    const [why, setWhy] = useState('');
    const [local, setLocal] = useState(false);
    const [country, setCountry] = useState(() => api.savedCountry() || guessCountry());
    const [lens, setLens] = useState('all');
    const [sharing, setSharing] = useState(false);
    const [reporting, setReporting] = useState(null);
    const [note, setNote] = useState('');
    const countries = useMemo(() => COUNTRIES(), []);

    const load = useCallback(async () => {
        const b = await api.getBill(id).catch(() => null);
        setBill(b);
        if (!b) return;
        const r = await api.billResults(b).catch(() => null);
        setRes(r);
        setStance(r?.my_stance || null);
        setWhy(r?.my_reason || '');
        setLocal(!!r?.my_local);
        setPolls(await api.listPolls({ tab: 'bill', bill: b.id }).catch(() => []));
    }, [id]);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => {
        if (!bill) return;
        api.billReasons(bill.id, reasonTab === 'all' ? null : reasonTab).then(setReasons, () => setReasons([]));
    }, [bill, reasonTab, res?.my_stance]);

    if (bill === null) return <div className="ds-muted">Loading…</div>;
    if (!bill) return <Empty icon="🔎" title="That bill was not found" action={<Button onClick={onBack}>Back to bills</Button>}>It may have been taken down or not published yet.</Empty>;

    const demo = api.isDemo(bill);
    const see = !!res?.can_see;
    const voted = !!res?.my_stance;
    const canVote = demo || !!res?.can_vote;
    const total = (c) => Number(c?.support || 0) + Number(c?.oppose || 0) + Number(c?.unsure || 0);
    const lensCounts = lens === 'est' ? res?.established : lens === 'local' ? res?.local : res?.all;
    const save = async (next = stance) => {
        if (!user && !demo) { needLogin(); return; }
        api.saveCountry(country);
        if (demo) {
            setRes(api.demoBillVote(bill, next));
            if (next) toast('Example bill: your answer isn\u2019t saved, but this is how results look.');
            return;
        }
        const r = await run(() => api.voteBill(bill.id, next, { reason: why.trim() || null, isLocal: local, country }), next ? 'Saved. Here\u2019s where everyone stands.' : 'Your answer was taken back.');
        if (r && typeof r === 'object') { setRes(r); setStance(r.my_stance || null); }
    };
    const follow = async () => {
        if (!user) { needLogin(); return; }
        if (demo) { toast('This is an example bill.'); return; }
        const on = !res?.following;
        const r = await run(() => api.followBill(bill.id, on), on ? 'Following. You\u2019ll hear when it moves.' : 'Unfollowed.');
        if (r !== false) setRes((x) => ({ ...x, following: on }));
    };
    const discuss = () => {
        stashDraft({ target: 'forum', board: 'policy', title: `${bill.title}${bill.bill_number ? ` (${bill.bill_number})` : ''}`, body: `${bill.summary}\n\nBill: ${api.billLink(bill.id)}\n\n`, from: null });
        setCurrentPage('forum');
    };
    const copyLetter = async () => {
        try { await navigator.clipboard.writeText(letterFor(bill, res?.my_stance || stance)); toast('Letter copied. Fill in the brackets and send it.'); } catch { toast('Could not copy here.', true); }
    };
    const sendReport = async () => {
        if (await run(() => api.report('bill_reason', reporting, note.trim()), 'Thanks. A moderator will look at it.')) { setReporting(null); setNote(''); }
    };
    const shareData = { ...bill, voters: res?.voters ?? bill.voters, my_stance: res?.my_stance || null };

    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
            <div><Button size="sm" kind="ghost" className="cv-back" onClick={onBack}><ArrowLeft size={14} /> All bills</Button></div>
            <Card data-tone="civic">
                <div className="cm-meta">
                    <Chip hue="civic">{[bill.bill_number, bill.jurisdiction].filter(Boolean).join(' \u00b7 ')}</Chip>
                    <span>{api.LEVELS[bill.level] || bill.level}</span>
                    <span>{api.topicLabel(bill.topic)}</span>
                    {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
                </div>
                <h2 className="ds-h2" style={{ margin: '8px 0 2px' }}>{bill.title}</h2>
                {bill.official_title && <p className="cv-muted" style={{ margin: 0 }}>Official title: {bill.official_title}</p>}
                <StageSteps stage={bill.stage} label={bill.stage_label} />
                {(bill.status_note || bill.next_step_at) && (
                    <p className="ds-small" style={{ margin: 0, color: 'var(--ink-2)' }}><b>Now:</b> {bill.status_note || bill.stage_label}{bill.next_step_at ? ` · next step ${day(bill.next_step_at)}` : ''}</p>
                )}
                <div className="cm-actions">
                    <Button size="sm" kind={res?.following ? 'secondary' : 'primary'} disabled={busy} onClick={follow}>
                        {res?.following ? <><BellOff size={14} /> Following</> : <><Bell size={14} /> Follow this bill</>}
                    </Button>
                    <Button size="sm" onClick={() => setSharing(true)}><Share2 size={14} /> Share</Button>
                    {bill.official_url && <a className="ds-btn ds-btn-ghost is-sm" href={bill.official_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Read the bill</a>}
                </div>
            </Card>

            <Card>
                <h3 className="ds-h3" style={{ marginTop: 0 }}>What it would do</h3>
                <p style={{ margin: 0, lineHeight: 1.6, color: 'var(--ink-2)', whiteSpace: 'pre-wrap' }}>{bill.summary}</p>
                {(bill.key_points || []).length > 0 && (
                    <ul style={{ margin: 'var(--s3) 0 0', paddingLeft: '1.2em', display: 'grid', gap: 6, lineHeight: 1.5 }}>
                        {bill.key_points.map((p, i) => <li key={i}>{textOf(p)}</li>)}
                    </ul>
                )}
            </Card>

            <div className="cv-sides">
                {[['case_for', 'The case for', STANCE_COLORS.support], ['case_against', 'The case against', STANCE_COLORS.oppose]].map(([key, title, color]) => (
                    <div key={key} className="cv-side" style={{ borderTop: `4px solid ${color}` }}>
                        <h3 style={{ color }}>{title}</h3>
                        <ul>
                            {(bill[key] || []).map((p, i) => (
                                <li key={i}>{textOf(p)}{p?.source && <a href={p.source} target="_blank" rel="noopener noreferrer">source</a>}</li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
            <p className="cv-muted" style={{ margin: '-8px 0 0' }}>Staff write both sides as fairly as they can, from the sources linked. Spot something wrong or one-sided? Tell us from your safety page or the forum.</p>

            <Card data-tone="civic">
                <h3 className="ds-h3" style={{ marginTop: 0 }}>Where do you stand?</h3>
                <div className="cv-stances" role="group" aria-label="Your stance">
                    {Object.entries(api.STANCES).map(([k, s]) => (
                        <button key={k} type="button" className="cv-stance" aria-pressed={stance === k} disabled={!canVote || busy}
                            onClick={() => { if (!user && !demo) { needLogin(); return; } setStance(k); }}>
                            <span aria-hidden="true">{STANCE_EMOJI[k]}</span>{s.label}
                        </button>
                    ))}
                </div>
                {canVote && stance && (
                    <div className="ds-stack" style={{ '--gap': '10px', marginTop: 'var(--s3)' }}>
                        <textarea className="ts-textarea" value={why} maxLength={280} onChange={(e) => setWhy(e.target.value)}
                            placeholder="Why? (optional, 280 characters). Shown without your name." style={{ minHeight: 70 }} />
                        <div className="cv-row">
                            <label className="cv-row ds-small"><input type="checkbox" checked={local} onChange={(e) => setLocal(e.target.checked)} /> <MapPin size={13} /> I live where this would apply</label>
                            <label className="cv-row ds-small" style={{ color: 'var(--ink-2)' }}>
                                <Globe2 size={13} />
                                <select className="ts-select" value={country} onChange={(e) => setCountry(e.target.value)} style={{ width: 'auto', minHeight: 32, padding: '4px 8px' }} aria-label="Country">
                                    <option value="">Country: prefer not to say</option>
                                    {countries.map((c) => <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>)}
                                </select>
                            </label>
                        </div>
                        <div className="cv-row">
                            <Button kind="primary" disabled={busy} onClick={() => save(stance)}>{voted ? 'Update my answer' : 'Save my answer'}</Button>
                            {voted && <Button kind="ghost" disabled={busy} onClick={() => { setStance(null); void save(null); }}>Take it back</Button>}
                        </div>
                    </div>
                )}
                {!canVote && !demo && user && res?.why_not && <p className="ds-muted ds-small" style={{ marginBottom: 0 }}>{res.why_not}</p>}
                {!user && !demo && <p className="ds-muted ds-small" style={{ marginBottom: 0 }}><JoinLink reason="Join to weigh in on bills.">Join to weigh in.</JoinLink> Answers are private: people see totals, never who said what.</p>}

                {see ? (
                    <div className="cv-world">
                        <div className="cv-row" style={{ justifyContent: 'space-between' }}>
                            <div className="cv-lens" role="group" aria-label="Whose answers">
                                <button type="button" aria-pressed={lens === 'all'} onClick={() => setLens('all')}>Everyone</button>
                                <button type="button" aria-pressed={lens === 'est'} onClick={() => setLens('est')} disabled={!res?.established}>Accounts 7+ days old</button>
                                <button type="button" aria-pressed={lens === 'local'} onClick={() => setLens('local')} disabled={!res?.local}>People who live there</button>
                            </div>
                            <span className="cv-muted">{compact(lens === 'all' ? res?.voters : total(lensCounts))} answers</span>
                        </div>
                        {lensCounts ? <Split counts={lensCounts} total={total(lensCounts)} label="Where people stand" />
                            : <p className="cv-muted" style={{ margin: 0 }}>Not enough answers here yet.</p>}
                        {!res?.local && <p className="cv-muted" style={{ margin: 0 }}>&ldquo;People who live there&rdquo; shows once {res?.local_voters ? 'a few more' : 'enough'} local residents answer.</p>}
                        {(res?.countries || []).length > 0 && (
                            <div className="cv-countries">
                                {res.countries.map((c) => (
                                    <div key={c.country} className="cv-country">
                                        <span>{flag(c.country)} {countryName(c.country)}</span>
                                        <div className="cv-stack">{['support', 'oppose', 'unsure'].map((k) => <span key={k} style={{ width: `${pct(c[k], c.voters)}%`, background: STANCE_COLORS[k] }} />)}</div>
                                        <em>{compact(c.voters)}</em>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    <p className="ds-muted ds-small" style={{ margin: 'var(--s3) 0 0' }}>{compact(bill.voters || 0)} people have weighed in. Answer to see where they stand.</p>
                )}
            </Card>

            {polls.length > 0 && (
                <div className="ds-stack" style={{ '--gap': 'var(--s3)' }}>
                    <h3 className="ds-h3" style={{ margin: 0 }}>Curated polls on this bill</h3>
                    {polls.map((p) => <PollCard key={p.id} poll={p} ctx={ctx} onChanged={load} />)}
                </div>
            )}

            <Card>
                <h3 className="ds-h3" style={{ marginTop: 0 }}>Why people stand where they do</h3>
                <div className="cv-row" style={{ marginBottom: 'var(--s3)' }}>
                    {[['all', 'All'], ['support', 'Support'], ['oppose', 'Oppose'], ['unsure', 'Not sure']].map(([k, l]) => (
                        <button key={k} type="button" className="cv-icon-btn" aria-pressed={reasonTab === k} onClick={() => setReasonTab(k)}>{l}</button>
                    ))}
                </div>
                <div className="ds-stack" style={{ '--gap': '8px' }}>
                    {reasons.length === 0 ? <span className="ds-muted ds-small">No reasons here yet. Add yours when you answer.</span> : reasons.map((r, i) => (
                        <div key={r.id || i} className="cv-reason">
                            <span className="cv-muted">
                                <i className="cv-swatch" style={{ background: STANCE_COLORS[r.stance] }} />{api.STANCES[r.stance]?.label}
                                {r.is_local ? ' · lives there' : ''}{r.country ? ` · ${flag(r.country)} ${countryName(r.country)}` : ''} · {timeAgo(r.created_at)}
                            </span>
                            <span>{r.reason}</span>
                            {r.id && user && !demo && reporting !== r.id && <button type="button" className="cv-link ds-small" style={{ color: 'var(--ink-3)', justifySelf: 'start' }} onClick={() => setReporting(r.id)}><Flag size={11} /> Report</button>}
                            {reporting === r.id && (
                                <div className="cv-row">
                                    <input className="ts-input" style={{ flex: '1 1 200px' }} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="What's wrong with it?" />
                                    <Button size="sm" disabled={busy || note.trim().length < 2} onClick={sendReport}>Send</Button>
                                    <Button size="sm" kind="ghost" onClick={() => setReporting(null)}>Cancel</Button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </Card>

            <Card data-tone="civic">
                <h3 className="ds-h3" style={{ marginTop: 0 }}>Make your voice count</h3>
                <p className="ds-small" style={{ margin: '0 0 var(--s3)', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                    Answering here shows where this community stands. To change the outcome, tell the people who vote on it. A short, personal note works best.
                </p>
                <div className="cm-actions" style={{ marginTop: 0 }}>
                    {bill.contact_url && <a className="ds-btn ds-btn-primary is-sm" href={bill.contact_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Find your representative</a>}
                    <Button size="sm" onClick={copyLetter}><Copy size={14} /> Copy a letter to fill in</Button>
                    <Button size="sm" kind="ghost" onClick={discuss}><MessagesSquare size={14} /> Talk it over in the forum</Button>
                    {bill.idea_id && <Button size="sm" kind="ghost" onClick={() => openIdea(bill.idea_id)}><Lightbulb size={14} /> The idea behind it</Button>}
                </div>
            </Card>

            {(bill.updates || []).length > 0 && (
                <Card>
                    <h3 className="ds-h3" style={{ marginTop: 0 }}>Timeline</h3>
                    <ol className="cv-timeline">
                        {[...bill.updates].reverse().map((u, i) => (
                            <li key={i}><span>{day(u.created_at)}</span><div><b>{api.stageLabel(u.stage)}</b>{u.note ? ` \u2014 ${u.note}` : ''}</div></li>
                        ))}
                    </ol>
                </Card>
            )}
            {(bill.sources || []).length > 0 && (
                <Card quiet>
                    <h3 className="ds-h3" style={{ marginTop: 0 }}>Sources</h3>
                    <ul style={{ margin: 0, paddingLeft: '1.2em', display: 'grid', gap: 6 }}>
                        {bill.sources.map((s, i) => <li key={i}>{s?.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a> : textOf(s)}</li>)}
                    </ul>
                </Card>
            )}
            {sharing && <ShareSheet kind="bill" id={bill.id} data={shareData} title="Share this bill" onClose={() => setSharing(false)} />}
        </div>
    );
};

const BillsScreen = () => {
    const { user, canModerate, setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    const openIdea = useOpenIdea();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [tab, setTab] = useState('active');
    const [level, setLevel] = useState('');
    const [topic, setTopic] = useState('');
    const [rows, setRows] = useState(null);
    const [openId, setOpenId] = useState(null);

    const load = useCallback(async () => {
        setRows(await api.listBills({ tab, level: level || null, topic: topic || null }).catch((e) => { toast(e.message, true); return []; }));
    }, [tab, level, topic, toast]);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => {
        let id = takeLinkParam('bill');
        try { id = id || sessionStorage.getItem('woi_open_bill'); sessionStorage.removeItem('woi_open_bill'); } catch { /* private mode */ }
        if (id) setOpenId(id);
    }, []);

    const show = (id) => { setOpenId(id); window.scrollTo(0, 0); };
    const ctx = { user, canModerate, run, busy, toast, setCurrentPage, openIdea };
    const tabs = [
        { id: 'active', label: 'Moving now' }, { id: 'decided', label: 'Decided' },
        ...(user ? [{ id: 'following', label: 'Following' }] : []), ...(canModerate ? [{ id: 'drafts', label: 'Drafts' }] : []),
    ];

    return (
        <Page>
            <PageHeader icon={Scale} eyebrow="Commons" title="Laws and bills"
                subtitle="Real bills in plain words, with both sides. Say where you stand, see where others do, and follow each one to the end."
                actions={isOn('who_stands') ? <Button onClick={() => setCurrentPage('who-stands')}><UserCheck size={15} aria-hidden="true" /> Who stands for this</Button> : null} />
            {openId ? (
                <BillView id={openId} ctx={ctx} onBack={() => { setOpenId(null); void load(); }} />
            ) : (
                <div className="ds-split cm-side-last">
                    <div className="ds-split-main">
                        <div className="cv-row" style={{ justifyContent: 'space-between', marginBottom: 'var(--s4)' }}>
                            <Tabs tabs={tabs} value={tab} onChange={setTab} />
                            <div className="cv-row">
                                <select className="ts-select" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Level" style={{ width: 'auto' }}>
                                    <option value="">All levels</option>
                                    {Object.entries(api.LEVELS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                                </select>
                                <select className="ts-select" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic" style={{ width: 'auto' }}>
                                    <option value="">All topics</option>
                                    {api.TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                                </select>
                            </div>
                        </div>
                        {!rows ? <div className="ds-muted">Loading…</div> : rows.length === 0 ? (
                            <Empty icon="⚖️" title={tab === 'following' ? 'You aren\u2019t following any bills yet' : tab === 'drafts' ? 'No drafts' : 'No bills here yet'}>
                                {tab === 'drafts' ? 'Staff add and publish bills from Admin.' : 'Staff pick bills people are talking about and explain them in plain words. More are on the way.'}
                            </Empty>
                        ) : (
                            <div className="ds-stack" style={{ '--gap': 'var(--s3)' }}>
                                {rows.map((b) => <BillRow key={b.id} bill={b} onOpen={(x) => show(x.id)} />)}
                            </div>
                        )}
                    </div>
                    <aside className="ds-split-side">
                        <Card quiet data-tone="civic">
                            <h2 className="ds-h3" style={{ marginTop: 0 }}>How this works</h2>
                            <div className="ds-stack ds-small" style={{ '--gap': '10px', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                                <span><b>Picked and explained by staff.</b> Bills people are talking about, in plain words, with the case for and against and links to the sources.</span>
                                <span><b>No side taken.</b> World of Ideas doesn&rsquo;t tell you how to feel about a bill. It lays out both sides; you decide.</span>
                                <span><b>Answer, then see.</b> Where people stand shows after you answer, so the first answers don&rsquo;t steer the rest.</span>
                                <span><b>Not an official vote.</b> This shows how people here feel. To change the outcome, contact the people who vote on it.</span>
                                <span><b>Private.</b> People see totals and reasons without names, never who said what.</span>
                            </div>
                            <Button size="sm" kind="ghost" style={{ marginTop: 'var(--s3)' }} onClick={() => setCurrentPage('polls')}><Users size={14} /> See polls</Button>
                        </Card>
                    </aside>
                </div>
            )}
            {toastNode}
        </Page>
    );
};

export default BillsScreen;
