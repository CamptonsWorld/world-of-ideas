import React, { useCallback, useEffect, useState } from 'react';
import {
    addProtectedName, adminSetHandle, getImpersonationReports, getVerificationQueue, removeProtectedName,
    resolveImpersonation, reviewVerification, revokeVerification, searchProtectedNames
} from '@/context/identityApi';
import { errorBox, fieldStyle, hintStyle, okBox, primaryButton, secondaryButton } from '@/components/identity/IdentityModal';

const card = { padding: '1rem', border: '1px solid var(--color-border)', borderRadius: '12px', background: 'var(--bg-card)' };
const small = { ...secondaryButton, padding: '0.35rem 0.7rem', fontSize: '0.8rem' };
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '');
const CATEGORIES = ['person', 'organization', 'brand', 'government', 'first_name', 'staff', 'system', 'offensive'];

const VerificationQueue = ({ isAdmin, flash }) => {
    const [rows, setRows] = useState([]);
    const [notes, setNotes] = useState({});
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const r = await getVerificationQueue('pending');
        if (r.success) { setRows(r.rows); setError(''); } else setError(r.reason);
    }, []);
    useEffect(() => { void load(); }, [load]);

    const decide = async (row, approve) => {
        const r = await reviewVerification(row.id, approve, notes[row.id]);
        if (!r.success) { setError(r.reason); return; }
        flash(approve ? `Verified ${row.claimed_name}.` : `Rejected ${row.claimed_name}.`);
        void load();
    };

    return (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
            <div style={hintStyle}>
                Check that at least one proof link is on a site or account the real person or organization controls, and that it points back to
                this World of Ideas profile or clearly matches it. Approving sets their display name to the verified name and hands them the
                requested handle, moving anyone already on it. Only admins can approve; moderators can reject.
            </div>
            {error && <div style={errorBox}>{error}</div>}
            {rows.length === 0 && <div style={{ color: 'var(--color-text-muted)' }}>No verification requests waiting.</div>}
            {rows.map((row) => (
                <div key={row.id} style={card}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                        <div>
                            <strong style={{ fontSize: '1.05rem' }}>{row.claimed_name}</strong>
                            <span style={{ ...hintStyle, marginLeft: '0.5rem' }}>{row.kind}{row.requested_handle ? ` · wants @${row.requested_handle}` : ''}</span>
                            <div style={hintStyle}>
                                From {row.applicant?.display_name} (@{row.applicant?.handle}) · account since {fmtDate(row.applicant?.created_at)}
                                {' '}· {row.applicant?.followers_count || 0} followers · asked {fmtDate(row.created_at)}
                            </div>
                        </div>
                    </div>
                    <ul style={{ margin: '0.6rem 0', paddingLeft: '1.2rem' }}>
                        {(row.evidence || []).map((e, i) => (
                            <li key={i} style={{ fontSize: '0.9rem', wordBreak: 'break-all' }}>
                                <a href={e.url} target="_blank" rel="noopener noreferrer nofollow">{e.url}</a>
                                {e.note ? <span style={hintStyle}> · {e.note}</span> : null}
                            </li>
                        ))}
                    </ul>
                    {row.contact_email && <div style={hintStyle}>Work email: {row.contact_email}</div>}
                    {row.message && <div style={{ fontSize: '0.9rem', margin: '0.4rem 0' }}>{row.message}</div>}
                    <input
                        value={notes[row.id] || ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [row.id]: e.target.value }))}
                        placeholder="Note to the applicant (shown if rejected)"
                        style={{ ...fieldStyle, marginTop: '0.4rem' }}
                    />
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
                        {isAdmin && <button type="button" style={{ ...primaryButton, padding: '0.45rem 0.9rem', fontSize: '0.85rem' }} onClick={() => decide(row, true)}>Approve</button>}
                        <button type="button" style={small} onClick={() => decide(row, false)}>Reject</button>
                    </div>
                </div>
            ))}
        </div>
    );
};

const ImpersonationQueue = ({ flash }) => {
    const [rows, setRows] = useState([]);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const r = await getImpersonationReports();
        if (r.success) { setRows(r.rows); setError(''); } else setError(r.reason);
    }, []);
    useEffect(() => { void load(); }, [load]);

    // One card per reported account, newest reports inside.
    const groups = rows.reduce((acc, r) => {
        (acc[r.target_id] = acc[r.target_id] || { target: r.target, reports: [] }).reports.push(r);
        return acc;
    }, {});

    const act = async (reportId, action, label) => {
        const r = await resolveImpersonation(reportId, action, label);
        if (!r.success) { setError(r.reason); return; }
        flash('Done.');
        void load();
    };

    return (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
            <div style={hintStyle}>
                An account is put under review automatically after 3 different people report it, or when a verified account says it's
                pretending to be them. Under review, it can't change its name or handle. "Reset name" keeps the account but renames it to
                user_xxxx; "Ban" bans it.
            </div>
            {error && <div style={errorBox}>{error}</div>}
            {Object.keys(groups).length === 0 && <div style={{ color: 'var(--color-text-muted)' }}>No open impersonation reports.</div>}
            {Object.entries(groups).map(([targetId, g]) => (
                <div key={targetId} style={card}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <strong>{g.target?.display_name || 'Unknown account'}</strong>
                        <span style={hintStyle}>@{g.target?.handle} · joined {fmtDate(g.target?.created_at)}</span>
                        {g.target?.identity_status === 'under_review' && <span style={{ fontSize: '0.75rem', padding: '0.1rem 0.5rem', borderRadius: '999px', background: 'rgba(243,156,18,0.18)', color: '#9a6206' }}>under review</span>}
                        <span style={hintStyle}>{g.reports.length} report{g.reports.length === 1 ? '' : 's'}</span>
                    </div>
                    <ul style={{ margin: '0.6rem 0', paddingLeft: '1.2rem' }}>
                        {g.reports.map((r) => (
                            <li key={r.id} style={{ fontSize: '0.9rem', marginBottom: '0.3rem' }}>
                                Pretending to be <strong>{r.evidence?.impersonated_name}</strong>
                                {' '}({r.evidence?.who === 'me' ? 'reporter says it is them' : r.evidence?.who === 'my_org' ? "reporter's organization" : 'someone else'})
                                {' '}· by {r.reporter?.display_name}{r.reporter?.is_verified ? ' ✔' : ''}
                                {r.evidence?.evidence_url && <> · <a href={r.evidence.evidence_url} target="_blank" rel="noopener noreferrer nofollow">link</a></>}
                                {r.details && <div style={hintStyle}>{r.details}</div>}
                            </li>
                        ))}
                    </ul>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button type="button" style={small} onClick={() => act(g.reports[0].id, 'dismiss', 'not impersonation')}>Dismiss one</button>
                        <button type="button" style={small} onClick={() => act(g.reports[0].id, 'reset_identity', 'confirmed impersonation')}>Reset name</button>
                        <button type="button" style={{ ...small, color: '#c0392b' }} onClick={() => act(g.reports[0].id, 'ban', 'Impersonation')}>Ban</button>
                    </div>
                </div>
            ))}
        </div>
    );
};

const ProtectedNames = ({ isAdmin, flash }) => {
    const [q, setQ] = useState('');
    const [rows, setRows] = useState([]);
    const [label, setLabel] = useState('');
    const [category, setCategory] = useState('person');
    const [handleUser, setHandleUser] = useState('');
    const [handleValue, setHandleValue] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        const t = setTimeout(async () => {
            const r = await searchProtectedNames(q);
            if (r.success) { setRows(r.rows); setError(''); } else setError(r.reason);
        }, 250);
        return () => clearTimeout(t);
    }, [q]);

    const add = async () => {
        if (!label.trim()) return;
        const r = await addProtectedName(label.trim(), category);
        if (!r.success) { setError(r.reason); return; }
        flash(`Protected "${label.trim()}".`); setLabel(''); setQ(label.trim());
    };
    const remove = async (row) => {
        const r = await removeProtectedName(row.label);
        if (!r.success) { setError(r.reason); return; }
        flash(`Removed "${row.label}".`); setRows((p) => p.filter((x) => x.key !== row.key));
    };
    const setHandle = async () => {
        const r = await adminSetHandle(handleUser.trim(), handleValue.trim().toLowerCase().replace(/^@/, ''));
        if (!r.success) { setError(r.reason); return; }
        flash(`Handle set to @${handleValue.trim()}.`); setHandleValue('');
    };

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={hintStyle}>
                About 6,000 names are protected: single first names, well-known people, members of Congress, brands, agencies, countries and
                cities, staff words and profanity. Lookalikes are caught too (accents, look-alike letters from other alphabets, 3l0n for elon,
                "real_" or "_official" around a name). The full lists live in the repo under supabase/identity/lists.
            </div>
            {error && <div style={errorBox}>{error}</div>}
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the protected list" style={{ ...fieldStyle, maxWidth: '520px' }} />
            <div style={{ display: 'grid', gap: '0.35rem' }}>
                {rows.map((r) => (
                    <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--color-border)' }}>
                        <span style={{ fontWeight: 700, flex: 1 }}>{r.category === 'offensive' ? '•••' : r.label}</span>
                        <span style={hintStyle}>{r.category} · {r.policy} · {r.match}{r.claimed_by ? ' · claimed' : ''}</span>
                        {isAdmin && <button type="button" style={small} onClick={() => remove(r)}>Remove</button>}
                    </div>
                ))}
            </div>
            {isAdmin && (
                <div style={card}>
                    <strong>Protect another name</strong>
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Portland Solar Co-op" style={{ ...fieldStyle, flex: '2 1 220px' }} />
                        <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...fieldStyle, flex: '1 1 140px' }}>
                            {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
                        </select>
                        <button type="button" style={{ ...primaryButton, padding: '0.5rem 1rem' }} onClick={add}>Add</button>
                    </div>
                </div>
            )}
            {isAdmin && (
                <div style={card}>
                    <strong>Give someone a handle</strong>
                    <div style={hintStyle}>For example, hand a reserved first name to a real person. Whoever holds it now is moved to a fresh handle and told.</div>
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                        <input value={handleUser} onChange={(e) => setHandleUser(e.target.value)} placeholder="User id" style={{ ...fieldStyle, flex: '2 1 260px' }} />
                        <input value={handleValue} onChange={(e) => setHandleValue(e.target.value)} placeholder="@handle" style={{ ...fieldStyle, flex: '1 1 160px' }} />
                        <button type="button" style={{ ...primaryButton, padding: '0.5rem 1rem' }} onClick={setHandle}>Set</button>
                    </div>
                </div>
            )}
        </div>
    );
};

export const RevokeBadgeButton = ({ userId, onDone }) => (
    <button
        type="button"
        style={small}
        onClick={async () => {
            const reason = window.prompt('Why is the badge being removed? (shown to the user)');
            if (reason === null) return;
            const r = await revokeVerification(userId, reason);
            onDone?.(r);
        }}
    >
        Remove badge
    </button>
);

const IdentityAdminTab = ({ isAdmin }) => {
    const [section, setSection] = useState('verify');
    const [message, setMessage] = useState('');
    const flash = (m) => { setMessage(m); setTimeout(() => setMessage(''), 3000); };
    const tab = (key, label) => (
        <button type="button" onClick={() => setSection(key)} style={{ ...small, background: section === key ? 'var(--color-secondary, #7d5fff)' : undefined, color: section === key ? 'white' : undefined }}>{label}</button>
    );
    return (
        <div>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                {tab('verify', 'Verification requests')}
                {tab('impersonation', 'Impersonation reports')}
                {tab('names', 'Protected names')}
            </div>
            {message && <div style={{ ...okBox, marginTop: 0, marginBottom: '0.8rem' }}>{message}</div>}
            {section === 'verify' && <VerificationQueue isAdmin={isAdmin} flash={flash} />}
            {section === 'impersonation' && <ImpersonationQueue flash={flash} />}
            {section === 'names' && <ProtectedNames isAdmin={isAdmin} flash={flash} />}
        </div>
    );
};

export default IdentityAdminTab;
