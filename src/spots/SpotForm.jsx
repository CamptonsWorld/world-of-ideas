// "What did you spot?": a kind, one line, a place, and a photo if they have one.
import React, { useEffect, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useI18n } from '../i18n/index.jsx';
import { askToJoin } from '../auth/joinPrompt';
import { noteJoined } from '../join/joined';
import { getMyTown, setMyTown } from '../join/api';
import TownRow from '../join/TownRow';
import { prepareImage } from '../components/editor/imageTools';
import { Button } from '../redesign/ui';
import { KIND_BY_ID, SPOT_KINDS } from './kinds';
import DayPicker from './DayPicker';
import { createSpot, photoPathOf, saveDraft, takeDraft } from './api';

// Posting needs the town's name; "use my location" on Home only knows a point.
const namedTown = () => { const t = getMyTown(); return t && !t.here ? t : null; };

export default function SpotForm({ onPosted }) {
    const { user, uploadPostImage } = useAppContext();
    const { t } = useI18n();
    const [draft] = useState(takeDraft);
    const [kind, setKind] = useState(draft?.kind || null);
    const [line, setLine] = useState(draft?.line || '');
    const [place, setPlace] = useState(draft?.place || '');
    const [town, setTown] = useState(() => draft?.town || namedTown());
    const [until, setUntil] = useState(draft?.until && draft.until > Date.now() ? draft.until : null);
    const [photo, setPhoto] = useState(draft?.photo || null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState(null);
    useEffect(() => {
        if (!photo) { setPreview(null); return undefined; }
        const url = URL.createObjectURL(photo);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [photo]);

    const lane = KIND_BY_ID[kind]?.lane;
    const pickTown = (next) => { setTown(next); if (next) setMyTown(next); };
    // Redrawing the photo makes it smaller and drops the location saved inside it.
    const pickPhoto = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setError('');
        try { setPhoto(await prepareImage(file, { maxSide: 1200 })); } catch (err) { setError(err.message); }
    };

    const post = async (e) => {
        e.preventDefault();
        const missing = !kind ? 'spot.needKind' : line.trim().length < 3 ? 'spot.needLine' : !town ? 'spot.needTown' : place.trim().length < 2 ? 'spot.needPlace' : null;
        if (missing) { setError(t(missing)); return; }
        setError(''); setBusy(true);
        try {
            if (!user) { await saveDraft({ kind, line, place, town, until, photo }); askToJoin(t('spot.reason')); return; }
            const photoPath = photo ? photoPathOf(await uploadPostImage(photo)) : null;
            const spot = { kind, line: line.trim(), place: place.trim(), town, until: lane === 'neighbors' ? until : null };
            const made = await createSpot({ ...spot, photoPath });
            setKind(null); setLine(''); setPlace(''); setPhoto(null); setUntil(null);
            takeDraft(); // posted: a copy saved before they signed up is done with
            noteJoined();
            onPosted({ ...spot, ...made, city: town.city });
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    return (
        <div className="ds-card sp-form">
            {draft && <p className="sp-hint" role="status">{t('spot.draftBack')}</p>}
            {['neighbors', 'city'].map((group) => (
                <div key={group} className="sp-kinds" role="group" aria-labelledby={`sp-${group}`}>
                    <h2 className="ds-h3" id={`sp-${group}`}>{t(`spot.lane.${group}`)}</h2>
                    <div className="jf-help">
                        {SPOT_KINDS.filter((k) => k.lane === group).map((k) => (
                            <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setError(''); }}><span aria-hidden="true">{k.emoji}</span> {t(`spot.kind.${k.id}`)}</button>
                        ))}
                    </div>
                </div>
            ))}
            <div className="sp-field">
                <span className="sp-label" id="sp-town">{t('spot.town')}</span>
                <TownRow town={town} onTown={pickTown} named />
            </div>
            <form className="sp-fields" onSubmit={post}>
                <label className="sp-field"><span className="sp-label">{t('spot.place')}</span>
                    <input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={120} placeholder={t('spot.placeExample')} />
                    <span className="sp-hint">{t('spot.placeHint')}</span>
                </label>
                <label className="sp-field"><span className="sp-label">{t('spot.line')}</span>
                    <input value={line} onChange={(e) => setLine(e.target.value)} maxLength={100} placeholder={t('spot.lineExample')} />
                </label>
                {lane === 'neighbors' && <DayPicker label={t('spot.when')} value={until} onChange={setUntil} />}
                <div className="sp-photo">
                    {preview && <img src={preview} alt={t('spot.photoAlt')} />}
                    <label className="ds-btn ds-btn-secondary">
                        <Camera size={16} aria-hidden="true" /> {t(photo ? 'spot.photoChange' : 'spot.photo')}
                        <input type="file" accept="image/*" onChange={pickPhoto} />
                    </label>
                    {photo && <button type="button" className="ds-iconbtn" onClick={() => setPhoto(null)} aria-label={t('spot.photoRemove')}><X size={18} aria-hidden="true" /></button>}
                    <span className="sp-hint">{t('spot.photoHint')}</span>
                </div>
                {error && <p className="jf-note is-error" role="alert">{error}</p>}
                <Button kind="primary" type="submit" disabled={busy}>{t(busy ? 'spot.posting' : 'spot.post')}</Button>
                <p className="sp-hint">{t('spot.danger')}</p>
            </form>
        </div>
    );
}
