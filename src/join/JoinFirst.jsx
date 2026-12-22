// "Pick one and join": three real things to join, near them or online. Which
// three is decided in picks.js; Home (HomeScreen.jsx) loads them.
import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useI18n } from '../i18n/index.jsx';
import { askToJoin } from '../auth/joinPrompt';
import { MISSION_CATEGORIES } from '../components/missions/api';
import { kindInfo } from '../components/volunteer/api';
import { Button } from '../redesign/ui';
import { isOneTap, joinPick, openPick, rememberWanted, showAfterJoin } from './api';
import './join.css';

const TONES = { cleanup: 'volunteer', neighbors: 'people', town: 'needs', home: 'inbox' };
const EFFORT_KEYS = { hour: 'join.hour', day: 'join.day', week: 'join.week' };
const emojiOf = (p) => (p.kind === 'idea' ? '💡' : p.kind === 'event' ? kindInfo(p.category).emoji : (MISSION_CATEGORIES[p.category] || MISSION_CATEGORIES.other).emoji);
const firstLine = (text) => String(text || '').replace(/[#*_>`]/g, '').split(/\n/).map((s) => s.trim()).find(Boolean) || '';

/** Room to keep for the cards until they are drawn. */
export const PICKS_SPACE = typeof window !== 'undefined' && window.innerWidth < 900 ? 700 : 340;

/** When, where and how long, in one line. */
export function factsOf(pick, t, lang) {
    if (pick.kind === 'idea') return t('join.idea');
    const when = pick.startsAt ? new Date(pick.startsAt).toLocaleString(lang, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;
    const where = { yours: t('join.yours'), online: t('join.online') }[pick.where] || pick.place;
    const until = !when && pick.ends ? new Date(pick.ends).toLocaleDateString(lang, { month: 'short', day: 'numeric' }) : null;
    return [when, where, pick.effort && t(EFFORT_KEYS[pick.effort]), until && t('join.until', { date: until })].filter(Boolean).join(' · ');
}

function PickCard({ pick, busy, onJoin, onOpen }) {
    const { t, lang } = useI18n();
    return (
        <article className="ds-card jf-card" data-tone={TONES[pick.group] || 'ideas'}>
            <span className="jf-emoji" aria-hidden="true">{emojiOf(pick)}</span>
            <div className="jf-card-text">
                <h3 className="ds-h3" dir="auto"><button type="button" onClick={() => onOpen(pick)}>{pick.title}</button></h3>
                <p className="jf-facts">{factsOf(pick, t, lang)}</p>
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

/** `rows` is null while loading; `onOthers` shows three different ones, when there are more. */
export default function JoinFirst({ rows, picks, onOthers }) {
    const { user, ideas, setSelectedIdea, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const { t } = useI18n();
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');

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

    return (
        <section className="hm-part jf" aria-labelledby="jf-title">
            <h2 id="jf-title" className="jf-title">{t('join.pick')}</h2>
            {error && <p className="jf-note is-error" role="alert">{error}</p>}
            {rows === null ? (
                <div className="jf-cards" aria-busy="true">{[1, 2, 3].map((i) => <div key={i} className="ds-card jf-card is-loading" />)}</div>
            ) : picks.length > 0 ? (
                <div className="jf-cards">{picks.map((p) => <PickCard key={`${p.kind}-${p.id}`} pick={p} busy={busy === p.id} onJoin={join} onOpen={open} />)}</div>
            ) : (
                <p className="jf-note">{t(rows.failed ? 'join.failed' : 'join.empty')}</p>
            )}
            {onOthers && <div className="jf-more"><button type="button" className="ds-link" onClick={onOthers}><RefreshCw size={14} aria-hidden="true" /> {t('join.others')}</button></div>}
        </section>
    );
}
