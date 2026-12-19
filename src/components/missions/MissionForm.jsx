// Post a mission. Anyone signed in can post one (in-person ones need Helper
// Trust); linking it to an idea or a club needs its stewards or leaders. The
// database checks every rule again and scans the post for scam signs.
import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { listHostableSpaces } from '../volunteer/api';
import { MISSION_KINDS, MISSION_CATEGORIES, EFFORTS, EFFORT_POINTS, createMission } from './api';
import { searchPlaces } from './geocode';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'MXN', 'BRL', 'JPY', 'ZAR', 'NGN', 'KES'];
const label = { fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' };
const hint = { ...ui.muted, fontWeight: 500 };
const isoDay = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

export default function MissionForm({ preset = null, onDone, onCancel }) {
    const { user } = useAppContext();
    const [form, setForm] = useState({
        kind: 'volunteer', title: '', description: '', category: preset?.category || 'cleanup', effort: 'hour',
        isRemote: false, cityText: preset?.city || '', city: '', lat: null, lng: null, placeName: '',
        slots: 5, deadline: isoDay(21), proofHint: 'A photo of what you did, and anything you counted.',
        rewardCoins: 20, payAmount: '', payCurrency: 'USD', payNote: 'Paid on delivery by bank transfer.', space: '',
    });
    const [places, setPlaces] = useState([]);
    const [searching, setSearching] = useState(false);
    const [spaces, setSpaces] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const timer = useRef(null);
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    useEffect(() => {
        let active = true;
        listHostableSpaces().then((rows) => { if (active) setSpaces(rows); }).catch(() => { /* linking is optional */ });
        return () => { active = false; };
    }, []);

    // Look the place up as they type (debounced). Only the typed text is sent.
    const onCityText = (text) => {
        set({ cityText: text, city: '', lat: null, lng: null });
        clearTimeout(timer.current);
        if (text.trim().length < 2) { setPlaces([]); return; }
        timer.current = setTimeout(async () => {
            setSearching(true);
            try { setPlaces(await searchPlaces(text)); } catch (e) { setPlaces([]); setError(e.message); } finally { setSearching(false); }
        }, 350);
    };
    useEffect(() => () => clearTimeout(timer.current), []);

    const useMyLocation = () => {
        if (!navigator.geolocation) { setError('Your browser can\u2019t share a location. Type the city instead.'); return; }
        navigator.geolocation.getCurrentPosition(
            (pos) => set({
                lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100,
                city: form.cityText.trim() || form.city,
            }),
            () => setError('Couldn\u2019t get your location. Type the city instead.'),
            { maximumAge: 600000, timeout: 10000 },
        );
    };

    const total = form.kind === 'reward' ? (Number(form.rewardCoins) || 0) * (Number(form.slots) || 1) : 0;
    const wallet = Number(user?.coins ?? user?.cash ?? 0);

    const submit = async (e) => {
        e.preventDefault();
        setError('');
        if (!form.isRemote && (form.lat == null || !(form.city || form.cityText).trim())) {
            setError('Pick the city from the list (or use your location) so the mission lands on the map.');
            return;
        }
        const [spaceKind, spaceId] = String(form.space || '').split(':');
        setBusy(true);
        try {
            const saved = await createMission({
                ...form,
                city: form.city || form.cityText.trim(),
                deadline: new Date(`${form.deadline}T23:59:00`).toISOString(),
                ideaId: spaceKind === 'idea' ? spaceId : null,
                groupId: spaceKind === 'club' ? spaceId : null,
            });
            onDone?.(saved);
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    return (
        <form onSubmit={submit} style={{ ...ui.card, display: 'grid', gap: '0.8rem' }}>
            <h3 style={ui.sectionTitle}>Post a mission</h3>

            <div role="radiogroup" aria-label="Kind of mission" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.5rem' }}>
                {Object.entries(MISSION_KINDS).map(([id, k]) => (
                    <button key={id} type="button" role="radio" aria-checked={form.kind === id} onClick={() => set({ kind: id })}
                        style={{
                            textAlign: 'left', padding: '0.6rem 0.75rem', borderRadius: '12px', cursor: 'pointer', fontFamily: 'inherit',
                            border: `2px solid ${form.kind === id ? k.color : 'var(--color-border)'}`, background: 'var(--bg-app)', color: 'var(--color-text-main)',
                        }}>
                        <div style={{ fontWeight: 800 }}>{k.label}</div>
                        <div style={{ ...hint, fontSize: '0.78rem' }}>{k.blurb}</div>
                    </button>
                ))}
            </div>

            <label style={label}>What needs doing
                <input required minLength={3} maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })}
                    placeholder="e.g. Beach cleanup: one bag, one hour" style={ui.input} />
            </label>
            <label style={label}>Details
                <textarea maxLength={4000} value={form.description} onChange={(e) => set({ description: e.target.value })}
                    placeholder="What to do, what to bring, and why it matters." style={{ ...ui.input, minHeight: '80px' }} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.6rem' }}>
                <label style={label}>Type
                    <select value={form.category} onChange={(e) => set({ category: e.target.value })} style={ui.input}>
                        {Object.entries(MISSION_CATEGORIES).map(([id, c]) => <option key={id} value={id}>{c.emoji} {c.label}</option>)}
                    </select>
                </label>
                <label style={label}>Effort
                    <select value={form.effort} onChange={(e) => set({ effort: e.target.value })} style={ui.input}>
                        {Object.entries(EFFORTS).map(([id, l]) => <option key={id} value={id}>{l}{form.kind === 'volunteer' ? ` (+${EFFORT_POINTS[id]} points)` : ''}</option>)}
                    </select>
                </label>
                <label style={label}>People needed
                    <input type="number" min={1} max={100} value={form.slots} onChange={(e) => set({ slots: e.target.value })} style={ui.input} />
                </label>
                <label style={label}>Open until
                    <input type="date" required min={isoDay(0)} max={isoDay(180)} value={form.deadline} onChange={(e) => set({ deadline: e.target.value })} style={ui.input} />
                </label>
            </div>

            <label style={{ ...label, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input type="checkbox" checked={form.isRemote} onChange={(e) => set({ isRemote: e.target.checked })} />
                Can be done from anywhere (remote)
            </label>
            {!form.isRemote && (
                <div style={{ display: 'grid', gap: '0.5rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
                    <label style={label}>City
                        <input required value={form.cityText} maxLength={80} onChange={(e) => onCityText(e.target.value)} placeholder="e.g. Galveston, TX" style={ui.input} autoComplete="off" />
                    </label>
                    {searching && <div style={ui.muted}>Looking it up…</div>}
                    {places.length > 0 && form.lat == null && (
                        <div role="listbox" aria-label="Matching places" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {places.map((p) => (
                                <button key={`${p.label}-${p.lat}`} type="button" role="option" aria-selected={false}
                                    onClick={() => { set({ city: p.city, cityText: p.city, lat: p.lat, lng: p.lng }); setPlaces([]); }}
                                    style={{ ...ui.btnGhost, fontSize: '0.8rem', padding: '0.3rem 0.7rem' }}>{p.label}</button>
                            ))}
                        </div>
                    )}
                    <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        {form.lat != null
                            ? <span style={{ ...ui.chip, color: '#27ae60' }}>📍 On the map near {form.city || form.cityText}</span>
                            : <span style={hint}>Pick a match above so it shows on the globe.</span>}
                        <button type="button" onClick={useMyLocation} style={ui.btnLink}>Use my location</button>
                    </div>
                    <label style={label}>Public meeting spot
                        <input required maxLength={120} value={form.placeName} onChange={(e) => set({ placeName: e.target.value })}
                            placeholder="e.g. Public beach, east access" style={ui.input} />
                        <span style={hint}>A park, beach, library or community center. Never a home address. The pin is rounded to about 1 km.</span>
                    </label>
                </div>
            )}

            {form.kind === 'reward' && (
                <label style={label}>Coins for each person
                    <input type="number" min={1} max={10000} value={form.rewardCoins} onChange={(e) => set({ rewardCoins: e.target.value })} style={{ ...ui.input, maxWidth: '200px' }} />
                    <span style={hint}>{total.toLocaleString()} coins in total leave your wallet now and are paid out as you confirm work. You have {wallet.toLocaleString()}. Unused coins come back when it ends.</span>
                </label>
            )}
            {form.kind === 'paid' && (
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <label style={{ ...label, flex: '1 1 160px' }}>Pay for each person
                            <input type="number" min={1} step="0.01" required value={form.payAmount} onChange={(e) => set({ payAmount: e.target.value })} style={ui.input} />
                        </label>
                        <label style={{ ...label, flex: '0 1 120px' }}>Currency
                            <select value={form.payCurrency} onChange={(e) => set({ payCurrency: e.target.value })} style={ui.input}>
                                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </label>
                    </div>
                    <label style={label}>How you'll pay
                        <input maxLength={300} value={form.payNote} onChange={(e) => set({ payNote: e.target.value })} style={ui.input} />
                        <span style={hint}>Pay is settled directly between you and the person, not through the site. Paid missions need Builder Trust or a verified identity, and your first one is checked by a moderator. <FieldGuideLink articleId="spot-scams" /></span>
                    </label>
                </div>
            )}

            <label style={label}>Proof that counts
                <input maxLength={500} value={form.proofHint} onChange={(e) => set({ proofHint: e.target.value })} style={ui.input} />
            </label>

            {spaces.length > 0 && (
                <label style={label}>Part of an idea or club (optional)
                    <select value={form.space} onChange={(e) => set({ space: e.target.value })} style={ui.input}>
                        <option value="">Not linked</option>
                        {spaces.map((s) => <option key={`${s.kind}:${s.id}`} value={`${s.kind}:${s.id}`}>{s.kind === 'idea' ? '💡' : '🔮'} {s.title}</option>)}
                    </select>
                </label>
            )}

            {error && <div role="alert" style={ui.error}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" disabled={busy} style={ui.btnPrimary}>{busy ? 'Posting…' : 'Post mission'}</button>
                <button type="button" onClick={onCancel} style={ui.btnGhost}>Cancel</button>
            </div>
        </form>
    );
}
