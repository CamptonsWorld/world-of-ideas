// One thing someone spotted, and the next small step for it.
import React, { useState } from 'react';
import { Check, Eye, Share2, Trash2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useI18n } from '../i18n/index.jsx';
import { askToJoin } from '../auth/joinPrompt';
import { openPick } from '../join/api';
import ReportButton from '../moderation/ReportButton';
import { Button, Chip, timeAgo } from '../redesign/ui';
import CityLinks from './CityLinks';
import DayPicker from './DayPicker';
import { KIND_BY_ID } from './kinds';
import { deleteSpot, markSpot, photoUrl, spotLink, startSpotMission } from './api';

export default function SpotCard({ spot: s, onChanged }) {
    const { user, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const { t, lang } = useI18n();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [picking, setPicking] = useState(false);
    const [copied, setCopied] = useState(false);
    const [asked, setAsked] = useState(false);

    const has = (mark) => (s.my_marks || []).includes(mark);
    const run = async (fn) => {
        if (!user) { askToJoin(t('spot.reason'), { spot: s.id }); return; }
        setBusy(true); setError('');
        try { await fn(); setPicking(false); onChanged(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };
    const toggle = (mark) => () => run(() => markSpot(s.id, mark, !has(mark)));
    const share = async () => {
        try {
            if (navigator.share) { await navigator.share({ text: s.line, url: spotLink(s.id) }); return; }
            await navigator.clipboard.writeText(spotLink(s.id)); setCopied(true); setTimeout(() => setCopied(false), 2500);
        } catch { /* they closed it */ }
    };

    const open = s.status === 'open' && !s.held;
    const running = ['open', 'full', 'review'].includes(s.mission_status) && new Date(s.mission_ends).getTime() > Date.now();
    const canStart = open && s.lane === 'neighbors' && !running && !s.is_seed && (!user || ageBand !== '13-17');
    const photo = photoUrl(s.photo_path);
    const date = running ? new Date(s.mission_ends).toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric' }) : '';
    const note = s.held ? 'spot.held' : s.mission_status === 'review' && running ? 'spot.review' : null;

    return (
        <article className="ds-card sp-card">
            {photo && <img className="sp-card-photo" src={photo} alt="" loading="lazy" />}
            <div className="sp-card-body">
                <h3 className="ds-h3" dir="auto"><span aria-hidden="true">{KIND_BY_ID[s.kind]?.emoji}</span> {s.line}</h3>
                <p className="jf-facts">{[t(`spot.kind.${s.kind}`), [s.place_name, s.city].filter(Boolean).join(', '), s.creator_name, timeAgo(s.created_at)].filter(Boolean).join(' · ')}</p>
                {s.status === 'fixed' && <Chip tone="go"><Check size={13} aria-hidden="true" /> {t('spot.fixed')}</Chip>}
                {note && <p className="sp-hint">{t(note)}</p>}
                {open && s.lane === 'city' && <CityLinks spot={{ ...s, place: s.place_name }} told={has('told')} busy={busy} onTold={toggle('told')} />}
                {open && s.lane === 'city' && s.told > 0 && <p className="sp-hint">{t('spot.toldCount', { count: s.told })}</p>}
                {open && running && s.mission_status !== 'review' && (
                    <div className="sp-mission">
                        <span>{t('spot.mission', { date, count: s.mission_taken || 0, slots: s.mission_slots || 0 })}</span>
                        <Button kind="primary" onClick={() => openPick({ kind: 'mission', id: s.mission_id }, setCurrentPage)}>{t(s.my_mission || s.mission_status === 'full' ? 'after.open' : 'join.join')}</Button>
                    </div>
                )}
                {canStart && !picking && <Button onClick={() => (user ? setPicking(true) : run())}>{t('spot.start')}</Button>}
                {canStart && picking && <DayPicker label={t('spot.pickDay')} value={null} onChange={(d) => run(() => startSpotMission(s.id, d))} />}
                {error && <p className="jf-note is-error" role="alert">{error}</p>}
                <div className="sp-card-foot">
                    {open && !s.mine && <button type="button" aria-pressed={has('seen')} disabled={busy} onClick={toggle('seen')}><Eye size={15} aria-hidden="true" /> {t('spot.seen')}{s.seen > 0 && ` · ${s.seen}`}</button>}
                    {!s.held && (s.status === 'open' || s.mine) && <button type="button" aria-pressed={has('fixed')} disabled={busy} onClick={toggle('fixed')}><Check size={15} aria-hidden="true" /> {t('spot.isFixed')}</button>}
                    {open && <button type="button" onClick={share}><Share2 size={15} aria-hidden="true" /> {t(copied ? 'after.copied' : 'spot.share')}</button>}
                    {s.mine && <button type="button" disabled={busy} onClick={() => (asked ? run(() => deleteSpot(s.id)) : setAsked(true))}><Trash2 size={15} aria-hidden="true" /> {t(asked ? 'spot.deleteSure' : 'spot.delete')}</button>}
                    <ReportButton targetType="spot" targetId={s.id} authorId={s.creator_id} />
                </div>
            </div>
        </article>
    );
}
