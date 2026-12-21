// Post a mission in two short steps: pick a ready-made mission (or start blank),
// then say where and when. Everything else is filled in from the template and
// tucked under "More options". Anyone signed in can post (in-person ones need
// Helper Trust); linking to an idea or club needs its stewards or leaders. The
// database checks every rule again and scans the post for scam signs.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../features';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { listHostableSpaces } from '../volunteer/api';
import { createAsk, money } from '../sponsors/api';
import { MISSION_KINDS, MISSION_CATEGORIES, EFFORTS, EFFORT_POINTS, createMission } from './api';
import { linkMissionToFlagship } from '../flagship/api';
import { MISSION_TEMPLATES, TEMPLATE_GROUPS, getTemplate } from './templates';
import { searchPlaces } from './geocode';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'MXN', 'BRL', 'JPY', 'ZAR', 'NGN', 'KES'];
const label = { fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' };
const hint = { ...ui.muted, fontWeight: 500 };
const panel = { display: 'grid', gap: '0.5rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px solid var(--color-border)' };
const isoDay = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

const BLANK = {
    kind: 'volunteer', title: '', description: '', category: 'cleanup', effort: 'hour',
    isRemote: false, cityText: '', city: '', lat: null, lng: null, pinned: false, placeName: '',
    slots: 5, deadline: isoDay(14), proofHint: 'A photo of what you did, and anything you counted.',
    rewardCoins: 20, payAmount: '', payCurrency: 'USD', payNote: 'Paid on delivery by bank transfer.', space: '',
};

// Turns a template, a mission to copy, or a pin dropped on the globe into form values.
function startingValues(preset) {
    const f = { ...BLANK };
    const t = preset?.templateId ? getTemplate(preset.templateId) : null;
    if (t) {
        Object.assign(f, {
            title: t.title, category: t.category, effort: t.effort, slots: t.slots, isRemote: !!t.remote,
            placeName: t.place || '', proofHint: t.proof,
            description: t.bring ? `${t.description}\n\nBring: ${t.bring}.` : t.description,
        });
    }
    const m = preset?.copyFrom;
    if (m) {
        Object.assign(f, {
            title: m.title, description: m.description || '', category: m.category, effort: m.effort,
            slots: m.slots || 5, isRemote: !!m.is_remote, proofHint: m.proof_hint || f.proofHint,
        });
    }
    if (preset?.lat != null) Object.assign(f, { lat: preset.lat, lng: preset.lng, pinned: true, isRemote: false });
    if (preset?.city) Object.assign(f, { cityText: preset.city, city: preset.city });
    // A crew for a flagship day runs until the day after it.
    if (preset?.deadline) f.deadline = preset.deadline;
    if (preset?.flagship?.name && f.title) f.title = `${preset.flagship.name}: ${f.title}`.slice(0, 120);
    return f;
}

function TemplatePicker({ onPick, onCancel, pinned }) {
    return (
        <div style={{ ...ui.card, display: 'grid', gap: '0.9rem' }}>
            <div>
                <h3 style={{ ...ui.sectionTitle, marginBottom: '0.2rem' }}>Post a mission</h3>
                <div style={hint}>
                    {pinned ? 'You dropped a pin on the globe. ' : ''}Pick one to start from. You can change anything before it goes live.
                </div>
            </div>
            {TEMPLATE_GROUPS.filter((g) => MISSION_TEMPLATES.some((t) => t.group === g.id && !(pinned && t.remote))).map((g) => (
                <div key={g.id}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)', marginBottom: '0.4rem' }}>{g.label}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '0.5rem' }}>
                        {MISSION_TEMPLATES.filter((t) => t.group === g.id && !(pinned && t.remote)).map((t) => (
                            <button key={t.id} type="button" onClick={() => onPick(t.id)}
                                style={{ display: 'flex', gap: '0.55rem', alignItems: 'flex-start', textAlign: 'left', padding: '0.65rem 0.75rem', borderRadius: '12px',
                                    border: '1px solid var(--color-border)', background: 'var(--bg-app)', color: 'var(--color-text-main)', cursor: 'pointer', fontFamily: 'inherit' }}>
                                <span aria-hidden="true" style={{ fontSize: '1.4rem', lineHeight: 1 }}>{t.emoji}</span>
                                <span>
                                    <span style={{ display: 'block', fontWeight: 800, fontSize: '0.9rem' }}>{t.name}</span>
                                    <span style={{ display: 'block', ...hint, fontSize: '0.78rem' }}>{t.blurb}</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            ))}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => onPick(null)} style={ui.btnGhost}>Start from scratch</button>
                <button type="button" onClick={onCancel} style={ui.btnLink}>Cancel</button>
            </div>
        </div>
    );
}

export default function MissionForm({ preset = null, onDone, onCancel }) {
    const { user } = useAppContext();
    const skipPicker = !!(preset?.templateId || preset?.copyFrom);
    const [step, setStep] = useState(skipPicker ? 'form' : 'pick');
    const [templateId, setTemplateId] = useState(preset?.templateId || null);
    const [form, setForm] = useState(() => startingValues(preset));
    const [more, setMore] = useState(false);
    const [withAsk, setWithAsk] = useState(false);
    // Money parts stay closed until their own switches are on (paid listings, sponsors).
    const { isOn } = useFeatures();
    const paidOpen = isOn('roles_paid');
    const asksOpen = isOn('sponsors_grants');
    const [places, setPlaces] = useState([]);
    const [searching, setSearching] = useState(false);
    const [spaces, setSpaces] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const timer = useRef(null);
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));
    const template = useMemo(() => getTemplate(templateId), [templateId]);

    useEffect(() => {
        let active = true;
        listHostableSpaces().then((rows) => { if (active) setSpaces(rows); }).catch(() => { /* linking is optional */ });
        return () => { active = false; };
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);

    const pick = (id) => {
        setTemplateId(id);
        const next = startingValues({ ...preset, templateId: id });
        // Keep a place they already chose.
        if (form.lat != null) Object.assign(next, { lat: form.lat, lng: form.lng, pinned: form.pinned, cityText: form.cityText, city: form.city });
        setForm(next);
        setStep('form');
        setError('');
    };

    // Look the place up as they type (debounced). Only the typed text is sent.
    // A pin dropped on the globe stays put; typing then just names the place.
    const onCityText = (text) => {
        set({ cityText: text, city: '', ...(form.pinned ? {} : { lat: null, lng: null }) });
        clearTimeout(timer.current);
        if (text.trim().length < 2) { setPlaces([]); return; }
        timer.current = setTimeout(async () => {
            setSearching(true);
            // With a pin already on the map, the name is all we need, so a failed lookup is fine.
            try { setPlaces(await searchPlaces(text)); } catch (e) { setPlaces([]); if (!form.pinned) setError(e.message); } finally { setSearching(false); }
        }, 350);
    };

    const useMyLocation = () => {
        if (!navigator.geolocation) { setError('Your browser can\u2019t share a location. Type the city instead.'); return; }
        navigator.geolocation.getCurrentPosition(
            (pos) => set({
                lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100,
                pinned: true, city: form.cityText.trim() || form.city,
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
        const city = (form.city || form.cityText).trim();
        if (!form.isRemote && (form.lat == null || !city)) {
            setError(form.lat == null
                ? 'Pick the city from the list (or use your location) so the mission lands on the map.'
                : 'Name the town or city for the pin.');
            return;
        }
        const [spaceKind, spaceId] = String(form.space || '').split(':');
        setBusy(true);
        try {
            const saved = await createMission({
                ...form,
                city,
                deadline: new Date(`${form.deadline}T23:59:00`).toISOString(),
                ideaId: spaceKind === 'idea' ? spaceId : null,
                groupId: spaceKind === 'club' ? spaceId : null,
            });
            let askNote = null;
            if (asksOpen && withAsk && template?.ask) {
                try {
                    await createAsk({ missionId: saved.id, title: template.ask.title, whatFor: template.ask.whatFor,
                        amountGoal: template.ask.goal, currency: 'USD', accepts: ['in_kind', 'cash'] });
                    askNote = 'asked';
                } catch (err) { askNote = err.message; }
            }
            let flagshipNote = null;
            if (preset?.flagship?.slug) {
                try { await linkMissionToFlagship(saved.id, preset.flagship.slug); flagshipNote = 'linked'; } catch (err) { flagshipNote = err.message; }
            }
            onDone?.({ ...saved, askNote, flagshipNote });
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    if (step === 'pick') return <TemplatePicker onPick={pick} onCancel={onCancel} pinned={form.pinned} />;

    const cat = MISSION_CATEGORIES[form.category] || MISSION_CATEGORIES.other;
    return (
        <form onSubmit={submit} style={{ ...ui.card, display: 'grid', gap: '0.8rem' }}>
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <span aria-hidden="true" style={{ fontSize: '1.6rem', lineHeight: 1 }}>{template?.emoji || cat.emoji}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ ...ui.sectionTitle, margin: 0 }}>{preset?.copyFrom ? `Copy of "${preset.copyFrom.title}"` : template ? template.name : 'Post a mission'}</h3>
                    <div style={hint}>{preset?.copyFrom ? 'Set your own place and dates. The rest is copied, and you can change it.' : 'Say where and when. The rest is filled in, and you can change it.'}</div>
                </div>
                {!preset?.copyFrom && <button type="button" onClick={() => setStep('pick')} style={ui.btnLink}>Pick a different one</button>}
            </div>

            <label style={label}>What needs doing
                <input required minLength={3} maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })}
                    placeholder="e.g. Beach cleanup: one bag, one hour" style={ui.input} />
            </label>

            <label style={{ ...label, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input type="checkbox" checked={form.isRemote} onChange={(e) => set({ isRemote: e.target.checked, ...(e.target.checked ? { pinned: false } : {}) })} />
                Can be done from anywhere (remote)
            </label>
            {!form.isRemote && (
                <div style={panel}>
                    <label style={label}>Town or city
                        <input required value={form.cityText} maxLength={80} onChange={(e) => onCityText(e.target.value)} placeholder="e.g. Galveston, TX" style={ui.input} autoComplete="off" />
                    </label>
                    {searching && <div style={ui.muted}>Looking it up…</div>}
                    {places.length > 0 && (form.lat == null || form.pinned) && !form.city && (
                        <div role="listbox" aria-label="Matching places" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {places.map((p) => (
                                <button key={`${p.label}-${p.lat}`} type="button" role="option" aria-selected={false}
                                    onClick={() => { set({ city: p.city, cityText: p.city, ...(form.pinned ? {} : { lat: p.lat, lng: p.lng }) }); setPlaces([]); }}
                                    style={{ ...ui.btnGhost, fontSize: '0.8rem', padding: '0.3rem 0.7rem' }}>{p.label}</button>
                            ))}
                        </div>
                    )}
                    <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        {form.lat != null
                            ? <span style={{ ...ui.chip, color: '#27ae60' }}>📍 {form.pinned ? 'Your pin is on the map' : `On the map near ${form.city || form.cityText}`}</span>
                            : <span style={hint}>Pick a match above so it shows on the globe.</span>}
                        {form.pinned
                            ? <button type="button" onClick={() => set({ pinned: false, lat: null, lng: null })} style={ui.btnLink}>Remove pin</button>
                            : <button type="button" onClick={useMyLocation} style={ui.btnLink}>Use my location</button>}
                    </div>
                    <label style={label}>Public meeting spot
                        <input required maxLength={120} value={form.placeName} onChange={(e) => set({ placeName: e.target.value })}
                            placeholder="e.g. Public beach, east access" style={ui.input} />
                        <span style={hint}>A park, beach, library or community center. Never a home address. The pin is rounded to about 1 km.</span>
                    </label>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem' }}>
                <label style={label}>Open until
                    <input type="date" required min={isoDay(0)} max={isoDay(180)} value={form.deadline} onChange={(e) => set({ deadline: e.target.value })} style={ui.input} />
                </label>
                <label style={label}>People needed
                    <input type="number" min={1} max={100} value={form.slots} onChange={(e) => set({ slots: e.target.value })} style={ui.input} />
                </label>
            </div>

            <label style={label}>Details
                <textarea maxLength={4000} value={form.description} onChange={(e) => set({ description: e.target.value })}
                    placeholder="What to do, what to bring, and why it matters." style={{ ...ui.input, minHeight: '96px' }} />
            </label>

            {asksOpen && template?.ask && (
                <label style={{ ...panel, display: 'flex', gap: '0.6rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                    <input type="checkbox" checked={withAsk} onChange={(e) => setWithAsk(e.target.checked)} style={{ marginTop: 3 }} />
                    <span>
                        <span style={{ display: 'block', fontWeight: 800, fontSize: '0.88rem' }}>Ask local businesses to sponsor the gear</span>
                        <span style={{ display: 'block', ...hint, fontSize: '0.8rem' }}>
                            Posts "{template.ask.title}" (goal {money(template.ask.goal, 'USD')}) on the Sponsors page. Gear and money go straight to you, never through the site.
                        </span>
                    </span>
                </label>
            )}

            <button type="button" aria-expanded={more} onClick={() => setMore(!more)}
                style={{ ...ui.btnLink, justifySelf: 'start', fontSize: '0.85rem' }}>
                {more ? '▾ Fewer options' : `▸ More options: ${MISSION_KINDS[form.kind].label.toLowerCase()}, ${cat.label.toLowerCase()}, ${EFFORTS[form.effort].toLowerCase()}, proof${spaces.length ? ', idea or club' : ''}`}
            </button>
            {more && (
                <div style={{ display: 'grid', gap: '0.8rem' }}>
                    <div role="radiogroup" aria-label="Kind of mission" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.5rem' }}>
                        {Object.entries(MISSION_KINDS).filter(([id]) => id !== 'paid' || paidOpen || form.kind === 'paid').map(([id, k]) => (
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
                    </div>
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
                </div>
            )}

            {!form.isRemote && (
                <div style={{ ...hint, fontSize: '0.8rem', lineHeight: 1.5 }}>
                    In-person missions are for adults and need Helper Trust to post. <FieldGuideLink articleId="run-a-mission" />
                </div>
            )}
            {error && <div role="alert" style={ui.error}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" disabled={busy} style={ui.btnPrimary}>{busy ? 'Posting…' : form.kind === 'volunteer' ? `Post mission (+${EFFORT_POINTS[form.effort]} points each)` : 'Post mission'}</button>
                <button type="button" onClick={onCancel} style={ui.btnGhost}>Cancel</button>
            </div>
        </form>
    );
}
