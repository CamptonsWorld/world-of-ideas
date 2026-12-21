// Type a town (or use the phone's location) to sort things by distance. The town
// stays on this device. `named` is for things that need the town's name, so it
// leaves out "use my location", which only gives a point on the map.
import React, { useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { searchPlaces } from '../components/missions/geocode';
import { Button } from '../redesign/ui';
import './join.css';

export default function TownRow({ town, onTown, named = false }) {
    const { t } = useI18n();
    const [text, setText] = useState('');
    const [results, setResults] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pick = (r) => { setResults([]); setText(''); setError(''); onTown({ lat: r.lat, lng: r.lng, city: r.city || r.label, ...(r.here ? { here: true } : {}) }); };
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
            (pos) => pick({ lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100, city: t('join.you'), here: true }),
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
                <MapPin size={16} aria-hidden="true" />
                <input value={text} onChange={(e) => { setText(e.target.value); setResults([]); }} aria-label={t('join.town')} placeholder={t('join.town')} autoComplete="address-level2" enterKeyHint="search" maxLength={80} />
                <Button size="sm" type="submit" disabled={busy}>{t('join.find')}</Button>
                {!named && <button type="button" className="jf-locate" onClick={locate} title={t('join.useLocation')} aria-label={t('join.useLocation')}><LocateFixed size={18} aria-hidden="true" /></button>}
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
