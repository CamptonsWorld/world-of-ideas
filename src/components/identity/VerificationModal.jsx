import React, { useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { requestVerification } from '../../context/identityApi';
import { buildProfileLink } from '../../utils/deepLinks';
import IdentityModal, { errorBox, fieldStyle, hintStyle, labelStyle, okBox, primaryButton, secondaryButton } from './IdentityModal';

const KINDS = [
    { value: 'person', label: 'A person', hint: 'You, under your real or well-known name.' },
    { value: 'creator', label: 'A creator', hint: 'A public creator, writer or channel.' },
    { value: 'organization', label: 'An organization', hint: 'A company, nonprofit, club or project.' },
    { value: 'government', label: 'A government office', hint: 'An official, agency or public body.' }
];

// Ask the team for a verified badge. Proof is reviewed by hand.
const VerificationModal = ({ onClose, onSent }) => {
    const { user } = useAppContext();
    const [kind, setKind] = useState('person');
    const [claimedName, setClaimedName] = useState(user?.display_name || '');
    const [requestedHandle, setRequestedHandle] = useState('');
    const [links, setLinks] = useState([{ url: '', note: '' }, { url: '', note: '' }]);
    const [message, setMessage] = useState('');
    const [contactEmail, setContactEmail] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    const profileLink = user?.id ? buildProfileLink(user.id) : '';
    const setLink = (i, patch) => setLinks((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

    const submit = async () => {
        setError('');
        const evidence = links.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), note: l.note.trim() }));
        if (!claimedName.trim()) { setError('Enter the name you want to be verified as.'); return; }
        if (!evidence.length) { setError('Add at least one link that proves who you are.'); return; }
        if (evidence.some((l) => !/^https:\/\//i.test(l.url))) { setError('Links need to start with https://'); return; }
        setSending(true);
        const result = await requestVerification({
            kind, claimedName: claimedName.trim(), evidence,
            requestedHandle: requestedHandle.trim().toLowerCase().replace(/^@/, ''),
            message: message.trim(), contactEmail: contactEmail.trim()
        });
        setSending(false);
        if (!result.success) { setError(result.reason); return; }
        setDone(true);
        onSent?.(result.request);
    };

    if (done) {
        return (
            <IdentityModal title="Request sent" onClose={onClose}>
                <div style={okBox}>Thanks. The team will review your proof and you'll get a notification with the answer.</div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                    <button type="button" onClick={onClose} style={primaryButton}>Done</button>
                </div>
            </IdentityModal>
        );
    }

    return (
        <IdentityModal title="Get verified" onClose={onClose} width={600}>
            <p style={{ ...hintStyle, marginTop: 0 }}>
                A verified badge tells people this account really is who it says. It's free and reviewed by a person on our team.
                Verified accounts can also claim a protected handle, like their own name, even if someone else took it.
            </p>

            <label style={labelStyle}>This account is</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.5rem' }}>
                {KINDS.map((k) => (
                    <label key={k.value} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', padding: '0.6rem', borderRadius: '10px', border: `1px solid ${kind === k.value ? 'var(--color-secondary, #7d5fff)' : 'var(--color-border)'}`, cursor: 'pointer' }}>
                        <input type="radio" name="verify_kind" value={k.value} checked={kind === k.value} onChange={() => setKind(k.value)} style={{ marginTop: '0.2rem' }} />
                        <span><strong style={{ fontSize: '0.9rem' }}>{k.label}</strong><br /><span style={hintStyle}>{k.hint}</span></span>
                    </label>
                ))}
            </div>

            <label style={labelStyle} htmlFor="verify_name">Name to verify</label>
            <input id="verify_name" value={claimedName} onChange={(e) => setClaimedName(e.target.value)} maxLength={120} style={fieldStyle} placeholder="e.g. Jane Rivera or Portland Solar Co-op" />
            <div style={hintStyle}>Once approved, this becomes your display name and is protected from lookalikes.</div>

            <label style={labelStyle} htmlFor="verify_handle">Handle you'd like (optional)</label>
            <input id="verify_handle" value={requestedHandle} onChange={(e) => setRequestedHandle(e.target.value)} maxLength={31} style={fieldStyle} placeholder="@yourname" />

            <label style={labelStyle}>Proof links</label>
            <div style={hintStyle}>
                The fastest proof: put a link to your World of Ideas profile ({profileLink || 'your profile link'}) on your official website or a social account
                people already know is yours, then paste that page here. Press coverage, an official bio or a staff page also help.
            </div>
            {links.map((l, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '0.4rem', marginTop: '0.45rem' }}>
                    <input value={l.url} onChange={(e) => setLink(i, { url: e.target.value })} style={fieldStyle} placeholder="https://" aria-label={`Proof link ${i + 1}`} />
                    <input value={l.note} onChange={(e) => setLink(i, { note: e.target.value })} style={fieldStyle} placeholder="What it shows" aria-label={`What proof link ${i + 1} shows`} maxLength={300} />
                </div>
            ))}
            {links.length < 5 && (
                <button type="button" onClick={() => setLinks((p) => [...p, { url: '', note: '' }])} style={{ ...secondaryButton, marginTop: '0.5rem', padding: '0.35rem 0.7rem', fontSize: '0.8rem' }}>+ Add link</button>
            )}

            {(kind === 'organization' || kind === 'government') && (
                <>
                    <label style={labelStyle} htmlFor="verify_email">Work email (optional)</label>
                    <input id="verify_email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} style={fieldStyle} placeholder="you@your-organization.org" />
                    <div style={hintStyle}>An address on your organization's own domain lets us confirm by email.</div>
                </>
            )}

            <label style={labelStyle} htmlFor="verify_message">Anything else we should know? (optional)</label>
            <textarea id="verify_message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} style={{ ...fieldStyle, minHeight: '70px' }} />

            {error && <div style={errorBox}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1rem' }}>
                <button type="button" onClick={onClose} style={secondaryButton}>Cancel</button>
                <button type="button" onClick={submit} disabled={sending} style={{ ...primaryButton, opacity: sending ? 0.6 : 1 }}>{sending ? 'Sending…' : 'Send for review'}</button>
            </div>
        </IdentityModal>
    );
};

export default VerificationModal;
