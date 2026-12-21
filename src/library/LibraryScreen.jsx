// The Library: flagship plans with full blueprints and financials, open
// inventions and blueprints, guides, city planning tools, data, and app briefs
// to build with TribeCode. "For you" orders it by what the member is here to do,
// the themes they follow, their profile skills and the ideas they back.
//
// Links: /?page=library, /?page=library&plan=<slug>, /?page=library&item=<id>
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Library as LibraryIcon, SlidersHorizontal, Plus, ArrowLeft, Sparkles } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import { Page, PageHeader, Tabs, Button, SearchField, Filters, Empty, Notice, Section } from '../redesign/ui';
import useOpenIdea from '../redesign/useOpenIdea';
import { THEMES, getCategory, getTheme } from '../data/categories';
import { FLAGSHIPS, getFlagship } from '../data/library/flagships';
import { LIBRARY, getLibraryEntry } from '../data/library/entries';
import { planSummary, money } from '../utils/planMath';
import { LENSES, rankForYou, activityThemes, matchesSearch } from '../utils/libraryForYou';
import FlagshipPlan from './FlagshipPlan';
import { ItemCard, ItemSheet, TuneForYou, SuggestForm, ReviewQueue } from './LibraryParts';
import * as api from './api';
import './library.css';
import { askToJoin } from '../auth/joinPrompt';

const FLAGSHIP_ITEMS = FLAGSHIPS.map((p) => ({
    id: `plan:${p.slug}`, kind: 'flagship', slug: p.slug, title: p.title, summary: p.tagline, themes: [p.theme],
    audiences: p.audiences, level: 'start', weight: 3, tags: p.tags, icon: p.icon, invention: p.kind === 'invention',
    place: p.place.split(/[:(]/)[0].trim(), raise: money(planSummary(p).raise, { compact: true }),
}));

const TABS = [
    { id: 'foryou', label: 'For you' },
    { id: 'flagships', label: 'Flagship plans', kinds: ['flagship'] },
    { id: 'inventions', label: 'Inventions', kinds: ['invention'], flagshipInventions: true },
    { id: 'guides', label: 'Guides and blueprints', kinds: ['guide', 'blueprint', 'course'] },
    { id: 'planning', label: 'City planning', kinds: ['planning'] },
    { id: 'tools', label: 'Tools and data', kinds: ['tool', 'data'] },
    { id: 'builds', label: 'Build with TribeCode', kinds: ['build'] },
    { id: 'saved', label: 'Saved' },
];

const readParam = (k) => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(k));
const setParams = (params) => {
    const url = new URL(window.location.href);
    ['plan', 'item'].forEach((k) => url.searchParams.delete(k));
    url.searchParams.set('page', 'library');
    Object.entries(params).forEach(([k, v]) => { if (v) url.searchParams.set(k, v); });
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
};

export default function LibraryScreen() {
    const { user, ideas, votedIdeaIds, savedIdeaIds, canModerate, setDraftTitle, setIsFormOpen } = useAppContext();
    const openIdea = useOpenIdea();
    const [tab, setTab] = useState('foryou');
    const [query, setQuery] = useState('');
    const [theme, setTheme] = useState('all');
    const [prefs, setPrefs] = useState({ lenses: [], themes: [] });
    const [saves, setSaves] = useState(() => new Set());
    const [opened, setOpened] = useState(() => api.loadOpened());
    const [suggestions, setSuggestions] = useState([]);
    const [planSlug, setPlanSlug] = useState(() => (getFlagship(readParam('plan')) ? readParam('plan') : null));
    const [itemId, setItemId] = useState(() => readParam('item'));
    const [sheet, setSheet] = useState(null);
    const [shown, setShown] = useState(18);
    const [notice, setNotice] = useState('');

    // Site search opens a plan or item while this page may already be showing.
    useEffect(() => {
        const onOpen = () => {
            const slug = readParam('plan');
            const id = readParam('item');
            if (slug && getFlagship(slug)) { setItemId(null); setPlanSlug(slug); api.markOpened(`plan:${slug}`); window.scrollTo(0, 0); } else if (id) { setPlanSlug(null); setItemId(id); api.markOpened(id); }
        };
        window.addEventListener('woi-open-library', onOpen);
        return () => window.removeEventListener('woi-open-library', onOpen);
    }, []);

    useEffect(() => {
        let live = true;
        api.loadPrefs(user?.id).then((p) => live && setPrefs(p));
        api.loadSaves(user?.id).then((s) => live && setSaves(s));
        api.loadSuggestions().then((s) => live && setSuggestions(s));
        return () => { live = false; };
    }, [user?.id]);

    const approved = useMemo(() => suggestions.filter((s) => s.status === 'approved').map(api.suggestionToItem), [suggestions]);
    const pending = useMemo(() => suggestions.filter((s) => s.status === 'pending'), [suggestions]);
    const mine = useMemo(() => suggestions.filter((s) => user && s.user_id === user.id && s.status !== 'approved'), [suggestions, user]);
    const all = useMemo(() => [...FLAGSHIP_ITEMS, ...LIBRARY, ...approved], [approved]);
    const byId = useMemo(() => Object.fromEntries(all.map((i) => [i.id, i])), [all]);

    const themeCounts = useMemo(() => activityThemes({
        ideas: ideas || [], votedIds: votedIdeaIds || [], savedIds: savedIdeaIds || [], authorId: user?.id,
        themeOf: (idea) => getCategory(idea.category || idea.type)?.theme,
    }), [ideas, votedIdeaIds, savedIdeaIds, user?.id]);

    const ranked = useMemo(() => rankForYou(all, prefs, { profile: user, themeCounts, savedIds: saves, openedIds: opened },
        { themeLabel: (t) => getTheme(t)?.label || t }), [all, prefs, user, themeCounts, saves, opened]);
    const reasonsById = useMemo(() => Object.fromEntries(ranked.map((r) => [r.item.id, r.reasons])), [ranked]);

    const filter = useCallback((items) => items.filter((i) => (theme === 'all' || (i.themes || []).includes(theme)) && matchesSearch(i, query)), [theme, query]);

    const list = useMemo(() => {
        const t = TABS.find((x) => x.id === tab);
        if (tab === 'foryou') return filter(ranked.map((r) => r.item));
        if (tab === 'saved') return filter(all.filter((i) => saves.has(i.id)));
        const items = all.filter((i) => t.kinds.includes(i.kind) || (t.flagshipInventions && i.kind === 'flagship' && i.invention));
        // Inside a tab, still put the member's best matches first.
        const order = Object.fromEntries(ranked.map((r, n) => [r.item.id, n]));
        return filter(items).sort((a, b) => (order[a.id] ?? 999) - (order[b.id] ?? 999));
    }, [tab, ranked, all, saves, filter]);

    const openPlan = (slug) => { setItemId(null); setPlanSlug(slug); setParams({ plan: slug }); window.scrollTo(0, 0); api.markOpened(`plan:${slug}`); };
    const closePlan = () => { setPlanSlug(null); setParams({}); setOpened(api.loadOpened()); };
    const openItem = (item) => {
        if (item.kind === 'flagship') return openPlan(item.slug);
        setItemId(item.id); setParams({ item: item.id }); api.markOpened(item.id);
        return undefined;
    };
    const closeItem = () => { setItemId(null); setParams({}); setOpened(api.loadOpened()); };

    const toggleSave = async (id) => {
        const on = !saves.has(id);
        setSaves((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
        try { await api.toggleSave(user?.id, id, on); } catch (e) { setNotice(e.message); }
    };
    const savePrefs = async (p) => { setPrefs(p); try { await api.savePrefs(user?.id, p); } catch (e) { setNotice(e.message); } };
    const quickLens = (id) => savePrefs({ ...prefs, lenses: prefs.lenses.includes(id) ? prefs.lenses.filter((x) => x !== id) : [...prefs.lenses, id].slice(-4) });

    const openIdeaFor = async (plan) => {
        let idea = (ideas || []).find((i) => String(i.title || '').toLowerCase() === plan.ideaTitle.toLowerCase());
        if (!idea) {
            const { data } = await supabase.from('ideas').select('*').eq('title', plan.ideaTitle).limit(1).maybeSingle();
            idea = data || null;
        }
        if (!idea || !(await openIdea(idea))) setNotice('That idea is not on the site yet. Post it from the plan to get it started.');
    };
    const postIdea = (item) => {
        if (!user) { askToJoin('Join to post your idea. It’s free.'); return; }
        setDraftTitle?.(item.title); setIsFormOpen?.(true);
    };

    // ---- a single flagship plan
    const plan = planSlug ? getFlagship(planSlug) : null;
    if (plan) {
        return (
            <Page className="lib-page">
                <Button kind="ghost" size="sm" onClick={closePlan} style={{ marginBottom: 'var(--s3)' }}><ArrowLeft size={16} aria-hidden="true" /> Library</Button>
                <FlagshipPlan plan={plan} saved={saves.has(`plan:${plan.slug}`)} onToggleSave={() => toggleSave(`plan:${plan.slug}`)} onOpenIdea={() => openIdeaFor(plan)} />
                <Notice text={notice} onClose={() => setNotice('')} />
            </Page>
        );
    }

    const item = itemId ? (byId[itemId] || getLibraryEntry(itemId)) : null;
    const tabs = [
        ...TABS.map((t) => (t.id === 'saved' ? { ...t, count: saves.size || null } : t)),
        ...(canModerate ? [{ id: 'review', label: 'Review', count: pending.length || null }] : []),
    ];
    const flagshipPicks = tab === 'foryou' && !query && theme === 'all' ? ranked.filter((r) => r.item.kind === 'flagship').slice(0, 3) : [];
    const rest = flagshipPicks.length ? list.filter((i) => !flagshipPicks.some((f) => f.item.id === i.id)) : list;
    const noPrefs = !prefs.lenses.length && !prefs.themes.length;

    return (
        <Page className="lib-page">
            <PageHeader icon={LibraryIcon} title="Library"
                subtitle="Flagship plans with blueprints and budgets, open inventions, guides and tools for building a fairer, greener world. Free to use and fork."
                actions={(
                    <>
                        <Button size="sm" onClick={() => setSheet('tune')}><SlidersHorizontal size={15} aria-hidden="true" /> Tune For You</Button>
                        {user && <Button size="sm" kind="ghost" onClick={() => setSheet('suggest')}><Plus size={15} aria-hidden="true" /> Suggest</Button>}
                    </>
                )} />

            <div className="lib-controls">
                <SearchField value={query} onChange={(v) => { setQuery(v); setShown(18); }} placeholder="Search plans, inventions, guides, tools" />
                <Filters options={[{ id: 'all', label: 'All themes' }, ...THEMES.map((t) => ({ id: t.id, label: t.label }))]} value={theme} onChange={(v) => { setTheme(v); setShown(18); }} />
            </div>
            <Tabs tabs={tabs} value={tab} onChange={(t) => { setTab(t); setShown(18); }} style={{ margin: 'var(--s3) 0 var(--s4)' }} />

            {tab === 'foryou' && noPrefs && (
                <div className="lib-onboard" data-tone="library">
                    <p><Sparkles size={16} aria-hidden="true" /> <strong>What brings you here?</strong> Tap one or two and the Library reorders itself.</p>
                    <div className="lib-pick">
                        {LENSES.map((l) => <button key={l.id} type="button" aria-pressed={prefs.lenses.includes(l.id)} onClick={() => quickLens(l.id)}><span aria-hidden="true">{l.icon}</span>{l.short}</button>)}
                    </div>
                </div>
            )}
            {tab === 'foryou' && !noPrefs && (
                <p className="ds-small lib-tuned">Tuned for {[...prefs.lenses.map((id) => LENSES.find((l) => l.id === id)?.short), ...prefs.themes.map((t) => getTheme(t)?.label)].filter(Boolean).join(', ')}. <button type="button" className="ds-link" onClick={() => setSheet('tune')}>Change</button></p>
            )}

            {tab === 'review' ? (
                <ReviewQueue rows={pending} onDecide={async (id, d) => {
                    try { await api.reviewSuggestion(id, d); setSuggestions(await api.loadSuggestions()); } catch (e) { setNotice(e.message); }
                }} />
            ) : (
                <>
                    {flagshipPicks.length > 0 && (
                        <Section title="Flagship plans for you" tone="library">
                            <div className="ds-grid" style={{ '--min': '260px' }}>
                                {flagshipPicks.map(({ item: i, reasons }) => (
                                    <ItemCard key={i.id} item={i} reasons={reasons} saved={saves.has(i.id)} onOpen={() => openItem(i)} onToggleSave={() => toggleSave(i.id)} />
                                ))}
                            </div>
                        </Section>
                    )}
                    {tab === 'builds' && (
                        <p className="ds-muted" style={{ marginTop: 0 }}>Apps the flagship plans need. Pick one, start a tribe on TribeCode, build it with friends and their AIs, and post it back here open source.</p>
                    )}
                    {tab === 'saved' && mine.length > 0 && (
                        <Section title="Your suggestions">
                            <ul className="lib-list">{mine.map((s) => <li key={s.id}>{s.title} · {s.status === 'pending' ? 'waiting for review' : 'not added'}{s.review_note ? ` (${s.review_note})` : ''}</li>)}</ul>
                        </Section>
                    )}
                    <Section title={flagshipPicks.length ? 'Picked for you' : null}>
                        {rest.length === 0 ? (
                            <Empty icon="🔎" title={tab === 'saved' ? 'Nothing saved yet' : 'Nothing matches'}>
                                {tab === 'saved' ? 'Tap the bookmark on anything to keep it here.' : 'Try another theme or fewer words.'}
                            </Empty>
                        ) : (
                            <div className="ds-grid" style={{ '--min': '260px' }}>
                                {rest.slice(0, shown).map((i) => (
                                    <ItemCard key={i.id} item={i} reasons={tab === 'foryou' ? reasonsById[i.id] : null} saved={saves.has(i.id)} onOpen={() => openItem(i)} onToggleSave={() => toggleSave(i.id)} />
                                ))}
                            </div>
                        )}
                        {rest.length > shown && <div style={{ textAlign: 'center', marginTop: 'var(--s4)' }}><Button onClick={() => setShown((n) => n + 18)}>Show more ({rest.length - shown})</Button></div>}
                    </Section>
                </>
            )}

            {item && <ItemSheet item={item} saved={saves.has(item.id)} onToggleSave={() => toggleSave(item.id)} onClose={closeItem} onOpenPlan={openPlan} onPostIdea={postIdea} />}
            {sheet === 'tune' && <TuneForYou prefs={prefs} onSave={savePrefs} onClose={() => setSheet(null)} signedIn={!!user} />}
            {sheet === 'suggest' && <SuggestForm onClose={() => setSheet(null)} onSubmit={async (f) => { await api.suggestResource(f); setSuggestions(await api.loadSuggestions()); }} />}
            <Notice text={notice} onClose={() => setNotice('')} />
        </Page>
    );
}
