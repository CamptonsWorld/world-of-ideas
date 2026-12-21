// Polls: quick questions for the community or the whole world. Results show
// after you vote (or live, if the asker chose that), split by country and by
// accounts at least a week old, so a burst of new accounts can't quietly swing
// the picture. Every poll has a share card at /p/<id>.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PieChart, Plus, Globe2, Users, Clock, Star, Share2, Flag, X, Check, Scale, Trash2, Lock } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Card, Button, Chip, Empty, Tabs, timeAgo, compact } from '../redesign/ui';
import { useToast, useAction, Sheet, Field } from '../redesign/club/shared';
import ShareSheet from '../share/ShareSheet';
import { takeLinkParam } from '../commons/drafts';
import * as api from './civicApi';
import QualityMeter from '../quality/QualityMeter';
import { scorePoll, POLL_FLOOR, POLL_CHECK_INFO, tipsFor } from '../quality/civicQuality';
import { COUNTRIES, countryName, flag, guessCountry } from './countries';
import '../redesign/club/team.css';
import '../commons/commons.css';
import './civic.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import { askToJoin } from '../auth/joinPrompt';
import JoinLink from '../auth/JoinLink';

const needLogin = () => askToJoin('Join to vote in polls. It’s free.');
const PALETTE = ['#e11d48', '#2563eb', '#0f7f61', '#b45309', '#7e22ce', '#0e7490', '#c2410c', '#4d7c0f', '#be185d', '#475569'];
const SCALE_COLORS = ['#b91c1c', '#f87171', '#94a3b8', '#60a5fa', '#1d4ed8'];
const YES_NO_COLORS = ['#0f7f61', '#c44a35', '#94a3b8'];
const colorsFor = (kind) => (kind === 'scale' ? SCALE_COLORS : kind === 'yes_no' ? YES_NO_COLORS : PALETTE);

export const timeLeft = (ts) => {
    if (!ts) return 'open';
    const ms = new Date(ts).getTime() - Date.now();
    if (ms <= 0) return 'closing now';
    const h = Math.round(ms / 3600e3);
    if (h < 1) return 'closes within the hour';
    if (h < 48) return `closes in ${h} ${h === 1 ? 'hour' : 'hours'}`;
    return `closes in ${Math.round(h / 24)} days`;
};

// What the share card shows, matching the public preview (get_poll_card).
const cardData = (poll, res) => {
    const voters = Number(res?.voters ?? poll.voters ?? 0);
    const show = poll.status !== 'open' || poll.results_mode === 'live';
    const opts = (res?.options || poll.options || []).map((o) => ({
        label: o.label, pct: show && o.votes !== undefined ? Math.round((Number(o.votes || 0) * 100) / Math.max(voters, 1)) : null,
    }));
    return {
        id: poll.id, question: poll.question, kind: poll.kind, scope: poll.scope, topic: poll.topic, status: poll.status, voters,
        show_results: show, options: opts, voted: (res?.my_votes || []).length > 0,
        countries: (res?.countries?.length || 0) + (res?.countries_hidden || 0),
    };
};

const pct = (n, total) => (total > 0 ? Math.round((Number(n || 0) * 100) / total) : 0);

// One stacked bar: [{ id, label, votes }] in the poll's colors.
const Stacked = ({ rows, total, colors, label }) => (
    <div className="cv-stack" role="img" aria-label={label}>
        {rows.map((r, i) => <span key={r.id || i} style={{ width: `${pct(r.votes, total)}%`, background: colors[i % colors.length] }} />)}
    </div>
);

const ScaleSummary = ({ rows, total, colors }) => {
    const dis = (rows[0]?.votes || 0) + (rows[1]?.votes || 0);
    const mid = rows[2]?.votes || 0;
    const agr = (rows[3]?.votes || 0) + (rows[4]?.votes || 0);
    return (
        <div style={{ marginTop: 'var(--s3)' }}>
            <Stacked rows={rows} total={total} colors={colors} label={`${pct(agr, total)}% agree, ${pct(dis, total)}% disagree, ${pct(mid, total)}% not sure`} />
            <div className="cv-stack-legend">
                <span><b>{pct(dis, total)}%</b>disagree</span>
                <span><b>{pct(mid, total)}%</b>not sure</span>
                <span><b>{pct(agr, total)}%</b>agree</span>
            </div>
        </div>
    );
};

const CountryRows = ({ res, options, colors }) => {
    const list = res?.countries || [];
    if (!list.length && !res?.countries_hidden) return null;
    return (
        <div>
            <h4 className="ds-small" style={{ margin: '0 0 4px', fontWeight: 700 }}><Globe2 size={13} style={{ verticalAlign: -2 }} /> By country</h4>
            <div className="ds-row ds-wrap ds-small" style={{ '--gap': '10px', color: 'var(--ink-2)' }}>
                {options.map((o, i) => <span key={o.id}><i className="cv-swatch" style={{ background: colors[i % colors.length] }} />{o.label}</span>)}
            </div>
            <div className="cv-countries">
                {list.map((c) => {
                    const rows = options.map((o) => ({ id: o.id, votes: Number(c.options?.[o.id] || 0) }));
                    const total = rows.reduce((a, r) => a + r.votes, 0);
                    return (
                        <div key={c.country} className="cv-country">
                            <span>{flag(c.country)} {countryName(c.country)}</span>
                            <Stacked rows={rows} total={total} colors={colors} label={`${countryName(c.country)}: ${rows.map((r, i) => `${options[i].label} ${pct(r.votes, total)}%`).join(', ')}`} />
                            <em>{compact(c.voters)} voters</em>
                        </div>
                    );
                })}
            </div>
            {res?.countries_hidden > 0 && (
                <p className="cv-muted" style={{ margin: '8px 0 0' }}>
                    <Lock size={11} style={{ verticalAlign: -1 }} /> {res.countries_hidden} more {res.countries_hidden === 1 ? 'country has' : 'countries have'} too few voters to show yet. Small groups stay hidden so no one can be picked out.
                </p>
            )}
        </div>
    );
};

const CountryPicker = ({ value, onChange }) => {
    const list = useMemo(() => COUNTRIES(), []);
    return (
        <label className="cv-row ds-small" style={{ color: 'var(--ink-2)' }}>
            <Globe2 size={14} /> Voting from
            <select className="ts-select" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 'auto', minHeight: 32, padding: '4px 8px' }}>
                <option value="">Prefer not to say</option>
                {list.map((c) => <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>)}
            </select>
        </label>
    );
};

export const PollCard = ({ poll, ctx, onChanged, highlight = false, onOpenBill }) => {
    const { user, canModerate, run, busy, toast } = ctx;
    const demo = api.isDemo(poll);
    const [res, setRes] = useState(null);
    const [picked, setPicked] = useState([]);
    const [lens, setLens] = useState('all');
    const [country, setCountry] = useState(() => api.savedCountry() || guessCountry());
    const [sharing, setSharing] = useState(false);
    const [reporting, setReporting] = useState(false);
    const [note, setNote] = useState('');
    const [removing, setRemoving] = useState(false);

    const load = useCallback(async () => {
        const r = await api.pollResults(poll).catch(() => null);
        setRes(r);
        setPicked(r?.my_votes || []);
    }, [poll]);
    useEffect(() => { void load(); }, [load]);

    const open = poll.status === 'open' && (!poll.closes_at || new Date(poll.closes_at) > new Date());
    const kind = poll.kind;
    const multi = kind === 'multi';
    const max = multi ? poll.max_choices || 2 : 1;
    const colors = colorsFor(kind);
    const options = res?.options || poll.options || [];
    const see = !!res?.can_see;
    const mine = res?.my_votes || [];
    const lensRows = lens === 'est' && res?.established ? res.established : options;
    const voters = lens === 'est' ? Number(res?.voters_established ?? 0) : Number(res?.voters ?? poll.voters ?? 0);
    const canVote = open && (demo || !!res?.can_vote);
    const isOwner = user && poll.created_by === user.id;

    const toggle = (id) => {
        if (!open) return;
        if (!user && !demo) { needLogin(); return; }
        setPicked((p) => {
            if (!multi) return p[0] === id ? [] : [id];
            if (p.includes(id)) return p.filter((x) => x !== id);
            return p.length >= max ? p : [...p, id];
        });
    };
    const changed = picked.length !== mine.length || picked.some((x) => !mine.includes(x));
    const cast = async (list) => {
        api.saveCountry(country);
        if (demo) {
            setRes(api.demoVote(poll, list));
            setPicked(list);
            if (list.length) toast('Example poll: your vote isn\u2019t saved, but this is how results look.');
            return;
        }
        const r = await run(() => api.votePoll(poll.id, list, country), list.length ? 'Vote counted. Here\u2019s how everyone answered.' : 'Your vote was taken back.');
        if (r && typeof r === 'object') { setRes(r); setPicked(r.my_votes || []); }
    };
    const staff = (fn, ok) => run(fn, ok).then((r) => { if (r) onChanged?.(); return r; });
    const sendReport = async () => {
        if (await run(() => api.report('poll', poll.id, note.trim()), 'Thanks. A moderator will look at it.')) { setReporting(false); setNote(''); }
    };

    const top = see ? Math.max(0, ...lensRows.map((o) => Number(o.votes || 0))) : 0;
    const gap = Number(res?.gap || 0);

    return (
        <Card data-tone="polls" className="cv-poll" style={highlight ? { boxShadow: '0 0 0 3px var(--hue-soft)', borderColor: 'var(--hue-line)' } : undefined}>
            <div className="cm-meta">
                {poll.scope === 'world' ? <Chip hue="polls"><Globe2 size={11} style={{ verticalAlign: -1 }} /> World</Chip> : <Chip hue="polls">Community</Chip>}
                <span>{api.POLL_KINDS[kind]?.label}</span>
                {poll.curated && <Chip tone="brand">Curated</Chip>}
                {poll.is_featured && <span><Star size={12} style={{ verticalAlign: -2 }} /> Featured</span>}
                {poll.top_pick && !poll.is_featured && <span title="Picked by the ranking: a clear question with many votes from members who have been here a week or more."><Star size={12} style={{ verticalAlign: -2 }} /> Top pick</span>}
                {open ? <span><Clock size={12} style={{ verticalAlign: -2 }} /> {timeLeft(poll.closes_at)}</span>
                    : poll.status === 'removed' ? <Chip tone="stop">Taken down</Chip> : <span>Closed {timeAgo(poll.closes_at)}</span>}
                <span><Users size={12} style={{ verticalAlign: -2 }} /> {compact(res?.voters ?? poll.voters ?? 0)} {(res?.voters ?? poll.voters) === 1 ? 'voter' : 'voters'}</span>
                {poll.held_at && <Chip tone="gold">Waiting for a quick check</Chip>}
                {SHOW_EXAMPLE_LABELS && demo && <span className="cm-example">Example</span>}
            </div>
            <h3 className="cm-title" style={{ fontSize: 'var(--t-lg)' }}>{poll.question}</h3>
            {poll.details && <p className="ds-small" style={{ margin: '0 0 4px', color: 'var(--ink-2)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{poll.details}</p>}
            {poll.bill_id && onOpenBill && (
                <button type="button" className="cv-link ds-small" onClick={() => onOpenBill(poll.bill_id)}><Scale size={13} style={{ verticalAlign: -2 }} /> About a bill: see what it does and both sides</button>
            )}
            {poll.removed_reason && <div className="cm-response"><b>Why it was taken down:</b> {poll.removed_reason}</div>}
            {poll.limited && open && !poll.held_at && poll.status !== 'removed' && <LimitedNote poll={poll} voters={Number(res?.voters ?? poll.voters ?? 0)} />}

            {/* Voting and results */}
            {kind === 'scale' && !see ? (
                <div className="cv-scale-pick" role="group" aria-label="Your answer">
                    {options.map((o, i) => (
                        <button key={o.id} type="button" aria-pressed={picked.includes(o.id)} disabled={!canVote} onClick={() => toggle(o.id)}
                            style={picked.includes(o.id) ? { '--hue': SCALE_COLORS[i] } : undefined}>{o.label}</button>
                    ))}
                </div>
            ) : (
                <div className="cm-poll-options" role="group" aria-label="Choices">
                    {lensRows.map((o, i) => {
                        const v = Number(o.votes || 0);
                        const share = see ? pct(v, voters) : 0;
                        const on = picked.includes(o.id);
                        const lead = see && v === top && top > 0;
                        return (
                            <button key={o.id} type="button" className="cm-poll-option" aria-pressed={on} disabled={!canVote} onClick={() => toggle(o.id)}>
                                {see && <span className="cm-fill" style={{ width: `${share}%`, background: `color-mix(in srgb, ${colors[i % colors.length]} 18%, var(--surface))` }} />}
                                {canVote && <span className={`cm-check${multi ? ' is-box' : ''}`}>{on && <Check size={12} />}</span>}
                                <span style={{ fontWeight: lead ? 700 : 500 }}>
                                    {see && <i className="cv-swatch" style={{ background: colors[i % colors.length] }} />}
                                    {o.label}{mine.includes(o.id) && <span className="ds-muted ds-small"> · your vote</span>}
                                </span>
                                {see && <span className="cm-pct">{share}%</span>}
                            </button>
                        );
                    })}
                </div>
            )}
            {kind === 'scale' && see && <ScaleSummary rows={lensRows} total={voters} colors={colors} />}

            {open && !see && (
                <p className="ds-muted ds-small" style={{ margin: '8px 0 0' }}>
                    {multi ? `Pick up to ${max}. ` : ''}{poll.results_mode === 'live' ? 'Results show as votes come in.' : 'Vote to see how everyone answered.'}
                </p>
            )}

            {canVote && (
                <div className="cm-actions" style={{ alignItems: 'center' }}>
                    <Button kind="primary" disabled={busy || !picked.length || !changed} onClick={() => cast(picked)}>{mine.length ? 'Change my vote' : 'Vote'}</Button>
                    {mine.length > 0 && <Button kind="ghost" disabled={busy} onClick={() => cast([])}>Take my vote back</Button>}
                    {(poll.scope === 'world' || !mine.length) && <CountryPicker value={country} onChange={(c) => { setCountry(c); api.saveCountry(c); }} />}
                </div>
            )}
            {open && !demo && user && res && !res.can_vote && res.why_not && <p className="ds-muted ds-small" style={{ marginBottom: 0 }}>{res.why_not}</p>}
            {open && !user && !demo && <p className="ds-small" style={{ marginBottom: 0 }}><JoinLink reason="Join to vote in polls. It’s free.">Join to vote. It&rsquo;s free.</JoinLink></p>}

            {see && (
                <div className="cv-world">
                    <div className="cv-row" style={{ justifyContent: 'space-between' }}>
                        <div className="cv-lens" role="group" aria-label="Whose votes">
                            <button type="button" aria-pressed={lens === 'all'} onClick={() => setLens('all')}>Everyone</button>
                            <button type="button" aria-pressed={lens === 'est'} onClick={() => setLens('est')} disabled={!res?.established}>Accounts 7+ days old</button>
                        </div>
                        <span className="cv-muted">{lens === 'est' ? `${compact(res?.voters_established || 0)} long-time voters` : `${compact(res?.voters || 0)} voters`}</span>
                    </div>
                    {Number(res?.voters_established || 0) >= 10 && (
                        <p className="ds-small" style={{ margin: 0, color: 'var(--ink-2)' }}>
                            {gap >= 10
                                ? <><b>Heads up:</b> newer accounts answer differently here, by up to {gap} points. Switch to &ldquo;Accounts 7+ days old&rdquo; to compare.</>
                                : <>Long-time members and everyone else answer {gap <= 1 ? 'about the same' : `within ${gap} points of each other`}.</>}
                        </p>
                    )}
                    <CountryRows res={res} options={options} colors={colors} />
                </div>
            )}

            <div className="cm-actions" style={{ borderTop: '1px dashed var(--line)', paddingTop: 'var(--s3)', alignItems: 'center' }}>
                {poll.status !== 'removed' && !poll.held_at && <Button size="sm" onClick={() => setSharing(true)}><Share2 size={14} /> Share</Button>}
                {poll.author_name && <span className="cv-muted">Asked by {poll.author_name}</span>}
                <span style={{ flex: 1 }} />
                {!demo && user && !isOwner && !reporting && <button type="button" className="cv-link ds-small" style={{ color: 'var(--ink-3)' }} onClick={() => setReporting(true)}><Flag size={12} style={{ verticalAlign: -2 }} /> Report</button>}
                {!demo && isOwner && open && <button type="button" className="cv-link ds-small" style={{ color: 'var(--ink-3)' }} disabled={busy} onClick={() => staff(() => api.closePoll(poll.id), 'Closed. The results are final.')}>Close early</button>}
                {!demo && isOwner && Number(res?.voters ?? poll.voters) === 0 && <button type="button" className="cv-link ds-small" style={{ color: 'var(--ink-3)' }} disabled={busy}
                    onClick={() => window.confirm('Delete this poll?') && staff(() => api.deletePoll(poll.id), 'Deleted.')}><Trash2 size={12} style={{ verticalAlign: -2 }} /> Delete</button>}
            </div>
            {reporting && (
                <div className="cv-row" style={{ marginTop: 'var(--s2)' }}>
                    <input className="ts-input" style={{ flex: '1 1 220px' }} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="What's wrong with this poll?" />
                    <Button size="sm" disabled={busy || note.trim().length < 2} onClick={sendReport}>Send report</Button>
                    <Button size="sm" kind="ghost" onClick={() => setReporting(false)}>Cancel</Button>
                </div>
            )}
            {canModerate && !demo && (
                <div className="cm-actions" style={{ borderTop: '1px dashed var(--line)', paddingTop: 'var(--s3)' }}>
                    <span className="cv-muted" style={{ alignSelf: 'center' }}>Moderator:</span>
                    {poll.held_at && <Button size="sm" kind="primary" disabled={busy} onClick={() => staff(() => api.civicModerate('poll', poll.id, 'release'), 'Released.')}>Release</Button>}
                    {poll.status !== 'removed' && <Button size="sm" disabled={busy} onClick={() => staff(() => api.moderatePoll(poll.id, poll.is_featured ? 'unfeature' : 'feature'), poll.is_featured ? 'No longer featured.' : 'Featured.')}>
                        <Star size={13} /> {poll.is_featured ? 'Unfeature' : 'Feature'}</Button>}
                    {poll.status === 'removed' && <Button size="sm" disabled={busy} onClick={() => staff(() => api.moderatePoll(poll.id, 'reopen'), 'Reopened.')}>Reopen</Button>}
                    {poll.status !== 'removed' && !removing && <Button size="sm" onClick={() => setRemoving(true)}>Take down</Button>}
                    {removing && (
                        <div className="cv-row" style={{ width: '100%' }}>
                            <input className="ts-input" style={{ flex: '1 1 240px' }} value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} placeholder="Why (the asker sees this)" />
                            <Button size="sm" kind="primary" disabled={busy || note.trim().length < 3} onClick={() => staff(() => api.moderatePoll(poll.id, 'remove', note.trim()), 'Taken down.').then((r) => { if (r) { setRemoving(false); setNote(''); } })}>Take down</Button>
                            <Button size="sm" kind="ghost" onClick={() => setRemoving(false)}>Cancel</Button>
                        </div>
                    )}
                </div>
            )}
            {sharing && (
                <ShareSheet kind="poll" id={poll.id} data={cardData(poll, res)} title="Share this poll" isOwner={!!isOwner}
                    onClose={() => setSharing(false)} onShared={() => api.pollShared(poll.id)} />
            )}
        </Card>
    );
};

// Only the asker (and staff) get `limited`: the poll is in New and on its link,
// but not in Trending, World or Featured. Say why, and what would help.
const LimitedNote = ({ poll, voters }) => {
    const tips = tipsFor(poll.quality_checks || [], POLL_CHECK_INFO).slice(0, 3);
    if (poll.limited_reason === 'staff') {
        return <div className="cm-response"><b>Only in New for now.</b> A moderator kept this poll out of Trending. It still shows in New and on its link.</div>;
    }
    return (
        <div className="cm-response">
            <b>Only in New for now.</b> This poll scored {poll.quality ?? 0} out of 100 on the question check, under the bar for Trending.
            It still shows in New and on its link.
            {tips.length > 0 && <> To reach more people: {tips.map((t) => t.tip.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())).join('; ')}.</>}
            {voters === 0 && ' You can delete it and ask again while no one has voted.'}
        </div>
    );
};

const DAYS = [1, 3, 7, 14, 30];
const AskSheet = ({ busy, onClose, onSubmit }) => {
    const [question, setQuestion] = useState('');
    const [details, setDetails] = useState('');
    const [kind, setKind] = useState('choice');
    const [options, setOptions] = useState(['', '']);
    const [max, setMax] = useState(2);
    const [scope, setScope] = useState('community');
    const [topic, setTopic] = useState('general');
    const [days, setDays] = useState(7);
    const [results, setResults] = useState('after_vote');
    const own = kind === 'choice' || kind === 'multi';
    const clean = options.map((o) => o.trim()).filter(Boolean);
    const ok = question.trim().length >= 8 && question.trim().split(/\s+/).length >= 3 && (!own || new Set(clean.map((o) => o.toLowerCase())).size >= 2);
    const setOpt = (i, v) => setOptions((o) => o.map((x, j) => (j === i ? v : x)));
    const strength = useMemo(() => scorePoll({ question, details, kind, options: own ? clean : [], topic }),
        [question, details, kind, options, topic]);
    return (
        <Sheet title="Ask a question" onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || !ok} onClick={() => onSubmit({
                    question: question.trim(), details: details.trim(), kind, options: own ? clean : [], maxChoices: Math.min(max, clean.length || 2),
                    scope, topic, days, results,
                })}>Post the poll</Button>
            </div>}>
            <Field label="Your question"><input className="ts-input" value={question} maxLength={200} onChange={(e) => setQuestion(e.target.value)} placeholder="Should every city publish its budget as a simple website?" /></Field>
            <Field label="Kind of answer">
                <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                    {Object.entries(api.POLL_KINDS).map(([id, k]) => (
                        <button key={id} type="button" className="cv-icon-btn" aria-pressed={kind === id} onClick={() => setKind(id)} title={k.hint}>{k.label}</button>
                    ))}
                </div>
            </Field>
            {own ? (
                <Field label="Choices" hint="Between 2 and 10.">
                    <div className="ds-stack" style={{ '--gap': '6px' }}>
                        {options.map((o, i) => (
                            <div key={i} className="ds-row" style={{ '--gap': '6px' }}>
                                <input className="ts-input" value={o} maxLength={100} onChange={(e) => setOpt(i, e.target.value)} placeholder={`Choice ${i + 1}`} aria-label={`Choice ${i + 1}`} />
                                {options.length > 2 && <button type="button" className="ds-iconbtn" aria-label={`Remove choice ${i + 1}`} onClick={() => setOptions((x) => x.filter((_, j) => j !== i))}><X size={14} /></button>}
                            </div>
                        ))}
                        {options.length < 10 && <Button size="sm" kind="ghost" onClick={() => setOptions((x) => [...x, ''])}><Plus size={14} /> Add a choice</Button>}
                    </div>
                </Field>
            ) : (
                <p className="ds-small ds-muted" style={{ margin: '0 0 var(--s3)' }}>
                    Answers: {kind === 'yes_no' ? 'Yes, No, Not sure.' : 'Strongly disagree, Disagree, Not sure, Agree, Strongly agree.'}
                </p>
            )}
            {kind === 'multi' && <Field label="People can pick up to">
                <input className="ts-input" type="number" min={2} max={10} value={max} onChange={(e) => setMax(Math.max(2, Math.min(10, Number(e.target.value) || 2)))} style={{ maxWidth: 120 }} />
            </Field>}
            <Field label="More context (optional)"><textarea className="ts-textarea" value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} /></Field>
            <div className="ds-row ds-wrap" style={{ '--gap': 'var(--s3)', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 160px' }}><Field label="Who it's for">
                    <select className="ts-select" value={scope} onChange={(e) => setScope(e.target.value)}>
                        <option value="community">The community</option>
                        <option value="world">The whole world (shows results by country)</option>
                    </select>
                </Field></div>
                <div style={{ flex: '1 1 160px' }}><Field label="Topic">
                    <select className="ts-select" value={topic} onChange={(e) => setTopic(e.target.value)}>
                        {api.TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                </Field></div>
            </div>
            <div className="ds-row ds-wrap" style={{ '--gap': 'var(--s3)', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 140px' }}><Field label="Open for">
                    <select className="ts-select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                        {DAYS.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}
                    </select>
                </Field></div>
                <div style={{ flex: '1 1 220px' }}><Field label="Results">
                    <select className="ts-select" value={results} onChange={(e) => setResults(e.target.value)}>
                        <option value="after_vote">Show after someone votes</option>
                        <option value="live">Show to everyone as votes come in</option>
                    </select>
                </Field></div>
            </div>
            {question.trim().length > 0 && (
                <QualityMeter title="Question check" score={strength.score} floor={POLL_FLOOR} checks={strength.checks} info={POLL_CHECK_INFO}
                    above="Clear enough for Trending, where most people find polls."
                    below="It will still post, but it shows only in New until people find it. Clear, fair questions with context reach more people." />
            )}
            <p className="ds-small ds-muted" style={{ margin: 'var(--s2) 0 0' }}>
                Ask in good faith: no trick questions, nothing that targets a private person. Accounts can ask once they&rsquo;re a day old (one a day in the first week).
            </p>
        </Sheet>
    );
};

const PollsScreen = () => {
    const { user, canModerate, setCurrentPage } = useAppContext();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [tab, setTab] = useState('trending');
    const [topic, setTopic] = useState('');
    const [rows, setRows] = useState(null);
    const [asking, setAsking] = useState(false);
    const [linked, setLinked] = useState(null);

    const load = useCallback(async () => {
        setRows(await api.listPolls({ tab, topic: topic || null }).catch((e) => { toast(e.message, true); return []; }));
    }, [tab, topic, toast]);
    useEffect(() => { void load(); }, [load]);

    // A shared link (/p/<id>, or ?poll= from a notification) puts that poll on top.
    useEffect(() => {
        const id = takeLinkParam('poll');
        if (id) api.getPoll(id).then((p) => { if (p) setLinked(p); }).catch(() => {});
    }, []);

    const openBill = (billId) => {
        try { sessionStorage.setItem('woi_open_bill', String(billId)); } catch { /* private mode */ }
        setCurrentPage('bills');
    };
    const ask = () => { if (!user) { needLogin(); return; } setAsking(true); };
    const submit = async (p) => {
        const id = await run(() => api.createPoll(p), 'Your poll is up. Share it to get answers!');
        if (id) {
            setAsking(false);
            const created = await api.getPoll(id).catch(() => null);
            if (created) setLinked(created);
            if (tab !== 'new') setTab('new'); else void load();
        }
    };
    const ctx = { user, canModerate, run, busy, toast };
    const tabs = [
        { id: 'trending', label: 'Trending' }, { id: 'new', label: 'New' }, { id: 'world', label: 'World' },
        { id: 'featured', label: 'Featured' }, { id: 'closing', label: 'Closing soon' }, { id: 'results', label: 'Results' },
        ...(user ? [{ id: 'mine', label: 'Mine' }] : []), ...(canModerate ? [{ id: 'held', label: 'Held' }] : []),
    ];
    const list = (rows || []).filter((p) => !linked || p.id !== linked.id);

    return (
        <Page>
            <PageHeader icon={PieChart} eyebrow="Commons" title="Polls"
                subtitle="Quick questions for the community and the world. Vote to see how everyone answered, by country and by long-time members."
                actions={<Button kind="primary" onClick={ask}><Plus size={16} /> Ask a question</Button>} />
            <div className="ds-split cm-side-last">
                <div className="ds-split-main">
                    {linked && (
                        <div style={{ marginBottom: 'var(--s4)' }}>
                            <PollCard poll={linked} ctx={ctx} highlight onChanged={load} onOpenBill={openBill} />
                        </div>
                    )}
                    <div className="cv-row" style={{ justifyContent: 'space-between', marginBottom: 'var(--s4)' }}>
                        <Tabs tabs={tabs} value={tab} onChange={setTab} />
                        <select className="ts-select" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Filter by topic" style={{ width: 'auto' }}>
                            <option value="">All topics</option>
                            {api.TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                    </div>
                    {!rows ? <div className="ds-muted">Loading…</div> : list.length === 0 ? (
                        <Empty icon="📊" title={tab === 'results' ? 'No results yet' : tab === 'mine' ? 'No polls from you yet' : tab === 'held' ? 'Nothing waiting' : 'No polls here yet'}
                            action={tab !== 'held' ? <Button kind="primary" onClick={ask}>Ask a question</Button> : null}>
                            {tab === 'held' ? 'Polls held by the automatic checks or by reports show here.' : 'Ask something your neighbors or the whole world can answer in a tap.'}
                        </Empty>
                    ) : (
                        <div className="ds-stack" style={{ '--gap': 'var(--s4)' }}>
                            {list.map((p) => <PollCard key={p.id} poll={p} ctx={ctx} onChanged={load} onOpenBill={openBill} />)}
                        </div>
                    )}
                </div>
                <aside className="ds-split-side">
                    <Card quiet data-tone="polls">
                        <h2 className="ds-h3" style={{ marginTop: 0 }}>Fair by design</h2>
                        <div className="ds-stack ds-small" style={{ '--gap': '10px', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                            <span><b>Secret ballot.</b> People see totals, never who voted for what.</span>
                            <span><b>Two views.</b> Everyone, and accounts at least a week old. If they differ a lot, the poll says so, so a wave of new accounts can&rsquo;t quietly swing it.</span>
                            <span><b>By country.</b> Say where you vote from if you like. A country shows once 10 people from it have voted, so no one can be singled out.</span>
                            <span><b>Polls aren&rsquo;t surveys.</b> Results show who chose to answer here, not everyone in a country.</span>
                            <span><b>Laws and bills</b> have curated polls written by staff, with both sides laid out.</span>
                        </div>
                        <Button size="sm" kind="ghost" style={{ marginTop: 'var(--s3)' }} onClick={() => setCurrentPage('bills')}><Scale size={14} /> Laws and bills</Button>
                    </Card>
                </aside>
            </div>
            {asking && <AskSheet busy={busy} onClose={() => setAsking(false)} onSubmit={submit} />}
            {toastNode}
        </Page>
    );
};

export default PollsScreen;
