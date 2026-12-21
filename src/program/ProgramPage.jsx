// The volunteer program (Earth Corps): join, the starter kit, good deeds, the
// ladder worked out from the Work Record, crews, and service-hour letters.
// Wave 1: staff only (the volunteer_program switch). Plan: the "Earth Corps,
// apprenticeships and mentorship plan" doc.
import React, { useCallback, useEffect, useState } from 'react';
import { Sprout, Users, BookOpen, FileCheck2, MapPin, Clock3, ExternalLink, Copy } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { Page, PageHeader, Tabs, Card, Chip, Button, Empty, Section, List, Item, Lead } from '../redesign/ui';
import Markdown from '../commons/Markdown';
import JoinForm from './JoinForm';
import { PROGRAM_NAME, PROGRAM_TAGLINE, LEVELS, levelInfo, levelIndex, trackInfo, TRACKS } from './name';
import { DEEDS, NEVER } from './deeds';
import { KIT_PAGES, kitUrl } from './kit';
import {
    getProgress, getMyCrew, joinCrew, leaveCrew, captainCrew, saveReflection, pauseProgram,
    makeLetter, myLetters, prettyCode, letterLink,
} from './api';
import './program.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';

const TEMPLATE_KEY = 'woi_post_mission_template';

function Msg({ msg }) {
    if (!msg) return null;
    return <p className="pg-msg" data-tone={msg.tone} role={msg.tone === 'warn' ? 'alert' : 'status'}>{msg.text}</p>;
}

function useRun() {
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const run = useCallback(async (fn, done) => {
        setBusy(true); setMsg(null);
        try { await fn(); if (done) setMsg({ tone: 'go', text: done }); return true; } catch (e) { setMsg({ tone: 'warn', text: e.message }); return false; } finally { setBusy(false); }
    }, []);
    return { busy, msg, run };
}

// The four steps as a strip; the current one is filled in.
function Ladder({ level }) {
    const at = levelIndex(level);
    return (
        <ol className="pg-ladder" aria-label="The ladder">
            {LEVELS.slice(1).map((l, i) => (
                <li key={l.id} data-state={i + 1 < at ? 'done' : i + 1 === at ? 'now' : 'next'}>
                    <span className="pg-ladder-name">{l.label}</span>
                    <span className="pg-ladder-blurb">{l.blurb}</span>
                </li>
            ))}
        </ol>
    );
}

function NextStep({ next }) {
    if (!next) return <p className="pg-done">You reached the top of the ladder. Thank you for leading.</p>;
    return (
        <div>
            <p className="pg-next-title">To become {levelInfo(next.level).label}:</p>
            <ul className="pg-needs">
                {next.needs.map((n) => {
                    const pct = Math.min(100, Math.round((Number(n.have) / Number(n.need)) * 100));
                    return (
                        <li key={n.label} data-ok={pct >= 100 ? 'yes' : 'no'}>
                            <span>{n.label}</span>
                            <span className="pg-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                            <span className="pg-count">{Math.min(Number(n.have), Number(n.need))} of {n.need}</span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function CrewCard({ crew, progress, reload }) {
    const { busy, msg, run } = useRun();
    const { user } = useAppContext();
    if (!crew) {
        const canJoin = Number(progress?.counts?.deeds || 0) > 0;
        return (
            <Card>
                <h3 className="ds-h3" style={{ marginTop: 0 }}><Users size={18} aria-hidden="true" /> Your crew</h3>
                <p className="ds-muted">A crew is 3 to 8 people on your track, in your town or online. {canJoin ? 'You can join one now.' : 'Crews open after your first confirmed deed.'}</p>
                <Button kind="primary" disabled={!canJoin || busy} onClick={async () => { if (await run(joinCrew)) reload(); }}>Find my crew</Button>
                <Msg msg={msg} />
            </Card>
        );
    }
    const me = crew.members.find((m) => m.id === user?.id);
    return (
        <Card>
            <div className="ds-row ds-wrap" style={{ justifyContent: 'space-between', '--gap': '8px' }}>
                <h3 className="ds-h3" style={{ margin: 0 }}><Users size={18} aria-hidden="true" /> {trackInfo(crew.track).label} crew, {crew.place}</h3>
                {SHOW_EXAMPLE_LABELS && crew.is_seed && <Chip>Example</Chip>}
            </div>
            <p className="ds-muted pg-small">{crew.members.length} of 8 people{crew.captain_id ? '' : ' · needs a captain'}</p>
            <List>
                {crew.members.map((m) => (
                    <Item key={m.id} lead={<Lead tone="volunteer" icon={m.name.charAt(0).toUpperCase()} />} title={m.name}
                        meta={`${levelInfo(m.level).label}${m.is_captain ? ' · Captain' : ''}`} />
                ))}
            </List>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginTop: 'var(--s3)' }}>
                {!crew.captain_id && ['member', 'fellow'].includes(progress?.level) && (
                    <Button kind="primary" size="sm" disabled={busy} onClick={async () => { if (await run(captainCrew, 'You are the captain now. Welcome, Earth Fellow.')) reload(); }}>Captain this crew</Button>
                )}
                {me && <Button kind="ghost" size="sm" disabled={busy} onClick={async () => { if (await run(leaveCrew)) reload(); }}>Leave the crew</Button>}
            </div>
            <p className="ds-muted pg-small">Plan your week together with the <a href={kitUrl('crew')} target="_blank" rel="noopener noreferrer">crew guide</a>. Keep crew talk on the site.</p>
            <Msg msg={msg} />
        </Card>
    );
}

function Reflection({ progress, reload }) {
    const [text, setText] = useState(progress.reflection || '');
    const { busy, msg, run } = useRun();
    if (levelIndex(progress.level) < levelIndex('sprout') && !progress.reflection) return null;
    return (
        <Card>
            <h3 className="ds-h3" style={{ marginTop: 0 }}>Your reflection</h3>
            <p className="ds-muted pg-small">A few honest sentences. Prompts are in the <a href={kitUrl('reflection')} target="_blank" rel="noopener noreferrer">kit</a>.</p>
            <textarea className="ds-input" rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} aria-label="Your reflection" />
            <Button kind="secondary" size="sm" disabled={busy || text.trim().length < 40} onClick={async () => { if (await run(() => saveReflection(text), 'Saved.')) reload(); }}>Save</Button>
            <Msg msg={msg} />
        </Card>
    );
}

function HomeTab({ progress, crew, reload, editing, setEditing }) {
    const { busy, msg, run } = useRun();
    if (!progress.joined || editing) {
        return (
            <>
                {!progress.joined && (
                    <Card className="pg-hero">
                        <p className="pg-hero-lead">{PROGRAM_TAGLINE}</p>
                        <ul className="pg-hero-points">
                            <li>One deed a week on a track you pick: Green, Neighbors, Learn and Teach, Build, Civic or Ready.</li>
                            <li>Every confirmed deed goes on your Work Record, the record of real work that others confirmed.</li>
                            <li>A crew of 3 to 8 people near you or online.</li>
                            <li>Free. Ages 13 and up (13 to 17: online deeds for now).</li>
                        </ul>
                        <Ladder level="joined" />
                    </Card>
                )}
                <JoinForm start={progress.joined ? progress : null} onJoined={() => { setEditing(false); reload(); }} onCancel={progress.joined ? () => setEditing(false) : null} />
            </>
        );
    }
    const lvl = levelInfo(progress.level);
    return (
        <div className="pg-grid">
            <Card>
                <div className="ds-row ds-wrap" style={{ justifyContent: 'space-between', '--gap': '8px' }}>
                    <div>
                        <p className="ds-eyebrow" style={{ margin: 0 }}>Your step</p>
                        <h2 className="ds-h2" style={{ margin: 0 }}>{lvl.label}</h2>
                    </div>
                    <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                        {progress.tracks.map((t) => <Chip key={t}>{trackInfo(t).emoji} {trackInfo(t).label}</Chip>)}
                        {progress.status === 'paused' && <Chip>Paused</Chip>}
                    </div>
                </div>
                <dl className="pg-facts">
                    <div><dt>Confirmed deeds</dt><dd>{progress.counts.deeds}</dd></div>
                    <div><dt>Hours</dt><dd>{Number(progress.counts.hours)}</dd></div>
                    <div><dt>Vouches</dt><dd>{progress.counts.vouches}</dd></div>
                    <div><dt>Deeds you led</dt><dd>{progress.counts.led}</dd></div>
                </dl>
                <Ladder level={progress.level} />
                <NextStep next={progress.next} />
                <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginTop: 'var(--s3)' }}>
                    <Button kind="ghost" size="sm" onClick={() => setEditing(true)}>Change my answers</Button>
                    <Button kind="ghost" size="sm" disabled={busy} onClick={async () => { if (await run(() => pauseProgram(progress.status !== 'paused'))) reload(); }}>
                        {progress.status === 'paused' ? 'Come back from a rest' : 'Take a rest'}
                    </Button>
                </div>
                <Msg msg={msg} />
            </Card>
            <CrewCard crew={crew} progress={progress} reload={reload} />
            <Reflection progress={progress} reload={reload} />
        </div>
    );
}

function DeedsTab({ progress }) {
    const { setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    const mine = progress?.tracks || [];
    const [track, setTrack] = useState(mine[0] || 'all');
    const list = DEEDS.filter((d) => track === 'all' || d.track === track);
    const find = () => setCurrentPage(isOn('open_work') ? 'work' : 'missions');
    const post = (d) => {
        try { localStorage.setItem(TEMPLATE_KEY, d.template); } catch { /* private mode */ }
        setCurrentPage('missions');
    };
    return (
        <>
            <div className="pg-choices pg-filter">
                <button type="button" aria-pressed={track === 'all'} onClick={() => setTrack('all')}>All tracks</button>
                {TRACKS.map((t) => <button key={t.id} type="button" aria-pressed={track === t.id} onClick={() => setTrack(t.id)}>{t.emoji} {t.label}</button>)}
            </div>
            <div className="pg-deeds">
                {list.map((d) => (
                    <Card key={d.id} className="pg-deed">
                        <p className="pg-deed-track">{trackInfo(d.track).emoji} {trackInfo(d.track).label}</p>
                        <h3 className="pg-deed-title">{d.title}</h3>
                        <p className="ds-muted pg-small"><Clock3 size={13} aria-hidden="true" /> {d.time} · <MapPin size={13} aria-hidden="true" /> {d.where === 'either' ? 'in person or online' : d.where}
                            {d.where === 'in person' || d.adultsOnly ? ' · adults' : d.minAge ? ` · ${d.minAge}+` : ' · 13+'}</p>
                        <p className="pg-small"><strong>Proof:</strong> {d.proof}</p>
                        <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                            {(isOn('open_work') || isOn('missions_globe')) && <Button kind="secondary" size="sm" onClick={find}>Find one</Button>}
                            {d.template && isOn('missions_globe') && <Button kind="ghost" size="sm" onClick={() => post(d)}>Post it</Button>}
                        </div>
                    </Card>
                ))}
            </div>
            <Section title="Never a deed">
                <p className="ds-muted">{NEVER.join(' · ')}</p>
            </Section>
        </>
    );
}

function KitTab() {
    const [open, setOpen] = useState(KIT_PAGES[0].slug);
    const [text, setText] = useState('');
    const [err, setErr] = useState('');
    useEffect(() => {
        let live = true;
        setText(''); setErr('');
        fetch(kitUrl(open)).then((r) => (r.ok ? r.text() : Promise.reject(new Error('not found'))))
            .then((t) => { if (live) setText(t); })
            .catch(() => { if (live) setErr('This page could not load. Try again in a moment.'); });
        return () => { live = false; };
    }, [open]);
    return (
        <div className="pg-kit">
            <nav className="pg-kit-nav" aria-label="Starter kit pages">
                {KIT_PAGES.map((p) => (
                    <button key={p.slug} type="button" aria-current={open === p.slug ? 'page' : undefined} onClick={() => setOpen(p.slug)}>
                        <span className="pg-kit-title">{p.title}</span><span className="pg-kit-blurb">{p.blurb}</span>
                    </button>
                ))}
            </nav>
            <Card className="pg-kit-page">
                {err ? <p className="pg-msg" data-tone="warn">{err}</p> : text ? <Markdown text={text} /> : <p className="ds-muted">Loading…</p>}
                <p className="ds-muted pg-small"><a href={kitUrl(open)} target="_blank" rel="noopener noreferrer">Open as a plain page to print <ExternalLink size={12} aria-hidden="true" /></a></p>
            </Card>
        </div>
    );
}

function LettersTab({ progress }) {
    const [letters, setLetters] = useState(null);
    const { busy, msg, run } = useRun();
    const load = useCallback(() => { myLetters().then(setLetters); }, []);
    useEffect(load, [load]);
    const copy = (code) => { try { navigator.clipboard.writeText(letterLink(code)); } catch { /* ignore */ } };
    return (
        <>
            <Card>
                <h3 className="ds-h3" style={{ marginTop: 0 }}><FileCheck2 size={18} aria-hidden="true" /> Service-hour letters</h3>
                <p className="ds-muted">A letter shows your confirmed hours and deeds so far, with a code a school, scholarship or employer can check. It shows your display name only.</p>
                <Button kind="primary" disabled={busy || !progress?.joined || !Number(progress?.counts?.deeds)} onClick={async () => { if (await run(makeLetter, 'Letter made.')) load(); }}>Make a letter</Button>
                {!Number(progress?.counts?.deeds) && <p className="ds-muted pg-small">Letters open after your first confirmed deed.</p>}
                <Msg msg={msg} />
            </Card>
            {letters && letters.length > 0 && (
                <List>
                    {letters.map((l) => (
                        <Item key={l.id} lead={<Lead tone="volunteer" icon="📄" />} title={`${Number(l.hours)} hours, ${l.deeds} deeds`}
                            meta={`Code ${prettyCode(l.code)} · made ${new Date(l.created_at).toLocaleDateString()}${l.revoked_at ? ' · withdrawn' : ''}`}
                            trailing={!l.revoked_at && <Button kind="ghost" size="sm" onClick={() => copy(l.code)}><Copy size={14} aria-hidden="true" /> Copy check link</Button>} />
                    ))}
                </List>
            )}
        </>
    );
}

export default function ProgramPage() {
    const { user } = useAppContext();
    const [tab, setTab] = useState('home');
    const [progress, setProgress] = useState(null);
    const [crew, setCrew] = useState(null);
    const [editing, setEditing] = useState(false);
    const [err, setErr] = useState('');
    const reload = useCallback(() => {
        if (!user) { setProgress({ joined: false }); return; }
        setErr('');
        Promise.all([getProgress(), getMyCrew()])
            .then(([p, c]) => { setProgress(p || { joined: false }); setCrew(c); })
            .catch((e) => { setErr(e.message); setProgress({ joined: false }); });
    }, [user]);
    useEffect(reload, [reload]);

    const tabs = [
        { id: 'home', label: progress?.joined ? 'My progress' : 'Join' },
        { id: 'deeds', label: 'Good deeds' },
        { id: 'kit', label: 'Starter kit' },
        ...(progress?.joined ? [{ id: 'letters', label: 'Hour letters' }] : []),
    ];

    return (
        <Page className="pg-page">
            <PageHeader icon={Sprout} eyebrow="Volunteer program" title={PROGRAM_NAME} subtitle={PROGRAM_TAGLINE} />
            <Tabs tabs={tabs} value={tab} onChange={setTab} />
            {err && <p className="pg-msg" data-tone="warn" role="alert">{err}</p>}
            {!progress ? <p className="ds-muted">Loading…</p> : (
                <div className="pg-tabbody">
                    {tab === 'home' && (user
                        ? <HomeTab progress={progress} crew={crew} reload={reload} editing={editing} setEditing={setEditing} />
                        : <Empty icon={<BookOpen size={28} />} title={`Sign in to join ${PROGRAM_NAME}`}>You can read the kit and the deeds first.</Empty>)}
                    {tab === 'deeds' && <DeedsTab progress={progress} />}
                    {tab === 'kit' && <KitTab />}
                    {tab === 'letters' && <LettersTab progress={progress} />}
                </div>
            )}
        </Page>
    );
}
