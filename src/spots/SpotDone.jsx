// Right after posting: the one next step (the city's page, or a small mission
// with a day), then "bring one friend".
import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { useAppContext } from '../context/AppContext';
import { useShareCode, withShareCode } from '../components/impact/spread';
import BringFriend from '../join/BringFriend';
import { Button, Sheet } from '../redesign/ui';
import CityLinks from './CityLinks';
import { markSpot, spotLink } from './api';

export default function SpotDone({ spot, onClose }) {
    const { user } = useAppContext();
    const { t, lang } = useI18n();
    const [told, setTold] = useState(false);
    const [error, setError] = useState('');
    const link = withShareCode(spotLink(spot.id), useShareCode(user?.id));
    const date = spot.until ? new Date(spot.until).toLocaleDateString(lang, { weekday: 'long', month: 'long', day: 'numeric' }) : '';
    const tell = async () => { setError(''); try { await markSpot(spot.id, 'told', !told); setTold(!told); } catch (e) { setError(e.message); } };
    const city = spot.lane === 'city';
    const next = spot.held ? 'spot.doneHeld' : city ? 'spot.doneCity' : spot.mission_status === 'open' ? 'spot.doneOpen' : spot.mission_status === 'review' ? 'spot.doneReview' : 'spot.doneAdult';
    return (
        <Sheet title={t('spot.done')} onClose={onClose} className="jf-after">
            <p className="jf-after-what"><Check size={18} aria-hidden="true" /> <span dir="auto">{spot.line}</span></p>
            <div className="jf-after-part">
                <p>{t(next)}</p>
                {city && !spot.held && <CityLinks spot={spot} told={told} onTold={tell} />}
                {error && <p className="jf-note is-error" role="alert">{error}</p>}
            </div>
            {!spot.held && (
                <BringFriend link={link} hint={city ? t('spot.friendCity') : undefined}
                    message={city ? t('spot.messageCity', { line: spot.line }) : t(date ? 'spot.messageDay' : 'spot.message', { line: spot.line, date })} />
            )}
            <div className="jf-after-row is-foot"><Button kind="ghost" onClick={onClose}>{t('after.done')}</Button></div>
        </Sheet>
    );
}
