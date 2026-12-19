import React, { useState } from 'react';
import { reportImpersonation } from '../../context/identityApi';
import IdentityModal, { errorBox, fieldStyle, hintStyle, labelStyle, okBox, primaryButton, secondaryButton } from './IdentityModal';

const WHO = [
    { value: 'me', label: 'Me' },
    { value: 'my_org', label: 'My organization' },
    { value: 'someone_else', label: 'Someone else' }
];

const ImpersonationReportModal = ({ target, onClose }) => {
    const [who, setWho] = useState('someone_else');
    const [name, setName] = useState('');
    const [evidenceUrl, setEvidenceUrl] = useState('');
    const [details, setDetails] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    const submit = async () => {
        setError('');
        if (name.trim().length < 2) { setError('Say who this account is pretending to be.'); return; }
        if (evidenceUrl.trim() && !/^https:\/\//i.test(evidenceUrl.trim())) { setError('The link needs to start with https://'); return; }
        setSending(true);
        const result = await reportImpersonation({
            targetUserId: target.id, who, impersonatedName: name.trim(), details: details.trim(), evidenceUrl: evidenceUrl.trim()
        });
        setSending(false);
        if (!result.success) { setError(result.reason); return; }
        setDone(true);
    };

    if (done) {
        return (
            <IdentityModal title="Report sent" onClose={onClose}>
                <div style={okBox}>
                    Thanks for telling us. A moderator will look at @{target.handle || target.username}.
                    {who === 'me' || who === 'my_org' ? ' If your own account is verified, the other account is put under review straight away.' : ''}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                    <button type="button" onClick={onClose} style={primaryButton}>Done</button>
                </div>
            </IdentityModal>
        );
    }

    return (
        <IdentityModal title={`Report @${target.handle || target.username} for impersonation`} onClose={onClose}>
            <label style={{ ...labelStyle, marginTop: 0 }}>Who is this account pretending to be?</label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {WHO.map((w) => (
                    <label key={w.value} style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', padding: '0.45rem 0.7rem', borderRadius: '999px', border: `1px solid ${who === w.value ? 'var(--color-secondary, #7d5fff)' : 'var(--color-border)'}`, cursor: 'pointer', fontSize: '0.9rem' }}>
                        <input type="radio" name="imp_who" value={w.value} checked={who === w.value} onChange={() => setWho(w.value)} />
                        {w.label}
                    </label>
                ))}
            </div>

            <label style={labelStyle} htmlFor="imp_name">{who === 'someone_else' ? 'Their name' : who === 'me' ? 'Your name' : "Your organization's name"}</label>
            <input id="imp_name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} style={fieldStyle} />

            <label style={labelStyle} htmlFor="imp_link">Link to the real account or website (optional)</label>
            <input id="imp_link" value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} style={fieldStyle} placeholder="https://" />

            <label style={labelStyle} htmlFor="imp_details">What's wrong? (optional)</label>
            <textarea id="imp_details" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} style={{ ...fieldStyle, minHeight: '70px' }} placeholder="e.g. uses their photo and name, asks people for money" />

            <p style={{ ...hintStyle, marginTop: '0.8rem' }}>
                Reports are private. When several people report the same account, it's put under review and can't change its name until a moderator decides.
            </p>
            {error && <div style={errorBox}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1rem' }}>
                <button type="button" onClick={onClose} style={secondaryButton}>Cancel</button>
                <button type="button" onClick={submit} disabled={sending} style={{ ...primaryButton, background: '#c0392b', opacity: sending ? 0.6 : 1 }}>{sending ? 'Sending…' : 'Send report'}</button>
            </div>
        </IdentityModal>
    );
};

export default ImpersonationReportModal;
