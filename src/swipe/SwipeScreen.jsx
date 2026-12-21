// Swipe: one card at a time, full screen, swipe up for the next. Ideas, tasks
// that need a hand, people, clubs and polls, dealt by the smart mix in blend.js.
// Behind the swipe_feed switch (src/features.jsx).
//
// Kind to people by design: no autoplay or sound, a break reminder (on by
// default), an honest "You're all caught up" instead of repeating the same
// cards forever, and the Tune sheet to steer or reset what it learned.
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronUp, ChevronDown, SlidersHorizontal, EyeOff, ExternalLink, RotateCcw } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useFeatures, FEATURES } from '../features';
import { THEMES } from '../data/categories';
import { Sheet, Notice, go } from '../redesign/ui';
import { openShell } from '../redesign/AppShell';
import SiteNotice from '../SiteNotice';
import ReportButton from '../moderation/ReportButton';
import { loadOnboarding } from '../onboarding/api';
import { setIdeaView } from '../search/useOpenResult';
import { nextBatch, learn, recentlySeen, breakDue, KIND_LABELS } from './blend';
import { ideaItems, taskItems, personItems, clubItems, pollItems, withoutBlocked } from './items';
import { loadPolls, pollResults, votePoll } from './sources/polls';
import { loadBlocked } from './sources/blocks';
import { loadTaste, saveTaste, loadSeen, saveSeen, loadPrefs, savePrefs, resetLearning, hintDone, markHintDone } from './storage';
import { CARD_BY_KIND } from './cards';
import './swipe.css';
import { askToJoin } from '../auth/joinPrompt';

const IdeaDetails = lazy(() => import('../components/IdeaDetails'));
const ShareSheet = lazy(() => import('../share/ShareSheet'));

const BATCH = 10;
const RENDER_AROUND = 2; // cards kept in the page on each side of the one you see
const VIEW_AFTER_MS = 3000;
const CONTENT_KINDS = ['idea', 'task', 'person', 'club', 'poll'];
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function SwipeScreen() {
    const app = useAppContext();
    const {
        user, ideas, allUsers, fetchFeedRank, getGroups, joinGroup, voteIdea, votedIdeaIds, saveIdea, savedIdeaIds,
        followUser, viewProfile, incrementIdeaViews, incrementIdeaShares, setCurrentPage, setIsFormOpen, setDraftTitle,
        selectedIdea, setSelectedIdea,
    } = app;
    const { getNeedsYou } = usePlans();
    const { isOn } = useFeatures();
    const pollsOn = 'polls' in FEATURES && isOn('polls');
    const uid = user?.id || null;

    const [prefs, setPrefs] = useState(() => loadPrefs(uid));
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;
    const tasteRef = useRef(loadTaste(uid));
    const seenRef = useRef(loadSeen(uid));
    const interestsRef = useRef([]);
    const [items, setItems] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [current, setCurrent] = useState(0);
    const [sheet, setSheet] = useState(null); // 'tune' | { menu: item } | { share: item }
    const [ideaView, setIdeaViewState] = useState('details');
    const [notice, setNotice] = useState('');
    const [showHint, setShowHint] = useState(() => !hintDone());
    const [polls, setPolls] = useState({}); // poll id -> updated poll data

    // The deck: cards not dealt yet, plus earlier ones for after "caught up".
    const deck = useRef({ pool: [], earlier: [], counts: {}, phase: 'fresh', seed: 1 });
    const scroller = useRef(null);
    const curRef = useRef(0);
    const enteredAt = useRef(Date.now());
    const activeMs = useRef(0);
    const sinceBreak = useRef(0);
    const viewed = useRef(new Set());

    useEffect(() => { setPrefs(loadPrefs(uid)); tasteRef.current = loadTaste(uid); seenRef.current = loadSeen(uid); }, [uid]);

    // Deals from refs, so steering in Tune applies to the next cards without a reload.
    const deal = useCallback((list, { size = BATCH } = {}) => {
        const d = deck.current;
        const p = prefsRef.current;
        const recent = list.filter((c) => CONTENT_KINDS.includes(c.kind)).slice(-6);
        const { batch, rest } = nextBatch(d.pool, {
            size, taste: tasteRef.current, interests: interestsRef.current, bias: p.bias, off: p.off,
            recent, counts: d.counts, seed: d.seed++,
        });
        d.pool = rest;
        batch.forEach((c) => { d.counts[c.kind] = (d.counts[c.kind] || 0) + 1; });
        let out = d.phase === 'earlier' ? batch.map((c) => ({ ...c, reason: 'From earlier' })) : batch;
        if (batch.length < size) {
            if (d.phase === 'fresh') { out = [...out, { key: `caughtup:${Date.now()}`, kind: 'caughtup', data: {} }]; d.phase = 'caughtup'; }
            else if (d.phase === 'earlier') { out = [...out, { key: `end:${Date.now()}`, kind: 'caughtup', data: { end: true } }]; d.phase = 'done'; }
        }
        return [...list, ...out];
    }, []);

    // Gather every candidate once, then deal the first cards.
    const loadAll = useCallback(async () => {
        setLoaded(false);
        const want = (k) => !prefsRef.current.off.includes(k);
        const [rankRows, needs, clubs, pollRows, onboarding, blocked] = await Promise.all([
            typeof fetchFeedRank === 'function' ? fetchFeedRank(500).catch(() => null) : null,
            want('task') ? Promise.resolve(getNeedsYou?.(40)).catch(() => []) : [],
            want('club') ? Promise.resolve(getGroups?.()).catch(() => []) : [],
            want('poll') && pollsOn ? loadPolls({ limit: 12 }) : [],
            // The topics picked in the welcome count from the very first card.
            uid ? loadOnboarding(uid).catch(() => null) : null,
            loadBlocked(uid),
        ]);
        interestsRef.current = onboarding?.interests || [];
        const rankMap = Array.isArray(rankRows) && rankRows.length ? new Map(rankRows.map((r) => [String(r.idea_id), Number(r.rank)])) : null;
        const ideaAuthor = new Map(ideas.map((i) => [String(i.id), i.author_id]));
        const all = withoutBlocked([
            ...ideaItems(ideas, rankMap),
            ...(want('task') ? taskItems(needs) : []),
            ...(want('person') ? personItems(allUsers, user) : []),
            ...(want('club') ? clubItems(clubs, user) : []),
            ...(want('poll') ? pollItems(pollRows) : []),
        ], blocked, ideaAuthor);
        const seen = recentlySeen(seenRef.current, { days: 3 });
        deck.current = {
            pool: all.filter((c) => !seen.has(c.key)),
            earlier: all.filter((c) => seen.has(c.key)),
            counts: {}, phase: 'fresh', seed: (Date.now() % 100000) + 1,
        };
        curRef.current = 0;
        setCurrent(0);
        setItems(deal([]));
        setLoaded(true);
        scroller.current?.scrollTo({ top: 0 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ideas.length > 0, uid, pollsOn, prefs.off.join(','), deal]);

    useEffect(() => { void loadAll(); }, [loadAll]);

    const item = items[current];
    const persistSoon = useRef(0);
    const persist = () => {
        clearTimeout(persistSoon.current);
        persistSoon.current = setTimeout(() => { saveTaste(uid, tasteRef.current); saveSeen(uid, seenRef.current); }, 400);
    };
    const teach = (it, signal, opts) => {
        if (!it || !CONTENT_KINDS.includes(it.kind)) return;
        tasteRef.current = learn(tasteRef.current, it, signal, opts);
        persist();
    };

    // The card on screen changed: learn from how long the last one stayed.
    const settle = useCallback((next) => {
        const prevIdx = curRef.current;
        if (next === prevIdx) return;
        const now = Date.now();
        const dwell = now - enteredAt.current;
        const prev = items[prevIdx];
        if (prev && document.visibilityState === 'visible') {
            activeMs.current += Math.min(dwell, 120000);
            sinceBreak.current += Math.min(dwell, 120000);
            teach(prev, 'dwell', { dwellMs: dwell });
        }
        curRef.current = next;
        enteredAt.current = now;
        setCurrent(next);
        if (showHint && next > 0) { setShowHint(false); markHintDone(); }
        const it = items[next];
        if (it && CONTENT_KINDS.includes(it.kind)) { seenRef.current = { ...seenRef.current, [it.key]: now }; persist(); }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, showHint]);

    // Count a view when an idea stays on screen a few seconds (same 1-hour limit as the feed).
    useEffect(() => {
        if (!item || item.kind !== 'idea' || viewed.current.has(item.id)) return undefined;
        const t = setTimeout(() => { viewed.current.add(item.id); incrementIdeaViews?.(item.id); }, VIEW_AFTER_MS);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item?.key]);

    // Deal more as the end gets close; slip in a break card when it's time.
    useEffect(() => {
        if (!loaded) return;
        setItems((list) => {
            let next = list;
            const why = breakDue({ activeMs: activeMs.current, sinceBreakMs: sinceBreak.current, minutes: prefs.breakMinutes, hour: new Date().getHours() });
            if (why && next[current + 1]?.kind !== 'break' && next[current]?.kind !== 'break') {
                next = [...next.slice(0, current + 1), { key: `break:${Date.now()}`, kind: 'break', data: { why, minutes: activeMs.current / 60000 } }, ...next.slice(current + 1)];
                sinceBreak.current = 0;
            }
            const phase = deck.current.phase;
            if (current >= next.length - 4 && (phase === 'fresh' || phase === 'earlier')) next = deal(next);
            return next;
        });
    }, [current, loaded, deal, prefs.breakMinutes]);

    // Which card fills the screen.
    useEffect(() => {
        const root = scroller.current;
        if (!root) return undefined;
        const io = new IntersectionObserver((entries) => {
            entries.forEach((e) => { if (e.isIntersecting && e.intersectionRatio >= 0.6) settle(Number(e.target.dataset.index)); });
        }, { root, threshold: [0.6] });
        root.querySelectorAll('.sw-slot').forEach((el) => io.observe(el));
        return () => io.disconnect();
    }, [items.length, settle]);

    // Pause the clock while the app is in the background.
    useEffect(() => {
        const onVis = () => { if (document.visibilityState === 'visible') enteredAt.current = Date.now(); };
        document.addEventListener('visibilitychange', onVis);
        return () => document.removeEventListener('visibilitychange', onVis);
    }, []);

    // Save what it learned when leaving.
    useEffect(() => () => { clearTimeout(persistSoon.current); saveTaste(uid, tasteRef.current); saveSeen(uid, seenRef.current); }, [uid]);

    const goTo = useCallback((i) => {
        const root = scroller.current;
        const el = root?.querySelector(`[data-index="${i}"]`);
        if (el) root.scrollTo({ top: el.offsetTop, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }, []);

    // Keyboard: arrows, j/k and Page Up/Down move one card (the feed pattern for screen readers).
    useEffect(() => {
        const onKey = (e) => {
            if (sheet || selectedIdea || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable) return;
            if (document.querySelector('.ds-sheet, .ds-overlay, [role="dialog"]')) return;
            const down = ['ArrowDown', 'PageDown', 'j'].includes(e.key);
            const up = ['ArrowUp', 'PageUp', 'k'].includes(e.key);
            if (!down && !up) return;
            e.preventDefault();
            goTo(Math.max(0, Math.min(items.length - 1, curRef.current + (down ? 1 : -1))));
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [goTo, items.length, sheet, selectedIdea]);

    const needUser = (fn) => (...args) => { if (!user) { askToJoin('Join to vote, save and follow. It’s free.'); return undefined; } return fn(...args); };
    const say = (text) => setNotice(text);
    const clearNotice = useCallback(() => setNotice(''), []);

    // "Not interested": the card leaves and the next one slides into its place.
    const dismiss = (it) => setItems((list) => list.filter((c) => c.key !== it.key));

    const actions = {
        isVoted: (id) => (votedIdeaIds || []).includes(id),
        isSaved: (id) => (savedIdeaIds || []).map(String).includes(String(id)),
        isFollowing: (id) => (user?.following || []).map(String).includes(String(id)),
        isMember: (c) => !!user && (c.members || []).map((m) => String(m?.user_id ?? m?.id ?? m)).includes(String(user.id)),
        openIdea: (it, view = 'details') => { teach(it, 'open'); setIdeaViewState(view); setSelectedIdea(it.data); },
        openIdeaById: (id) => {
            const idea = (ideas || []).find((i) => String(i.id) === String(id));
            if (idea) { setIdeaViewState('details'); setSelectedIdea(idea); }
        },
        vote: needUser((it) => { const was = actions.isVoted(it.id); voteIdea(it.id, 'up'); if (!was) teach(it, 'vote'); }),
        save: needUser(async (it) => {
            const res = await saveIdea(it.id);
            if (res?.success) { if (res.saved) teach(it, 'save'); say(res.saved ? 'Saved. Find it under Following on Home.' : 'Removed from your saved ideas.'); }
        }),
        share: (it) => { teach(it, 'share'); setSheet({ share: it }); },
        menu: (it) => setSheet({ menu: it }),
        less: (it) => { teach(it, 'less'); dismiss(it); say("Got it. You'll see less like that."); },
        viewProfile: (id) => { if (id) viewProfile(id); },
        follow: needUser(async (it) => {
            const was = actions.isFollowing(it.id);
            const res = await followUser(it.id);
            if (res?.success && !was) { teach(it, 'follow'); say(`You're following ${it.data.username}.`); }
        }),
        message: needUser((it) => openShell(`messages:${it.id}`)),
        joinClub: needUser(async (it) => {
            const c = it.data;
            if (c.join_policy === 'request') { actions.openClub(it); return; }
            const res = await joinGroup?.(c.id, user.id);
            if (res && res.success === false) { say(res.reason || 'Could not join that club.'); return; }
            teach(it, 'join');
            say(`Welcome to ${c.name}!`);
            setItems((list) => list.map((x) => (x.key === it.key ? { ...x, data: { ...c, members: [...(c.members || []), user.id] } } : x)));
        }),
        openClub: (it) => {
            teach(it, 'open');
            try { localStorage.setItem('woi_open_club_id', String(it.id)); } catch { /* private mode */ }
            go(setCurrentPage, 'groups');
        },
        helpTask: (it, view = 'plan') => {
            teach(it, view === 'plan' ? 'help' : 'open');
            const ideaId = it.data.idea_id;
            const idea = (ideas || []).find((i) => String(i.id) === String(ideaId));
            if (view === 'plan') setIdeaView(ideaId, 'plan');
            setIdeaViewState(view);
            if (idea) setSelectedIdea(idea);
            else actions.openIdeaById(ideaId);
        },
        pollVote: needUser(async (it, optionId) => {
            const res = await votePoll(polls[it.id] || it.data, optionId);
            if (res?.error) { say(res.error); return; }
            if (optionId) teach(it, 'poll_vote');
            setPolls((m) => ({ ...m, [it.id]: res }));
        }),
        postIdea: needUser(() => { setDraftTitle(''); setIsFormOpen(true); }),
        done: () => { sinceBreak.current = 0; go(setCurrentPage, 'home'); },
        findClubs: () => go(setCurrentPage, 'groups'),
        next: (pos) => goTo(pos), // posinset is 1-based, so this is the card after
        earlier: () => {
            const d = deck.current;
            d.phase = 'earlier';
            d.pool = d.earlier;
            d.earlier = [];
            setItems((list) => deal(list));
            setTimeout(() => goTo(curRef.current + 1), 60);
        },
    };

    // Poll counts come from the server once a poll is on screen.
    useEffect(() => {
        if (!item || item.kind !== 'poll' || polls[item.id]) return;
        let on = true;
        pollResults(item.data).then((p) => { if (on && p) setPolls((m) => ({ ...m, [item.id]: p })); });
        return () => { on = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item?.key]);

    // Cards show live counts (votes change as people vote).
    const ideaById = useMemo(() => new Map((ideas || []).map((i) => [String(i.id), i])), [ideas]);
    const liveIdea = selectedIdea ? ({ ...selectedIdea, ...((ideas || []).find((i) => i.id === selectedIdea.id) || {}) }) : null;

    const changePrefs = (next) => { setPrefs(next); savePrefs(uid, next); };

    return (
        <>
        <div className="sw-screen" data-tone="ideas" aria-hidden={selectedIdea ? 'true' : undefined}>
            <header className="sw-top">
                <button type="button" className="sw-topbtn" onClick={() => go(setCurrentPage, 'home')} aria-label="Back to the Home feed">
                    <ChevronLeft size={22} aria-hidden="true" /><span className="sw-topbtn-label">Home</span>
                </button>
                <h1 className="sw-heading">Swipe</h1>
                <button type="button" className="sw-topbtn" onClick={() => setSheet('tune')} aria-label="Tune your swipe feed">
                    <SlidersHorizontal size={20} aria-hidden="true" /><span className="sw-topbtn-label">Tune</span>
                </button>
            </header>
            <div className="sw-notice"><SiteNotice /></div>

            <div className="sw-scroller" ref={scroller} role="feed" aria-label="Swipe feed. Use the arrow keys or Page Down for the next card." aria-busy={!loaded}>
                {!loaded && (
                    <div className="sw-slot" data-index="0">
                        <div className="sw-card is-plain is-center sw-loading" role="status"><span className="ds-spinner" aria-hidden="true" /> Finding things you&apos;ll like…</div>
                    </div>
                )}
                {loaded && items.length === 0 && (
                    <div className="sw-slot" data-index="0">
                        <div className="sw-card is-plain is-center"><div className="sw-body"><h2 className="sw-title">Nothing here yet</h2><p className="sw-text">Post the first idea, or check back soon.</p></div></div>
                    </div>
                )}
                {loaded && items.map((it, idx) => {
                    const near = Math.abs(idx - current) <= RENDER_AROUND;
                    const Card = CARD_BY_KIND[it.kind];
                    const shown = it.kind === 'poll' && polls[it.id] ? { ...it, data: polls[it.id] }
                        : it.kind === 'idea' && ideaById.has(String(it.id)) ? { ...it, data: ideaById.get(String(it.id)) } : it;
                    return (
                        <div key={it.key} className="sw-slot" data-index={idx}>
                            {near && Card ? <Card item={shown} a={actions} posinset={idx + 1} /> : <div className="sw-card is-placeholder" aria-hidden="true" />}
                        </div>
                    );
                })}
            </div>

            <div className="sw-stepper" aria-hidden={items.length < 2 ? 'true' : undefined}>
                <button type="button" className="sw-step" onClick={() => goTo(Math.max(0, current - 1))} disabled={current === 0} aria-label="Previous card"><ChevronUp size={22} aria-hidden="true" /></button>
                <button type="button" className="sw-step" onClick={() => goTo(Math.min(items.length - 1, current + 1))} disabled={current >= items.length - 1} aria-label="Next card"><ChevronDown size={22} aria-hidden="true" /></button>
            </div>

            {showHint && loaded && items.length > 1 && (
                <div className="sw-hint" aria-hidden="true"><ChevronUp size={18} /> <span className="sw-hint-touch">Swipe up for more</span><span className="sw-hint-keys">Scroll or press ↓ for more</span></div>
            )}

        </div>

            {notice && <Notice text={notice} onClose={clearNotice} />}

            {sheet === 'tune' && (
                <TuneSheet prefs={prefs} pollsOn={pollsOn} taste={tasteRef.current} onChange={changePrefs}
                    onReset={() => { resetLearning(uid); tasteRef.current = loadTaste(uid); seenRef.current = {}; say('Fresh start. The feed forgot what it learned.'); setSheet(null); void loadAll(); }}
                    onClose={() => setSheet(null)} />
            )}
            {sheet?.menu && (
                <Sheet title="Options" onClose={() => setSheet(null)}>
                    <div className="sw-menu">
                        <button type="button" className="sw-menu-item" onClick={() => { const it = sheet.menu; setSheet(null); actions.less(it); }}>
                            <EyeOff size={18} aria-hidden="true" /> Not interested
                            <span className="ds-small">Fewer cards like this one</span>
                        </button>
                        {sheet.menu.kind === 'idea' && (
                            <button type="button" className="sw-menu-item" onClick={() => { const it = sheet.menu; setSheet(null); actions.openIdea(it); }}>
                                <ExternalLink size={18} aria-hidden="true" /> Open the full idea
                            </button>
                        )}
                        {['idea', 'club', 'task'].includes(sheet.menu.kind) && (
                            <div className="sw-menu-item is-report">
                                <ReportButton
                                    targetType={sheet.menu.kind === 'club' ? 'group' : 'idea'}
                                    targetId={sheet.menu.kind === 'task' ? sheet.menu.data.idea_id : sheet.menu.id}
                                    authorId={sheet.menu.kind === 'idea' ? sheet.menu.data.author_id : null} />
                                <span className="ds-small">{sheet.menu.kind === 'task' ? 'Report the idea this task belongs to' : 'Tell a moderator something is wrong'}</span>
                            </div>
                        )}
                        {sheet.menu.kind === 'person' && (
                            <button type="button" className="sw-menu-item" onClick={() => { const it = sheet.menu; setSheet(null); actions.viewProfile(it.id); }}>
                                <ExternalLink size={18} aria-hidden="true" /> Open profile to report or block
                            </button>
                        )}
                    </div>
                </Sheet>
            )}
            {sheet?.share && (
                <Suspense fallback={null}>
                    <ShareSheet kind="idea" id={sheet.share.id}
                        data={{ ...sheet.share.data, author: sheet.share.data.author, authorAvatar: sheet.share.data.authorAvatar }}
                        isOwner={Boolean(user?.id && user.id === sheet.share.data.author_id)}
                        title="Share this idea"
                        onShared={() => incrementIdeaShares?.(sheet.share.id)}
                        onClose={() => setSheet(null)} />
                </Suspense>
            )}

            {liveIdea && (
                <Suspense fallback={<div className="dimmer-overlay idea-page idea-page-loading" role="status" aria-label="Opening idea" />}>
                    <IdeaDetails idea={liveIdea} onClose={() => setSelectedIdea(null)} initialView={ideaView} />
                </Suspense>
            )}
        </>
    );
}

const TOPIC_STEPS = [
    { id: 'less', label: 'Less' },
    { id: '', label: 'Normal' },
    { id: 'more', label: 'More' },
];

function TuneSheet({ prefs, pollsOn, taste, onChange, onReset, onClose }) {
    const kinds = ['task', 'person', 'club', ...(pollsOn ? ['poll'] : [])];
    const liked = Object.entries(taste?.themes || {}).filter(([, v]) => v > 0.15).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([id]) => THEMES.find((t) => t.id === id)?.label).filter(Boolean);
    const toggleKind = (k) => onChange({ ...prefs, off: prefs.off.includes(k) ? prefs.off.filter((x) => x !== k) : [...prefs.off, k] });
    const setBias = (theme, v) => { const bias = { ...prefs.bias }; if (v) bias[theme] = v; else delete bias[theme]; onChange({ ...prefs, bias }); };
    return (
        <Sheet title="Tune your swipe feed" onClose={onClose}>
            <div className="sw-tune">
                <section>
                    <h3 className="ds-h3">Show me</h3>
                    <p className="ds-small">Ideas are always on.</p>
                    {kinds.map((k) => (
                        <label key={k} className="sw-check">
                            <input type="checkbox" checked={!prefs.off.includes(k)} onChange={() => toggleKind(k)} /> {KIND_LABELS[k]}
                        </label>
                    ))}
                </section>
                <section>
                    <h3 className="ds-h3">Topics</h3>
                    {THEMES.map((t) => (
                        <div key={t.id} className="sw-topic">
                            <span>{t.icon} {t.label}</span>
                            <div className="sw-seg" role="group" aria-label={`${t.label}: how much to show`}>
                                {TOPIC_STEPS.map((s) => (
                                    <button key={s.id || 'normal'} type="button" aria-pressed={(prefs.bias[t.id] || '') === s.id} onClick={() => setBias(t.id, s.id)}>{s.label}</button>
                                ))}
                            </div>
                        </div>
                    ))}
                </section>
                <section>
                    <h3 className="ds-h3">Break reminder</h3>
                    <p className="ds-small">A gentle card that suggests a pause. It comes sooner late at night.</p>
                    <div className="sw-seg is-wide" role="group" aria-label="Break reminder">
                        {[0, 10, 20, 40].map((m) => (
                            <button key={m} type="button" aria-pressed={prefs.breakMinutes === m} onClick={() => onChange({ ...prefs, breakMinutes: m })}>{m ? `${m} min` : 'Off'}</button>
                        ))}
                    </div>
                </section>
                <section>
                    <h3 className="ds-h3">What it learned</h3>
                    <p className="ds-small">
                        Ideas follow the same ranking as For You. On top of that, this feed learns from what you open, vote for, save and skip,
                        {liked.length ? ` and so far it thinks you like ${liked.join(', ')}.` : ' starting with the topics you picked when you joined.'}
                        {' '}What it learns stays on this device.
                    </p>
                    <button type="button" className="ds-btn ds-btn-secondary" onClick={onReset}><RotateCcw size={16} aria-hidden="true" /> Reset what the feed learned</button>
                </section>
            </div>
        </Sheet>
    );
}
