// The shared events calendar: club meetings and calls, volunteer days and mission
// deadlines in one month view or list. Used as its own page and, with a groupId,
// as a club's Calendar tab.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Plus, List as ListIcon, LayoutGrid } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../features';
import { Page, PageHeader, Button, Empty, Notice } from '../../redesign/ui';
import { openShell } from '../../redesign/AppShell';
import EntrySheet from './EntrySheet';
import EntryForm from './EntryForm';
import {
    SOURCES, ENTRY_KINDS, OPEN_CAL_KEY, listFeed, getEntry, listSchedulableSpaces, downloadIcs,
    startOfDay, addDays, sameDay, dayKey, monthGrid, timeLabel, whereLabel, ownerLabel, sourceLabel,
} from './api';
import { kindInfo } from '../volunteer/api';
import './calendar.css';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SOURCE_FEATURE = { calendar: null, volunteer: 'volunteer_days', mission: 'missions_globe' };
const isPhone = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 720px)').matches;
const peekOpen = () => { try { return localStorage.getItem(OPEN_CAL_KEY) || null; } catch { return null; } };
const clearOpen = () => { try { localStorage.removeItem(OPEN_CAL_KEY); } catch { /* private mode */ } };

export const emojiFor = (row) => {
    if (row.source === 'volunteer') return kindInfo(row.kind)?.emoji || '🙌';
    if (row.source === 'mission') return '🎯';
    return ENTRY_KINDS[row.kind]?.emoji || '🗓️';
};

const Pill = ({ row, onOpen }) => (
    <button type="button" className={`cal-pill${row.status === 'review' ? ' is-review' : ''}`} data-tone={SOURCES[row.source].tone}
        onClick={(e) => { e.stopPropagation(); onOpen(row); }} title={`${timeLabel(row)} · ${row.title}`}>
        <span className="cal-swatch" aria-hidden="true" />
        <span>{row.all_day || row.source === 'mission' ? '' : `${timeLabel(row)} `}{row.title}</span>
    </button>
);

const EntryRow = ({ row, onOpen, showOwner = true }) => (
    <button type="button" className="cal-entry" data-tone={SOURCES[row.source].tone} onClick={() => onOpen(row)}>
        <span className="cal-entry-time">{timeLabel(row)}</span>
        <span className="cal-entry-bar" aria-hidden="true" />
        <span style={{ minWidth: 0 }}>
            <span className="cal-entry-title"><span aria-hidden="true">{emojiFor(row)} </span>{row.title}</span>
            <span className="cal-entry-meta" style={{ display: 'block' }}>
                {sourceLabel(row)}{showOwner && ownerLabel(row) ? ` · ${ownerLabel(row)}` : ''}{whereLabel(row) ? ` · ${whereLabel(row)}` : ''}
                {row.status === 'review' ? ' · Waiting for review' : ''}
            </span>
        </span>
        <span className="cal-entry-side">
            {row.source === 'mission' ? `${row.going}/${row.spots} taken` : `${row.going}${row.spots ? `/${row.spots}` : ''} going`}
            {row.my_status && row.my_status !== 'no' ? <><br /><b>You: {row.my_status}</b></> : null}
        </span>
    </button>
);

const Agenda = ({ rows, onOpen, showOwner, emptyText }) => {
    const days = useMemo(() => {
        const map = new Map();
        rows.forEach((r) => {
            const k = dayKey(new Date(r.starts_at));
            if (!map.has(k)) map.set(k, { date: new Date(r.starts_at), rows: [] });
            map.get(k).rows.push(r);
        });
        return [...map.values()];
    }, [rows]);
    if (!days.length) return <Empty icon="🗓️" title="Nothing on the calendar here yet">{emptyText}</Empty>;
    const today = new Date();
    return (
        <div className="cal-agenda">
            {days.map((d) => (
                <section key={dayKey(d.date)} className="cal-day">
                    <h3>
                        <b>{sameDay(d.date, today) ? 'Today' : sameDay(d.date, addDays(today, 1)) ? 'Tomorrow' : d.date.toLocaleDateString(undefined, { weekday: 'long' })}</b>
                        {' · '}{d.date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}
                    </h3>
                    {d.rows.map((r) => <EntryRow key={r.item_key} row={r} onOpen={onOpen} showOwner={showOwner} />)}
                </section>
            ))}
        </div>
    );
};

const MonthGrid = ({ month, rows, selected, onSelect, onOpen }) => {
    const byDay = useMemo(() => {
        const map = {};
        rows.forEach((r) => { const k = dayKey(new Date(r.starts_at)); (map[k] = map[k] || []).push(r); });
        return map;
    }, [rows]);
    const today = new Date();
    return (
        <div className="cal-grid" role="grid" aria-label={month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}>
            {DOW.map((d) => <div key={d} className="cal-dow" role="columnheader">{d}</div>)}
            {monthGrid(month).map((day) => {
                const list = byDay[dayKey(day)] || [];
                const label = `${day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}: ${list.length ? `${list.length} on the calendar` : 'nothing on'}`;
                return (
                    <div key={dayKey(day)} role="gridcell" tabIndex={0} aria-label={label} aria-selected={selected && sameDay(day, selected)}
                        className={['cal-cell', day.getMonth() !== month.getMonth() && 'is-out', sameDay(day, today) && 'is-today', selected && sameDay(day, selected) && 'is-selected'].filter(Boolean).join(' ')}
                        onClick={() => onSelect(day)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(day); } }}>
                        <span className="cal-daynum">{day.getDate()}</span>
                        {list.slice(0, 3).map((r) => <Pill key={r.item_key} row={r} onOpen={onOpen} />)}
                        {list.length > 3 && <span className="cal-more">+{list.length - 3} more</span>}
                        {list.length > 0 && (
                            <span className="cal-dots" aria-hidden="true">
                                {list.slice(0, 4).map((r) => <span key={r.item_key} className="cal-swatch" data-tone={SOURCES[r.source].tone} />)}
                            </span>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default function CalendarPage({ groupId = null, groupName = '', embedded = false }) {
    const { user, setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    const sourcesOn = Object.keys(SOURCES).filter((s) => isOn(SOURCE_FEATURE[s]));
    const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
    const [view, setView] = useState(() => (isPhone() || embedded ? 'list' : 'month'));
    const [scope, setScope] = useState('all');
    const [hidden, setHidden] = useState([]);
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [selected, setSelected] = useState(null);
    const [open, setOpen] = useState(null);
    const [focusId, setFocusId] = useState(peekOpen);
    const [spaces, setSpaces] = useState([]);
    const [editing, setEditing] = useState(null); // { entry? } or { preset }
    const [notice, setNotice] = useState('');
    const [reloadKey, setReloadKey] = useState(0);
    const reload = useCallback(() => setReloadKey((k) => k + 1), []);

    // /?cal=<id> links.
    useEffect(() => {
        clearOpen();
        const onOpen = () => { const id = peekOpen(); clearOpen(); if (id) setFocusId(id); };
        window.addEventListener('woi-open-cal', onOpen);
        return () => window.removeEventListener('woi-open-cal', onOpen);
    }, []);
    useEffect(() => {
        if (!focusId) return undefined;
        let active = true;
        getEntry(focusId).then((r) => {
            if (!active) return;
            if (r) { setOpen(r); const d = new Date(r.starts_at); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(startOfDay(d)); }
            else setNotice('That calendar entry was cancelled or is no longer visible.');
            setFocusId(null);
        }).catch(() => { if (active) setFocusId(null); });
        return () => { active = false; };
    }, [focusId]);

    useEffect(() => {
        let active = true;
        if (!user) { setSpaces([]); return undefined; }
        listSchedulableSpaces().then((s) => { if (active) setSpaces(s); }).catch(() => { if (active) setSpaces([]); });
        return () => { active = false; };
    }, [user, reloadKey]);
    const canAdd = groupId ? spaces.some((s) => s.kind === 'club' && s.id === groupId) : spaces.length > 0;

    // Month view loads the visible 6 weeks; the list loads 60 days from the start of the month (or today).
    const range = useMemo(() => {
        if (view === 'month') { const grid = monthGrid(month); return { from: grid[0], to: addDays(grid[41], 1) }; }
        const now = startOfDay(new Date());
        const from = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth() ? now : month;
        return { from, to: addDays(from, 60) };
    }, [view, month]);
    const activeSources = sourcesOn.filter((s) => !hidden.includes(s));

    useEffect(() => {
        let active = true;
        setError('');
        if (!activeSources.length) { setRows([]); return undefined; }
        listFeed({ ...range, scope: groupId ? 'all' : scope, groupId, sources: activeSources })
            .then((r) => { if (active) setRows(r); })
            .catch((e) => { if (active) { setRows([]); setError(e.message); } });
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [range.from.getTime(), range.to.getTime(), scope, groupId, activeSources.join(','), reloadKey]);

    const goMonth = (n) => { setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1)); setSelected(null); };
    const goToday = () => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(startOfDay(d)); };
    const toggleSource = (s) => setHidden((h) => (h.includes(s) ? h.filter((x) => x !== s) : [...h, s]));
    const dayRows = selected && rows ? rows.filter((r) => sameDay(new Date(r.starts_at), selected)) : null;

    const startAdd = () => {
        if (!user) { openShell('signup'); return; }
        setEditing({ preset: { groupId, date: selected } });
    };
    const openItemPage = (row) => {
        try {
            if (row.source === 'volunteer') { localStorage.setItem('woi_open_event_id', row.source_id); setCurrentPage('volunteer'); }
            if (row.source === 'mission') { localStorage.setItem('woi_open_mission_id', row.source_id); setCurrentPage('missions'); }
        } catch { /* private mode */ }
        window.scrollTo(0, 0);
    };
    const openClub = (id) => { try { localStorage.setItem('woi_open_club_id', id); } catch { /* */ } setCurrentPage('groups'); window.scrollTo(0, 0); };

    const monthLabel = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const body = (
        <>
            <div className="cal-toolbar">
                <div className="cal-month-nav">
                    <Button size="sm" kind="ghost" onClick={() => goMonth(-1)} aria-label="Previous month"><ChevronLeft size={16} /></Button>
                    <h2 className="cal-month-title" aria-live="polite">{monthLabel}</h2>
                    <Button size="sm" kind="ghost" onClick={() => goMonth(1)} aria-label="Next month"><ChevronRight size={16} /></Button>
                    <Button size="sm" onClick={goToday}>Today</Button>
                </div>
                <span className="cal-grow" />
                <div className="cal-month-nav" role="group" aria-label="View">
                    <Button size="sm" kind={view === 'month' ? 'primary' : 'ghost'} aria-pressed={view === 'month'} onClick={() => setView('month')}><LayoutGrid size={14} /> Month</Button>
                    <Button size="sm" kind={view === 'list' ? 'primary' : 'ghost'} aria-pressed={view === 'list'} onClick={() => setView('list')}><ListIcon size={14} /> List</Button>
                </div>
            </div>
            <div className="cal-toolbar">
                {!groupId && user && (
                    <div className="cal-month-nav" role="group" aria-label="Whose calendar">
                        <Button size="sm" kind={scope === 'all' ? 'primary' : 'ghost'} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>Everything</Button>
                        <Button size="sm" kind={scope === 'mine' ? 'primary' : 'ghost'} aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>My calendar</Button>
                    </div>
                )}
                {sourcesOn.length > 1 && (
                    <div className="cal-sources" role="group" aria-label="Show">
                        {sourcesOn.map((s) => (
                            <button key={s} type="button" className="cal-source" data-tone={SOURCES[s].tone} aria-pressed={!hidden.includes(s)} onClick={() => toggleSource(s)}>
                                <span className="cal-swatch" aria-hidden="true" />{SOURCES[s].plural}
                            </button>
                        ))}
                    </div>
                )}
            </div>
            {error && <p className="cal-error" role="alert">{error}</p>}
            {rows === null ? <div className="ds-muted">Loading the calendar…</div> : view === 'month' ? (
                <>
                    <MonthGrid month={month} rows={rows} selected={selected} onSelect={setSelected} onOpen={setOpen} />
                    {dayRows && (
                        <div style={{ marginTop: 'var(--s4)' }}>
                            <Agenda rows={dayRows} onOpen={setOpen} showOwner={!groupId}
                                emptyText={canAdd ? 'Nothing on this day. Add something for your club.' : 'Nothing on this day.'} />
                        </div>
                    )}
                </>
            ) : (
                <Agenda rows={rows} onOpen={setOpen} showOwner={!groupId}
                    emptyText={scope === 'mine' ? 'Join a club, sign up for a volunteer day or take a mission, and it shows up here.' : 'Club leads can add meetings, calls and workshops.'} />
            )}
            {open && (
                <EntrySheet row={open} onClose={() => setOpen(null)} onChanged={(msg) => { if (msg) setNotice(msg); reload(); }}
                    onEdit={(entry) => { setOpen(null); setEditing({ entry }); }} onOpenPage={openItemPage} onOpenClub={groupId ? null : openClub} />
            )}
            {editing && (
                <EntryForm entry={editing.entry} preset={editing.preset} spaces={spaces} onClose={() => setEditing(null)}
                    onSaved={(saved, msg) => { setEditing(null); setNotice(msg); reload(); if (saved) { const d = new Date(saved.starts_at); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(startOfDay(d)); } }} />
            )}
            <Notice text={notice} onClose={() => setNotice('')} />
        </>
    );

    const actions = (
        <>
            {rows && rows.length > 0 && (
                <Button onClick={() => downloadIcs(rows, groupName ? `${groupName} calendar` : `world-of-ideas ${monthLabel}`)}
                    aria-label="Add everything shown to my calendar" title="Add everything shown to my calendar (.ics file)">
                    <Download size={15} /><span className="cal-hide-phone"> Add these to my calendar</span>
                </Button>
            )}
            {canAdd && <Button kind="primary" onClick={startAdd}><Plus size={15} /> Add to calendar</Button>}
        </>
    );

    if (embedded) {
        return (
            <div>
                <div className="ds-row ds-wrap" style={{ '--gap': '8px', justifyContent: 'flex-end', marginBottom: 'var(--s3)' }}>{actions}</div>
                {body}
            </div>
        );
    }
    return (
        <Page>
            <PageHeader icon={CalendarDays} eyebrow="Calendar" title="What's on"
                subtitle="Club meetings and calls, volunteer days and mission deadlines, all in one place."
                actions={actions} />
            {body}
        </Page>
    );
}
