// Start here: the page for someone's first week. A short checklist that ticks
// itself as they do things, today's question, six things to do in under five
// minutes, the next big day and a way to bring friends. Every item links to a
// real part of the site; switched-off features drop out of the list.
import React, { useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { ui } from '../components/plan/ui';
import ShareSheet from '../share/ShareSheet';
import DailyQuestionCard from './DailyQuestionCard';
import { getChallenge } from '../data/challenges';
import { flagshipsInOrder, flagshipPhase, daysUntil } from '../data/flagshipMissions';
import { OPEN_FLAGSHIP_KEY } from '../components/flagship/api';
import { OPEN_CHALLENGE_KEY, getGoingStatus } from './api';

const SR_ONLY = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };

const openItem = (setCurrentPage, page, key, value, event) => {
    if (key) { try { localStorage.setItem(key, value); } catch { /* private mode */ } }
    setCurrentPage(page);
    window.scrollTo({ top: 0 });
    if (event) setTimeout(() => window.dispatchEvent(new Event(event)), 0);
};

export default function StartHerePage() {
    const { user, setCurrentPage, setIsFormOpen, setDraftTitle } = useAppContext();
    const { isOn } = useFeatures();
    const [status, setStatus] = useState(null);
    const [sharing, setSharing] = useState(false);

    useEffect(() => {
        let live = true;
        if (!user) { setStatus(null); return undefined; }
        getGoingStatus().then((s) => { if (live) setStatus(s); }).catch(() => { if (live) setStatus(null); });
        return () => { live = false; };
    }, [user]);

    const next = flagshipsInOrder().find((m) => flagshipPhase(m) !== 'done') || null;
    const meetFive = getChallenge('meet-five');
    const go = {
        question: () => openItem(setCurrentPage, 'question'),
        challenges: () => openItem(setCurrentPage, 'challenges'),
        challenge: (slug) => openItem(setCurrentPage, 'challenges', OPEN_CHALLENGE_KEY, slug, 'woi-open-challenge'),
        bigDay: () => next && openItem(setCurrentPage, 'flagship', OPEN_FLAGSHIP_KEY, next.slug, 'woi-open-flagship'),
        idea: () => { setDraftTitle?.(''); setIsFormOpen(true); },
        clubs: () => openItem(setCurrentPage, 'groups'),
        home: () => openItem(setCurrentPage, 'home'),
        guide: () => openItem(setCurrentPage, 'fieldguide'),
    };

    const checklist = useMemo(() => [
        isOn('daily_question') && { key: 'answered', label: 'Answer today’s question', act: go.question, cta: 'Answer' },
        isOn('challenges') && { key: 'challenge', label: 'Start a challenge', act: go.challenges, cta: 'Pick one' },
        isOn('challenges') && { key: 'step_done', label: 'Tick off your first step', act: go.challenges, cta: 'Open' },
        isOn('flagship_missions') && next && { key: 'big_day', label: `Say you’re in for ${next.name}`, act: go.bigDay, cta: 'I’m in' },
        { key: 'idea', label: 'Post an idea, even a small one', act: go.idea, cta: 'Post' },
        { key: 'club', label: 'Join a club', act: go.clubs, cta: 'Find one' },
    ].filter(Boolean), [isOn, next]); // eslint-disable-line react-hooks/exhaustive-deps
    const doneN = status ? checklist.filter((c) => status[c.key]).length : 0;

    const quick = [
        { icon: '💡', title: 'Post a mini idea', body: 'One line is enough. Others can build on it.', act: go.idea },
        isOn('challenges') && meetFive && { icon: meetFive.emoji, title: `Start ${meetFive.title}`, body: meetFive.hook, act: () => go.challenge(meetFive.slug) },
        { icon: '🤝', title: 'Find a club', body: 'Join people working on what you care about.', act: go.clubs },
        { icon: '👍', title: 'Back an idea', body: 'Vote for an idea you would help build.', act: go.home },
        isOn('flagship_missions') && next && { icon: '🗺️', title: 'Light up your state', body: `Say you’re in for ${next.name} and your state lights up on the map.`, act: go.bigDay },
        { icon: '📘', title: 'Read the field guide', body: 'Two minutes on how missions and crews work, and staying safe.', act: go.guide },
    ].filter(Boolean);

    return (
        <div className="feed-container" style={{ display: 'grid', gap: '1rem', paddingBottom: '2rem' }}>
            <header style={{ ...ui.card, display: 'grid', gap: '0.4rem', padding: '1.3rem 1.4rem', borderTop: '6px solid var(--color-secondary)' }}>
                <h2 style={{ margin: 0, fontSize: '1.8rem' }}>Start here</h2>
                <div style={{ fontSize: '1.05rem', lineHeight: 1.5 }}>
                    Five minutes is enough to get going. Pick anything below: every step is a real thing other people can see and join.
                </div>
            </header>

            <section style={{ ...ui.card, display: 'grid', gap: '0.6rem' }} aria-label="Your first week">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <h3 style={{ ...ui.sectionTitle, margin: 0 }}>Your first week</h3>
                    {user && status && <span style={{ fontWeight: 800 }}>{doneN} of {checklist.length} done</span>}
                </div>
                {!user && <div style={ui.muted}>Log in and this list ticks itself as you go.</div>}
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.4rem' }}>
                    {checklist.map((c) => {
                        const isDone = !!status?.[c.key];
                        return (
                            <li key={c.key} style={{
                                display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.55rem 0.7rem', borderRadius: 10,
                                background: isDone ? 'color-mix(in srgb, var(--color-secondary) 12%, transparent)' : 'var(--bg-panel)',
                                border: '1px solid var(--color-border)',
                            }}>
                                <span aria-hidden="true" style={{ width: 22, textAlign: 'center', fontWeight: 800 }}>{isDone ? '✓' : '○'}</span>
                                <span style={{ flex: 1, fontWeight: 600, textDecoration: isDone ? 'line-through' : 'none', opacity: isDone ? 0.7 : 1 }}>
                                    {c.label}{isDone && <span style={SR_ONLY}> (done)</span>}
                                </span>
                                {!isDone && <button type="button" onClick={c.act} style={ui.btnGhost}>{c.cta}</button>}
                            </li>
                        );
                    })}
                </ul>
                {status && doneN === checklist.length && <div role="status" style={{ fontWeight: 800 }}>All done. You’re a regular now: bring a friend.</div>}
            </section>

            {isOn('daily_question') && <DailyQuestionCard compact onMore={go.question} />}

            <section style={{ display: 'grid', gap: '0.6rem' }} aria-label="Under five minutes">
                <h3 style={{ ...ui.sectionTitle, margin: 0 }}>Do something in under five minutes</h3>
                <div style={{ display: 'grid', gap: '0.7rem', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                    {quick.map((t) => (
                        <button key={t.title} type="button" onClick={t.act} style={{
                            ...ui.card, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit',
                            display: 'grid', gap: '0.3rem', alignContent: 'start',
                        }}>
                            <span aria-hidden="true" style={{ fontSize: '1.5rem', lineHeight: 1 }}>{t.icon}</span>
                            <strong>{t.title}</strong>
                            <span style={{ ...ui.muted, lineHeight: 1.45 }}>{t.body}</span>
                        </button>
                    ))}
                </div>
            </section>

            {isOn('flagship_missions') && next && (
                <section style={{ ...ui.card, display: 'grid', gap: '0.5rem', borderLeft: `5px solid ${next.color}` }} aria-label="The next big day">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <span aria-hidden="true" style={{ fontSize: '1.8rem', lineHeight: 1 }}>{next.emoji}</span>
                        <strong style={{ fontSize: '1.15rem' }}>The next big day: {next.name}</strong>
                    </div>
                    <div>{next.hook} <span style={ui.muted}>{next.dateLabel}. {flagshipPhase(next) === 'live' ? 'Happening now.' : `${daysUntil(next).toLocaleString()} days to go.`}</span></div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={go.bigDay} style={ui.btnPrimary}>See the plan</button>
                        <button type="button" onClick={() => setSharing(true)} style={ui.btnGhost}>Bring three friends</button>
                    </div>
                </section>
            )}

            {isOn('challenges') && (
                <button type="button" onClick={go.challenges} style={{ ...ui.btnLink, justifySelf: 'start' }}>See all ten challenges</button>
            )}
            {sharing && next && <ShareSheet kind="flagship" id={next.slug} data={next} title={`Share ${next.name}`} onClose={() => setSharing(false)} />}
        </div>
    );
}
