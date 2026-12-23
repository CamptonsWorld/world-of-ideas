// "Log a good deed": pick what you did, add a photo, done. Then the one next
// step: someone else checks it.
import React, { useEffect, useState } from 'react';
import { Camera, Check, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { prepareImage } from '../components/editor/imageTools';
import { useShareCode, withShareCode } from '../components/impact/spread';
import BringFriend from '../join/BringFriend';
import { noteJoined } from '../join/joined';
import { photoPathOf } from '../spots/api';
import { Button, Sheet } from '../redesign/ui';
import { DEED_KINDS, KIND_BY_ID, PLACE_BY_ID } from './kinds';
import { deedLink, logDeed } from './api';

function Done({ deed, onClose }) {
    const { user } = useAppContext();
    const kind = KIND_BY_ID[deed.kind];
    const link = withShareCode(deedLink(deed.id), useShareCode(user?.id));
    return (
        <Sheet title="Logged" onClose={onClose} className="jf-after">
            <p className="jf-after-what"><Check size={18} aria-hidden="true" /> <span>{kind.name}, {deed.city}</span></p>
            <div className="jf-after-part">
                <p>{deed.held ? 'A moderator is taking a quick look first. You’ll hear when it shows.'
                    : `Once someone checks it, you get up to 10 points and ${PLACE_BY_ID[deed.place].name.toLowerCase()} in your town wakes up a little.`}</p>
            </div>
            {!deed.held && <BringFriend link={link} title="Ask someone to check it" hint="Best is someone who was there. New friends count too: two of them are enough."
                message={`I ${kind.did} in ${deed.city}. Can you check it?`} />}
            <div className="jf-after-row is-foot"><Button kind="ghost" onClick={onClose}>Done</Button></div>
        </Sheet>
    );
}

export default function LogDeed({ town, start, onClose, onLogged }) {
    const { uploadPostImage } = useAppContext();
    const [kind, setKind] = useState(start || null);
    const [note, setNote] = useState('');
    const [photo, setPhoto] = useState(null);
    const [preview, setPreview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [logged, setLogged] = useState(null);
    useEffect(() => {
        if (!photo) { setPreview(null); return undefined; }
        const url = URL.createObjectURL(photo);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [photo]);

    const words = Boolean(KIND_BY_ID[kind]?.noPhoto);
    // Redrawing the photo makes it smaller and drops the location saved inside it.
    const pickPhoto = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setError('');
        try { setPhoto(await prepareImage(file, { maxSide: 1200 })); } catch (err) { setError(err.message); }
    };
    const send = async (e) => {
        e.preventDefault();
        const text = note.trim();
        const missing = !kind ? 'Pick what you did first.' : !photo && !words ? 'Add a photo of what you did.' : !photo && text.length < 3 ? 'Say what you did in a few words, or add a photo.' : text && text.length < 3 ? 'Say a little more, or leave the words out.' : '';
        if (missing) { setError(missing); return; }
        setBusy(true); setError('');
        try {
            const photoPath = photo ? photoPathOf(await uploadPostImage(photo)) : null;
            const made = await logDeed({ kind, town, photoPath, note: text });
            noteJoined();
            setLogged({ ...made, kind, city: town.city });
            onLogged();
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    if (logged) return <Done deed={logged} onClose={onClose} />;
    return (
        <Sheet title="Log a good deed" onClose={onClose}>
            <form className="gd-form" onSubmit={send}>
                <div className="sp-field" role="group" aria-label="What did you do?">
                    <span className="sp-label">What did you do in {town.city}?</span>
                    <div className="jf-help">
                        {DEED_KINDS.map((k) => (
                            <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setError(''); }}><span aria-hidden="true">{k.emoji}</span> {k.name}</button>
                        ))}
                    </div>
                </div>
                <div className="sp-photo">
                    {preview && <img src={preview} alt="The one you picked" />}
                    <label className="ds-btn ds-btn-secondary">
                        <Camera size={16} aria-hidden="true" /> {photo ? 'Change the photo' : words ? 'Add a photo (you can skip this)' : 'Add a photo'}
                        <input type="file" accept="image/*" onChange={pickPhoto} />
                    </label>
                    {photo && <button type="button" className="ds-iconbtn" onClick={() => setPhoto(null)} aria-label="Remove the photo"><X size={18} aria-hidden="true" /></button>}
                    <span className="sp-hint">{words ? 'Please don’t photograph the people you helped.' : 'Show the work, like the full bag or the planted tree. Leave out faces, house numbers and plates.'} We remove the location saved inside the photo.</span>
                </div>
                <label className="sp-field"><span className="sp-label">Say it in a few words{words && !photo ? '' : ' (optional)'}</span>
                    <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder={words ? 'An hour of algebra at the library' : 'Two bags from the canal path'} />
                </label>
                {error && <p className="jf-note is-error" role="alert">{error}</p>}
                <Button kind="primary" type="submit" disabled={busy}>{busy ? 'Logging it…' : 'Log it'}</Button>
                <p className="sp-hint">Everyone can see your name, the town, the photo and your words. Never your address. Don’t touch needles, chemicals or anything heavy: call the city for those.</p>
            </form>
        </Sheet>
    );
}
