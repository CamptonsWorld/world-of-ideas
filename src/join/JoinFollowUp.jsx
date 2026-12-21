// What happens right after someone joins, wherever they joined from:
//   1. If they tapped Join before they had an account, signing in finishes it.
//   2. "You're in": pick a day (a plan with a date gets done), put it in the
//      calendar, and bring one friend.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, Check, Copy, MessageCircle, Send } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useI18n } from '../i18n/index.jsx';
import { useShareCode, withShareCode } from '../components/impact/spread';
import { Button, Sheet } from '../redesign/ui';
import { calendarFile, dayChoices, dayKey } from './picks';
import { isOneTap, joinPick, openPick, pickLink, showAfterJoin, takeWanted } from './api';
import { noteJoined } from './joined';
import { useNewcomer } from './newcomer';
import './join.css';

const saveFile = (name, text) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

export function AfterJoin({ pick, opened, onClose }) {
    const { user, setCurrentPage } = useAppContext();
    const { t, lang } = useI18n();
    const [day, setDay] = useState('');
    const [copied, setCopied] = useState(false);
    const link = withShareCode(pickLink(pick), useShareCode(user?.id));
    const message = t(pick.kind === 'club' ? 'after.messageClub' : 'after.message', { title: pick.title });
    const days = useMemo(() => (pick.kind === 'mission' ? dayChoices(new Date(), pick.ends) : []), [pick]);
    const nameOf = (d, i) => {
        const name = i < 2 ? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(i, 'day') : d.toLocaleDateString(lang, { weekday: 'long' });
        return name.charAt(0).toLocaleUpperCase(lang) + name.slice(1);
    };
    const calendar = () => saveFile('world-of-ideas.ics', calendarFile({
        id: pick.id, title: pick.title, link: pickLink(pick), place: pick.place, day: day || null, startsAt: pick.startsAt, endsAt: pick.startsAt ? pick.ends : null,
    }));
    const send = async () => {
        if (!navigator.share) { await copy(); return; }
        try { await navigator.share({ text: message, url: link }); } catch { /* they closed it */ }
    };
    const copy = async () => {
        try { await navigator.clipboard.writeText(`${message} ${link}`); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* the link is on screen */ }
    };

    return (
        <Sheet title={t('after.title')} onClose={onClose} className="jf-after">
            <p className="jf-after-what"><Check size={18} aria-hidden="true" /> {pick.title}</p>
            {(days.length > 0 || pick.startsAt) && (
                <div className="jf-after-part">
                    <h3 className="ds-h3">{pick.startsAt ? new Date(pick.startsAt).toLocaleString(lang, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : t('after.pickDay')}</h3>
                    {days.length > 0 && (
                        <div className="jf-help" role="group" aria-label={t('after.pickDay')}>
                            {days.map((d, i) => <button key={dayKey(d)} type="button" aria-pressed={day === dayKey(d)} onClick={() => setDay(dayKey(d))}>{nameOf(d, i)}</button>)}
                        </div>
                    )}
                    {(day || pick.startsAt) && <Button size="sm" onClick={calendar}><CalendarPlus size={15} aria-hidden="true" /> {t('after.calendar')}</Button>}
                </div>
            )}
            <div className="jf-after-part">
                <h3 className="ds-h3">{t('after.friend')}</h3>
                <p className="ds-small">{t('after.friendHint')}</p>
                <p className="jf-message">{message} <span dir="ltr">{link}</span></p>
                <div className="jf-after-row">
                    {typeof navigator !== 'undefined' && navigator.share
                        ? <Button kind="primary" onClick={send}><Send size={15} aria-hidden="true" /> {t('after.send')}</Button>
                        : null}
                    {isPhone() && <a className="ds-btn ds-btn-secondary" href={`sms:?&body=${encodeURIComponent(`${message} ${link}`)}`}><MessageCircle size={15} aria-hidden="true" /> {t('after.text')}</a>}
                    <Button kind={navigator.share ? 'secondary' : 'primary'} onClick={copy}><Copy size={15} aria-hidden="true" /> {copied ? t('after.copied') : t('after.copy')}</Button>
                </div>
            </div>
            {opened && <p className="jf-note">{t('menu.opened')}</p>}
            <div className="jf-after-row is-foot">
                {['mission', 'event'].includes(pick.kind) && <Button onClick={() => { onClose(); openPick(pick, setCurrentPage); }}>{t('after.open')}</Button>}
                <Button kind="ghost" onClick={onClose}>{t('after.done')}</Button>
            </div>
        </Sheet>
    );
}

export default function JoinFollowUp() {
    const { user, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const [shown, setShown] = useState(null); // { pick, opened }
    const newcomer = useNewcomer();
    // Read as they join, just before noteJoined() opens the full menu, so the sheet can say it did.
    const wasNew = useRef(newcomer);
    useEffect(() => { wasNew.current = newcomer; }, [newcomer]);

    useEffect(() => {
        const onAfter = (e) => {
            if (!e.detail?.id) return;
            setShown({ pick: e.detail, opened: wasNew.current });
            noteJoined();
        };
        window.addEventListener('woi-after-join', onAfter);
        return () => window.removeEventListener('woi-after-join', onAfter);
    }, []);

    useEffect(() => {
        // Not before their age range is known: "Finish setting up" (src/auth) comes first.
        if (!user?.id || !ageBand) return;
        const pick = takeWanted();
        if (!pick) return;
        (async () => {
            if (!isOneTap(pick, ageBand)) { openPick(pick, setCurrentPage); return; }
            // Their page may already show it (back from Google); a mission that is full or taken explains itself there.
            try { await joinPick(pick); showAfterJoin(pick); } catch { openPick(pick, setCurrentPage); }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, ageBand]);

    return shown ? <AfterJoin pick={shown.pick} opened={shown.opened} onClose={() => setShown(null)} /> : null;
}
