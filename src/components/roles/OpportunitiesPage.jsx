// Opportunities: every open role across ideas and clubs, volunteer and paid,
// with the roles you post, the ones you applied to, and the moderators' queue.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { CATEGORIES, THEMES, categoriesInTheme } from '../../data/categories';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import RoleCard from './RoleCard';
import RoleForm from './RoleForm';
import { OPEN_ROLE_KEY, SCAN_FLAGS, getRole, listRoles } from './api';
import { useFeatures } from '../../features';

const Segmented = ({ options, value, onChange, label }) => (
    <div role="tablist" aria-label={label} style={{ display: 'inline-flex', flexWrap: 'wrap', background: 'var(--bg-pill)', borderRadius: '999px', padding: 3, gap: 2 }}>
        {options.map((o) => (
            <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}
                style={{
                    border: 'none', borderRadius: '999px', padding: '0.35rem 0.85rem', fontFamily: 'inherit',
                    fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
                    background: value === o.id ? 'var(--bg-panel)' : 'transparent',
                    color: value === o.id ? 'var(--color-text-main)' : 'var(--color-text-muted)',
                    boxShadow: value === o.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}>{o.label}</button>
        ))}
    </div>
);

const peekOpenRole = () => { try { return localStorage.getItem(OPEN_ROLE_KEY) || null; } catch { return null; } };
const clearOpenRole = () => { try { localStorage.removeItem(OPEN_ROLE_KEY); } catch { /* private mode */ } };

export default function OpportunitiesPage() {
    const { user, isModerator } = useAppContext();
    // Paid roles open in a later wave than volunteer roles (src/features.jsx).
    const paidOn = useFeatures().isOn('roles_paid');
    const [tab, setTab] = useState('open');
    const [pickedKind, setKind] = useState('all');
    const kind = paidOn ? pickedKind : 'volunteer';
    const [where, setWhere] = useState('all');
    const [city, setCity] = useState('');
    const [search, setSearch] = useState('');
    const [debounced, setDebounced] = useState({ city: '', search: '' });
    const [category, setCategory] = useState('');
    const [roles, setRoles] = useState(null);
    const [error, setError] = useState('');
    const [posting, setPosting] = useState(false);
    const [notice, setNotice] = useState('');
    const [focusId, setFocusId] = useState(peekOpenRole);
    const [focused, setFocused] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const reload = useCallback(() => setReloadKey((k) => k + 1), []);

    const tabs = [
        { id: 'open', label: 'Open roles' },
        ...(user ? [{ id: 'applied', label: 'Applied' }, { id: 'mine', label: 'Posted by my teams' }] : []),
        ...(isModerator ? [{ id: 'review', label: 'Review queue' }] : []),
    ];

    // Links from notifications (/?role=<id>) land here.
    useEffect(() => {
        clearOpenRole();
        const onOpen = () => { const id = peekOpenRole(); clearOpenRole(); if (id) { setFocusId(id); setTab('open'); } };
        window.addEventListener('woi-open-role', onOpen);
        return () => window.removeEventListener('woi-open-role', onOpen);
    }, []);

    useEffect(() => {
        let active = true;
        if (!focusId) { setFocused(null); return undefined; }
        getRole(focusId).then((r) => { if (active) setFocused(r); }).catch(() => { if (active) setFocused(null); });
        return () => { active = false; };
    }, [focusId, reloadKey]);

    useEffect(() => {
        const t = setTimeout(() => setDebounced({ city: city.trim(), search: search.trim() }), 300);
        return () => clearTimeout(t);
    }, [city, search]);

    useEffect(() => {
        let active = true;
        setError('');
        const filtered = tab === 'open';
        listRoles({
            scope: tab,
            kind: filtered && kind !== 'all' ? kind : null,
            remote: filtered && where !== 'all' ? where === 'remote' : null,
            city: filtered && where !== 'remote' ? debounced.city : null,
            query: filtered ? debounced.search : null,
            category: filtered ? category : null,
            limit: 80,
        })
            .then((rows) => { if (active) setRoles(rows); })
            .catch((e) => { if (active) { setRoles([]); setError(e.message); } });
        return () => { active = false; };
    }, [tab, kind, where, debounced, category, reloadKey]);

    const shown = (roles || []).filter((r) => r.id !== focused?.id);

    return (
        <div style={{ maxWidth: 900, margin: '0 auto', padding: '1rem', color: 'var(--color-text-main)' }}>
            <header style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '1rem' }}>
                <div style={{ maxWidth: 580 }}>
                    <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Opportunities</h1>
                    <p style={{ ...ui.muted, margin: '0.3rem 0 0', fontSize: '0.92rem' }}>
                        Open roles on ideas and clubs, volunteer and paid. Nobody should ever ask you to pay to apply. <FieldGuideLink articleId="spot-scams" />
                    </p>
                </div>
                {user && !posting && (
                    <button type="button" onClick={() => { setPosting(true); setNotice(''); }} style={ui.btnPrimary}>Post a role</button>
                )}
            </header>

            {posting && (
                <div style={{ marginBottom: '1rem' }}>
                    <RoleForm onCancel={() => setPosting(false)} onDone={(r) => {
                        setPosting(false);
                        if (r?.status === 'review') {
                            const why = (r.scan_flags || []).map((f) => SCAN_FLAGS[f]).filter(Boolean)
                                .map((t) => t.charAt(0).toLowerCase() + t.slice(1));
                            setNotice(why.length
                                ? `Posted. A moderator will check it before it goes live because it ${why.join('; it ')}.`
                                : 'Posted. Your first paid role is checked by a moderator before it goes live.');
                        } else {
                            setNotice('Your role is live.');
                        }
                        setFocusId(r?.id || null);
                        reload();
                    }} />
                </div>
            )}
            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, marginBottom: '0.8rem' }}>{notice}</div>}

            <div style={{ marginBottom: '0.8rem' }}>
                <Segmented options={tabs} value={tab} onChange={(id) => { setTab(id); setFocusId(null); }} label="Roles" />
            </div>

            {tab === 'open' && (
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
                    <input aria-label="Search roles" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search roles or skills"
                        style={{ ...ui.input, width: '14rem' }} />
                    {paidOn && <Segmented options={[{ id: 'all', label: 'All' }, { id: 'volunteer', label: 'Volunteer' }, { id: 'paid', label: 'Paid' }]} value={kind} onChange={setKind} label="Type" />}
                    <Segmented options={[{ id: 'all', label: 'Anywhere' }, { id: 'remote', label: 'Remote' }, { id: 'local', label: 'In person' }]} value={where} onChange={setWhere} label="Where" />
                    {where === 'local' && (
                        <input aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" style={{ ...ui.input, width: '10rem' }} />
                    )}
                    <select aria-label="Cause" value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...ui.input, width: 'auto' }}>
                        <option value="">All causes</option>
                        {THEMES.map((t) => <optgroup key={t.id} label={t.label}>{categoriesInTheme(t.id).map((c) => <option key={c.id} value={c.id}>{c.icon} {c.label}</option>)}</optgroup>)}
                    </select>
                </div>
            )}
            {tab === 'review' && (
                <p style={{ ...ui.muted, marginTop: 0 }}>Roles held because the scan found scam signs, a poster's first paid role, and roles paused after three reports.</p>
            )}

            {error && <div role="alert" style={{ ...ui.error, marginBottom: '0.8rem' }}>{error}</div>}

            <div style={{ display: 'grid', gap: '0.75rem' }}>
                {focused && <RoleCard key={`focus-${focused.id}`} role={focused} defaultOpen onChanged={reload} />}
                {roles === null && <div style={{ ...ui.muted, textAlign: 'center', padding: '2rem' }}>Loading roles…</div>}
                {roles && shown.length === 0 && !focused && (
                    <div style={{ ...ui.card, textAlign: 'center', padding: '2rem 1rem' }}>
                        <div style={{ fontWeight: 800, marginBottom: '0.3rem' }}>
                            {tab === 'applied' ? 'You haven\u2019t applied to anything yet'
                                : tab === 'mine' ? 'Your teams haven\u2019t posted roles yet'
                                    : tab === 'review' ? 'Nothing waiting for review' : 'No roles match'}
                        </div>
                        <div style={ui.muted}>
                            {tab === 'mine' ? 'Post one for an idea you lead, or from its Plan tab.' : tab === 'review' ? 'Nice.' : 'Try fewer filters.'}
                        </div>
                    </div>
                )}
                {shown.map((r) => <RoleCard key={r.id} role={r} onChanged={reload} />)}
            </div>
        </div>
    );
}
