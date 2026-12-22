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
import { useI18n } from '../i18n/index.jsx';
import { countOf, listOf } from '../i18n/words';
import { markdownToPlain } from '../components/editor/markdown';
import { askToJoin } from '../auth/joinPrompt';
import { getMyTown, isOneTap, joinPick, loadJoinables, openPick, rememberWanted, showAfterJoin } from '../join/api';
import { factsOf } from '../join/JoinFirst';
import { pickThree } from '../join/picks';
import { mixTopics, rankIdeas } from './picks';
import { useFollow } from './useFollow';
import { GroupList, PeopleList, startGroup, useSuggestions } from './Suggestions';
import { useWelcome } from './welcomeState';
import logo from '../assets/logo.png';
import './onboarding.css';

const STEPS = ['welcome.topics', 'join.globe.ideas', 'nav.people', 'welcome.firstStep'];
const PATH = [[Lightbulb, 'welcome.path1'], [Users, 'welcome.path2'], [MapPin, 'welcome.path3']];
const PER_PAGE = 3;

const firstName = (u) => String(u?.display_name || u?.username || '').trim().split(/\s+/)[0] || '';
const plain = (idea) => markdownToPlain(idea.subtitle || idea.description || idea.solution || idea.problem || idea.body || '').trim();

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
    const { item: idea, topic } = pick;
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const text = plain(idea);
    return (
        <article className="ob-idea">
            <Cover idea={idea} />
            <div className="ob-idea-text">
                <h3 dir="auto">{idea.title}</h3>
                <p className={open ? undefined : 'is-short'} dir="auto">{text}</p>
                {text.length > 130 && <button type="button" className="ob-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{t(open ? 'welcome.readLess' : 'welcome.readMore')}</button>}
            </div>
            <Button kind={on ? 'secondary' : 'primary'} block aria-pressed={on} aria-label={t('welcome.followName', { name: idea.title })} disabled={busy} title={topic ? t('suggest.because', { topic: t(`topic.${topic}`) }) : undefined} onClick={onToggle}>
                {on ? <><Check size={15} aria-hidden="true" /> {t('welcome.following')}</> : <><Heart size={15} aria-hidden="true" /> {t('welcome.follow')}</>}
            </Button>
        </article>
    );
}

export default function WelcomeFlow({ onDone }) {
    const { user, ideas, savedIdeaIds, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const { t, lang } = useI18n();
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
    const picked = [['idea', following.ideas], ['club', following.clubs], ['person', following.people]].filter(([, n]) => n).map(([kind, n]) => countOf(t, `count.${kind}`, n, lang));

    const finish = (how, after) => {
        onDone({ how, interests, took: following, seconds: (Date.now() - started.current) / 1000 });
        after?.();
    };
    const join = async () => {
        if (!first || busy) return;
        if (!user) {
            rememberWanted(first);
            finish('completed', () => askToJoin(t('welcome.askJoin'), { [first.kind]: first.id }));
            return;
        }
        if (!isOneTap(first, ageBand)) { finish('completed', () => openPick(first, setCurrentPage)); return; }
        setBusy(true); setError('');
        try { await joinPick(first); finish('completed', () => showAfterJoin(first)); } catch (e) { setError(e.message); setBusy(false); }
    };
    const keep = () => finish('completed', () => askToJoin(t('welcome.askKeep')));

    const onKeyDown = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); finish('skipped'); return; }
        if (e.key !== 'Tab') return;
        const items = [...box.current.querySelectorAll('button:not(:disabled)')].filter((el) => el.offsetParent !== null);
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        if (document.activeElement === edge || (e.shiftKey && document.activeElement?.tagName === 'H2')) { e.preventDefault(); (e.shiftKey ? items[items.length - 1] : items[0])?.focus(); }
    };

    const name = firstName(user);

    return (
        <>
            <div className="ds-scrim ob-scrim" />
            <div className="ob" role="dialog" aria-modal="true" aria-labelledby="ob-title" ref={box} onKeyDown={onKeyDown}>
                <div className="ob-top">
                    {step > 0
                        ? <button type="button" className="ob-back" onClick={() => setStep((s) => s - 1)}><ArrowLeft size={16} aria-hidden="true" /> {t('welcome.back')}</button>
                        : <span className="ob-brand"><img src={logo} alt="" /> <span>World of Ideas</span></span>}
                    <div className="ob-progress" role="progressbar" aria-label={t('welcome.progress')} aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} aria-valuetext={t('welcome.step', { step: step + 1, total: STEPS.length, name: t(STEPS[step]) })}>
                        {STEPS.map((s, i) => <span key={s} className={i <= step ? 'is-on' : ''} />)}
                    </div>
                    <button type="button" className="ob-skip" onClick={() => finish('skipped')}>{t('welcome.skip')}</button>
                </div>

                <div className="ob-body" key={step}>
                    {step === 0 && (
                        <div className="ob-split">
                            <div>
                                <p className="ob-eyebrow">{name ? t('welcome.helloName', { name }) : t('welcome.hello')}</p>
                                <h2 id="ob-title" className="ob-title" tabIndex={-1}>{t('welcome.care')}</h2>
                                <p className="ob-sub">{t('welcome.careSub')}</p>
                                <div className="ob-themes" role="group" aria-label={t('welcome.topics')}>
                                    {THEMES.map((theme) => {
                                        const on = interests.includes(theme.id);
                                        return (
                                            <button key={theme.id} type="button" className="ob-theme" aria-pressed={on} style={{ '--hue': theme.color }} onClick={() => toggleTopic(theme.id)}>
                                                <span className="ob-theme-icon" aria-hidden="true">{theme.icon}</span>
                                                <span className="ob-theme-label">{t(`topic.${theme.id}`)}</span>
                                                {on && <span className="ob-check" aria-hidden="true"><Check size={12} strokeWidth={3} /></span>}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <aside className="ob-how" aria-label={t('welcome.how')}>
                                {deck && (
                                    <div className="ob-deck" key={deck.id}>
                                        <Cover idea={deck}><strong dir="auto">{deck.title}</strong></Cover>
                                    </div>
                                )}
                                <ol className="ob-path">
                                    {PATH.map(([Icon, text]) => <li key={text}><span aria-hidden="true"><Icon size={16} /></span>{t(text)}</li>)}
                                </ol>
                            </aside>
                        </div>
                    )}

                    {step === 1 && (
                        <>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>{t(interests.length ? 'welcome.ideasYours' : 'welcome.ideasAny')}</h2>
                            <p className="ob-sub">{t('welcome.ideasSub')}</p>
                            {three.length ? (
                                <div className="ob-ideas">
                                    {three.map((p) => <IdeaPick key={p.item.id} pick={p} on={!!follow.stateOf('idea', p.item)} busy={follow.isBusy('idea', p.item)} onToggle={() => follow.toggle('idea', p.item)} />)}
                                </div>
                            ) : <p className="ob-loading" role="status">{t('welcome.loadingIdeas')}</p>}
                            {pages > 1 && <button type="button" className="ob-another" onClick={() => setPage((n) => n + 1)}><Shuffle size={14} aria-hidden="true" /> {t('join.others')}</button>}
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>{t('home.people')}</h2>
                            <p className="ob-sub">{t('welcome.peopleSub')}</p>
                            <div className="ob-columns">
                                <section aria-labelledby="ob-clubs"><h3 id="ob-clubs">{t('nav.groups')}</h3>
                                    {suggestions.loading ? <p className="ob-loading" role="status">{t('welcome.findingClubs')}</p>
                                        : <GroupList clubs={suggestions.clubs} follow={follow} onStart={(kind) => finish('completed', () => startGroup(kind, setCurrentPage))} />}
                                </section>
                                <section aria-labelledby="ob-people"><h3 id="ob-people">{t('nav.people')}</h3><PeopleList people={suggestions.people} follow={follow} /></section>
                            </div>
                        </>
                    )}

                    {step === 3 && (
                        <div className="ob-last">
                            <span className="ob-party" aria-hidden="true"><PartyPopper size={26} /></span>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>{t('welcome.small')}</h2>
                            <p className="ob-sub">{picked.length > 0 && `${t('welcome.picked', { list: listOf(picked, lang) })} `}{t('welcome.smallSub')}</p>
                            {rows === null ? <p className="ob-loading" role="status">{t('welcome.finding')}</p> : first ? (
                                <article className="ob-first">
                                    <h3 dir="auto">{first.title}</h3>
                                    <p className="ob-facts"><Clock size={13} aria-hidden="true" /> {factsOf(first, t, lang)}</p>
                                    <p dir="auto">{markdownToPlain(first.text)}</p>
                                    <div className="ob-first-foot">
                                        <Button kind="primary" disabled={busy} aria-label={`${t('join.join')}: ${first.title}`} onClick={join}>{t(busy ? 'welcome.joining' : 'welcome.doIt')}</Button>
                                        {more && <button type="button" className="ob-another" onClick={() => setTurn((n) => n + 1)}><Shuffle size={14} aria-hidden="true" /> {t('welcome.else')}</button>}
                                    </div>
                                </article>
                            ) : <p className="ob-loading">{t('welcome.nothing')}</p>}
                        </div>
                    )}
                    {(error || follow.error) && <p className="ob-error" role="alert">{error || follow.error}</p>}
                </div>

                <div className="ob-foot">
                    {step === 0 && <Button kind="primary" onClick={() => setStep(1)}>{t(interests.length ? 'welcome.showIdeas' : 'welcome.showMix')}</Button>}
                    {step === 1 && <Button kind="primary" onClick={() => setStep(2)}>{t(following.ideas ? 'welcome.next' : 'welcome.nextNone')}</Button>}
                    {step === 2 && <Button kind="primary" onClick={() => setStep(3)}>{t('welcome.next')}</Button>}
                    {step === 3 && (user
                        ? <Button kind="secondary" onClick={() => finish('completed')}>{t('welcome.goHome')}</Button>
                        : <>
                            <Button kind="ghost" onClick={() => finish('completed')}>{t('welcome.look')}</Button>
                            <Button kind="secondary" onClick={keep}>{t(picked.length ? 'welcome.keep' : 'shell.joinFree')}</Button>
                        </>)}
                </div>
            </div>
        </>
    );
}
