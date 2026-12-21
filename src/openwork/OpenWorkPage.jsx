// Open Work: tasks, missions, gigs, roles and volunteer shifts in one place,
// on the globe and in a list. "Raise your hand" opens the listing on the page
// that already handles claiming, applying and signing up. "My work" holds the
// two-sided Done and the reviews. Wave 1: staff only (the open_work switch).
// With open_work_outside on, work from other sites joins the list and globe,
// each with its credit and a link back. Search, "Near me", "Fits my skills"
// and "Alert me" (saved searches) help people find the right work.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Briefcase, ShieldCheck, Flag, Globe2, List as ListGlyph, MapPin, Clock3, ExternalLink, Bell, LocateFixed, Sparkles } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { Page, PageHeader, Tabs, Filters, Card, Chip, Button, Empty, List, Item, Lead, Sheet, SearchField } from '../redesign/ui';
import {
    WORK_KINDS, THEMES, kindInfo, themeInfo, listOpenWork, listOutsideWork, openListing, toPin, reportListing, reportOutside,
    saveWorkAlert, kmBetween, matchesWords, skillMatches,
} from './api';
import MyWork from './MyWork';
import { Msg, KindChip, ThemeChip } from './parts';
import './openwork.css';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';

const MissionGlobe = lazy(() => import('../components/missions/MissionGlobe'));

const KIND_FILTERS = [{ id: 'all', label: 'All work' }, ...Object.entries(WORK_KINDS).map(([id, k]) => ({ id, label: k.plural }))];
const PLACE_FILTERS = [{ id: 'any', label: 'Anywhere' }, { id: 'local', label: 'In person' }, { id: 'remote', label: 'Remote' }];
const SORTS = [{ id: 'new', label: 'Newest' }, { id: 'near', label: 'Near me' }, { id: 'skills', label: 'Fits my skills' }];
const FROM_FILTERS = [{ id: 'all', label: 'All sources' }, { id: 'here', label: 'On World of Ideas' }, { id: 'outside', label: 'Other sites' }];
const keyOf = (w) => `${w.outside ? 'x-' : ''}${w.kind}-${w.id}`;
const kmText = (km) => (km < 1 ? 'Under 1 km' : km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);
const REPORT_REASONS = ['Asks for money', 'Looks like a scam', 'Unsafe or harmful', 'Bad taste', 'Shuts people out', 'Something else'];

const when = (w) => {
    if (w.starts_at) return new Date(w.starts_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    if (w.deadline) return `by ${new Date(w.deadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    return null;
};

function WorkSheet({ item, onClose, onRaise, signedIn }) {
    const [reporting, setReporting] = useState(false);
    const [reason, setReason] = useState(REPORT_REASONS[0]);
    const [details, setDetails] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const theme = themeInfo(item.theme);
    const outside = !!item.outside;
    const canReport = signedIn && (outside || ['mission', 'gig', 'role'].includes(item.kind));
    const send = async () => {
        setBusy(true);
        try {
            if (outside) await reportOutside(item.id, reason, details);
            else await reportListing(item.kind === 'role' ? 'role' : 'mission', item.id, reason, details);
            setMsg({ tone: 'go', text: 'Thanks. Three reports from established members pause a listing until it is checked.' });
            setReporting(false);
        } catch (e) { setMsg({ tone: 'warn', text: e.message }); } finally { setBusy(false); }
    };
    return (
        <Sheet title={item.title} onClose={onClose} footer={(
            <div className="ds-row ds-wrap ow-sheet-foot" style={{ '--gap': '8px', justifyContent: 'space-between' }}>
                {canReport ? <Button kind="ghost" size="sm" onClick={() => setReporting((r) => !r)}><Flag size={14} aria-hidden="true" /> Report</Button> : <span />}
                {outside ? (
                    <a className="ds-btn ds-btn-primary" href={item.url} target="_blank" rel="noopener noreferrer nofollow">
                        Open on {item.source_name} <ExternalLink size={14} aria-hidden="true" />
                    </a>
                ) : <Button kind="primary" onClick={() => onRaise(item)}>{item.kind === 'role' ? 'See the role and apply' : item.kind === 'shift' ? 'See the day and sign up' : 'Raise your hand'}</Button>}
            </div>
        )}>
            <div className="ow-sheet">
            <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginBottom: 'var(--s3)' }}>
                <KindChip kind={item.kind} />
                <ThemeChip theme={item.theme} />
                {SHOW_EXAMPLE_LABELS && item.is_seed && <Chip>Example</Chip>}
                {outside && <Chip>From {item.credit}</Chip>}
            </div>
            {outside ? (
                <div className="ow-good ow-outside" style={{ '--hue': theme?.color || 'var(--c-volunteer)' }}>
                    <p className="ow-good-label">Shared from another site</p>
                    <p className="ow-good-text">{item.org_name && item.org_name !== item.credit ? `${item.org_name}, via ${item.credit}` : item.credit}</p>
                </div>
            ) : (
            <div className="ow-good" style={{ '--hue': theme?.color || 'var(--c-volunteer)' }}>
                <p className="ow-good-label">The good it does</p>
                <p className="ow-good-text">{item.helps || (theme ? `${theme.label}` : 'Helps the idea or club that posted it')}</p>
            </div>
            )}
            {item.summary && <p className="ds-muted" style={{ whiteSpace: 'pre-wrap' }}>{item.summary}</p>}
            <dl className="ow-facts">
                <div><dt>Gives</dt><dd>{item.reward || 'Volunteer'}</dd></div>
                <div><dt>Where</dt><dd>{item.is_remote ? 'Remote' : ([item.city, item.country].filter(Boolean).join(', ') || 'In person')}</dd></div>
                {item.km != null && <div><dt>Distance</dt><dd>{kmText(item.km)}</dd></div>}
                {when(item) && <div><dt>When</dt><dd>{when(item)}</dd></div>}
                {item.spots_left != null && <div><dt>Spots left</dt><dd>{item.spots_left}</dd></div>}
                <div><dt>Posted by</dt><dd>{item.poster_name}</dd></div>
            </dl>
            {outside ? (
                <p className="ow-check"><ShieldCheck size={15} aria-hidden="true" /> Passed our scam checks, but you apply on their site, under their rules. Never pay to take part. Your Work Record only counts work done here.</p>
            ) : <p className="ow-check"><ShieldCheck size={15} aria-hidden="true" /> Passed the listing checks. Never pay to take part, and keep chats on the site.</p>}
            {item.kind === 'gig' && <p className="ds-muted" style={{ fontSize: '0.85rem' }}>Pay is settled directly with the poster. World of Ideas never holds it.</p>}
            {reporting && (
                <div className="ow-report">
                    <Filters options={REPORT_REASONS} value={reason} onChange={setReason} />
                    <textarea className="ds-input" rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)}
                        placeholder="What did you notice? (optional)" aria-label="Details" />
                    <Button kind="danger" size="sm" disabled={busy} onClick={send}>Send report</Button>
                </div>
            )}
            {msg && <Msg tone={msg.tone}>{msg.text}</Msg>}
            </div>
        </Sheet>
    );
}

export default function OpenWorkPage() {
    const { user, setCurrentPage } = useAppContext();
    const { stateOf, isOn } = useFeatures();
    const outsideOn = isOn('open_work_outside');
    const [tab, setTab] = useState('find');
    const [kind, setKind] = useState('all');
    const [theme, setTheme] = useState('all');
    const [place, setPlace] = useState('any');
    const [view, setView] = useState('globe');
    const [items, setItems] = useState(null);
    const [error, setError] = useState(null);
    const [open, setOpen] = useState(null);
    const [focus, setFocus] = useState(null);
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState('new');
    const [from, setFrom] = useState('all');
    const [here, setHere] = useState(null);
    const [note, setNote] = useState(null);
    const [savingAlert, setSavingAlert] = useState(false);
    const mySkills = user?.skills || [];

    const load = useCallback(async () => {
        setError(null);
        try {
            const [ours, theirs] = await Promise.all([listOpenWork(), outsideOn ? listOutsideWork().catch(() => []) : []]);
            setItems([...ours, ...theirs]);
        } catch (e) { setError(e.message); setItems([]); }
    }, [outsideOn]);
    useEffect(() => { void load(); }, [load]);

    // "Near me" asks the browser once. The spot stays on this device.
    const pickSort = (id) => {
        setNote(null);
        if (id === 'near' && !here) {
            if (!navigator.geolocation) { setNote({ tone: 'warn', text: 'This browser can\'t share where you are.' }); return; }
            navigator.geolocation.getCurrentPosition(
                (pos) => { setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setSort('near'); },
                () => setNote({ tone: 'warn', text: 'Allow location to sort by distance. It stays on this device.' }),
                { maximumAge: 600000, timeout: 10000 },
            );
            return;
        }
        if (id === 'skills' && !mySkills.length) setNote({ tone: 'go', text: 'Add skills to your profile to see work that fits them.' });
        setSort(id);
    };

    const shown = useMemo(() => {
        const rows = (items || []).filter((w) => (kind === 'all' || w.kind === kind)
            && (theme === 'all' || w.theme === theme)
            && (place === 'any' || (place === 'remote' ? w.is_remote : !w.is_remote))
            && (from === 'all' || (from === 'outside') === !!w.outside)
            && matchesWords(w, query))
            .map((w) => ({
                ...w,
                km: here && w.lat != null && w.lng != null ? kmBetween(here, w) : null,
                fit: skillMatches(w, mySkills),
            }));
        if (sort === 'near') rows.sort((a, b) => (a.km ?? (a.is_remote ? 1e6 : 2e6)) - (b.km ?? (b.is_remote ? 1e6 : 2e6)));
        if (sort === 'skills') rows.sort((a, b) => b.fit - a.fit);
        return rows;
    }, [items, kind, theme, place, from, query, here, sort, mySkills]);

    // Save what's on screen as an alert: one note a day at most when new work matches.
    const alertMe = async () => {
        const bits = [query.trim() ? `“${query.trim()}”` : null, kind !== 'all' ? WORK_KINDS[kind].plural : null, theme !== 'all' ? themeInfo(theme)?.label : null,
            place === 'remote' ? 'Remote' : sort === 'near' && here ? 'Near me' : null].filter(Boolean);
        setSavingAlert(true);
        try {
            await saveWorkAlert({
                name: bits.join(' · ').slice(0, 60) || 'All new work',
                kinds: kind === 'all' ? [] : [kind],
                theme: theme === 'all' ? null : theme,
                place,
                words: query.trim().length >= 2 ? query.trim().slice(0, 60) : null,
                near: sort === 'near' && here && place !== 'remote' ? here : null,
            });
            setNote({ tone: 'go', text: 'Alert saved. You\'ll get one note a day at most when new work matches. Manage alerts in My work.' });
        } catch (e) { setNote({ tone: 'warn', text: e.message }); } finally { setSavingAlert(false); }
    };
    const pins = useMemo(() => shown.filter((w) => w.lat != null && w.lng != null).map(toPin), [shown]);
    const counts = useMemo(() => Object.fromEntries(Object.keys(WORK_KINDS).map((k) => [k, (items || []).filter((w) => w.kind === k).length])), [items]);
    const raise = (w) => { setOpen(null); openListing(w, setCurrentPage); };

    const list = (rows) => (rows.length ? (
        <List>
            {rows.slice(0, 80).map((w) => {
                const k = kindInfo(w.kind);
                const t = themeInfo(w.theme);
                return (
                    <Item key={keyOf(w)} onClick={() => setOpen(w)}
                        lead={<Lead color={k.color} icon={t?.icon || '✨'} />}
                        title={w.title}
                        meta={(
                            <span className="ow-meta">
                                <span style={{ color: k.color, fontWeight: 700 }}>{k.label}</span>
                                <span>{w.is_remote ? 'Remote' : <><MapPin size={12} aria-hidden="true" /> {w.city || w.country || 'In person'}</>}</span>
                                {w.km != null && <span>{kmText(w.km)}</span>}
                                {sort === 'skills' && w.fit > 0 && <span className="ow-fit"><Sparkles size={12} aria-hidden="true" /> Fits {w.fit === 1 ? 'a skill' : `${w.fit} skills`}</span>}
                                {w.outside && <span className="ow-from">From {w.credit}</span>}
                                {when(w) && <span><Clock3 size={12} aria-hidden="true" /> {when(w)}</span>}
                                {w.helps && <span className="ow-helps">{w.helps}</span>}
                            </span>
                        )}
                        trailing={<span className="ow-reward">{w.reward}</span>} />
                );
            })}
        </List>
    ) : <Card quiet><Empty icon="🌱" title="Nothing matches yet">{query ? 'Try fewer words, or save an alert and we\'ll tell you when something comes up.' : 'Try another kind or theme.'}</Empty></Card>);

    return (
        <Page className="ow-page">
            <PageHeader icon={Briefcase} eyebrow={stateOf('open_work') === 'staff' ? 'Staff preview' : 'Open Work'}
                title="Do good work, anywhere"
                subtitle={outsideOn
                    ? 'Tasks, missions, volunteer shifts, roles and paid gigs that make things better, here and from other good sites. Every one is checked for scams and bad-taste posts.'
                    : 'Tasks, missions, volunteer shifts, roles and paid gigs that make things better. Every one is checked for scams and bad-taste posts.'} />
            <Tabs value={tab} onChange={setTab} style={{ marginBottom: 'var(--s4)' }} tabs={[
                { id: 'find', label: 'Find work', count: items ? items.length : null },
                ...(user ? [{ id: 'mine', label: 'My work' }] : []),
            ]} />
            {tab === 'mine' && user && <MyWork user={user} />}
            {tab === 'find' && (
                <>
                    <div className="ow-search">
                        <SearchField value={query} onChange={setQuery} placeholder="Search work: words, skills, places" />
                        <Filters options={SORTS.map((o) => ({ ...o, label: o.id === 'near' ? <><LocateFixed size={14} aria-hidden="true" /> {o.label}</> : o.id === 'skills' ? <><Sparkles size={14} aria-hidden="true" /> {o.label}</> : o.label }))} value={sort} onChange={pickSort} />
                        {user && <Button kind="secondary" size="sm" disabled={savingAlert} onClick={alertMe}><Bell size={14} aria-hidden="true" /> Alert me</Button>}
                    </div>
                    <div className="ow-toolbar">
                        <Filters options={KIND_FILTERS.map((o) => ({ ...o, label: o.id === 'all' ? o.label : `${o.label} ${counts[o.id] ?? ''}` }))} value={kind} onChange={setKind} />
                        <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                            <Filters options={PLACE_FILTERS} value={place} onChange={setPlace} />
                            {outsideOn && <Filters options={FROM_FILTERS} value={from} onChange={setFrom} />}
                            <Filters options={[{ id: 'globe', label: <><Globe2 size={14} aria-hidden="true" /> Globe</> }, { id: 'list', label: <><ListGlyph size={14} aria-hidden="true" /> List</> }]} value={view} onChange={setView} />
                        </div>
                    </div>
                    <div className="ow-themes" role="group" aria-label="Themes">
                        <button type="button" aria-pressed={theme === 'all'} onClick={() => setTheme('all')}>Every theme</button>
                        {THEMES.map((t) => (
                            <button key={t.id} type="button" aria-pressed={theme === t.id} style={{ '--hue': t.color }} onClick={() => setTheme(theme === t.id ? 'all' : t.id)}>
                                <span aria-hidden="true">{t.icon}</span> {t.label}
                            </button>
                        ))}
                    </div>
                    <Msg tone="warn">{error}</Msg>
                    {note && <Msg tone={note.tone}>{note.text}</Msg>}
                    {items === null ? <p className="ds-muted">Loading…</p> : view === 'globe' ? (
                        <div className="ds-two-col" style={{ '--cols': 'minmax(0, 1fr) 360px' }}>
                            <div className="ow-globe">
                                <Suspense fallback={<div className="ow-globe-wait">Loading the globe…</div>}>
                                    <MissionGlobe pins={pins} focus={focus} height={560} onSelect={(p) => { if (p.work) { setOpen(p.work); setFocus({ lat: p.lat, lng: p.lng, altitude: 0.25 }); } }} />
                                </Suspense>
                                <p className="ds-muted ow-globe-note">Scroll to zoom. Roles, tasks and remote work are in the list.{outsideOn ? ' Pins from other sites link back to them.' : ''}</p>
                            </div>
                            <div className="ow-side">{list(shown)}</div>
                        </div>
                    ) : list(shown)}
                </>
            )}
            {open && <WorkSheet item={open} signedIn={!!user} onClose={() => setOpen(null)} onRaise={raise} />}
        </Page>
    );
}
