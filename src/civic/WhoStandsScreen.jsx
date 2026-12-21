// Who stands for this: pick bills and ideas you support or oppose, then see
// what the officials in office now did and said about each one. Policies, never
// candidates or parties: no scores, no ranking, no party, and a source for
// every claim. Picks and districts stay on this device; the server never gets
// them. Staff-only pilot (docs/WHO_STANDS.md).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { UserCheck, Equal, EqualNot, Scale, UserX, HelpCircle, Minus, FileText, ExternalLink, ArrowLeft, ArrowRight, ThumbsUp, ThumbsDown, Lock, Flag, ShieldCheck, PauseCircle, Mail } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { Page, PageHeader, Card, Button, Chip, Empty, Tabs, Sheet } from '../redesign/ui';
import { STATUS, statusOf, recordsFor, officialsFor, districtsIn, initials } from './whoStands';
import '../commons/commons.css';
import './who-stands.css';

const KEY = 'woi_who_stands_v1';
const readSaved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const SAY = { for: 'You support this', against: 'You oppose this' };
const ICON = { match: Equal, miss: EqualNot, mixed: Scale, absent: UserX, none: HelpCircle, na: Minus, record: FileText };
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '');
const place = (o) => `${o.office}, ${o.jurisdiction}${o.district ? `, District ${o.district}` : ''}`;
const reportMistake = () => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'feedback:bug' }));

const Mark = ({ s }) => { const I = ICON[s]; return <span className={`ws-mark is-${s}`} aria-hidden="true"><I size={15} /></span>; };
const Status = ({ s }) => <span className={`ws-status is-${s}`}><Mark s={s} />{STATUS[s]}</span>;
const Face = ({ o, big }) => <span className={`ws-face${big ? ' is-big' : ''}`} aria-hidden="true">{initials(o.name)}</span>;

const Records = ({ board, o, item }) => {
    const list = recordsFor(board, o.id, item.id);
    if (!list.length) {
        return <p className="ws-gap">{item.bodies.includes(o.body) ? 'We looked and found no vote or statement. That is not a yes or a no.' : 'This office does not vote on it, and we found no statement.'}</p>;
    }
    return list.map((r) => (
        <div key={r.id} className="ws-record">
            <b>{r.what}</b>
            <span className="ds-small">{day(r.happened_on)}</span>
            {r.context && <span className="ws-context">{r.context}</span>}
            <a href={r.source_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true" /> {r.source_title}</a>
        </div>
    ));
};

const Row = ({ board, o, item, pick, lead }) => (
    <div className="ws-row">
        <div>{lead}</div>
        <div><Records board={board} o={o} item={item} /></div>
        <Status s={statusOf(board, o, item, pick)} />
    </div>
);

const Paused = ({ pause }) => (
    <Card className="ws-paused"><PauseCircle size={20} aria-hidden="true" /><div>
        <h2 className="ds-h3">Comparisons are paused for the election</h2>
        <p>{pause.label} is on {day(pause.election_on)}. From 60 days before until the day after, we do not compare anyone with your picks. You can still read every record and its source.</p>
    </div></Card>
);

const RULES = [
    ['Records, not recommendations', 'We never endorse anyone, suggest who should run, or say who to vote for.'],
    ['No scores and no ranking', 'There is no match percentage. Officials are always listed from local to federal office.'],
    ['No party labels', 'We leave party out, so the record speaks for itself.'],
    ['Only people in office now', 'We show what they did or said in public as an official. Never private people, family or home details.'],
    ['Every claim has a source', 'If we cannot link to it, we do not show it. A person on our team opens the source and checks each entry first.'],
    ['Misses show as clearly as matches', 'Mixed records, absences and gaps are shown too. A gap is never counted as a no.'],
    ['Offices can reply', 'Any office can answer an entry, and we print the answer as sent.'],
    ['Quiet near elections', 'Comparisons pause from 60 days before an election until the day after.'],
];

const Fair = ({ board, onBack }) => (
    <div className="ws-stack">
        <div><Button kind="ghost" size="sm" onClick={onBack}><ArrowLeft size={14} /> Back</Button></div>
        <h2 className="ds-h2">How we keep this fair</h2>
        <ul className="ws-rules">{RULES.map(([t, d]) => <li key={t}><b>{t}</b>{d}</li>)}</ul>
        <Card><h3 className="ds-h3">Fixes</h3>
            {board.fixes.length ? <ul className="ws-fixes">{board.fixes.map((f, i) => <li key={i}><span className="ds-small">{day(f.on)}</span> {f.note}</li>)}</ul>
                : <p className="ds-muted" style={{ margin: '4px 0 0' }}>No fixes yet. When we get something wrong, it is listed here.</p>}
        </Card>
    </div>
);

const Pick = ({ item, pick, onPick }) => (
    <Card className="ws-pick">
        <div>
            <div className="cm-meta"><Chip hue={item.kind === 'idea' ? 'ideas' : 'civic'}>{item.tag}</Chip>{item.stage && <span>{item.stage}</span>}</div>
            <h3 className="cm-title">{item.title}</h3>
            <p>{item.summary} <a href={item.source_url} target="_blank" rel="noopener noreferrer">Read it</a></p>
        </div>
        <div className="ws-choice" role="group" aria-label={`Your view on ${item.title}`}>
            <button type="button" aria-pressed={pick === 'for'} onClick={() => onPick('for')}><ThumbsUp size={15} aria-hidden="true" /> Support</button>
            <button type="button" aria-pressed={pick === 'against'} onClick={() => onPick('against')}><ThumbsDown size={15} aria-hidden="true" /> Oppose</button>
        </div>
    </Card>
);

const WhoStandsScreen = () => {
    const [board, setBoard] = useState(null);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(readSaved);
    const [view, setView] = useState('choose'); // choose | results | fair | official:<id>
    const [tab, setTab] = useState('grid');
    const [cell, setCell] = useState(null);
    const picks = saved.picks || {};
    const save = (next) => setSaved((s) => {
        const v = { ...s, ...next };
        try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ }
        return v;
    });
    const load = useCallback(async () => {
        setError('');
        const { data, error: e } = await supabase.rpc('stand_board');
        if (e || !data) { setError(/does not exist|schema cache/i.test(e?.message || '') ? 'The database update for this page has not been run yet.' : 'Could not load the records. Please try again.'); return; }
        setBoard(data);
    }, []);
    useEffect(() => { void load(); }, [load]);
    const show = (v) => { setCell(null); setView(v); window.scrollTo(0, 0); };

    const officials = useMemo(() => officialsFor(board, saved), [board, saved]);
    const items = board?.items || [];
    const chosen = items.filter((i) => picks[i.id]);
    const pause = board?.pause;
    const said = (i) => (picks[i.id] && !pause ? SAY[picks[i.id]] : '');
    const setPick = (id, side) => { const next = { ...picks }; if (next[id] === side) delete next[id]; else next[id] = side; save({ picks: next }); };

    const header = (
        <PageHeader icon={UserCheck} eyebrow="Commons" title="Who stands for this"
            subtitle="Choose bills and ideas you care about. See what the officials in office now did and said about each one, with a source for every claim." />
    );
    if (error) return <Page>{header}<Empty icon="📄" title="Nothing to show" action={<Button onClick={load}>Try again</Button>}>{error}</Empty></Page>;
    if (!board) return <Page>{header}<p className="ds-muted" role="status">Loading…</p></Page>;
    if (!items.length) return <Page>{header}<Empty icon="🔎" title="No records are open yet">Staff check each vote against its source first. Records are waiting in the staff console, under Content.</Empty></Page>;

    const district = (key, label, body) => (
        <label className="ws-district">{label}
            <select value={saved[key] || ''} onChange={(e) => save({ [key]: e.target.value })}>
                <option value="">Choose</option>
                {districtsIn(board, body).map((d) => <option key={d} value={d}>District {d}</option>)}
            </select>
        </label>
    );
    const open = (o) => () => show(`official:${o.id}`);
    const who = (o) => <button type="button" className="ws-who" onClick={open(o)}><Face o={o} /><span>{o.name}<small>{o.office}</small></span></button>;
    const itemLead = (i) => <div className="ws-item"><b>{i.title}</b><span className="ds-small">{[i.tag, said(i)].filter(Boolean).join(' · ')}</span></div>;

    let body;
    if (view === 'fair') body = <Fair board={board} onBack={() => show('results')} />;
    else if (view.startsWith('official:')) {
        const o = board.officials.find((x) => x.id === view.slice(9));
        const replies = board.replies.filter((r) => r.official_id === o.id);
        const others = items.filter((i) => !picks[i.id] && recordsFor(board, o.id, i.id).length);
        body = (
            <div className="ws-stack">
                <div><Button kind="ghost" size="sm" onClick={() => show('results')}><ArrowLeft size={14} /> All officials</Button></div>
                {pause && <Paused pause={pause} />}
                <Card className="ws-person"><Face o={o} big /><div><h2 className="ds-h2">{o.name}</h2><p className="ds-muted">{place(o)}.{o.since ? ` In this office since ${day(o.since)}.` : ''}</p></div>
                    <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                        {o.contact_url && <a className="ds-btn ds-btn-primary" href={o.contact_url} target="_blank" rel="noopener noreferrer"><Mail size={14} aria-hidden="true" /> Contact the office</a>}
                        <Button onClick={reportMistake}><Flag size={14} aria-hidden="true" /> Report a mistake</Button>
                    </div></Card>
                {replies.map((r, i) => <Card key={i} tone="civic"><b>Reply from the office</b> on {items.find((x) => x.id === r.item_id)?.title || 'an entry'}<p style={{ margin: '4px 0' }}>“{r.body}”</p><span className="ds-small">{day(r.replied_on)}</span></Card>)}
                {chosen.length > 0 && <Card flush><h3 className="ds-h3 ws-title">On the things you chose</h3>{chosen.map((i) => <Row key={i.id} board={board} o={o} item={i} pick={picks[i.id]} lead={itemLead(i)} />)}</Card>}
                {others.length > 0 && <Card flush><h3 className="ds-h3 ws-title">Also on the record</h3>{others.map((i) => <Row key={i.id} board={board} o={o} item={i} lead={itemLead(i)} />)}</Card>}
            </div>
        );
    } else if (view === 'results' && chosen.length && officials.length) {
        const keys = pause ? ['record', 'mixed', 'absent', 'none', 'na'] : ['match', 'miss', 'mixed', 'absent', 'none', 'na'];
        body = (
            <div className="ws-stack">
                <div className="ds-row ds-wrap" style={{ justifyContent: 'space-between' }}>
                    <Button kind="ghost" size="sm" onClick={() => show('choose')}><ArrowLeft size={14} /> Change my picks</Button>
                    <Tabs value={tab} onChange={setTab} tabs={[{ id: 'grid', label: 'Side by side' }, { id: 'issue', label: 'By issue' }, { id: 'official', label: 'By official' }]} />
                </div>
                {pause && <Paused pause={pause} />}
                {tab === 'grid' && (
                    <Card flush>
                        <div className="ws-scroll"><table className="ws-grid">
                            <caption className="woi-sr-only">Each official’s record on the things you chose</caption>
                            <thead><tr><td />{officials.map((o) => <th key={o.id} scope="col"><button type="button" onClick={open(o)} aria-label={`${o.name}, ${o.office}. Full record`}><Face o={o} /><span>{o.name.split(' ').slice(-1)[0]}<small>{o.office}</small></span></button></th>)}</tr></thead>
                            <tbody>{chosen.map((i) => (
                                <tr key={i.id}><th scope="row">{i.title}<small>{said(i)}</small></th>
                                    {officials.map((o) => { const s = statusOf(board, o, i, picks[i.id]); return <td key={o.id}><button type="button" className="ws-cell" onClick={() => setCell([o, i])} aria-label={`${o.name}, ${i.title}: ${STATUS[s]}`}><Mark s={s} /></button></td>; })}
                                </tr>
                            ))}</tbody>
                        </table></div>
                        <div className="ws-key">{keys.map((k) => <Status key={k} s={k} />)}</div>
                    </Card>
                )}
                {tab === 'issue' && chosen.map((i) => (
                    <Card key={i.id} flush><div className="ws-title"><div className="cm-meta"><Chip hue="civic">{i.tag}</Chip><span>{said(i)}</span></div><h3 className="ds-h3" style={{ margin: '8px 0 2px' }}>{i.title}</h3><span className="ds-small">What we count: {i.basis}</span></div>
                        {officials.map((o) => <Row key={o.id} board={board} o={o} item={i} pick={picks[i.id]} lead={who(o)} />)}</Card>
                ))}
                {tab === 'official' && officials.map((o) => (
                    <Card key={o.id} flush><div className="ws-title">{who(o)}</div>{chosen.map((i) => <Row key={i.id} board={board} o={o} item={i} pick={picks[i.id]} lead={itemLead(i)} />)}</Card>
                ))}
                <div className="ds-row ds-wrap" style={{ justifyContent: 'space-between' }}>
                    <p className="ds-muted" style={{ margin: 0, maxWidth: '62ch', lineHeight: 1.5 }}>Officials are listed from local to federal office, never by how much they line up. This page shows records. It does not say who to vote for.</p>
                    <Button onClick={() => show('fair')}><ShieldCheck size={15} aria-hidden="true" /> How we keep this fair</Button>
                </div>
            </div>
        );
    } else {
        body = (
            <div className="ws-stack">
                <Card className="ws-where">
                    <div><h2 className="ds-h3">Your Arizona districts</h2><p className="ds-small">Not sure? <a href="https://www.azleg.gov/findmylegislator/" target="_blank" rel="noopener noreferrer">Look up your districts</a> on the state’s site.</p></div>
                    {district('leg', 'Legislature', 'state_house')}{district('cong', 'Congress', 'us_house')}
                </Card>
                <div className="ds-section-head" style={{ marginBottom: 0 }}><h2 className="ds-h2">Bills and ideas</h2><span className="ds-small"><Lock size={12} aria-hidden="true" /> Your picks stay on this device</span></div>
                {items.map((i) => <Pick key={i.id} item={i} pick={picks[i.id]} onPick={(s) => setPick(i.id, s)} />)}
                <div className="ws-bar"><span><b>{chosen.length}</b> chosen</span>
                    <span className="ds-row" style={{ '--gap': '4px' }}>{chosen.length > 0 && <Button kind="ghost" onClick={() => save({ picks: {} })}>Clear</Button>}
                        <Button kind="primary" disabled={!chosen.length || !officials.length} onClick={() => show('results')}>See the records <ArrowRight size={15} aria-hidden="true" /></Button></span></div>
            </div>
        );
    }
    return (
        <Page className="ws-page">{header}{body}
            {cell && (
                <Sheet title="The record" onClose={() => setCell(null)}>
                    <div className="ws-sheet">
                        <h3 className="ds-h3">{cell[0].name}</h3><p className="ds-small">{place(cell[0])}</p>
                        <Status s={statusOf(board, cell[0], cell[1], picks[cell[1].id])} />
                        <p style={{ margin: '10px 0' }}><b>{cell[1].title}</b><br /><span className="ds-muted">{said(cell[1])}</span></p>
                        <Records board={board} o={cell[0]} item={cell[1]} />
                        <p className="ds-small ws-basis"><b>What we count:</b> {cell[1].basis}</p>
                        <div className="cm-actions"><Button onClick={open(cell[0])}>Full record</Button><Button kind="ghost" onClick={reportMistake}><Flag size={14} aria-hidden="true" /> Report a mistake</Button></div>
                    </div>
                </Sheet>
            )}
        </Page>
    );
};

export default WhoStandsScreen;
