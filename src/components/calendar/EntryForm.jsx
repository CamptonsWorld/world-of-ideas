// Add or edit a calendar entry for a club, a mission or an idea. The database
// checks every rule again (who may add, in-person safety, links, limits).
import React, { useEffect, useMemo, useState } from 'react';
import { Sheet, Button } from '../../redesign/ui';
import { ENTRY_KINDS, REPEATS, createEntry, updateEntry, getDetails } from './api';

const pad = (n) => String(n).padStart(2, '0');
const toDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const localZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
const SPACE_LABEL = { club: 'Clubs you lead', mission: 'Missions you run', idea: 'Ideas you steward' };

const initial = (entry, preset, spaces) => {
    if (entry) {
        const s = new Date(entry.starts_at);
        const e = new Date(entry.ends_at);
        return {
            space: entry.group_id ? `club:${entry.group_id}` : entry.mission_id ? `mission:${entry.mission_id}` : `idea:${entry.idea_id}`,
            title: entry.title, description: entry.description || '', kind: entry.kind,
            date: toDate(s), start: toTime(s), end: toTime(e), allDay: !!entry.all_day,
            isOnline: entry.is_online, city: entry.city || '', placeName: entry.place_name || '', spots: entry.spots || '',
            repeat: entry.repeat_rule || 'none', repeatUntil: entry.repeat_until || toDate(new Date(s.getTime() + 56 * 864e5)), address: '', meetingLink: '',
        };
    }
    const d = preset?.date && preset.date > new Date() ? preset.date : new Date(Date.now() + 2 * 864e5);
    const first = preset?.groupId ? `club:${preset.groupId}` : spaces.length === 1 ? `${spaces[0].kind}:${spaces[0].id}` : '';
    return {
        space: first, title: '', description: '', kind: 'meeting', date: toDate(d), start: '18:00', end: '19:00', allDay: false,
        isOnline: true, city: '', placeName: '', spots: '', repeat: 'none', repeatUntil: toDate(new Date(d.getTime() + 56 * 864e5)),
        address: '', meetingLink: '',
    };
};

export default function EntryForm({ entry, preset, spaces, onClose, onSaved }) {
    const [f, setF] = useState(() => initial(entry, preset, spaces));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
    const groups = useMemo(() => ['club', 'mission', 'idea'].map((k) => [k, spaces.filter((s) => s.kind === k)]).filter(([, l]) => l.length), [spaces]);

    // Editing: fill in the private address or link the host already saved.
    useEffect(() => {
        if (!entry) return;
        getDetails(entry.source_id).then((d) => {
            if (d) setF((x) => ({ ...x, address: d.address || '', meetingLink: d.meeting_link || '' }));
        }).catch(() => {});
    }, [entry]);

    const save = async () => {
        setError('');
        const [kind, id] = f.space.split(':');
        if (!entry && !id) { setError('Pick the club, mission or idea this is for.'); return; }
        if (f.title.trim().length < 3) { setError('Give it a title (3 characters or more).'); return; }
        const startsAt = new Date(`${f.date}T${f.allDay ? '00:00' : f.start}`);
        let endsAt = new Date(`${f.date}T${f.allDay ? '23:59' : f.end}`);
        if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) { setError('Pick a date and times.'); return; }
        if (endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 864e5); // ends after midnight
        const payload = {
            ...f, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), timeZone: localZone(),
            groupId: kind === 'club' ? id : null, missionId: kind === 'mission' ? id : null, ideaId: kind === 'idea' ? id : null,
        };
        setBusy(true);
        try {
            const saved = entry ? await updateEntry(entry.source_id, payload) : await createEntry(payload);
            onSaved(saved, saved?.status === 'review'
                ? 'Saved. It will show once a moderator has checked it.'
                : entry ? 'Saved. People who said yes were told about any change of time or place.' : 'Added to the calendar. Members were told.');
        } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    return (
        <Sheet title={entry ? 'Edit calendar entry' : 'Add to the calendar'} onClose={onClose}
            footer={(
                <div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                    <Button onClick={onClose}>Not now</Button>
                    <Button kind="primary" disabled={busy} onClick={save}>{entry ? 'Save changes' : 'Add it'}</Button>
                </div>
            )}>
            <div className="cal-form">
                {!entry && (
                    <label>For
                        <select className="ds-input" value={f.space} onChange={set('space')}>
                            <option value="">Pick one…</option>
                            {groups.map(([k, list]) => (
                                <optgroup key={k} label={SPACE_LABEL[k]}>
                                    {list.map((s) => <option key={s.id} value={`${s.kind}:${s.id}`}>{s.title}</option>)}
                                </optgroup>
                            ))}
                        </select>
                    </label>
                )}
                <label>Title
                    <input className="ds-input" maxLength={120} value={f.title} onChange={set('title')} placeholder="Weekly planning call" />
                </label>
                <div className="cal-two">
                    <label>Kind
                        <select className="ds-input" value={f.kind} onChange={set('kind')}>
                            {Object.entries(ENTRY_KINDS).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
                        </select>
                    </label>
                    <label>Repeats
                        <select className="ds-input" value={f.repeat} onChange={set('repeat')}>
                            {Object.entries(REPEATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                    </label>
                </div>
                <div className="cal-three">
                    <label>Date<input className="ds-input" type="date" value={f.date} onChange={set('date')} /></label>
                    {!f.allDay && <label>Starts<input className="ds-input" type="time" value={f.start} onChange={set('start')} /></label>}
                    {!f.allDay && <label>Ends<input className="ds-input" type="time" value={f.end} onChange={set('end')} /></label>}
                </div>
                <label className="cal-check"><input type="checkbox" checked={f.allDay} onChange={set('allDay')} /> All day</label>
                {f.repeat !== 'none' && (
                    <label>Repeat until (up to 6 months)
                        <input className="ds-input" type="date" value={f.repeatUntil} onChange={set('repeatUntil')} />
                    </label>
                )}
                <label className="cal-check"><input type="checkbox" checked={f.isOnline} onChange={set('isOnline')} /> Online</label>
                {f.isOnline ? (
                    <label>Meeting link (only people going or maybe see it)
                        <input className="ds-input" type="url" inputMode="url" maxLength={500} value={f.meetingLink} onChange={set('meetingLink')} placeholder="https://" />
                    </label>
                ) : (
                    <>
                        <p className="ds-small" style={{ margin: 0 }}>In person: adults only, at a public place (a park, library or cafe). Hosting needs Helper Trust.</p>
                        <div className="cal-two">
                            <label>Public place<input className="ds-input" maxLength={120} value={f.placeName} onChange={set('placeName')} placeholder="Central library, room B" /></label>
                            <label>City<input className="ds-input" maxLength={80} value={f.city} onChange={set('city')} placeholder="Phoenix" /></label>
                        </div>
                        <label>Exact address (only people going or maybe see it)
                            <input className="ds-input" maxLength={300} value={f.address} onChange={set('address')} />
                        </label>
                    </>
                )}
                <label>Spots (leave empty for no limit)
                    <input className="ds-input" type="number" min={1} max={1000} value={f.spots} onChange={set('spots')} />
                </label>
                <label>What it's about
                    <textarea className="ds-input" maxLength={2000} value={f.description} onChange={set('description')} placeholder="Agenda, what to bring, who it's for" />
                </label>
                {error && <p className="cal-error" role="alert">{error}</p>}
            </div>
        </Sheet>
    );
}
