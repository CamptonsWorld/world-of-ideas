// The full guide for one project (src/data/projectGuides.js): steps, money, legal,
// people, content and rewards. On a core campaign page it is there to read; inside
// a group (onTick) its steps are a checklist the leads tick and everyone sees.
import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { Button, Tabs } from '../redesign/ui';
import { LEGAL_NOTE, PEOPLE, POST_RULES, REWARDS, REWARD_RULES, SOURCES } from '../data/projectGuides.js';
import { CHECKED, EMAIL_RULES, SPRINT, WATCH_FOR, emailsFor, jobList, jobsFor, moneyFor } from '../data/openMoney.js';
import { CopyBox } from './bits';

const PARTS = [
    { id: 'steps', label: 'Steps' }, { id: 'money', label: 'Pay for it' }, { id: 'email', label: 'Who to email' }, { id: 'legal', label: 'Legal' },
    { id: 'people', label: 'Get people moving' }, { id: 'content', label: 'What to post' }, { id: 'rewards', label: 'Rewards' },
];
const Source = ({ id }) => (id ? <a className="pg-src" href={SOURCES[id].url} target="_blank" rel="noopener noreferrer">{SOURCES[id].text}</a> : null);
const Points = ({ list }) => <ul className="pg-points">{list.map((x) => <li key={x.title}><b>{x.title}</b><p>{x.text} <Source id={x.from} /></p></li>)}</ul>;

const dayWords = (d, year) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(year && { year: 'numeric' }) });
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const whenWords = (m) => (m.status === 'soon' ? `Opens ${dayWords(m.opens)}` : m.closes ? `Open until ${dayWords(m.closes)}` : 'Open all year');

function OpenMoney({ project }) {
    const list = moneyFor(project, localDay());
    const watch = WATCH_FOR.filter((w) => w.projects.includes(project));
    return (
        <>
            <h3>Money open now and next</h3>
            <ul className="pg-grants">{list.map((m) => (
                <li key={m.id}>
                    <p className="pg-when" data-open={m.status === 'open'}>{whenWords(m)}{m.where && `, ${m.where} only`}</p>
                    <b>{m.name}</b><span className="pg-amount">{m.amount}</span>
                    <p>{m.who} {m.note}</p>
                    <a href={m.url} target="_blank" rel="noopener noreferrer">See the rules and apply<span className="cb-sr"> to {m.name}</span></a>
                </li>
            ))}</ul>
            {watch.length > 0 && <><h3>Coming up</h3><ul className="pg-plain">{watch.map((w) => <li key={w.name}><a href={w.url} target="_blank" rel="noopener noreferrer">{w.name}</a>. {w.text}</li>)}</ul></>}
            <p className="pg-note">We checked these on {dayWords(CHECKED, true)}. Dates move, so check before you start. The money goes from the funder to your host, never through World of Ideas.</p>
        </>
    );
}

function WhoToEmail({ project }) {
    return (
        <>
            <h3>Five people, five jobs</h3>
            <Points list={jobsFor(project)} />
            <CopyBox label="Job list for your club’s chat" text={jobList(project)} />
            <h3>Two weeks, in your club</h3>
            <dl className="pg-costs">{SPRINT.map((s) => <div key={s.when}><dt>{s.when}</dt><dd><b>{s.tab}</b><span>{s.text}</span></dd></div>)}</dl>
            <h3>Emails to copy</h3>
            <ul className="pg-plain">{EMAIL_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
            <div className="pg-two pg-mails">{emailsFor(project).map((e) => <CopyBox key={e.id} label={e.label} text={`Subject: ${e.subject}\n\n${e.body}`} />)}</div>
        </>
    );
}

export default function ProjectGuide({ project: p, done = [], onTick, busy, canTick }) {
    const [part, setPart] = useState('steps');
    const ticked = new Set(done);
    const next = p.stages.find((s) => !ticked.has(s.id));
    const n = p.stages.filter((s) => ticked.has(s.id)).length;
    return (
        <section className="pg" aria-label={`Full guide: ${p.name}`}>
            <h2 className="ds-h2">The full guide</h2>
            <p className="ds-muted pg-meta">{p.size}. {p.time}.</p>
            <Tabs tabs={PARTS} value={part} onChange={setPart} />
            <div className="pg-body" role="tabpanel" aria-label={PARTS.find((x) => x.id === part).label}>
                {part === 'steps' && (
                    <>
                        {onTick && <><p className="pg-count">{n} of {p.stages.length} steps done</p><div className="cb-bar" aria-hidden="true"><i style={{ width: `${(100 * n) / p.stages.length}%` }} /></div></>}
                        <ol className="pg-steps">
                            {p.stages.map((s, i) => (
                                <li key={s.id} data-done={ticked.has(s.id)}>
                                    <details open={onTick ? s === next : i === 0}>
                                        <summary><i aria-hidden="true">{ticked.has(s.id) ? <Check size={15} /> : i + 1}</i><b>{s.title}{ticked.has(s.id) && <span className="cb-sr"> (done)</span>}</b><small>{s.when}</small></summary>
                                        <div className="pg-step">
                                            <p>{s.text}</p>
                                            <ul>{s.todo.map((t) => <li key={t}>{t}</li>)}</ul>
                                            {canTick && <Button size="sm" kind={ticked.has(s.id) ? 'ghost' : 'primary'} disabled={busy} aria-label={ticked.has(s.id) ? `Not done after all: ${s.title}` : `Mark done: ${s.title}`} onClick={() => onTick(s.id, !ticked.has(s.id))}>{ticked.has(s.id) ? 'Not done after all' : 'Mark done'}</Button>}
                                        </div>
                                    </details>
                                </li>
                            ))}
                        </ol>
                        {p.pallets && <p className="pg-note"><b>Using pallets.</b> {p.pallets} <Source id="wood" /></p>}
                    </>
                )}
                {part === 'money' && (
                    <>
                        <OpenMoney project={p.key} />
                        <h3>What it costs</h3>
                        <dl className="pg-costs">{p.costs.map((c) => <div key={c.what}><dt>{c.what}</dt><dd><b>{c.price}</b><span>{c.note} <Source id={c.from} /></span></dd></div>)}</dl>
                        <p className="pg-note">{p.costNote}</p>
                        <h3>How to pay for it</h3>
                        <Points list={p.fund} />
                    </>
                )}
                {part === 'email' && <WhoToEmail project={p.key} />}
                {part === 'legal' && <><Points list={p.legal} /><p className="pg-note">{LEGAL_NOTE}</p></>}
                {part === 'people' && <Points list={PEOPLE} />}
                {part === 'content' && (
                    <>
                        <h3>Posts to copy</h3>
                        <div className="pg-two">{p.posts.map((t, i) => <CopyBox key={t} label={`Post ${i + 1}`} text={t} />)}</div>
                        <h3>Short videos to film</h3>
                        <div className="pg-two">{p.videos.map((v) => <div key={v.title} className="pg-video"><b>{v.title}</b><ol>{v.beats.map((b) => <li key={b}>{b}</li>)}</ol></div>)}</div>
                        <h3>Before you post</h3>
                        <ul className="pg-plain">{POST_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
                    </>
                )}
                {part === 'rewards' && <><Points list={REWARDS} /><p className="pg-note">{REWARD_RULES} <Source id="ftc" /></p></>}
            </div>
        </section>
    );
}
