// Post or edit a role. Stewards post for their ideas and club leaders for their
// clubs; the database checks every rule again and scans the post for scam signs.
import React, { useEffect, useState } from 'react';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import SkillInput from '../SkillInput';
import { listHostableSpaces } from '../volunteer/api';
import { DURATIONS, PAY_PERIODS, createRole, updateRole } from './api';
import { useFeatures } from '../../features';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'MXN', 'BRL', 'JPY', 'ZAR', 'NGN', 'KES'];
const label = { fontSize: '0.85rem', fontWeight: 700, display: 'grid', gap: '0.25rem' };
const hint = { ...ui.muted, fontWeight: 500 };

const initialForm = (role, preset) => (role ? {
    space: role.idea_id ? `idea:${role.idea_id}` : `club:${role.group_id}`,
    kind: role.kind, title: role.title, description: role.description || '', skills: (role.skills || []).join(', '),
    hoursPerWeek: role.hours_per_week ?? '', duration: role.duration, isRemote: role.is_remote, city: role.city || '',
    openings: role.openings, payMin: role.pay_min ?? '', payMax: role.pay_max ?? '', payCurrency: role.pay_currency || 'USD',
    payPeriod: role.pay_period || 'hour',
} : {
    space: preset?.ideaId ? `idea:${preset.ideaId}` : preset?.groupId ? `club:${preset.groupId}` : '',
    kind: 'volunteer', title: '', description: '', skills: '', hoursPerWeek: 3, duration: 'months', isRemote: true,
    city: preset?.city || '', openings: 1, payMin: '', payMax: '', payCurrency: 'USD', payPeriod: 'hour',
});

export default function RoleForm({ role = null, preset = null, onDone, onCancel }) {
    const editing = !!role;
    // Paid roles open in a later wave (src/features.jsx); an existing paid role can still be edited.
    const paidOpen = useFeatures().isOn('roles_paid') || role?.kind === 'paid';
    const [form, setForm] = useState(() => initialForm(role, preset));
    const [spaces, setSpaces] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    useEffect(() => {
        if (editing) return undefined;
        let active = true;
        listHostableSpaces()
            .then((rows) => {
                if (!active) return;
                setSpaces(rows);
                setForm((f) => (f.space || !rows[0] ? f : { ...f, space: `${rows[0].kind}:${rows[0].id}`, city: f.city || rows[0].city || '' }));
            })
            .catch((e) => { if (active) { setSpaces([]); setError(e.message); } });
        return () => { active = false; };
    }, [editing]);

    const submit = async (e) => {
        e.preventDefault();
        setError('');
        const [kindOfSpace, spaceId] = String(form.space).split(':');
        const payload = {
            ...form,
            ideaId: kindOfSpace === 'idea' ? spaceId : null,
            groupId: kindOfSpace === 'club' ? spaceId : null,
            skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8),
        };
        setBusy(true);
        try {
            const saved = editing ? await updateRole(role.id, payload) : await createRole(payload);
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
                <h3 style={ui.sectionTitle}>Post a role</h3>
                <p style={{ ...ui.muted, margin: 0 }}>
                    Roles belong to an idea or a club. Start an idea, become a steward of one, or lead a club, and you can post its open roles here.
                </p>
                {error && <div role="alert" style={ui.error}>{error}</div>}
                <div><button type="button" onClick={onCancel} style={ui.btnGhost}>Close</button></div>
            </div>
        );
    }

    const paid = form.kind === 'paid';
    return (
        <form onSubmit={submit} style={{ ...ui.card, display: 'grid', gap: '0.7rem' }} aria-label={editing ? 'Edit role' : 'Post a role'}>
            <h3 style={{ ...ui.sectionTitle, margin: 0 }}>{editing ? 'Edit role' : 'Post a role'}</h3>

            {!editing && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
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
                    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                        <legend style={{ fontSize: '0.85rem', fontWeight: 700, padding: 0, marginBottom: '0.25rem' }}>Type</legend>
                        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', minHeight: '38px' }}>
                            <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.9rem' }}>
                                <input type="radio" name="kind" checked={!paid} onChange={() => set({ kind: 'volunteer' })} /> Volunteer
                            </label>
                            {paidOpen ? (
                                <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.9rem' }}>
                                    <input type="radio" name="kind" checked={paid} onChange={() => set({ kind: 'paid' })} /> Paid
                                </label>
                            ) : <span style={{ ...ui.muted, fontSize: '0.8rem' }}>Paid roles open in a later wave</span>}
                        </div>
                    </fieldset>
                </div>
            )}

            <label style={label}>Role
                <input required minLength={3} maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })}
                    placeholder="e.g. Volunteer data mapper" style={ui.input} />
            </label>
            <label style={label}>What you'll do
                <textarea maxLength={4000} value={form.description} onChange={(e) => set({ description: e.target.value })}
                    placeholder="The work, who you'll work with, and what done looks like." style={{ ...ui.input, minHeight: '80px' }} />
            </label>
            <label style={label}>Skills <span style={hint}>Up to 8, separated by commas.</span>
                <SkillInput ariaLabel="Skills" value={form.skills} onChange={(e) => set({ skills: e.target.value })} placeholder="e.g. Maps and GIS, Data analysis, Writing" style={ui.input} />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem' }}>
                <label style={label}>Hours a week
                    <input type="number" min={0.5} max={60} step={0.5} value={form.hoursPerWeek} onChange={(e) => set({ hoursPerWeek: e.target.value })} style={ui.input} />
                </label>
                <label style={label}>How long
                    <select value={form.duration} onChange={(e) => set({ duration: e.target.value })} style={ui.input}>
                        {Object.entries(DURATIONS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                    </select>
                </label>
                <label style={label}>People needed
                    <input type="number" min={1} max={50} required value={form.openings} onChange={(e) => set({ openings: e.target.value })} style={ui.input} />
                </label>
            </div>

            <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.4rem' }}>
                <legend style={{ fontSize: '0.85rem', fontWeight: 700, padding: 0, marginBottom: '0.25rem' }}>Where</legend>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.9rem' }}>
                        <input type="radio" name="where" checked={form.isRemote} onChange={() => set({ isRemote: true })} /> Remote
                    </label>
                    <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.9rem' }}>
                        <input type="radio" name="where" checked={!form.isRemote} onChange={() => set({ isRemote: false })} /> In person
                    </label>
                    {!form.isRemote && (
                        <input aria-label="City" required maxLength={80} value={form.city} onChange={(e) => set({ city: e.target.value })}
                            placeholder="City, e.g. Houston, TX" style={{ ...ui.input, width: '14rem' }} />
                    )}
                </div>
            </fieldset>

            {paid && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem' }}>
                    <label style={label}>Pay from
                        <input type="number" min={0.01} step="0.01" required value={form.payMin} onChange={(e) => set({ payMin: e.target.value })} style={ui.input} />
                    </label>
                    <label style={label}>Pay up to <span style={hint}>Optional</span>
                        <input type="number" min={0.01} step="0.01" value={form.payMax} onChange={(e) => set({ payMax: e.target.value })} style={ui.input} />
                    </label>
                    <label style={label}>Currency
                        <select value={form.payCurrency} onChange={(e) => set({ payCurrency: e.target.value })} style={ui.input}>
                            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </label>
                    <label style={label}>Paid
                        <select value={form.payPeriod} onChange={(e) => set({ payPeriod: e.target.value })} style={ui.input}>
                            {Object.entries(PAY_PERIODS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                        </select>
                    </label>
                </div>
            )}

            <div style={{ ...ui.muted, padding: '0.6rem 0.75rem', borderRadius: '10px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)', lineHeight: 1.5 }}>
                {paid ? (
                    <>Paid roles show their pay and are for adults (18+). Posting one needs Builder Trust or a verified identity, and your first paid role is checked by a moderator before it goes live. The team pays people directly; World of Ideas never handles the money. </>
                ) : (
                    <>Volunteers who finish a role earn 50 impact points once someone on the team confirms the work. </>
                )}
                Never ask applicants to pay anything, buy a kit, or move to WhatsApp or Telegram: posts like that are held for a moderator. See <FieldGuideLink articleId="spot-scams" />.
            </div>
            {error && <div role="alert" style={ui.error}>{error}</div>}

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="submit" disabled={busy} style={ui.btnPrimary}>{editing ? 'Save changes' : 'Post role'}</button>
                <button type="button" onClick={onCancel} style={ui.btnGhost}>Cancel</button>
            </div>
        </form>
    );
}
