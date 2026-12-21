// The welcome: a minute that ends with something to do. For visitors and new
// members alike.
//   1. What an idea here is, and which topics they care about
//   2. Three ideas in those topics, in plain words, to follow
//   3. Clubs to join and people to follow
//   4. One small, real thing to do first
// A member's taps count right away. A visitor's are kept on their device and
// made real when they join (welcomeState.js, Onboarding.jsx).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Clock, Heart, Lightbulb, MapPin, PartyPopper, Shuffle, Users } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { Button } from '../redesign/ui';
import { THEMES, getCategory } from '../data/categories';
import { categoryImage } from '../utils/categoryImage';
import { markdownToPlain } from '../components/editor/markdown';
import { askToJoin } from '../auth/joinPrompt';
import { getMyTown, isOneTap, joinPick, loadJoinables, openPick, rememberWanted, showAfterJoin } from '../join/api';
import { pickThree } from '../join/picks';
import { mixTopics, rankIdeas } from './picks';
import { useFollow } from './useFollow';
import { GroupList, PeopleList, startGroup, useSuggestions } from './Suggestions';
import { useWelcome } from './welcomeState';
import logo from '../assets/logo.png';
import './onboarding.css';

const STEPS = ['Topics', 'Ideas', 'People', 'First step'];
const PATH = [[Lightbulb, 'Someone posts an idea'], [Users, 'People nearby join in'], [MapPin, 'It happens in a real town']];
const EFFORT = { hour: 'About an hour', day: 'About a day', week: 'About a week' };
const PER_PAGE = 3;

const firstName = (u) => String(u?.display_name || u?.username || '').trim().split(/\s+/)[0] || '';
const plain = (idea) => markdownToPlain(idea.subtitle || idea.description || idea.solution || idea.problem || idea.body || '').trim();
const plural = (n, one) => `${n} ${n === 1 ? one : one === 'person' ? 'people' : `${one}s`}`;

const Cover = ({ idea, children }) => {
    const cat = getCategory(idea.category || idea.type);
    return (
        <div className="ob-cover" style={{ '--hue': cat.color, backgroundImage: `url("${categoryImage(idea)}")` }}>
            <span className="ob-cover-tag"><span aria-hidden="true">{cat.icon}</span> {cat.label}</span>
            {children}
        </div>
    );
};

function IdeaPick({ pick, on, busy, onToggle }) {
    const { item: idea, reason } = pick;
    const [open, setOpen] = useState(false);
    const text = plain(idea);
    return (
        <article className="ob-idea">
            <Cover idea={idea} />
            <div className="ob-idea-text">
                <h3 dir="auto">{idea.title}</h3>
                <p className={open ? undefined : 'is-short'} dir="auto">{text}</p>
                {text.length > 130 && <button type="button" className="ob-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Show less' : 'Read more'}</button>}
            </div>
            <Button kind={on ? 'secondary' : 'primary'} block aria-pressed={on} aria-label={`Follow ${idea.title}`} disabled={busy} title={reason || undefined} onClick={onToggle}>
                {on ? <><Check size={15} aria-hidden="true" /> Following</> : <><Heart size={15} aria-hidden="true" /> Follow</>}
            </Button>
        </article>
    );
}

export default function WelcomeFlow({ onDone }) {
    const { user, ideas, savedIdeaIds, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const saved = useWelcome();
    const follow = useFollow();
    const [step, setStep] = useState(0);
    const [interests, setInterests] = useState(saved.interests);
    const [last, setLast] = useState(null); // the topic tapped last, shown on the card
    const [page, setPage] = useState(0);
    const [rows, setRows] = useState(null);
    const [turn, setTurn] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const started = useRef(Date.now());
    const box = useRef(null);
    const suggestions = useSuggestions(interests);

    // Fetched while they read the first step, so the last one is ready when they get there.
    useEffect(() => {
        let live = true;
        loadJoinables().then((r) => { if (live) setRows(r); }).catch(() => { if (live) setRows({}); });
        return () => { live = false; };
    }, []);
    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, []);
    useEffect(() => { const h = box.current?.querySelector('h2'); h?.focus({ preventScroll: true }); box.current?.querySelector('.ob-body')?.scrollTo(0, 0); }, [step]);

    // What they had already saved before opening this; the ones they follow here stay on the list.
    const [before] = useState(() => (user ? savedIdeaIds || [] : []));
    const ranked = useMemo(() => mixTopics(rankIdeas(ideas || [], { interests, userId: user?.id, savedIds: before }), interests), [ideas, interests, user?.id, before]);
    const pages = Math.max(1, Math.ceil(ranked.length / PER_PAGE));
    const three = ranked.slice((page % pages) * PER_PAGE, (page % pages) * PER_PAGE + PER_PAGE);
    const deck = useMemo(() => (last ? rankIdeas(ideas || [], { interests: [last], userId: user?.id })[0] : ranked[0])?.item || null, [ideas, last, ranked, user?.id]);
    const { picks: [first], more } = useMemo(() => pickThree({ ...(rows || {}), origin: getMyTown(), turn, userId: user?.id }), [rows, turn, user?.id]);

    const toggleTopic = (id) => {
        const on = interests.includes(id);
        setInterests(on ? interests.filter((x) => x !== id) : [...interests, id]);
        setLast(on ? null : id);
        setPage(0);
    };

    const following = user
        ? { ideas: ranked.filter((r) => follow.stateOf('idea', r.item)).length, clubs: suggestions.clubs.filter((c) => follow.stateOf('club', c.item)).length, people: suggestions.people.filter((p) => follow.stateOf('person', p.item)).length }
        : { ideas: saved.ideas.length, clubs: saved.clubs.length, people: saved.people.length };
    const picked = [following.ideas && plural(following.ideas, 'idea'), following.clubs && plural(following.clubs, 'club'), following.people && plural(following.people, 'person')].filter(Boolean);

    const finish = (how, after) => {
        onDone({ how, interests, took: following, seconds: (Date.now() - started.current) / 1000 });
        after?.();
    };
    const join = async () => {
        if (!first || busy) return;
        if (!user) {
            rememberWanted(first);
            finish('completed', () => askToJoin('Join to take part. It’s free, and what you picked is kept.', { [first.kind]: first.id }));
            return;
        }
        if (!isOneTap(first, ageBand)) { finish('completed', () => openPick(first, setCurrentPage)); return; }
        setBusy(true); setError('');
        try { await joinPick(first); finish('completed', () => showAfterJoin(first)); } catch (e) { setError(e.message); setBusy(false); }
    };
    const keep = () => finish('completed', () => askToJoin('Join to keep what you picked. It’s free.'));

    const onKeyDown = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); finish('skipped'); return; }
        if (e.key !== 'Tab') return;
        const items = [...box.current.querySelectorAll('button:not(:disabled)')].filter((el) => el.offsetParent !== null);
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        if (document.activeElement === edge || (e.shiftKey && document.activeElement?.tagName === 'H2')) { e.preventDefault(); (e.shiftKey ? items[items.length - 1] : items[0])?.focus(); }
    };

    const name = firstName(user);
    const when = first?.startsAt ? new Date(first.startsAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : first?.ends ? `until ${new Date(first.ends).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : '';
    const where = first && ({ yours: 'In your own town', online: 'Online' }[first.where] || first.place);

    return (
        <>
            <div className="ds-scrim ob-scrim" />
            <div className="ob" role="dialog" aria-modal="true" aria-labelledby="ob-title" ref={box} onKeyDown={onKeyDown}>
                <div className="ob-top">
                    {step > 0
                        ? <button type="button" className="ob-back" onClick={() => setStep((s) => s - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
                        : <span className="ob-brand"><img src={logo} alt="" /> <span>World of Ideas</span></span>}
                    <div className="ob-progress" role="progressbar" aria-label="Welcome progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} aria-valuetext={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
                        {STEPS.map((s, i) => <span key={s} className={i <= step ? 'is-on' : ''} />)}
                    </div>
                    <button type="button" className="ob-skip" onClick={() => finish('skipped')}>Skip</button>
                </div>

                <div className="ob-body" key={step}>
                    {step === 0 && (
                        <div className="ob-split">
                            <div>
                                <p className="ob-eyebrow">Welcome{name ? `, ${name}` : ''} · about a minute</p>
                                <h2 id="ob-title" className="ob-title" tabIndex={-1}>What do you care about?</h2>
                                <p className="ob-sub">Pick a few topics and we’ll show you ideas, clubs and people to start with.</p>
                                <div className="ob-themes" role="group" aria-label="Topics">
                                    {THEMES.map((t) => {
                                        const on = interests.includes(t.id);
                                        return (
                                            <button key={t.id} type="button" className="ob-theme" aria-pressed={on} style={{ '--hue': t.color }} onClick={() => toggleTopic(t.id)}>
                                                <span className="ob-theme-icon" aria-hidden="true">{t.icon}</span>
                                                <span className="ob-theme-label">{t.label}</span>
                                                {on && <span className="ob-check" aria-hidden="true"><Check size={12} strokeWidth={3} /></span>}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <aside className="ob-how" aria-label="How it works">
                                {deck && (
                                    <div className="ob-deck" key={deck.id}>
                                        <Cover idea={deck}><strong dir="auto">{deck.title}</strong></Cover>
                                    </div>
                                )}
                                <ol className="ob-path">
                                    {PATH.map(([Icon, text]) => <li key={text}><span aria-hidden="true"><Icon size={16} /></span>{text}</li>)}
                                </ol>
                            </aside>
                        </div>
                    )}

                    {step === 1 && (
                        <>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>{interests.length ? 'Ideas in your topics' : 'Ideas to start with'}</h2>
                            <p className="ob-sub">Each one is looking for people. Follow any you’d like to see happen, and we’ll tell you when something moves.</p>
                            {three.length ? (
                                <div className="ob-ideas">
                                    {three.map((p) => <IdeaPick key={p.item.id} pick={p} on={!!follow.stateOf('idea', p.item)} busy={follow.isBusy('idea', p.item)} onToggle={() => follow.toggle('idea', p.item)} />)}
                                </div>
                            ) : <p className="ob-loading" role="status">Loading ideas…</p>}
                            {pages > 1 && <button type="button" className="ob-another" onClick={() => setPage((n) => n + 1)}><Shuffle size={14} aria-hidden="true" /> Show three others</button>}
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>Find your people</h2>
                            <p className="ob-sub">Ideas move when people do them together.</p>
                            <div className="ob-columns">
                                <section aria-labelledby="ob-clubs"><h3 id="ob-clubs">Clubs</h3>
                                    {suggestions.loading ? <p className="ob-loading" role="status">Finding clubs…</p>
                                        : <GroupList clubs={suggestions.clubs} follow={follow} onStart={(kind) => finish('completed', () => startGroup(kind, setCurrentPage))} />}
                                </section>
                                <section aria-labelledby="ob-people"><h3 id="ob-people">People</h3><PeopleList people={suggestions.people} follow={follow} /></section>
                            </div>
                        </>
                    )}

                    {step === 3 && (
                        <div className="ob-last">
                            <span className="ob-party" aria-hidden="true"><PartyPopper size={26} /></span>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>One small thing to start</h2>
                            <p className="ob-sub">{picked.length ? `You picked ${picked.join(', ').replace(/, ([^,]*)$/, ' and $1')}. ` : ''}Here’s something real you can do this week.</p>
                            {rows === null ? <p className="ob-loading" role="status">Finding something…</p> : first ? (
                                <article className="ob-first">
                                    <h3 dir="auto">{first.title}</h3>
                                    <p className="ob-facts"><Clock size={13} aria-hidden="true" /> {[EFFORT[first.effort], where, when].filter(Boolean).join(' · ')}</p>
                                    <p dir="auto">{markdownToPlain(first.text)}</p>
                                    <div className="ob-first-foot">
                                        <Button kind="primary" disabled={busy} aria-label={`Join: ${first.title}`} onClick={join}>{busy ? 'Joining…' : 'I’ll do it'}</Button>
                                        {more && <button type="button" className="ob-another" onClick={() => setTurn((n) => n + 1)}><Shuffle size={14} aria-hidden="true" /> Something else</button>}
                                    </div>
                                </article>
                            ) : <p className="ob-loading">Nothing small is open right now. The ideas on Home are the place to look.</p>}
                        </div>
                    )}
                    {(error || follow.error) && <p className="ob-error" role="alert">{error || follow.error}</p>}
                </div>

                <div className="ob-foot">
                    {step === 0 && <Button kind="primary" onClick={() => setStep(1)}>{interests.length ? 'Show me ideas' : 'Show me a mix'}</Button>}
                    {step === 1 && <Button kind="primary" onClick={() => setStep(2)}>{following.ideas ? 'Next' : 'Next without following'}</Button>}
                    {step === 2 && <Button kind="primary" onClick={() => setStep(3)}>Next</Button>}
                    {step === 3 && (user
                        ? <Button kind="secondary" onClick={() => finish('completed')}>Go to Home</Button>
                        : <>
                            <Button kind="ghost" onClick={() => finish('completed')}>Look around first</Button>
                            <Button kind="secondary" onClick={keep}>{picked.length ? 'Join free and keep my picks' : 'Join free'}</Button>
                        </>)}
                </div>
            </div>
        </>
    );
}
