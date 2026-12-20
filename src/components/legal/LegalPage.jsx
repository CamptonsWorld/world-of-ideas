// Terms of Use, Privacy Policy, and IP and copyright (with the claim form).
// Opened from the menu, and by /?legal=terms|privacy|ip links.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { LEGAL_CONTACT, LEGAL_DOCS, LEGAL_UPDATED, getLegalDoc } from '../../data/legal';
import { FieldGuideLink } from '../FieldGuide';
import { LegalModal } from '../LegalModal';
import { ui } from '../plan/ui';
import IpClaims from './IpClaims';
import { OPEN_LEGAL_KEY } from './api';

const peekDoc = () => { try { return localStorage.getItem(OPEN_LEGAL_KEY) || null; } catch { return null; } };
const clearDoc = () => { try { localStorage.removeItem(OPEN_LEGAL_KEY); } catch { /* private mode */ } };
const validDoc = (id) => (getLegalDoc(id) ? id : 'terms');

// The Community Rules page lives at /rules. Until that page is part of the app,
// fall back to the rules dialog.
const useOpenRules = () => {
    const [fallback, setFallback] = useState(false);
    const open = () => {
        const before = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        window.history.pushState({}, '', '/rules');
        window.dispatchEvent(new PopStateEvent('popstate'));
        setTimeout(() => {
            if (window.location.pathname === '/rules') {
                window.history.replaceState({}, '', before);
                setFallback(true);
            }
        }, 0);
    };
    return { open, dialog: fallback ? <LegalModal type="rules" onClose={() => setFallback(false)} /> : null };
};

const Links = ({ links, onPage }) => (
    <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem' }}>
        {links.map((l) => (
            <li key={l.label + (l.url || l.page || l.guide)} style={{ marginBottom: '0.25rem' }}>
                {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-secondary)', fontWeight: 600 }}>{l.label}{' \u2197'}</a>}
                {l.guide && <FieldGuideLink articleId={l.guide}>{l.label} (Field Guide)</FieldGuideLink>}
                {l.page && (
                    <button type="button" onClick={() => onPage(l.page)}
                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--color-secondary)', fontWeight: 700, fontFamily: 'inherit', fontSize: 'inherit', textDecoration: 'underline' }}>
                        {l.label}
                    </button>
                )}
            </li>
        ))}
    </ul>
);

export default function LegalPage() {
    const { setCurrentPage } = useAppContext();
    const [docId, setDocId] = useState(() => validDoc(peekDoc()));
    const rules = useOpenRules();
    const doc = getLegalDoc(docId);

    useEffect(() => {
        clearDoc();
        const onOpen = () => { const id = peekDoc(); clearDoc(); if (id) setDocId(validDoc(id)); };
        window.addEventListener('woi-open-legal', onOpen);
        return () => window.removeEventListener('woi-open-legal', onOpen);
    }, []);

    const onPage = (page) => {
        if (page === 'rules') rules.open();
        else { setCurrentPage(page); window.scrollTo(0, 0); }
    };

    return (
        <div style={{ maxWidth: 820, margin: '0 auto', padding: '1rem', color: 'var(--color-text-main)' }}>
            <header style={{ marginBottom: '1rem' }}>
                <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Terms, privacy and IP</h1>
                <p style={{ ...ui.muted, margin: '0.3rem 0 0', fontSize: '0.92rem' }}>
                    The rules of the road in plain words. For how to stay safe and work well together, see the Field Guide.
                </p>
            </header>
            <div role="tablist" aria-label="Legal pages" style={{ display: 'inline-flex', flexWrap: 'wrap', background: 'var(--bg-pill)', borderRadius: '999px', padding: 3, gap: 2, marginBottom: '1rem' }}>
                {LEGAL_DOCS.map((d) => (
                    <button key={d.id} type="button" role="tab" aria-selected={docId === d.id} onClick={() => setDocId(d.id)}
                        style={{
                            border: 'none', borderRadius: '999px', padding: '0.35rem 0.85rem', fontFamily: 'inherit',
                            fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
                            background: docId === d.id ? 'var(--bg-panel)' : 'transparent',
                            color: docId === d.id ? 'var(--color-text-main)' : 'var(--color-text-muted)',
                            boxShadow: docId === d.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                        }}>{d.title}</button>
                ))}
            </div>

            <article style={{ background: 'var(--bg-panel)', borderRadius: '20px', padding: '1.75rem', border: '1px solid var(--color-border)', lineHeight: 1.65 }}>
                <p role="note" style={{ margin: '0 0 1.25rem', padding: '0.7rem 1rem', borderRadius: '12px', background: 'var(--bg-surface)', border: '1px dashed var(--color-border)', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                    Draft, not yet reviewed by a lawyer. It describes how the site works today and may change before launch.
                </p>
                <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.5rem', fontFamily: "'Playfair Display', Georgia, serif" }}>{doc.title}</h2>
                <p style={{ ...ui.muted, margin: '0 0 1.25rem', fontSize: '0.95rem' }}>{doc.summary} Last updated {LEGAL_UPDATED}.</p>
                {doc.sections.map((s) => (
                    <section key={s.heading} style={{ marginBottom: '1.1rem' }}>
                        <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>{s.heading}</h3>
                        {s.text && <p style={{ margin: '0 0 0.4rem' }}>{s.text}</p>}
                        {s.list && (
                            <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                                {s.list.map((item) => <li key={item} style={{ marginBottom: '0.3rem' }}>{item}</li>)}
                            </ul>
                        )}
                        {s.links && <Links links={s.links} onPage={onPage} />}
                    </section>
                ))}
                <section style={{ borderTop: '1px solid var(--color-border)', paddingTop: '1rem', marginTop: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>Contact</h3>
                    <p style={{ margin: 0 }}>
                        {LEGAL_CONTACT.operator
                            ? <>World of Ideas is run by {LEGAL_CONTACT.operator}. </>
                            : 'The name of the person or company that runs World of Ideas will be added here before launch. '}
                        {LEGAL_CONTACT.email
                            ? <>Questions, data requests or account deletion: <a href={`mailto:${LEGAL_CONTACT.email}`} style={{ color: 'var(--color-secondary)' }}>{LEGAL_CONTACT.email}</a>.</>
                            : 'A contact address for questions, data requests and account deletion will be added here before launch.'}
                        {docId === 'ip' && (LEGAL_CONTACT.copyrightAgent
                            ? <> Formal copyright notices under US law (DMCA) go to our designated agent: {LEGAL_CONTACT.copyrightAgent}.</>
                            : ' Details of a designated agent for formal US copyright (DMCA) notices will be added before launch.')}
                    </p>
                </section>
            </article>

            {docId === 'ip' && <IpClaims />}
            {rules.dialog}
        </div>
    );
}
