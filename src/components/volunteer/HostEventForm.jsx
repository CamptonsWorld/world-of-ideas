// Create or edit a volunteer event. Stewards host for their ideas and club
// leaders for their clubs; the database checks every rule again.
import React, { useEffect, useMemo, useState } from 'react';
import { usePlans } from '../../context/PlansContext';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { EVENT_KINDS, kindInfo, listHostableSpaces, createEvent, updateEvent } from './api';
import { setEventLocation } from '../missions/api';
import { geocodeCity } from '../missions/geocode';

const pad = (n) => String(n).padStart(2, '0');
const toDateInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const label = { fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' };

// Builds the form's starting values, from an event when editing.
const initialForm = (event, priv, preset) => {
    if (event) {
        const s = new Date(event.starts_at);
        const e = new Date(event.ends_at);
        return {
            space: event.idea_id ? `idea:${event.idea_id}` : `club:${event.group_id}`,
            title: event.title, description: event.description || '', kind: event.kind,
            date: toDateInput(s), start: toTimeInput(s), end: toTimeInput(e),
            isOnline: event.is_online, city: event.city || '', placeName: event.place_name || '',
            spots: event.spots, bring: event.bring || '', safetyNotes: event.safety_notes || '',
            address: priv?.address || '', meetingLink: priv?.meeting_link || '', contactNote: priv?.contact_note || '',
        };
    }
    const d = new Date(Date.now() + 7 * 864e5);
    const k = kindInfo('cleanup');
    return {
        space: preset?.ideaId ? `idea:${preset.ideaId}` : preset?.groupId ? `club:${preset.groupId}` : '',
        title: '', description: '', kind: 'cleanup', date: toDateInput(d), start: '09:00', end: '12:00',
        isOnline: false, city: preset?.city || '', placeName: '', spots: 20, bring: k.bring, safetyNotes: k.safety,
        address: '', meetingLink: '', contactNote: '',
    };
};

export default function HostEventForm({ event = null, privateDetails = null, preset = null, onDone, onCancel }) {
    const { ageBand } = usePlans();
    const editing = !!event;
    const [form, setForm] = useState(() => initialForm(event, privateDetails, preset));
    const [spaces, setSpaces] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (editing) return undefined;
        let active = true;
        listHostableSpaces()
            .then((rows) => {
                if (!active) return;
                setSpaces(rows);
                setForm((f) => {
                    if (f.space) return f;
                    const first = rows[0];
                    return first ? { ...f, space: `${first.kind}:${first.id}`, city: f.city || first.city || '' } : f;
                });
            })
            .catch((e) => { if (active) { setSpaces([]); setError(e.message); } });
        return () => { active = false; };
    }, [editing]);

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    // Changing the kind swaps in its starter text, unless the organizer already edited it.
    const setKind = (kind) => setForm((f) => {
        const old = kindInfo(f.kind);
        const next = kindInfo(kind);
        return {
            ...f, kind,
            bring: !f.bring || f.bring === old.bring ? next.bring : f.bring,
            safetyNotes: !f.safetyNotes || f.safetyNotes === old.safety ? next.safety : f.safetyNotes,
        };
    });

    const times = useMemo(() => {
        if (!form.date || !form.start || !form.end) return null;
        const s = new Date(`${form.date}T${form.start}`);
        let e = new Date(`${form.date}T${form.end}`);
        if (e <= s) e = new Date(e.getTime() + 864e5); // ends after midnight
        return { s, e, hours: (e - s) / 36e5 };
    }, [form.date, form.start, form.end]);

    const inPersonBlocked = !form.isOnline && ageBand && ageBand !== '18+';

    const submit = async (e) => {
        e.preventDefault();
        setError('');
        if (!times) { setError('Pick a date, start and end time.'); return; }
        if (times.hours > 12) { setError('Events can run up to 12 hours.'); return; }
        const [kindOfSpace, spaceId] = String(form.space).split(':');
        const payload = {
            ...form,
            ideaId: kindOfSpace === 'idea' ? spaceId : null,
            groupId: kindOfSpace === 'club' ? spaceId : null,
            startsAt: times.s.toISOString(), endsAt: times.e.toISOString(),
        };
        setBusy(true);
        try {
            const saved = editing ? await updateEvent(event.id, payload) : await createEvent(payload);
            // Put a new in-person event on the Missions globe (rounded to about
            // 1 km). Best effort: the event is saved either way.
            if (!editing && saved?.id && !saved.is_online && saved.city) {
                geocodeCity(saved.city).then((p) => (p ? setEventLocation(saved.id, p.lat, p.lng) : null)).catch(() => {});
            }
            onDone?.(saved);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (!editing && spaces && spaces.length === 0) {
        return (
            <div style={{ ...ui.card, display: 'grid', gap: '0.5rem' }}>
                <h3 style={ui.sectionTitle}>Host an event</h3>
                <p style={{ ...ui.muted, margin: 0 }}>
                    Events belong to an idea or a club. Start an idea, become a steward of one, or lead a club, and you can host its volunteer days here.
                </p>
                {error && <div role="alert" style={ui.error}>{error}</div>}
                <div><button type="button" onClick={onCancel} style={ui.btnGhost}>Close</button></div>
            </div>
        );
    }

    return (
        <form onSubmit={submit} style={{ ...ui.card, display: 'grid', gap: '0.7rem' }} aria-label={editing ? 'Edit event' : 'Host an event'}>
            <h3 style={{ ...ui.sectionTitle, margin: 0 }}>{editing ? 'Edit event' : 'Host an event'}</h3>

            {!editing && (
                <label style={label}>For
                    <select required value={form.space} onChange={(e) => {
                        const v = e.target.value;
                        const row = (spaces || []).find((r) => `${r.kind}:${r.id}` === v);
                        set({ space: v, city: form.city || row?.city || '' });
                    }} style={ui.input} disabled={!spaces}>
                        {!spaces && <option>Loading…</option>}
                        {(spaces || []).map((r) => (
                            <option key={`${r.kind}:${r.id}`} value={`${r.kind}:${r.id}`}>{r.kind === 'club' ? `Club: ${r.title}` : r.title}</option>
                        ))}
                    </select>
                </label>
            )}

            <label style={label}>Title
                <input required minLength={3} maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })}
                    placeholder="e.g. Creek cleanup at Buffalo Bayou" style={ui.input} />
            </label>

            {!editing && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
                    <label style={label}>Kind
                        <select value={form.kind} onChange={(e) => setKind(e.target.value)} style={ui.input}>
                            {Object.entries(EVENT_KINDS).map(([id, k]) => <option key={id} value={id}>{k.emoji} {k.label}</option>)}
                        </select>
                    </label>
                    <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.25rem' }}>
                        <legend style={{ fontSize: '0.85rem', fontWeight: 700, padding: 0, marginBottom: '0.25rem' }}>Where</legend>
                        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', minHeight: '38px' }}>
                            <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.9rem' }}>
                                <input type="radio" name="where" checked={!form.isOnline} onChange={() => set({ isOnline: false })} /> In person
                            </label>
                            <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.9rem' }}>
                                <input type="radio" name="where" checked={form.isOnline} onChange={() => set({ isOnline: true })} /> Online
                            </label>
                        </div>
                    </fieldset>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.6rem' }}>
                <label style={label}>Date
                    <input type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} style={ui.input} />
                </label>
                <label style={label}>Starts
                    <input type="time" required value={form.start} onChange={(e) => set({ start: e.target.value })} style={ui.input} />
                </label>
                <label style={label}>Ends
                    <input type="time" required value={form.end} onChange={(e) => set({ end: e.target.value })} style={ui.input} />
                </label>
                <label style={label}>Spots
                    <input type="number" min={1} max={500} required value={form.spots} onChange={(e) => set({ spots: e.target.value })} style={ui.input} />
                </label>
            </div>

            {!form.isOnline ? (
                <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem' }}>
                        <label style={label}>City
                            <input required={!editing} disabled={editing} maxLength={80} value={form.city} onChange={(e) => set({ city: e.target.value })} placeholder="e.g. Houston, TX" style={ui.input} />
                        </label>
                        <label style={label}>Public meeting place
                            <input required maxLength={120} value={form.placeName} onChange={(e) => set({ placeName: e.target.value })} placeholder="e.g. Hermann Park, north lot" style={ui.input} />
                        </label>
                    </div>
                    <label style={label}>Exact address or meeting point <span style={{ ...ui.muted, fontWeight: 500 }}>Only people with a spot see this.</span>
                        <input maxLength={300} value={form.address} onChange={(e) => set({ address: e.target.value })} placeholder="e.g. 6001 Fannin St, by the visitor center" style={ui.input} />
                    </label>
                </>
            ) : (
                <label style={label}>Meeting link <span style={{ ...ui.muted, fontWeight: 500 }}>Only people with a spot see this.</span>
                    <input type="url" pattern="https://.*" maxLength={300} value={form.meetingLink} onChange={(e) => set({ meetingLink: e.target.value })} placeholder="https://…" style={ui.input} />
                </label>
            )}

            <label style={label}>What you'll do
                <textarea maxLength={4000} value={form.description} onChange={(e) => set({ description: e.target.value })}
                    placeholder="What the day looks like, and what it moves forward in the plan." style={{ ...ui.input, minHeight: '70px' }} />
            </label>
            <label style={label}>What to bring
                <textarea maxLength={1000} value={form.bring} onChange={(e) => set({ bring: e.target.value })} style={{ ...ui.input, minHeight: '50px' }} />
            </label>
            <label style={label}>Safety notes
                <textarea maxLength={1000} value={form.safetyNotes} onChange={(e) => set({ safetyNotes: e.target.value })} style={{ ...ui.input, minHeight: '50px' }} />
            </label>
            <label style={label}>How to find you on the day <span style={{ ...ui.muted, fontWeight: 500 }}>Optional. Only people with a spot see this.</span>
                <input maxLength={300} value={form.contactNote} onChange={(e) => set({ contactNote: e.target.value })} placeholder="e.g. Look for the green flag by the fountain" style={ui.input} />
            </label>

            {!form.isOnline && (
                <div style={{ ...ui.muted, padding: '0.6rem 0.75rem', borderRadius: '10px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)' }}>
                    In-person events meet in a public place, are for adults (18+), and need Helper Trust to host.
                    Read <FieldGuideLink articleId="before-you-meet" /> and <FieldGuideLink articleId="on-the-day" />.
                </div>
            )}
            {inPersonBlocked && <div role="alert" style={ui.error}>In-person events are hosted by adults. You can host an online one.</div>}
            {error && <div role="alert" style={ui.error}>{error}</div>}

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="submit" disabled={busy || inPersonBlocked} style={ui.btnPrimary}>{editing ? 'Save changes' : 'Post event'}</button>
                <button type="button" onClick={onCancel} style={ui.btnGhost}>Cancel</button>
            </div>
            {editing && <div style={ui.muted}>If you change the time or place, everyone who signed up is told.</div>}
        </form>
    );
}
