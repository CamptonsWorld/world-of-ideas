// The top of Home, the same for everyone: the welcome, "What can you help with?"
// with three real things to join near them or online, then the idea box.
// Which three is decided in picks.js.
import React, { useEffect, useMemo, useState } from 'react';
import { LocateFixed, MapPin, RefreshCw } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useI18n } from '../i18n/index.jsx';
import { askToJoin } from '../auth/joinPrompt';
import { searchPlaces } from '../components/missions/geocode';
import { MISSION_CATEGORIES } from '../components/missions/api';
import { kindInfo } from '../components/volunteer/api';
import { Button, go } from '../redesign/ui';
import HomeBrand from '../components/HomeBrand';
import QuickSubmit from '../components/QuickSubmit';
import { HELP_WITH, pickThree } from './picks';
import { getMyTown, isOneTap, joinPick, loadJoinables, openPick, rememberWanted, setMyTown, showAfterJoin } from './api';
import './join.css';

const TONES = { cleanup: 'volunteer', neighbors: 'people', town: 'needs', home: 'inbox' };
const EFFORT_KEYS = { hour: 'join.hour', day: 'join.day', week: 'join.week' };
const emojiOf = (p) => (p.kind === 'idea' ? '💡' : p.kind === 'event' ? kindInfo(p.category).emoji : (MISSION_CATEGORIES[p.category] || MISSION_CATEGORIES.other).emoji);
const firstLine = (text) => String(text || '').replace(/[#*_>`]/g, '').split(/\n/).map((s) => s.trim()).find(Boolean) || '';

function TownRow({ town, onTown }) {
    const { t } = useI18n();
    const [text, setText] = useState('');
    const [results, setResults] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pick = (r) => { setResults([]); setText(''); setError(''); onTown({ lat: r.lat, lng: r.lng, city: r.city || r.label }); };
    const find = async (e) => {
        e.preventDefault();
        if (text.trim().length < 2) return;
        setBusy(true); setError('');
        try {
            const rows = await searchPlaces(text);
            if (rows.length === 1) pick(rows[0]);
            else { setResults(rows); if (!rows.length) setError(t('join.noPlace')); }
        } catch { setError(t('join.noPlace')); } finally { setBusy(false); }
    };
    const locate = () => {
        setError('');
        if (!navigator.geolocation) { setError(t('join.noPlace')); return; }
        navigator.geolocation.getCurrentPosition(
            // Rounded to about 1 km: enough to sort by distance, not enough to find a door.
            (pos) => pick({ lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100, city: t('join.you') }),
            () => setError(t('join.noPlace')), { maximumAge: 600000, timeout: 10000 },
        );
    };
    if (town) {
        return (
            <p className="jf-town is-set"><MapPin size={16} aria-hidden="true" /> {t('join.near', { place: town.city })}
                <button type="button" className="ds-link" onClick={() => onTown(null)}>{t('join.change')}</button></p>
        );
    }
    return (
        <div className="jf-town-box">
            <form className="jf-town" role="search" onSubmit={find}>
                <input value={text} onChange={(e) => { setText(e.target.value); setResults([]); }} aria-label={t('join.town')} placeholder={t('join.townAsk')} autoComplete="address-level2" enterKeyHint="search" maxLength={80} />
                <Button size="sm" type="submit" disabled={busy}>{t('join.find')}</Button>
                <button type="button" className="jf-locate" onClick={locate} title={t('join.useLocation')} aria-label={t('join.useLocation')}><LocateFixed size={18} aria-hidden="true" /></button>
            </form>
            {results.length > 0 && (
                <div className="jf-places" role="group" aria-label={t('join.town')}>
                    {results.map((r) => <button key={`${r.label}${r.lat}`} type="button" onClick={() => pick(r)}>{r.label}</button>)}
                </div>
            )}
            {error && <p className="jf-note" role="alert">{error}</p>}
        </div>
    );
}

function PickCard({ pick, busy, onJoin, onOpen }) {
    const { t, lang } = useI18n();
    const when = pick.startsAt ? new Date(pick.startsAt).toLocaleString(lang, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;
    const where = { yours: t('join.yours'), online: t('join.online') }[pick.where] || pick.place;
    const until = !when && pick.ends ? new Date(pick.ends).toLocaleDateString(lang, { month: 'short', day: 'numeric' }) : null;
    const facts = [when, where, pick.effort && t(EFFORT_KEYS[pick.effort]), until && t('join.until', { date: until })].filter(Boolean);
    return (
        <article className="ds-card jf-card" data-tone={TONES[pick.group] || 'ideas'}>
            <span className="jf-emoji" aria-hidden="true">{emojiOf(pick)}</span>
            <div className="jf-card-text">
                <h3 className="ds-h3" dir="auto"><button type="button" onClick={() => onOpen(pick)}>{pick.title}</button></h3>
                <p className="jf-facts">{pick.kind === 'idea' ? t('join.idea') : facts.join(' · ')}</p>
                <p className="jf-line" dir="auto">{firstLine(pick.text)}</p>
            </div>
            <div className="jf-card-foot">
                {pick.kind !== 'idea' && <span className="ds-small">{pick.joined ? t('join.count', { count: pick.joined }) : t('join.first')}</span>}
                <Button kind={pick.kind === 'idea' ? 'secondary' : 'primary'} disabled={busy} aria-label={`${t(pick.kind === 'idea' ? 'join.see' : 'join.join')}: ${pick.title}`} onClick={() => onJoin(pick)}>
                    {t(pick.kind === 'idea' ? 'join.see' : 'join.join')}
                </Button>
            </div>
        </article>
    );
}

export default function JoinFirst({ onPost }) {
    const { user, ideas, setSelectedIdea, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const { t } = useI18n();
    const [rows, setRows] = useState(null); // { missions, events, failed }
    const [help, setHelp] = useState(null);
    const [turn, setTurn] = useState(0);
    const [town, setTown] = useState(getMyTown);
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let live = true;
        loadJoinables().then((r) => { if (live) setRows(r); });
        return () => { live = false; };
    }, [user?.id]);

    const shown = useMemo(() => pickThree({ ...(rows || {}), ideas: ideas || [], origin: town, help, turn, userId: user?.id }), [rows, ideas, town, help, turn, user?.id]);
    const choose = (id) => { setHelp((h) => (h === id ? null : id)); setTurn(0); setError(''); };
    const pickTown = (next) => { setMyTown(next); setTown(next); setTurn(0); };
    const open = (pick) => { if (pick.kind === 'idea') setSelectedIdea((ideas || []).find((i) => i.id === pick.id)); else openPick(pick, setCurrentPage); };

    const join = async (pick) => {
        setError('');
        if (pick.kind === 'idea') { open(pick); return; }
        // Remembered, so signing up finishes the join instead of starting over (JoinFollowUp).
        if (!user) { rememberWanted(pick); askToJoin(t('join.reason'), { [pick.kind]: pick.id }); return; }
        if (!isOneTap(pick, ageBand)) { open(pick); return; }
        setBusy(pick.id);
        try { await joinPick(pick); showAfterJoin(pick); } catch (e) { setError(e.message); }
        setBusy(null);
    };

    const loading = rows === null;
    const note = help && shown.matched < 3 && shown.picks.length > shown.matched && turn === 0
        ? (shown.matched ? t('join.few', { count: shown.matched }) : t('join.none')) : null;

    return (
        <>
        <div className="hero-section home-hero">
            <HomeBrand />
            <TownRow town={town} onTown={pickTown} />
        </div>
        <div className="jf" role="region" aria-labelledby="jf-title">
            <h2 id="jf-title" className="jf-title">{t('join.title')}</h2>
            <div className="jf-help" role="group" aria-labelledby="jf-title">
                {HELP_WITH.map((h) => (
                    <button key={h.id} type="button" aria-pressed={help === h.id} onClick={() => choose(h.id)}><span aria-hidden="true">{h.emoji}</span> {t(`join.help.${h.id}`)}</button>
                ))}
            </div>

            {note && !loading && <p className="jf-note" role="status">{note}</p>}
            {error && <p className="jf-note is-error" role="alert">{error}</p>}
            {loading ? (
                <div className="jf-cards" aria-busy="true">{[1, 2, 3].map((i) => <div key={i} className="ds-card jf-card is-loading" />)}</div>
            ) : shown.picks.length > 0 ? (
                <div className="jf-cards">{shown.picks.map((p) => <PickCard key={`${p.kind}-${p.id}`} pick={p} busy={busy === p.id} onJoin={join} onOpen={open} />)}</div>
            ) : (
                <p className="jf-note">{t(rows.failed ? 'join.failed' : 'join.empty')}</p>
            )}
            <div className="jf-more">
                {shown.more && <button type="button" className="ds-link" onClick={() => setTurn((n) => n + 1)}><RefreshCw size={14} aria-hidden="true" /> {t('join.others')}</button>}
                <button type="button" className="ds-link" onClick={() => go(setCurrentPage, 'missions')}>{t('join.map')}</button>
            </div>

            {onPost && (
                <div className="jf-idea home-hero">
                    <h2 className="jf-title">{t('join.ownIdea')}</h2>
                    <QuickSubmit onExpand={onPost} />
                </div>
            )}
        </div>
        </>
    );
}
