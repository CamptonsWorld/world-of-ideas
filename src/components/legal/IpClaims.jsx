// Copyright and IP claims: the form, your claims and claims about your ideas
// (with the author's counter-notice), and the moderators' queue.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { safeUrl } from '../../utils/safeUrl';
import {
    CLAIM_IDEA_KEY, CLAIM_KINDS, CLAIM_STATUS, counterClaim, decideClaim, ideaIdFromLink, listClaims, submitClaim, withdrawClaim,
} from './api';

const label = { display: 'block', fontWeight: 700, fontSize: '0.85rem', margin: '0.75rem 0 0.3rem', color: 'var(--color-text-main)' };
const peekClaimIdea = () => { try { return localStorage.getItem(CLAIM_IDEA_KEY) || ''; } catch { return ''; } };
const clearClaimIdea = () => { try { localStorage.removeItem(CLAIM_IDEA_KEY); } catch { /* private mode */ } };

const EMPTY = {
    where: '', name: '', contact: '', kind: 'copyright', originalWork: '', originalUrl: '', details: '',
    goodFaith: false, accurate: false, signature: '',
};

const ClaimForm = ({ onSent }) => {
    const { ideas } = useAppContext();
    const [f, setF] = useState(() => {
        const id = peekClaimIdea();
        return { ...EMPTY, where: id ? `${window.location.origin}/?idea=${id}` : '' };
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { clearClaimIdea(); }, []);
    const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
    const ideaId = ideaIdFromLink(f.where);
    const ideaTitle = ideaId ? (ideas || []).find((i) => String(i.id) === ideaId)?.title : null;

    const send = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try {
            const claim = await submitClaim({ ...f, ideaId, contentUrl: ideaId ? null : f.where.trim() });
            setF(EMPTY);
            onSent?.(claim);
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    return (
        <form onSubmit={send} style={{ ...ui.card }} aria-label="Send a copyright claim">
            <h3 style={ui.sectionTitle}>Send a claim</h3>
            <p style={{ ...ui.muted, margin: 0 }}>
                The idea&rsquo;s author sees your name and what you say, but not your contact details. Moderators see everything.
            </p>
            <label style={label} htmlFor="ip-where">Where is the copy?</label>
            <input id="ip-where" style={ui.input} value={f.where} onChange={set('where')} required placeholder="Paste the idea's link, or the page's address" />
            {ideaId && <p style={{ ...ui.muted, margin: '0.3rem 0 0' }}>Idea: {ideaTitle || ideaId}</p>}

            <label style={label} htmlFor="ip-kind">What kind of claim?</label>
            <select id="ip-kind" style={ui.input} value={f.kind} onChange={set('kind')}>
                {Object.entries(CLAIM_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>

            <label style={label} htmlFor="ip-work">Your original work</label>
            <textarea id="ip-work" style={{ ...ui.input, minHeight: 64 }} value={f.originalWork} onChange={set('originalWork')} required minLength={10} maxLength={2000}
                placeholder="What it is and when you made it, e.g. my 2024 guide to rain gardens, chapter 2" />
            <label style={label} htmlFor="ip-orig-url">Where your work is (optional)</label>
            <input id="ip-orig-url" style={ui.input} value={f.originalUrl} onChange={set('originalUrl')} maxLength={500} placeholder="https://…" />

            <label style={label} htmlFor="ip-details">What was copied</label>
            <textarea id="ip-details" style={{ ...ui.input, minHeight: 80 }} value={f.details} onChange={set('details')} required minLength={10} maxLength={4000}
                placeholder="Which parts match, and anything else a moderator should know" />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0 0.75rem' }}>
                <div>
                    <label style={label} htmlFor="ip-name">Your full name</label>
                    <input id="ip-name" style={ui.input} value={f.name} onChange={set('name')} required minLength={2} maxLength={120} autoComplete="name" />
                </div>
                <div>
                    <label style={label} htmlFor="ip-contact">Email or phone</label>
                    <input id="ip-contact" style={ui.input} value={f.contact} onChange={set('contact')} required minLength={3} maxLength={200} autoComplete="email" />
                </div>
            </div>

            <label style={{ ...ui.muted, display: 'flex', gap: '0.5rem', marginTop: '0.9rem', color: 'var(--color-text-main)' }}>
                <input type="checkbox" checked={f.goodFaith} onChange={set('goodFaith')} />
                I believe in good faith that this use is not allowed by me, my agent, or the law.
            </label>
            <label style={{ ...ui.muted, display: 'flex', gap: '0.5rem', marginTop: '0.4rem', color: 'var(--color-text-main)' }}>
                <input type="checkbox" checked={f.accurate} onChange={set('accurate')} />
                What I wrote is accurate, and I own the work or may act for the owner.
            </label>
            <label style={label} htmlFor="ip-sign">Sign with your full name</label>
            <input id="ip-sign" style={ui.input} value={f.signature} onChange={set('signature')} required minLength={2} maxLength={120} />

            {error && <p style={ui.error}>{error}</p>}
            <div style={{ marginTop: '0.9rem' }}>
                <button type="submit" style={ui.btnPrimary} disabled={busy || !f.goodFaith || !f.accurate}>{busy ? 'Sending…' : 'Send claim'}</button>
            </div>
        </form>
    );
};

const ClaimCard = ({ claim, onChange, onOpenIdea }) => {
    const [mode, setMode] = useState(null); // 'counter' | 'decide'
    const [text, setText] = useState('');
    const [sign, setSign] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const run = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); setMode(null); setText(''); setSign(''); onChange?.(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };
    const closed = ['upheld', 'rejected', 'withdrawn'].includes(claim.status);
    const who = { claimant: 'You sent this', author: 'About your idea', moderator: 'For review' }[claim.role];

    return (
        <div style={{ ...ui.card, marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
                <div style={{ fontWeight: 800 }}>
                    {claim.idea_id
                        ? <button type="button" style={{ ...ui.btnLink, fontSize: '0.95rem', fontWeight: 800, color: 'var(--color-text-main)' }} onClick={() => onOpenIdea(claim.idea_id)}>{claim.idea_title || 'An idea'}</button>
                        : <span style={{ wordBreak: 'break-all' }}>{claim.content_url}</span>}
                </div>
                <span style={{ ...ui.chip, ...(closed ? {} : { color: 'var(--color-secondary)' }) }}>{CLAIM_STATUS[claim.status] || claim.status}</span>
            </div>
            <div style={{ ...ui.muted, marginTop: '0.2rem' }}>
                {who} · {CLAIM_KINDS[claim.kind]?.split(' (')[0] || claim.kind} · from {claim.claimant_name} · {new Date(claim.created_at).toLocaleDateString()}
            </div>
            <p style={{ margin: '0.6rem 0 0.2rem', fontSize: '0.88rem' }}><strong>Original work:</strong> {claim.original_work}</p>
            {safeUrl(claim.original_url) && (
                <p style={{ margin: '0 0 0.2rem', fontSize: '0.85rem' }}>
                    <a href={safeUrl(claim.original_url)} target="_blank" rel="noopener noreferrer nofollow" style={{ color: 'var(--color-secondary)', wordBreak: 'break-all' }}>{claim.original_url}</a>
                </p>
            )}
            <p style={{ margin: '0 0 0.2rem', fontSize: '0.88rem' }}><strong>What was copied:</strong> {claim.details}</p>
            {claim.counter_statement && <p style={{ margin: '0.4rem 0 0', fontSize: '0.88rem' }}><strong>Author&rsquo;s response:</strong> {claim.counter_statement}</p>}
            {claim.decision_note && <p style={{ margin: '0.4rem 0 0', fontSize: '0.88rem' }}><strong>Moderator&rsquo;s reason:</strong> {claim.decision_note}</p>}

            {!mode && (
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                    {claim.role === 'author' && ['open', 'upheld'].includes(claim.status) && (
                        <button type="button" style={ui.btnGhost} onClick={() => setMode('counter')}>Respond</button>
                    )}
                    {claim.role === 'claimant' && ['open', 'countered'].includes(claim.status) && (
                        <button type="button" style={ui.btnLink} disabled={busy} onClick={() => run(() => withdrawClaim(claim.id))}>Withdraw claim</button>
                    )}
                    {claim.role === 'moderator' && ['open', 'countered'].includes(claim.status) && (
                        <button type="button" style={ui.btnGhost} onClick={() => setMode('decide')}>Decide</button>
                    )}
                </div>
            )}
            {mode === 'counter' && (
                <div style={{ marginTop: '0.6rem' }}>
                    <label style={label} htmlFor={`counter-${claim.id}`}>Why this is yours or allowed</label>
                    <textarea id={`counter-${claim.id}`} style={{ ...ui.input, minHeight: 80 }} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000}
                        placeholder="You made it yourself, you have permission, or the use is allowed (for example, a short quote with credit)" />
                    <label style={label} htmlFor={`counter-sign-${claim.id}`}>Sign with your full name</label>
                    <input id={`counter-sign-${claim.id}`} style={ui.input} value={sign} onChange={(e) => setSign(e.target.value)} maxLength={120} />
                    {error && <p style={ui.error}>{error}</p>}
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
                        <button type="button" style={ui.btnPrimary} disabled={busy} onClick={() => run(() => counterClaim(claim.id, text, sign))}>Send response</button>
                        <button type="button" style={ui.btnGhost} onClick={() => setMode(null)}>Cancel</button>
                    </div>
                </div>
            )}
            {mode === 'decide' && (
                <div style={{ marginTop: '0.6rem' }}>
                    <label style={label} htmlFor={`decide-${claim.id}`}>Reason (both sides see it)</label>
                    <textarea id={`decide-${claim.id}`} style={{ ...ui.input, minHeight: 64 }} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
                    <p style={{ ...ui.muted, margin: '0.3rem 0 0' }}>Upholding records the decision. Hide or remove the copy with the usual moderation tools.</p>
                    {error && <p style={ui.error}>{error}</p>}
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                        <button type="button" style={ui.btnDanger} disabled={busy} onClick={() => run(() => decideClaim(claim.id, 'upheld', text))}>Uphold</button>
                        <button type="button" style={ui.btnGhost} disabled={busy} onClick={() => run(() => decideClaim(claim.id, 'rejected', text))}>Don&rsquo;t uphold</button>
                        <button type="button" style={ui.btnLink} onClick={() => setMode(null)}>Cancel</button>
                    </div>
                </div>
            )}
            {!mode && error && <p style={ui.error}>{error}</p>}
        </div>
    );
};

export default function IpClaims() {
    const { user, isModerator, ideas, setSelectedIdea, setCurrentPage } = useAppContext();
    const [mine, setMine] = useState(null);
    const [queue, setQueue] = useState(null);
    const [showForm, setShowForm] = useState(() => !!peekClaimIdea());
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');

    const load = useCallback(() => {
        if (!user) return;
        setError('');
        listClaims('mine').then(setMine).catch((e) => { setMine([]); setError(e.message); });
        if (isModerator) listClaims('review').then(setQueue).catch(() => setQueue([]));
    }, [user, isModerator]);
    useEffect(() => { load(); }, [load]);

    // A link from an idea's "Copies your work?" opens the form with the idea filled in.
    useEffect(() => {
        const onOpen = () => { if (peekClaimIdea()) setShowForm(true); };
        window.addEventListener('woi-open-legal', onOpen);
        return () => window.removeEventListener('woi-open-legal', onOpen);
    }, []);

    const openIdea = (id) => {
        const idea = (ideas || []).find((i) => String(i.id) === String(id));
        if (idea) { setCurrentPage('home'); setSelectedIdea(idea); } else { window.location.assign(`/?idea=${id}`); }
    };

    if (!user) {
        return <p style={{ ...ui.muted, marginTop: '1rem' }}>Sign in to send a claim or answer one about your idea.</p>;
    }
    return (
        <section aria-label="Copyright claims" style={{ marginTop: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <h2 style={{ ...ui.sectionTitle, margin: 0, fontSize: '1.2rem' }}>Claims</h2>
                {!showForm && <button type="button" style={ui.btnPrimary} onClick={() => { setShowForm(true); setNotice(''); }}>Send a claim</button>}
            </div>
            {notice && <p role="status" style={{ ...ui.card, margin: '0 0 0.75rem', fontSize: '0.9rem' }}>{notice}</p>}
            {showForm && (
                <div style={{ marginBottom: '1rem' }}>
                    <ClaimForm onSent={() => { setShowForm(false); setNotice('Claim sent. A moderator will review it, and you\u2019ll get a notification when it is decided.'); load(); }} />
                    <button type="button" style={{ ...ui.btnLink, marginTop: '0.4rem' }} onClick={() => setShowForm(false)}>Cancel</button>
                </div>
            )}
            {isModerator && (
                <>
                    <h3 style={ui.sectionTitle}>Review queue {queue?.length ? `(${queue.length})` : ''}</h3>
                    {queue === null ? <p style={ui.muted}>Loading…</p>
                        : queue.length === 0 ? <p style={ui.muted}>No claims waiting.</p>
                            : queue.map((c) => <ClaimCard key={c.id} claim={{ ...c, role: 'moderator' }} onChange={load} onOpenIdea={openIdea} />)}
                </>
            )}
            <h3 style={{ ...ui.sectionTitle, marginTop: '1rem' }}>Your claims and claims about your ideas</h3>
            {error && <p style={ui.error}>{error}</p>}
            {mine === null ? <p style={ui.muted}>Loading…</p>
                : mine.length === 0 ? <p style={ui.muted}>None yet.</p>
                    : mine.map((c) => <ClaimCard key={c.id} claim={c} onChange={load} onOpenIdea={openIdea} />)}
        </section>
    );
}
