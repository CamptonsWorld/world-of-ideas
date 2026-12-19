// An idea's license: a small badge, the picker on the submit form, and the
// panel on the idea page where the author can change it.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { CLAIM_IDEA_KEY, LICENSES, OPEN_LEGAL_KEY, getIdeaLicense, licenseInfo, setIdeaLicense } from './api';

export const LicenseBadge = ({ license, style }) => {
    const info = licenseInfo(license);
    const chip = {
        ...ui.chip,
        ...(info.open ? { background: 'rgba(0,184,148,0.12)', color: 'var(--color-secondary)' } : {}),
        ...style,
    };
    const label = info.open ? `Open: ${info.short}` : info.short;
    return info.url
        ? <a href={info.url} target="_blank" rel="noopener noreferrer license" title={info.blurb} style={{ ...chip, textDecoration: 'none' }}>{label}</a>
        : <span title={info.blurb} style={chip}>{label}</span>;
};

export const LicensePicker = ({ value, onChange }) => (
    <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
        <legend style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.4rem', color: 'var(--color-text-main)' }}>
            License
        </legend>
        <p style={{ ...ui.muted, margin: '0 0 0.5rem' }}>
            Anyone can fork your idea here, with credit. The license says what people may do with it outside World of Ideas. <FieldGuideLink articleId="licenses-explained" />
        </p>
        <div style={{ display: 'grid', gap: '0.35rem' }}>
            {Object.entries(LICENSES).map(([id, l]) => (
                <label key={id} style={{
                    display: 'flex', gap: '0.55rem', alignItems: 'flex-start', cursor: 'pointer', padding: '0.5rem 0.7rem', borderRadius: '10px',
                    border: `1px solid ${value === id ? 'var(--color-secondary)' : 'var(--color-border)'}`,
                }}>
                    <input type="radio" name="idea-license" value={id} checked={value === id} onChange={() => onChange(id)} style={{ marginTop: 3 }} />
                    <span>
                        <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-text-main)' }}>{l.name}</span>
                        <span style={{ ...ui.muted, fontSize: '0.8rem' }}> · {l.short}</span>
                        <span style={{ ...ui.muted, display: 'block', fontSize: '0.8rem' }}>{l.blurb}</span>
                    </span>
                </label>
            ))}
        </div>
    </fieldset>
);

// Opens the IP and copyright page with this idea filled in on the claim form.
export const openClaimForIdea = (ideaId, setCurrentPage, setSelectedIdea) => {
    try {
        if (ideaId) localStorage.setItem(CLAIM_IDEA_KEY, String(ideaId));
        localStorage.setItem(OPEN_LEGAL_KEY, 'ip');
    } catch { /* private mode */ }
    setSelectedIdea?.(null);
    setCurrentPage('legal');
    setTimeout(() => window.dispatchEvent(new Event('woi-open-legal')), 0);
    window.scrollTo(0, 0);
};

export const IdeaLicense = ({ idea }) => {
    const { user, setCurrentPage, setSelectedIdea } = useAppContext();
    const [row, setRow] = useState(null);
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const ideaId = idea?.id;
    const realId = ideaId && !String(ideaId).startsWith('local_');

    useEffect(() => {
        let active = true;
        if (!realId) return undefined;
        getIdeaLicense(ideaId).then((r) => { if (active) setRow(r); }).catch(() => { if (active) setRow(null); });
        return () => { active = false; };
    }, [ideaId, realId]);

    if (!realId || !row) return null;
    const isAuthor = user?.id && user.id === row.author_id;
    const info = licenseInfo(row.license);

    const save = async () => {
        setBusy(true); setError('');
        try {
            const license = await setIdeaLicense(ideaId, draft);
            setRow((r) => ({ ...r, license }));
            if (license !== draft) setError('This idea is a fork of a CC BY-SA idea, so it stays CC BY-SA.');
            else setEditing(false);
        } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    return (
        <div style={{ ...ui.card, marginTop: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.9rem' }}>License</strong>
                    <LicenseBadge license={row.license} />
                </div>
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                    {isAuthor && !editing && (
                        <button type="button" style={ui.btnLink} onClick={() => { setDraft(row.license || 'cc-by-4.0'); setEditing(true); }}>Change</button>
                    )}
                    {user && !isAuthor && (
                        <button type="button" style={ui.btnLink} onClick={() => openClaimForIdea(ideaId, setCurrentPage, setSelectedIdea)}>
                            Copies your work?
                        </button>
                    )}
                </div>
            </div>
            <p style={{ ...ui.muted, margin: '0.4rem 0 0' }}>{info.blurb}</p>
            {editing && (
                <div style={{ marginTop: '0.75rem' }}>
                    <LicensePicker value={draft} onChange={setDraft} />
                    {LICENSES[row.license]?.open && !LICENSES[draft]?.open && (
                        <p style={{ ...ui.muted, margin: '0.5rem 0 0' }}>People who already copied it under {info.short} keep that right.</p>
                    )}
                    {error && <p style={ui.error}>{error}</p>}
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
                        <button type="button" style={ui.btnPrimary} disabled={busy || draft === row.license} onClick={save}>{busy ? 'Saving…' : 'Save license'}</button>
                        <button type="button" style={ui.btnGhost} onClick={() => setEditing(false)}>Cancel</button>
                    </div>
                </div>
            )}
        </div>
    );
};
