import React, { useCallback, useEffect, useState } from 'react';
import { buildProfileLink } from '../utils/deepLinks';
import { SEVERITY_LABELS, categoryLabel } from './safetyApi';
import { decidePhoto, fetchPhotoQueue, heldPhotoUrl } from './photoApi';

const SEVERITY_COLORS = { 5: '#6c1d1d', 4: '#d63031', 3: '#e17055', 2: '#fdcb6e', 1: '#b2bec3' };
const MODEL_NAMES = { 'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5' };

const ago = (ts) => {
    if (!ts) return '';
    const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
};

// Photos the automatic check hid from posts. Shown above the text queue. A
// person decides each one: put it back, or remove it (with or without a strike).
const PhotoQueue = ({ isAdmin = false, onChanged }) => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        const res = await fetchPhotoQueue();
        if (res.success) setData(res.data);
        setError(res.success ? '' : res.reason);
        setLoading(false);
    }, []);

    useEffect(() => { void load(); }, [load]);

    const done = (id) => {
        setData((prev) => (prev ? { ...prev, held: prev.held.filter((x) => x.id !== id) } : prev));
        onChanged?.();
    };

    const held = data?.held || [];
    const pending = Number(data?.pending || 0);
    const stuck = Number(data?.stuck || 0);
    const checked = Number(data?.checked_7d || 0);

    const summary = loading && !data ? 'Loading photos…'
        : held.length ? `${held.length} photo${held.length === 1 ? '' : 's'} hidden until you decide.`
            : 'No photos waiting for a decision.';
    const detail = [
        checked ? `${checked} checked this week` : null,
        pending ? `${pending} waiting to be checked` : null,
    ].filter(Boolean).join(' · ');

    return (
        <section aria-label="Held photos" style={{ display: 'grid', gap: '0.8rem', marginBottom: '1.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                    <div style={{ fontWeight: 800 }}>Photos</div>
                    <div style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
                        {summary}{detail ? ` ${detail}.` : ''}
                    </div>
                </div>
                <button onClick={() => void load()} disabled={loading} style={chip()}>{loading ? 'Refreshing…' : 'Refresh photos'}</button>
            </div>
            {stuck > 0 && (
                <div style={{ fontSize: '0.85rem', padding: '0.5rem 0.7rem', borderRadius: '8px', background: 'rgba(253,203,110,0.25)' }}>
                    {stuck} photo{stuck === 1 ? '' : 's'} could not be checked after five tries and {stuck === 1 ? 'is' : 'are'} showing.
                    Check that AI is on and under its monthly cap in Founder home.
                </div>
            )}
            {pending > 0 && held.length === 0 && !stuck && (
                <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                    Photos show while they wait. They're checked within minutes once AI is on in Founder home.
                </div>
            )}
            {error && <div role="alert" style={{ color: '#d63031' }}>{error}</div>}
            {held.map((it) => <PhotoItem key={it.id} it={it} isAdmin={isAdmin} onDone={() => done(it.id)} onError={setError} />)}
        </section>
    );
};

const PhotoItem = ({ it, isAdmin, onDone, onError }) => {
    const childSafety = it.category === 'child_safety';
    const [strike, setStrike] = useState('none');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(null);
    const [url, setUrl] = useState('');
    const [loadingUrl, setLoadingUrl] = useState(false);
    const [unblurred, setUnblurred] = useState(false);
    const [missing, setMissing] = useState(false);

    const sev = Number(it.severity) || 1;
    const canRelease = !childSafety || isAdmin;
    const strikeLabel = strike === 'severe' ? ' and ban the author' : strike === 'strike' ? ' and give a strike' : '';

    const show = async () => {
        setLoadingUrl(true);
        const u = await heldPhotoUrl(it);
        setLoadingUrl(false);
        if (u) { setUrl(u); setMissing(false); } else setMissing(true);
    };

    const decide = async (decision) => {
        const key = `${decision}:${strike}`;
        if ((decision === 'remove' || childSafety) && confirming !== key) { setConfirming(key); return; }
        setBusy(true);
        const res = await decidePhoto({ id: it.id, decision, strike: decision === 'remove' ? strike : 'none', note });
        setBusy(false);
        setConfirming(null);
        if (!res.success) { onError(res.reason); return; }
        onDone();
    };

    return (
        <div style={{ padding: '1rem', border: '1px solid var(--color-border)', borderLeft: `5px solid ${SEVERITY_COLORS[sev]}`, borderRadius: '12px', background: 'var(--bg-card)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span style={pill(SEVERITY_COLORS[sev], '#fff')}>{SEVERITY_LABELS[sev]}</span>
                <span style={pill('rgba(99,110,114,0.12)', 'var(--color-text-main)')}>Photo</span>
                <span style={pill('transparent', 'var(--color-text-main)', true)}>{categoryLabel(it.category)}</span>
                {it.confidence != null && <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{Math.round(Number(it.confidence) * 100)}% sure</span>}
                <span style={{ marginLeft: 'auto', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{ago(it.checked_at || it.created_at)}</span>
            </div>

            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.8rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ width: 180, flex: '0 0 auto' }}>
                    {childSafety ? (
                        <div style={{ ...frame, padding: '0.7rem', fontSize: '0.8rem', lineHeight: 1.4, background: 'rgba(108,29,29,0.08)' }}>
                            Not shown. It's sealed in private storage for the report.
                        </div>
                    ) : url ? (
                        <button type="button" onClick={() => setUnblurred((v) => !v)} aria-label={unblurred ? 'Blur the photo again' : 'Show the photo clearly'}
                            style={{ ...frame, padding: 0, cursor: 'pointer', overflow: 'hidden', position: 'relative' }}>
                            <img src={url} alt="Held photo" onError={() => { setUrl(''); setMissing(true); }}
                                style={{ width: '100%', height: '100%', objectFit: 'cover', filter: unblurred ? 'none' : 'blur(22px)', transform: unblurred ? 'none' : 'scale(1.1)' }} />
                            {!unblurred && <span style={overlay}>Tap to see it clearly</span>}
                        </button>
                    ) : (
                        <button type="button" onClick={() => void show()} disabled={loadingUrl} style={{ ...frame, cursor: 'pointer', fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-text-main)' }}>
                            {loadingUrl ? 'Opening…' : missing ? 'Photo not found. Try again' : 'Show photo (blurred)'}
                        </button>
                    )}
                </div>
                <div style={{ flex: '1 1 220px', minWidth: 0, fontSize: '0.9rem', lineHeight: 1.5 }}>
                    <div>{it.reason || 'The automatic check held this photo.'}</div>
                    <div style={{ marginTop: '0.35rem', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                        Held by {MODEL_NAMES[it.model] || it.model || 'the automatic check'}. Machines only hide photos; you decide.
                    </div>
                    <div style={{ marginTop: '0.45rem', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                        added by {it.owner_name || 'unknown'}{it.owner_handle ? ` (@${it.owner_handle})` : ''}
                        {it.owner_banned && <b style={{ marginLeft: '0.4rem', color: '#d63031' }}>banned</b>}
                        {Number(it.owner_active_strikes) > 0 && <span> · {it.owner_active_strikes} active {Number(it.owner_active_strikes) === 1 ? 'strike' : 'strikes'}</span>}
                        {Number(it.owner_held_photos) > 1 && <span> · {Number(it.owner_held_photos) - 1} other held photo{Number(it.owner_held_photos) === 2 ? '' : 's'}</span>}
                        {it.owner_id && <> · <a href={buildProfileLink(it.owner_id)} target="_blank" rel="noopener noreferrer">profile</a></>}
                    </div>
                </div>
            </div>

            {childSafety && (
                <div style={{ marginTop: '0.7rem', fontSize: '0.85rem', padding: '0.55rem 0.7rem', borderRadius: '8px', background: 'rgba(108,29,29,0.1)', lineHeight: 1.45 }}>
                    This may show a child. If it does, an admin must report it to NCMEC at{' '}
                    <a href="https://report.cybertip.org" target="_blank" rel="noopener noreferrer">report.cybertip.org</a>{' '}
                    and then remove it with a severe strike. Removing keeps the file sealed for the report.
                    {!isAdmin && ' Only an admin can put it back.'}
                </div>
            )}

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <select value={strike} onChange={(e) => { setStrike(e.target.value); setConfirming(null); }} aria-label="Strike if removed" style={select}>
                    <option value="none">Remove without a strike</option>
                    <option value="strike">Remove and give a strike</option>
                    <option value="severe">Remove and ban now (severe)</option>
                </select>
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the author (optional)" maxLength={300} aria-label="Note to the author" style={{ ...select, flex: '1 1 180px' }} />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                {canRelease && (
                    <button disabled={busy} onClick={() => void decide('release')} style={chip(false)}>
                        {confirming === `release:${strike}` ? 'Confirm: put it back' : 'Put it back'}
                    </button>
                )}
                <button disabled={busy} onClick={() => void decide('remove')} style={chip(true)}>
                    {busy ? 'Working…' : confirming === `remove:${strike}` ? `Confirm: remove${strikeLabel}` : 'Remove'}
                </button>
                {confirming && <button disabled={busy} onClick={() => setConfirming(null)} style={chip(false)}>Cancel</button>}
            </div>
        </div>
    );
};

const frame = {
    width: '100%', aspectRatio: '1 / 1', borderRadius: '10px', border: '1px solid var(--color-border)',
    background: 'var(--bg-panel)', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
};

const overlay = {
    position: 'absolute', inset: 'auto 0 0 0', padding: '0.35rem', fontSize: '0.75rem', fontWeight: 700,
    color: '#fff', background: 'rgba(0,0,0,0.55)',
};

const select = { padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid var(--color-border)', background: 'var(--bg-panel)', color: 'var(--color-text-main)', fontSize: '0.85rem' };

const pill = (bg, color, outline = false) => ({
    fontSize: '0.75rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: bg, color,
    border: outline ? '1px solid var(--color-border)' : 'none',
});

const chip = (primary = false) => ({
    padding: '0.4rem 0.9rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem',
    border: primary ? 'none' : '1px solid var(--color-border)',
    background: primary ? '#d63031' : 'transparent',
    color: primary ? '#fff' : 'var(--color-text-main)',
});

export default PhotoQueue;
