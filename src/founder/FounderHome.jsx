import React, { useCallback, useEffect, useState } from 'react';
import FounderInbox from './FounderInbox';
import { AskPanel, NotesPanel, LibraryPanel, PitchPanel, SuggestionsPanel, Markdownish, QuickNote, AskBox } from './HomePanels';
import LaunchPanel from './LaunchPanel';
import AiPanel from './AiPanel';
import TeamPanel from './TeamPanel';
import OversightPanel from './OversightPanel';
import { dollars, fetchSnapshot } from './homeApi';
import './founder.css';
import './home.css';

const TABS = [
    { id: 'today', label: 'Today' },
    { id: 'yes', label: 'Waiting for your yes' },
    { id: 'oversight', label: 'Oversight' },
    { id: 'team', label: 'Team' },
    { id: 'ask', label: 'Ask Claude' },
    { id: 'ideas', label: 'My ideas' },
    { id: 'library', label: 'Library' },
    { id: 'pitch', label: 'The pitch' },
    { id: 'launch', label: 'Launch' },
    { id: 'ai', label: 'AI spend' },
];

const greeting = () => {
    const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Phoenix', hour: 'numeric', hour12: false }).format(new Date()));
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

// The overseer screen for admins: today's picture, the feed of everything
// waiting, Claude's suggestions, the ask box, private notes, the docs library,
// the pitch, launch controls and AI spend. Claude suggests; people decide.
// Links like /?founder=team (from a notification) open a tab here.
export const OPEN_FOUNDER_TAB_KEY = 'woi_open_founder_tab';
const takeOpenTab = () => {
    try {
        const t = localStorage.getItem(OPEN_FOUNDER_TAB_KEY);
        localStorage.removeItem(OPEN_FOUNDER_TAB_KEY);
        return TABS.some((x) => x.id === t) ? t : null;
    } catch { return null; }
};

const FounderHome = ({ onOpenTab, openableTabs = [], name, initialTab = 'today' }) => {
    const [tab, setTab] = useState(() => takeOpenTab() || (TABS.some((t) => t.id === initialTab) ? initialTab : 'today'));
    const [snap, setSnap] = useState(null);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        const res = await fetchSnapshot();
        if (res.success) { setSnap(res.data); setError(''); } else setError(res.reason);
    }, []);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => {
        const onOpen = () => { const t = takeOpenTab(); if (t) { setTab(t); window.scrollTo?.(0, 0); } };
        window.addEventListener('woi-open-founder-tab', onOpen);
        return () => window.removeEventListener('woi-open-founder-tab', onOpen);
    }, []);

    const pending = Number(snap?.ai?.pending || 0);
    const offers = Number(snap?.team?.new || 0);
    const checksDue = Number(snap?.checks_due || 0);
    const counts = { yes: pending, team: offers, oversight: checksDue, ideas: Number(snap?.notes_open || 0) };
    const go = (t) => { setTab(t); window.scrollTo?.(0, 0); };

    return (
        <section className="fh" aria-labelledby="fh-title">
            <header className="fh-head">
                <div>
                    <div className="fh-eyebrow">Founder home</div>
                    <h2 id="fh-title" className="fh-title">{greeting()}{name ? `, ${name}` : ''}.</h2>
                </div>
                <ControlsAlert controls={snap?.controls} onOpen={() => go('launch')} />
            </header>

            <nav className="fh-tabs" aria-label="Founder home sections">
                {TABS.map((t) => (
                    <button key={t.id} type="button" className={`fh-tab${tab === t.id ? ' is-active' : ''}`} aria-pressed={tab === t.id} onClick={() => go(t.id)}>
                        {t.label}{counts[t.id] ? <span className="fh-tab-count">{counts[t.id]}</span> : null}
                    </button>
                ))}
            </nav>

            {error && <div role="alert" className="fi-error">{error}</div>}

            {tab === 'today' && (
                <div className="fh-today">
                    <div className="fh-main">
                        <TodayCard snap={snap} onAi={() => go('ai')} />
                        <div className="fi-stats" role="list">
                            <Stat label={snap?.next_milestone ? `Real members, next goal ${snap.next_milestone.member_target}` : 'Real members'}
                                value={snap ? snap.members : '–'} onClick={() => go('launch')} />
                            <Stat label="Active this week" value={snap ? snap.weekly_active : '–'} onClick={() => go('launch')} />
                            <Stat label="Waiting for your yes" value={snap ? pending : '–'} tone={pending ? 'brand' : 'calm'} onClick={() => go('yes')} />
                            <Stat label={snap?.ai ? `AI spend of ${dollars(snap.ai.cap_cents)}` : 'AI spend'} value={snap?.ai ? dollars(snap.ai.spent_cents) : '–'}
                                tone={snap?.ai?.over_cap ? 'red' : 'calm'} onClick={() => go('ai')} />
                        </div>
                        {pending > 0 && (
                            <button type="button" className="fh-nudge" onClick={() => go('yes')}>
                                <strong>{pending} suggestion{pending === 1 ? '' : 's'} from Claude</strong> waiting for your yes. Review them
                            </button>
                        )}
                        {offers > 0 && (
                            <button type="button" className="fh-nudge" onClick={() => go('team')}>
                                <strong>{offers} {offers === 1 ? 'person' : 'people'} offered to help</strong> run World of Ideas. Answer them
                            </button>
                        )}
                        {checksDue > 0 && (
                            <button type="button" className="fh-nudge fh-nudge-calm" onClick={() => go('oversight')}>
                                <strong>{checksDue} contingency check{checksDue === 1 ? '' : 's'}</strong> due, like access reviews and backup tests. Open the checklist
                            </button>
                        )}
                        <FounderInbox embedded isAdmin openableTabs={openableTabs} onOpenTab={onOpenTab} />
                    </div>
                    <aside className="fh-side" aria-label="Quick tools">
                        <div className="fh-card">
                            <h3 className="fh-h3">Ask Claude</h3>
                            <AskBox compact onAsked={load} onMore={() => go('ask')} />
                        </div>
                        <div className="fh-card">
                            <h3 className="fh-h3">Note an idea</h3>
                            <QuickNote onSaved={load} />
                            <button type="button" className="fi-link" onClick={() => go('ideas')}>All my ideas ({snap?.notes_open ?? 0} open)</button>
                        </div>
                        {snap?.next_milestone && <MilestoneMini snap={snap} onOpen={() => go('launch')} />}
                    </aside>
                </div>
            )}
            {tab === 'yes' && <SuggestionsPanel onChanged={load} onOpenTab={onOpenTab} rankingPending={snap?.ai?.ranking_pending} />}
            {tab === 'oversight' && <OversightPanel snap={snap} go={go} onOpenTab={onOpenTab} openableTabs={openableTabs} onChanged={load} />}
            {tab === 'team' && <TeamPanel onChanged={load} />}
            {tab === 'ask' && <AskPanel onAsked={load} />}
            {tab === 'ideas' && <NotesPanel onChanged={load} />}
            {tab === 'library' && <LibraryPanel />}
            {tab === 'pitch' && <PitchPanel />}
            {tab === 'launch' && <LaunchPanel onChanged={load} />}
            {tab === 'ai' && <AiPanel onChanged={load} />}
        </section>
    );
};

const Stat = ({ label, value, tone = 'calm', onClick }) => (
    <button type="button" className={`fi-stat fh-stat fi-tone-${tone}`} role="listitem" onClick={onClick}>
        <div className="fi-stat-value">{value}</div>
        <div className="fi-stat-label">{label}</div>
    </button>
);

const TodayCard = ({ snap, onAi }) => {
    const [open, setOpen] = useState(false);
    const b = snap?.briefing;
    const m = snap?.morning;
    const status = b?.status || 'none';
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Phoenix' }).format(new Date());
    const fresh = m && String(m.for_date).slice(0, 10) === today;
    const lines = fresh ? String(m.headline).split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3) : [];
    const light = { red: 'need you today', amber: 'a few things to look at', green: 'all clear', none: 'not run yet today' }[status];
    return (
        <div className={`fh-todaycard fh-light-${status}`}>
            <div className="fh-today-top">
                <div>
                    <div className="fh-eyebrow">Today · {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'America/Phoenix' })}</div>
                    <div className="fh-today-title">Claude&apos;s morning summary</div>
                </div>
                <span className="fh-checks-chip fh-push">
                    <span className={`fh-light fh-light-dot-${status}`} aria-hidden="true" />
                    Daily checks: {light}{b?.items?.length ? ` (${b.items.length})` : ''}
                </span>
            </div>
            {lines.length > 0 ? (
                <>
                    <ul className="fh-today-lines">{lines.map((l, i) => <li key={i}>{l.replace(/^[-•]\s*/, '')}</li>)}</ul>
                    {m.body && (
                        <>
                            <button type="button" className="fi-link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                                {open ? 'Show less' : 'Read Claude\'s full summary'}
                            </button>
                            {open && <div className="fh-today-body"><Markdownish text={m.body} /></div>}
                        </>
                    )}
                </>
            ) : (
                <p className="fh-muted">
                    {snap?.ai?.enabled
                        ? 'Claude\'s morning summary arrives at 7:10 AM, right after the daily checks.'
                        : <>Claude&apos;s three-line morning summary shows here once AI is on. <button type="button" className="fi-link" onClick={onAi}>Set up AI</button></>}
                </p>
            )}
        </div>
    );
};

const MilestoneMini = ({ snap, onOpen }) => {
    const m = snap.next_milestone;
    const pct = Math.min(100, Math.round((Number(snap.members) / Math.max(1, Number(m.member_target))) * 100));
    return (
        <div className="fh-card">
            <h3 className="fh-h3">Next milestone</h3>
            <div className="fh-ms-name">{m.name}</div>
            <div className="fh-bar" role="progressbar" aria-valuemin={0} aria-valuemax={m.member_target} aria-valuenow={snap.members}
                aria-label={`${snap.members} of ${m.member_target} real members`}>
                <span style={{ width: `${pct}%` }} />
            </div>
            <div className="fh-muted fh-small">
                {snap.members} of {m.member_target} real members
                {m.target_date ? ` · target ${new Date(`${m.target_date}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}
                {m.is_gate && Number(snap.members) >= Number(m.member_target) && !m.gate_met ? ' · reached, tick "gate met" when the checks pass' : ''}
            </div>
            <button type="button" className="fi-link" onClick={onOpen}>Open launch controls</button>
        </div>
    );
};

const ControlsAlert = ({ controls, onOpen }) => {
    if (!controls) return null;
    const on = [controls.read_only && 'Read-only', controls.posting_paused && 'Posting paused', controls.signups_paused && 'Sign-ups paused'].filter(Boolean);
    if (!on.length) return null;
    return (
        <button type="button" className="fh-alert" onClick={onOpen}>
            <strong>{on.join(' · ')}</strong> Tap to change
        </button>
    );
};

export default FounderHome;
