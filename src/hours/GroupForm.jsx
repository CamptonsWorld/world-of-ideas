// Set up a group, or change its details.
import React, { useState } from 'react';
import { Button } from '../redesign/ui';
import { STATES_ALPHA } from '../data/usStates';
import { saveGroup } from './api';
import { Field, Say } from './bits';

const ZONES = [
    ['America/Phoenix', 'Arizona'], ['America/Los_Angeles', 'Pacific'], ['America/Denver', 'Mountain'], ['America/Chicago', 'Central'],
    ['America/New_York', 'Eastern'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii'], ['America/Puerto_Rico', 'Puerto Rico'],
];
const localZone = () => {
    try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; return ZONES.some(([id]) => id === z) ? z : 'America/Phoenix'; } catch { return 'America/Phoenix'; }
};
const EMPTY = { name: '', kind: 'nonprofit', city: '', state: 'AZ', about: '', contact_name: '', contact_role: '', contact_email: '', contact_phone: '', listed: false };

export default function GroupForm({ group, onSaved, onCancel }) {
    const [f, setF] = useState(() => (group ? Object.fromEntries([...Object.keys(EMPTY), 'timezone'].map((k) => [k, group[k] ?? ''])) : { ...EMPTY, timezone: localZone() }));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setF((o) => ({ ...o, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
    const save = async () => {
        setBusy(true); setError('');
        try { onSaved(await saveGroup(group?.id, f)); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };
    return (
        <form className="hc-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <Field label="Name of the organization"><input className="ds-input" required minLength={3} maxLength={120} value={f.name} onChange={set('name')} /></Field>
            <Field label="What kind of organization is it?" hint="Service only counts through a public or nonprofit organization.">
                <select className="ds-input" value={f.kind} onChange={set('kind')}>
                    <option value="nonprofit">Nonprofit</option><option value="faith">Church or other faith group</option><option value="school">School or college</option><option value="public">City, county, state or tribal agency</option>
                </select>
            </Field>
            <div className="hc-two">
                <Field label="City"><input className="ds-input" required minLength={2} maxLength={80} value={f.city} onChange={set('city')} /></Field>
                <Field label="State"><select className="ds-input" value={f.state} onChange={set('state')}>{STATES_ALPHA.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select></Field>
            </div>
            <Field label="Time zone"><select className="ds-input" value={f.timezone} onChange={set('timezone')}>
                {!ZONES.some(([id]) => id === f.timezone) && <option value={f.timezone}>{f.timezone}</option>}
                {ZONES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></Field>
            <h3 className="ds-h3">Who can confirm hours if someone calls?</h3>
            <p className="hc-soft">This is printed on every record. Use a work phone or email, not a personal one.</p>
            <div className="hc-two">
                <Field label="Name"><input className="ds-input" required minLength={2} maxLength={80} value={f.contact_name} onChange={set('contact_name')} /></Field>
                <Field label="Role"><input className="ds-input" maxLength={80} value={f.contact_role} onChange={set('contact_role')} placeholder="Volunteer manager" /></Field>
                <Field label="Work phone"><input className="ds-input" type="tel" maxLength={40} value={f.contact_phone} onChange={set('contact_phone')} /></Field>
                <Field label="Work email"><input className="ds-input" type="email" maxLength={160} value={f.contact_email} onChange={set('contact_email')} /></Field>
            </div>
            <Field label="What volunteers do (optional)"><textarea className="ds-input hc-area" maxLength={400} rows={3} value={f.about} onChange={set('about')} /></Field>
            <label className="hc-inline"><input type="checkbox" checked={!!f.listed} onChange={set('listed')} /><span>List us under &quot;Find a place to help&quot;, with this contact</span></label>
            {group?.status === 'active' && <p className="hc-soft">Changing the name or kind sends the group back to our team for a quick check.</p>}
            <Say text={error} />
            <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                <Button kind="primary" type="submit" disabled={busy}>{group ? 'Save' : 'Set up the group'}</Button>
                <Button onClick={onCancel}>Cancel</Button>
            </div>
        </form>
    );
}
