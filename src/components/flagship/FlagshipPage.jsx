// Flagship missions: six big days a year when crews everywhere do the same good
// thing in their own town. The list shows all six (next one first); each day's
// page has the plan, the kit, short lessons, the partner campaign to also
// register with, crews to join, and a share card (/m/<slug>).
//
// Three ways in: join a crew (a normal mission linked to the day), host a crew
// (posts a mission, so every mission rule applies), or go with your own people.
// Afterwards people log one number (bags, trees, things fixed, hours). Totals
// show real numbers once anyone real is in, and labelled examples until then.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { FieldGuideLink } from '../FieldGuide';
import MissionCard from '../missions/MissionCard';
import MissionForm from '../missions/MissionForm';
import ShareSheet from '../../share/ShareSheet';
import {
    FLAGSHIP_ROLES, FLAGSHIP_SAFETY, FLAGSHIP_UNITS, getFlagshipMission, flagshipPhase, daysUntil, flagshipsInOrder,
} from '../../data/flagshipMissions';
import { OPEN_FLAGSHIP_KEY, WAYS, flagshipOverview, flagshipCrews, joinFlagship, leaveFlagship, logFlagship, shownTotals } from './api';

const DAY_MS = 864e5;
const MAX_MISSION_DAYS = 180;
const fmt = (n) => Number(n || 0).toLocaleString();
const isoDay = (iso) => new Date(`${iso}T12:00:00`);
const shortDate = (iso) => isoDay(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const PHASE_CHIP = {
    soon: null,
    week: { label: 'This week', bg: '#fdcb6e33', fg: 'var(--color-text-main)' },
    live: { label: 'Happening now', bg: '#00b89433', fg: 'var(--color-text-main)' },
    done: { label: 'Done for 2027', bg: 'var(--bg-pill)', fg: 'var(--color-text-muted)' },
};

const countdown = (m) => {
    const phase = flagshipPhase(m);
    if (phase === 'live') return 'Happening now';
    if (phase === 'done') return 'Finished';
    const d = daysUntil(m);
    return d === 1 ? 'Tomorrow' : `${fmt(d)} days to go`;
};

const Section = ({ title, children, id }) => (
    <section id={id} style={{ ...ui.card, display: 'grid', gap: '0.6rem', alignContent: 'start' }}>
        <h3 style={{ ...ui.sectionTitle, margin: 0 }}>{title}</h3>
        {children}
    </section>
);

const List = ({ items }) => (
    <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.35rem', lineHeight: 1.5 }}>
        {items.map((t) => <li key={t}>{t}</li>)}
    </ul>
);

function Stats({ m, o }) {
    const { numbers, example } = shownTotals(o);
    const unit = FLAGSHIP_UNITS[m.unit] || FLAGSHIP_UNITS.bags;
    const items = [
        [numbers.people, numbers.people === 1 ? 'person in' : 'people in'],
        [numbers.crews, numbers.crews === 1 ? 'crew' : 'crews'],
        [numbers.cities, numbers.cities === 1 ? 'city' : 'cities'],
        ...(numbers.tally ? [[numbers.tally, numbers.tally === 1 ? unit.one : unit.many]] : []),
    ];
    return (
        <div style={{ display: 'grid', gap: '0.3rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.1rem' }}>
                {items.map(([n, label]) => (
                    <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem' }}>
                        <strong style={{ fontSize: '1.35rem' }}>{fmt(n)}</strong>
                        <span style={ui.muted}>{label}</span>
                    </div>
                ))}
            </div>
            {example && <span style={{ ...ui.chip, justifySelf: 'start' }}>Example numbers from demo crews, until real people join</span>}
            {!example && numbers.tally > 0 && <span style={ui.muted}>Counts are what crews logged themselves.</span>}
        </div>
    );
}

function DayCard({ m, o, onOpen, big = false }) {
    const phase = flagshipPhase(m);
    const chip = PHASE_CHIP[phase];
    const { numbers, example } = shownTotals(o);
    return (
        <button type="button" onClick={() => onOpen(m.slug)}
            style={{
                ...ui.card, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit',
                display: 'grid', gap: big ? '0.6rem' : '0.4rem', borderTop: `5px solid ${m.color}`,
                opacity: phase === 'done' ? 0.7 : 1, padding: big ? '1.3rem 1.4rem' : undefined,
            }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span aria-hidden="true" style={{ fontSize: big ? '2.2rem' : '1.6rem', lineHeight: 1 }}>{m.emoji}</span>
                <span style={{ ...ui.chip, background: `${m.color}22`, color: 'var(--color-text-main)' }}>{m.day}</span>
                {chip && <span style={{ ...ui.chip, background: chip.bg, color: chip.fg }}>{chip.label}</span>}
                {big && m.featured && <span style={{ ...ui.chip }}>Our biggest week</span>}
            </div>
            <div style={{ fontWeight: 800, fontSize: big ? '1.6rem' : '1.1rem', lineHeight: 1.2 }}>{m.name}</div>
            <div style={{ fontWeight: 600 }}>{m.hook}</div>
            <div style={ui.muted}>{m.dateLabel}</div>
            {big && <div style={{ lineHeight: 1.5 }}>{m.summary}</div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ ...ui.muted, fontWeight: 700 }}>{countdown(m)}</span>
                <span style={ui.muted}>{fmt(numbers.people)} in{example ? ' (example)' : ''} · {fmt(numbers.crews)} crews</span>
            </div>
            {big && <span style={{ ...ui.btnPrimary, justifySelf: 'start' }}>See the plan and join</span>}
        </button>
    );
}

function Hub({ overview, onOpen }) {
    const ordered = flagshipsInOrder();
    const [next, ...rest] = ordered;
    const byslug = (slug) => overview.find((o) => o.slug === slug);
    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <div>
                <h2 style={{ margin: '0 0 0.3rem 0' }}>Flagship missions</h2>
                <div style={{ ...ui.muted, fontSize: '0.95rem', lineHeight: 1.5, maxWidth: 720 }}>
                    Six big days in 2027. The same good thing, in every town, on the same weekend. Join a crew near you,
                    host one, or go with your own people. Each one rides a real global day, so your work counts there too.
                </div>
            </div>
            {next && <DayCard m={next} o={byslug(next.slug)} onOpen={onOpen} big />}
            <div style={{ display: 'grid', gap: '0.8rem', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                {rest.map((m) => <DayCard key={m.slug} m={m} o={byslug(m.slug)} onOpen={onOpen} />)}
            </div>
            <div style={ui.muted}>
                Dates checked against each day's official source. World of Ideas is not affiliated with the partner campaigns;
                registering with them is free and separate.
            </div>
        </div>
    );
}

function JoinPanel({ m, o, onChanged, onHost, onFindCrew, onShare }) {
    const { user } = useAppContext();
    const mine = o?.mine || null;
    const phase = flagshipPhase(m);
    const unit = FLAGSHIP_UNITS[m.unit] || FLAGSHIP_UNITS.bags;
    const [city, setCity] = useState(mine?.city || '');
    const [tally, setTally] = useState(mine?.tally ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    useEffect(() => { setCity(mine?.city || ''); setTally(mine?.tally ?? ''); }, [mine?.city, mine?.tally]);

    const now = Date.now();
    const canLog = now >= Date.parse(`${m.startsOn}T00:00:00Z`) - DAY_MS && now <= Date.parse(`${m.endsOn}T00:00:00Z`) + 15 * DAY_MS;
    const closed = now > Date.parse(`${m.endsOn}T00:00:00Z`) + 8 * DAY_MS;

    const run = async (fn, msg) => {
        setBusy(true); setError(''); setNotice('');
        try { await fn(); setNotice(msg); onChanged?.(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };
    const join = (way) => {
        if (!user) { setError('Log in to say you\u2019re in.'); return; }
        run(() => joinFlagship(m.slug, way, city), way === 'own'
            ? 'You\u2019re in. Invite your people, and log what you did on the day.'
            : 'You\u2019re in. Pick a crew below and take a spot.');
        if (way === 'crew') onFindCrew?.();
    };

    return (
        <section style={{ ...ui.card, display: 'grid', gap: '0.7rem', borderLeft: `5px solid ${m.color}` }} aria-label="Take part">
            <h3 style={{ ...ui.sectionTitle, margin: 0 }}>{mine ? `You\u2019re in: ${WAYS[mine.way]?.short || ''}` : 'I\u2019m in'}</h3>
            {!closed && (
                <>
                    <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', fontWeight: 700, maxWidth: 360 }}>
                        Your town or city <span style={{ ...ui.muted, fontWeight: 500 }}>(optional: it adds your city to the count)</span>
                        <input value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Phoenix" style={ui.input} />
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <button type="button" disabled={busy} onClick={() => join('crew')} style={mine?.way === 'crew' ? ui.btnPrimary : ui.btnGhost}>{WAYS.crew.label}</button>
                        <button type="button" disabled={busy} onClick={() => (user ? onHost() : setError('Log in to host a crew.'))} style={mine?.way === 'host' ? ui.btnPrimary : ui.btnGhost}>{WAYS.host.label}</button>
                        <button type="button" disabled={busy} onClick={() => join('own')} style={mine?.way === 'own' ? ui.btnPrimary : ui.btnGhost}>{WAYS.own.label}</button>
                        <button type="button" onClick={onShare} style={ui.btnGhost}>Bring five people</button>
                    </div>
                    <div style={ui.muted}>
                        Hosting posts a crew on the missions map: adults with Helper Trust host in-person crews, at a public place.
                        New here? Go with your own people this time, or join a crew.
                    </div>
                </>
            )}
            {mine && canLog && (
                <form onSubmit={(e) => { e.preventDefault(); run(() => logFlagship(m.slug, tally), 'Logged. Thank you!'); }}
                    style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '0.5rem' }}>
                    <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', fontWeight: 700 }}>
                        {unit.ask}
                        <input type="number" min={0} max={500} required value={tally} onChange={(e) => setTally(e.target.value)} style={{ ...ui.input, width: 140 }} />
                    </label>
                    <button type="submit" disabled={busy} style={ui.btnPrimary}>{mine.did_it ? 'Update my count' : 'We did it'}</button>
                </form>
            )}
            {mine && !mine.did_it && !closed && (
                <button type="button" disabled={busy} onClick={() => run(() => leaveFlagship(m.slug), 'You\u2019re out. Come back any time.')} style={{ ...ui.btnLink, justifySelf: 'start' }}>
                    I can't make it
                </button>
            )}
            {closed && !mine && <div style={ui.muted}>This one is over for 2027. Pick the next one.</div>}
            {error && <div role="alert" style={ui.error}>{error}</div>}
            {notice && <div role="status" style={{ ...ui.muted, fontWeight: 700 }}>{notice}</div>}
        </section>
    );
}

function DayPage({ m, o, onBack, onChanged }) {
    const [crews, setCrews] = useState(null);
    const [crewError, setCrewError] = useState('');
    const [hosting, setHosting] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [posted, setPosted] = useState('');
    const phase = flagshipPhase(m);

    const loadCrews = useCallback(async () => {
        try { setCrews(await flagshipCrews(m.slug)); setCrewError(''); } catch (e) { setCrews([]); setCrewError(e.message); }
    }, [m.slug]);
    useEffect(() => { void loadCrews(); }, [loadCrews]);

    // A crew's mission runs until the day after; missions can be posted up to 180 days ahead.
    const crewEnds = new Date(Date.parse(`${m.endsOn}T12:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
    const hostOpensOn = new Date(Date.parse(`${crewEnds}T12:00:00Z`) - MAX_MISSION_DAYS * DAY_MS);
    const hostOpen = Date.now() >= hostOpensOn.getTime();
    const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const shareData = useMemo(() => {
        const { numbers } = shownTotals(o);
        const real = numbers === (o?.real || null);
        return { ...m, people: real ? numbers.people : 0, crews: real ? numbers.crews : 0, cities: real ? numbers.cities : 0 };
    }, [m, o]);

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <button type="button" onClick={onBack} style={{ ...ui.btnLink, justifySelf: 'start' }}>All flagship missions</button>

            <header style={{
                ...ui.card, display: 'grid', gap: '0.55rem', padding: '1.4rem 1.5rem',
                background: `linear-gradient(135deg, ${m.color}26 0%, var(--bg-surface) 70%)`, borderTop: `6px solid ${m.color}`,
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <span aria-hidden="true" style={{ fontSize: '2.4rem', lineHeight: 1 }}>{m.emoji}</span>
                    <span style={{ ...ui.chip, background: `${m.color}22`, color: 'var(--color-text-main)' }}>{m.day}</span>
                    {PHASE_CHIP[phase] && <span style={{ ...ui.chip, background: PHASE_CHIP[phase].bg }}>{PHASE_CHIP[phase].label}</span>}
                </div>
                <h2 style={{ margin: 0, fontSize: '2rem', lineHeight: 1.15 }}>{m.name}</h2>
                <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{m.hook}</div>
                <div><strong>{m.dateLabel}</strong> · <span style={ui.muted}>{countdown(m)}</span></div>
                <div style={ui.muted}>{m.where}</div>
                <div style={{ lineHeight: 1.55 }}>{m.summary}</div>
                <div style={{ ...ui.muted, fontWeight: 700 }}>Goal: {m.goal}</div>
                <Stats m={m} o={o} />
            </header>

            <JoinPanel m={m} o={o} onChanged={() => { onChanged(); void loadCrews(); }}
                onHost={() => { setPosted(''); setHosting(true); setTimeout(() => scrollTo('flagship-host'), 50); }}
                onFindCrew={() => scrollTo('flagship-crews')} onShare={() => setSharing(true)} />

            {hosting && (
                <div id="flagship-host">
                    {hostOpen ? (
                        <MissionForm
                            preset={{ templateId: m.templateIds[0], deadline: crewEnds, flagship: { slug: m.slug, name: m.name } }}
                            onCancel={() => setHosting(false)}
                            onDone={(saved) => {
                                setHosting(false);
                                setPosted(saved?.flagshipNote === 'linked'
                                    ? `Your crew is up${saved.status === 'review' ? ' (a moderator checks first posts)' : ''}. Share it and invite five people.`
                                    : `Your mission is posted, but it couldn\u2019t be linked to ${m.name}: ${saved?.flagshipNote || 'try again from the mission'}.`);
                                onChanged(); void loadCrews();
                            }}
                        />
                    ) : (
                        <div style={{ ...ui.card, display: 'grid', gap: '0.4rem' }}>
                            <strong>Hosting opens {hostOpensOn.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.</strong>
                            <span style={ui.muted}>Crews can be posted up to 180 days ahead. Say you’re in now and we’ll be ready when it opens.</span>
                            <button type="button" onClick={() => setHosting(false)} style={{ ...ui.btnGhost, justifySelf: 'start' }}>OK</button>
                        </div>
                    )}
                </div>
            )}
            {posted && <div role="status" style={{ ...ui.card, fontWeight: 700 }}>{posted}</div>}

            <Section title="Crews" id="flagship-crews">
                {crews === null && <div style={ui.muted}>Loading crews…</div>}
                {crewError && <div style={ui.error}>{crewError}</div>}
                {crews && crews.length === 0 && !crewError && (
                    <div style={ui.muted}>No crews yet. Be the first: host one, or go with your own people.</div>
                )}
                {crews && crews.length > 0 && (
                    <div style={{ display: 'grid', gap: '0.6rem' }}>
                        {crews.some((c) => c.is_seed) && <span style={{ ...ui.chip, justifySelf: 'start' }}>Crews marked Example are demo crews</span>}
                        {crews.map((c) => <MissionCard key={c.id} mission={c} onChanged={loadCrews} />)}
                    </div>
                )}
            </Section>

            <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
                <Section title="Why it matters">
                    <List items={m.why} />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                        {m.sources.map((s) => (
                            <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" style={{ ...ui.chip, textDecoration: 'none' }}>Source: {s.label}</a>
                        ))}
                    </div>
                </Section>
                <Section title={`Also count it with ${m.partner.name}`}>
                    <div style={{ lineHeight: 1.5 }}>{m.partner.how}</div>
                    <a href={m.partner.url} target="_blank" rel="noopener noreferrer" style={{ ...ui.btnGhost, justifySelf: 'start', textDecoration: 'none' }}>Open their page</a>
                    <div style={ui.muted}>We aren’t affiliated with them. Registering there is free and separate.</div>
                </Section>
            </div>

            <Section title="Learn before you go">
                <div style={{ display: 'grid', gap: '0.7rem', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                    {m.learn.map((l) => (
                        <div key={l.title} style={{ padding: '0.75rem', borderRadius: 12, background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
                            <div style={{ fontWeight: 800, marginBottom: '0.3rem' }}>{l.title}</div>
                            <div style={{ lineHeight: 1.5, fontSize: '0.92rem' }}>{l.body}</div>
                        </div>
                    ))}
                </div>
            </Section>

            <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
                <Section title="Before the day"><List items={m.steps.before} /></Section>
                <Section title="On the day"><List items={m.steps.day} /></Section>
                <Section title="After"><List items={m.steps.after} /></Section>
            </div>

            <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
                <Section title="The kit">
                    <div style={{ fontWeight: 700 }}>Bring</div>
                    <List items={m.bring} />
                    <div style={{ fontWeight: 700 }}>Stay safe</div>
                    <List items={FLAGSHIP_SAFETY} />
                    <div style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap' }}>
                        <FieldGuideLink articleId="before-you-meet">Before you meet</FieldGuideLink>
                        <FieldGuideLink articleId="on-the-day">On the day</FieldGuideLink>
                        <FieldGuideLink articleId="run-a-mission">Run a mission</FieldGuideLink>
                    </div>
                </Section>
                <Section title="Crew roles">
                    <div style={{ display: 'grid', gap: '0.45rem' }}>
                        {FLAGSHIP_ROLES.map((r) => (
                            <div key={r.role}><strong>{r.role}.</strong> <span style={{ lineHeight: 1.5 }}>{r.does}</span></div>
                        ))}
                    </div>
                </Section>
            </div>

            <Section title="Spread the word">
                <div style={{ lineHeight: 1.5 }}>“{m.share.line}” <span style={ui.muted}>{m.share.tags.join(' ')}</span></div>
                <div style={ui.muted}>Your share link brings people straight here, and counts toward your Spread.</div>
                <button type="button" onClick={() => setSharing(true)} style={{ ...ui.btnPrimary, justifySelf: 'start' }}>Share this day</button>
            </Section>

            {sharing && (
                <ShareSheet kind="flagship" id={m.slug} data={shareData} title={`Share ${m.name}`} onClose={() => setSharing(false)} />
            )}
        </div>
    );
}

export default function FlagshipPage() {
    // Peek in the initializer, clear in an effect: React may run an initializer twice.
    const peek = () => { try { const s = localStorage.getItem(OPEN_FLAGSHIP_KEY); return getFlagshipMission(s) ? s : null; } catch { return null; } };
    const clear = () => { try { localStorage.removeItem(OPEN_FLAGSHIP_KEY); } catch { /* private mode */ } };
    const [slug, setSlug] = useState(peek);
    useEffect(() => { clear(); }, []);
    const [overview, setOverview] = useState([]);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        try { setOverview(await flagshipOverview()); setError(''); } catch (e) { setError(e.message); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    // A link opened while this page is already showing.
    useEffect(() => {
        const onOpen = () => {
            const s = peek();
            clear();
            if (s) setSlug(s);
        };
        window.addEventListener('woi-open-flagship', onOpen);
        return () => window.removeEventListener('woi-open-flagship', onOpen);
    }, []);

    const open = (s) => { setSlug(s); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    const m = slug ? getFlagshipMission(slug) : null;

    return (
        <div className="feed-container" style={{ display: 'grid', gap: '1rem', paddingBottom: '2rem' }}>
            {error && <div role="alert" style={ui.error}>Couldn’t load the latest numbers: {error}</div>}
            {m
                ? <DayPage key={m.slug} m={m} o={overview.find((x) => x.slug === m.slug)} onBack={() => setSlug(null)} onChanged={load} />
                : <Hub overview={overview} onOpen={open} />}
        </div>
    );
}


