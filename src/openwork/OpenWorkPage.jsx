// Open Work: tasks, missions, gigs, roles and volunteer shifts in one place,
// on the globe and in a list. "Raise your hand" opens the listing on the page
// that already handles claiming, applying and signing up. "My work" holds the
// two-sided Done and the reviews. Wave 1: staff only (the open_work switch).
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Briefcase, ShieldCheck, Flag, Globe2, List as ListGlyph, MapPin, Clock3 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { Page, PageHeader, Tabs, Filters, Card, Chip, Button, Empty, List, Item, Lead, Sheet } from '../redesign/ui';
import {
    WORK_KINDS, THEMES, kindInfo, themeInfo, listOpenWork, openListing, toPin, reportListing,
} from './api';
import MyWork from './MyWork';
import { Msg, KindChip, ThemeChip } from './parts';
import './openwork.css';

const MissionGlobe = lazy(() => import('../components/missions/MissionGlobe'));

const KIND_FILTERS = [{ id: 'all', label: 'All work' }, ...Object.entries(WORK_KINDS).map(([id, k]) => ({ id, label: k.plural }))];
const PLACE_FILTERS = [{ id: 'any', label: 'Anywhere' }, { id: 'local', label: 'In person' }, { id: 'remote', label: 'Remote' }];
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
    const canReport = signedIn && ['mission', 'gig', 'role'].includes(item.kind);
    const send = async () => {
        setBusy(true);
        try {
            await reportListing(item.kind === 'role' ? 'role' : 'mission', item.id, reason, details);
            setMsg({ tone: 'go', text: 'Thanks. Three reports from established members pause a listing until it is checked.' });
            setReporting(false);
        } catch (e) { setMsg({ tone: 'warn', text: e.message }); } finally { setBusy(false); }
    };
    return (
        <Sheet title={item.title} onClose={onClose} footer={(
            <div className="ds-row ds-wrap ow-sheet-foot" style={{ '--gap': '8px', justifyContent: 'space-between' }}>
                {canReport ? <Button kind="ghost" size="sm" onClick={() => setReporting((r) => !r)}><Flag size={14} aria-hidden="true" /> Report</Button> : <span />}
                <Button kind="primary" onClick={() => onRaise(item)}>{item.kind === 'role' ? 'See the role and apply' : item.kind === 'shift' ? 'See the day and sign up' : 'Raise your hand'}</Button>
            </div>
        )}>
            <div className="ow-sheet">
            <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginBottom: 'var(--s3)' }}>
                <KindChip kind={item.kind} />
                <ThemeChip theme={item.theme} />
                {item.is_seed && <Chip>Example</Chip>}
            </div>
            <div className="ow-good" style={{ '--hue': theme?.color || 'var(--c-volunteer)' }}>
                <p className="ow-good-label">The good it does</p>
                <p className="ow-good-text">{item.helps || (theme ? `${theme.label}` : 'Helps the idea or club that posted it')}</p>
            </div>
            {item.summary && <p className="ds-muted" style={{ whiteSpace: 'pre-wrap' }}>{item.summary}</p>}
            <dl className="ow-facts">
                <div><dt>Gives</dt><dd>{item.reward || 'Volunteer'}</dd></div>
                <div><dt>Where</dt><dd>{item.is_remote ? 'Remote' : (item.city || 'In person')}</dd></div>
                {when(item) && <div><dt>When</dt><dd>{when(item)}</dd></div>}
                {item.spots_left != null && <div><dt>Spots left</dt><dd>{item.spots_left}</dd></div>}
                <div><dt>Posted by</dt><dd>{item.poster_name}</dd></div>
            </dl>
            <p className="ow-check"><ShieldCheck size={15} aria-hidden="true" /> Passed the listing checks. Never pay to take part, and keep chats on the site.</p>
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
    const { stateOf } = useFeatures();
    const [tab, setTab] = useState('find');
    const [kind, setKind] = useState('all');
    const [theme, setTheme] = useState('all');
    const [place, setPlace] = useState('any');
    const [view, setView] = useState('globe');
    const [items, setItems] = useState(null);
    const [error, setError] = useState(null);
    const [open, setOpen] = useState(null);
    const [focus, setFocus] = useState(null);

    const load = useCallback(async () => {
        setError(null);
        try { setItems(await listOpenWork()); } catch (e) { setError(e.message); setItems([]); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const shown = useMemo(() => (items || []).filter((w) => (kind === 'all' || w.kind === kind)
        && (theme === 'all' || w.theme === theme)
        && (place === 'any' || (place === 'remote' ? w.is_remote : !w.is_remote))), [items, kind, theme, place]);
    const pins = useMemo(() => shown.filter((w) => w.lat != null && w.lng != null).map(toPin), [shown]);
    const counts = useMemo(() => Object.fromEntries(Object.keys(WORK_KINDS).map((k) => [k, (items || []).filter((w) => w.kind === k).length])), [items]);
    const raise = (w) => { setOpen(null); openListing(w, setCurrentPage); };

    const list = (rows) => (rows.length ? (
        <List>
            {rows.slice(0, 80).map((w) => {
                const k = kindInfo(w.kind);
                const t = themeInfo(w.theme);
                return (
                    <Item key={`${w.kind}-${w.id}`} onClick={() => setOpen(w)}
                        lead={<Lead color={k.color} icon={t?.icon || '✨'} />}
                        title={w.title}
                        meta={(
                            <span className="ow-meta">
                                <span style={{ color: k.color, fontWeight: 700 }}>{k.label}</span>
                                <span>{w.is_remote ? 'Remote' : <><MapPin size={12} aria-hidden="true" /> {w.city}</>}</span>
                                {when(w) && <span><Clock3 size={12} aria-hidden="true" /> {when(w)}</span>}
                                {w.helps && <span className="ow-helps">{w.helps}</span>}
                            </span>
                        )}
                        trailing={<span className="ow-reward">{w.reward}</span>} />
                );
            })}
        </List>
    ) : <Card quiet><Empty icon="🌱" title="Nothing matches yet">Try another kind or theme.</Empty></Card>);

    return (
        <Page className="ow-page">
            <PageHeader icon={Briefcase} eyebrow={stateOf('open_work') === 'staff' ? 'Staff preview' : 'Open Work'}
                title="Do good work, anywhere"
                subtitle="Tasks, missions, volunteer shifts, roles and paid gigs that make things better. Every one is checked for scams and bad-taste posts." />
            <Tabs value={tab} onChange={setTab} style={{ marginBottom: 'var(--s4)' }} tabs={[
                { id: 'find', label: 'Find work', count: items ? items.length : null },
                ...(user ? [{ id: 'mine', label: 'My work' }] : []),
            ]} />
            {tab === 'mine' && user && <MyWork user={user} />}
            {tab === 'find' && (
                <>
                    <div className="ow-toolbar">
                        <Filters options={KIND_FILTERS.map((o) => ({ ...o, label: o.id === 'all' ? o.label : `${o.label} ${counts[o.id] ?? ''}` }))} value={kind} onChange={setKind} />
                        <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                            <Filters options={PLACE_FILTERS} value={place} onChange={setPlace} />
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
                    {items === null ? <p className="ds-muted">Loading…</p> : view === 'globe' ? (
                        <div className="ds-two-col" style={{ '--cols': 'minmax(0, 1fr) 360px' }}>
                            <div className="ow-globe">
                                <Suspense fallback={<div className="ow-globe-wait">Loading the globe…</div>}>
                                    <MissionGlobe pins={pins} focus={focus} height={560} onSelect={(p) => { if (p.work) { setOpen(p.work); setFocus({ lat: p.lat, lng: p.lng, altitude: 0.25 }); } }} />
                                </Suspense>
                                <p className="ds-muted ow-globe-note">Scroll to zoom. Roles, tasks and remote work are in the list.</p>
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
