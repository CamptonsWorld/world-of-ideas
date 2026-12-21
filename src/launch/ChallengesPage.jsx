// Starter challenges: ten short challenges with simple steps (Meet 5 Neighbors,
// Plastic-Light Week, Fix One Thing and more). Start one, tick the steps off
// yourself, share it. No points or coins: the good thing is the point. Your
// progress is private; the page shows how many people started and finished.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { ui } from '../components/plan/ui';
import ShareSheet from '../share/ShareSheet';
import { CHALLENGES, CHALLENGE_SAFETY, getChallenge } from '../data/challenges';
import { OPEN_CHALLENGE_KEY, challengeOverview, joinChallenge, leaveChallenge, shownCounts, tickStep } from './api';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import { askToJoin } from '../auth/joinPrompt';

const fmt = (n) => Number(n || 0).toLocaleString();
const doneCount = (mine) => (mine?.done_steps || []).length;

function Progress({ c, mine }) {
    const n = doneCount(mine);
    const p = Math.round((100 * n) / c.steps.length);
    return (
        <div style={{ display: 'grid', gap: 3 }}>
            <div aria-hidden="true" style={{ height: 8, borderRadius: 99, background: 'var(--bg-pill)', overflow: 'hidden' }}>
                <div style={{ width: `${p}%`, height: '100%', background: c.color, borderRadius: 99 }} />
            </div>
            <span style={ui.muted}>{mine?.finished_at ? 'Finished!' : `${n} of ${c.steps.length} steps done`}</span>
        </div>
    );
}

function ChallengeCard({ c, o, onOpen }) {
    const counts = shownCounts(o);
    const mine = o?.mine || null;
    return (
        <button type="button" onClick={() => onOpen(c.slug)} style={{
            ...ui.card, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit',
            display: 'grid', gap: '0.45rem', borderTop: `5px solid ${c.color}`, alignContent: 'start',
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span aria-hidden="true" style={{ fontSize: '1.6rem', lineHeight: 1 }}>{c.emoji}</span>
                <span style={ui.chip}>{c.steps.length} steps · {c.days} days</span>
            </div>
            <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>{c.title}</div>
            <div style={{ lineHeight: 1.45 }}>{c.hook}</div>
            {mine ? <Progress c={c} mine={mine} /> : (
                <span style={ui.muted}>{fmt(counts.people)} started{counts.example ? ' (example)' : ''} · {fmt(counts.finished)} finished</span>
            )}
        </button>
    );
}

function Detail({ c, o, onBack, onChanged }) {
    const { user } = useAppContext();
    const mine = o?.mine || null;
    const counts = shownCounts(o);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [sharing, setSharing] = useState(false);
    const done = new Set(mine?.done_steps || []);

    const run = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); await onChanged(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };
    const start = () => (user ? run(() => joinChallenge(c.slug)) : askToJoin('Join to start this challenge.', { challenge: c.slug }));

    const shareData = { ...c, people: counts.example ? 0 : counts.people, finished: counts.example ? 0 : counts.finished };

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <button type="button" onClick={onBack} style={{ ...ui.btnLink, justifySelf: 'start' }}>All challenges</button>
            <header style={{
                ...ui.card, display: 'grid', gap: '0.5rem', padding: '1.3rem 1.4rem', borderTop: `6px solid ${c.color}`,
                background: `linear-gradient(135deg, ${c.color}22 0%, var(--bg-surface) 70%)`,
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <span aria-hidden="true" style={{ fontSize: '2.2rem', lineHeight: 1 }}>{c.emoji}</span>
                    <span style={ui.chip}>{c.steps.length} steps · {c.days} days</span>
                </div>
                <h2 style={{ margin: 0, fontSize: '1.8rem', lineHeight: 1.15 }}>{c.title}</h2>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{c.hook}</div>
                <div style={{ lineHeight: 1.55 }}>{c.why}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'baseline' }}>
                    <span><strong style={{ fontSize: '1.3rem' }}>{fmt(counts.people)}</strong> <span style={ui.muted}>started</span></span>
                    <span><strong style={{ fontSize: '1.3rem' }}>{fmt(counts.finished)}</strong> <span style={ui.muted}>finished</span></span>
                    {SHOW_EXAMPLE_LABELS && counts.example && <span style={ui.chip}>Example numbers from demo accounts, until real people start</span>}
                </div>
                {mine && <Progress c={c} mine={mine} />}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    {!mine && <button type="button" disabled={busy} onClick={start} style={ui.btnPrimary}>Start this challenge</button>}
                    <button type="button" onClick={() => setSharing(true)} style={mine ? ui.btnPrimary : ui.btnGhost}>Do it with a friend</button>
                </div>
                {error && <div role="alert" style={ui.error}>{error}</div>}
            </header>

            <section style={{ ...ui.card, display: 'grid', gap: '0.5rem' }}>
                <h3 style={{ ...ui.sectionTitle, margin: 0 }}>The steps</h3>
                {!mine && <div style={ui.muted}>Start the challenge to tick steps off. Do them in any order.</div>}
                <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '0.4rem' }}>
                    {c.steps.map((s, i) => {
                        const step = i + 1;
                        const isDone = done.has(step);
                        return (
                            <li key={s}>
                                <label style={{
                                    display: 'flex', gap: '0.6rem', alignItems: 'flex-start', padding: '0.55rem 0.7rem', borderRadius: 10,
                                    background: isDone ? `${c.color}1c` : 'var(--bg-panel)', border: '1px solid var(--color-border)',
                                    cursor: mine ? 'pointer' : 'default',
                                }}>
                                    <input type="checkbox" checked={isDone} disabled={!mine || busy}
                                        onChange={(e) => run(() => tickStep(c.slug, step, e.target.checked))}
                                        style={{ marginTop: 3, width: 18, height: 18, accentColor: c.color }} />
                                    <span style={{ lineHeight: 1.45, textDecoration: isDone ? 'line-through' : 'none', opacity: isDone ? 0.75 : 1 }}>
                                        <strong>{c.days === c.steps.length ? `Day ${step}` : `Step ${step}`}.</strong> {s}
                                    </span>
                                </label>
                            </li>
                        );
                    })}
                </ol>
                {mine?.finished_at && <div role="status" style={{ fontWeight: 800 }}>You finished it. Share it, and pick your next one.</div>}
                {mine && !mine.finished_at && (
                    <button type="button" disabled={busy} onClick={() => run(() => leaveChallenge(c.slug))} style={{ ...ui.btnLink, justifySelf: 'start' }}>
                        Drop this challenge
                    </button>
                )}
            </section>

            <section style={{ ...ui.card, display: 'grid', gap: '0.4rem' }}>
                <h3 style={{ ...ui.sectionTitle, margin: 0 }}>Stay safe</h3>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.3rem', lineHeight: 1.5 }}>
                    {CHALLENGE_SAFETY.map((t) => <li key={t}>{t}</li>)}
                </ul>
                <div style={ui.muted}>Your ticks are private. Only the totals are public. Challenges never give points or coins.</div>
            </section>

            {sharing && <ShareSheet kind="challenge" id={c.slug} data={shareData} title={`Share ${c.title}`} onClose={() => setSharing(false)} />}
        </div>
    );
}

export default function ChallengesPage() {
    const peek = () => { try { const s = localStorage.getItem(OPEN_CHALLENGE_KEY); return getChallenge(s) ? s : null; } catch { return null; } };
    const clear = () => { try { localStorage.removeItem(OPEN_CHALLENGE_KEY); } catch { /* private mode */ } };
    const [slug, setSlug] = useState(peek);
    useEffect(() => { clear(); }, []);
    const [overview, setOverview] = useState([]);
    const [error, setError] = useState('');
    const { user } = useAppContext();

    const load = useCallback(async () => {
        try { setOverview(await challengeOverview()); setError(''); } catch (e) { setError(e.message); }
    }, []);
    useEffect(() => { void load(); }, [load, user?.id]);
    useEffect(() => {
        const onOpen = () => { const s = peek(); clear(); if (s) setSlug(s); };
        window.addEventListener('woi-open-challenge', onOpen);
        return () => window.removeEventListener('woi-open-challenge', onOpen);
    }, []);

    const byslug = useMemo(() => Object.fromEntries(overview.map((o) => [o.slug, o])), [overview]);
    const open = (s) => { setSlug(s); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    const c = slug ? getChallenge(slug) : null;
    const going = CHALLENGES.filter((x) => byslug[x.slug]?.mine && !byslug[x.slug].mine.finished_at);

    return (
        <div className="feed-container" style={{ display: 'grid', gap: '1rem', paddingBottom: '2rem' }}>
            {error && <div role="alert" style={ui.error}>Couldn’t load the latest numbers: {error}</div>}
            {c ? <Detail key={c.slug} c={c} o={byslug[c.slug]} onBack={() => setSlug(null)} onChanged={load} /> : (
                <>
                    <div>
                        <h2 style={{ margin: '0 0 0.3rem 0' }}>Challenges</h2>
                        <div style={{ ...ui.muted, fontSize: '0.95rem', lineHeight: 1.5, maxWidth: 720 }}>
                            Short challenges with simple steps you can start today. Tick them off yourself, bring a friend,
                            and up to 5 at a time.
                        </div>
                    </div>
                    {going.length > 0 && (
                        <section style={{ ...ui.card, display: 'grid', gap: '0.5rem' }}>
                            <h3 style={{ ...ui.sectionTitle, margin: 0 }}>Yours</h3>
                            <div style={{ display: 'grid', gap: '0.8rem', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                                {going.map((x) => <ChallengeCard key={x.slug} c={x} o={byslug[x.slug]} onOpen={open} />)}
                            </div>
                        </section>
                    )}
                    <div style={{ display: 'grid', gap: '0.8rem', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                        {CHALLENGES.filter((x) => !going.includes(x)).map((x) => <ChallengeCard key={x.slug} c={x} o={byslug[x.slug]} onOpen={open} />)}
                    </div>
                </>
            )}
        </div>
    );
}
