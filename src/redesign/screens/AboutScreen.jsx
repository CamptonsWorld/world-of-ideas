// About World of Ideas: About, How it works, FAQ and the pitch, on one page with
// tabs. Opened from the sidebar, the You page and /?page=about (or
// /?page=about&tab=faq). The words live in src/data/siteInfo.js.
import React, { useEffect, useState } from 'react';
import { Info, ChevronDown, Copy, Check, Github } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { FieldGuideLink } from '../../components/FieldGuide';
import {
    ABOUT, FAQ, GITHUB_URL, HOW_IT_WORKS, INFO_TABS, PITCH_LONG, PITCH_SHORT, SCORES, SITE_TAGLINE,
} from '../../data/siteInfo';
import { Page, PageHeader, Card, Button, Tabs, Section, go } from '../ui';

export const INFO_TAB_KEY = 'woi_info_tab';
const STEP_TONES = ['ideas', 'needs', 'clubs', 'guide', 'ranks'];

const validTab = (id) => (INFO_TABS.some((t) => t.id === id) ? id : 'about');
const initialTab = () => {
    try {
        const fromUrl = new URLSearchParams(window.location.search).get('tab');
        if (fromUrl) return validTab(fromUrl);
        const saved = localStorage.getItem(INFO_TAB_KEY);
        if (saved) return validTab(saved);
    } catch { /* private mode */ }
    return 'about';
};

// Opens a legal page the same way /?legal= links do.
const openLegal = (setCurrentPage, id) => {
    try { localStorage.setItem('woi_open_legal_doc', id); } catch { /* private mode */ }
    window.dispatchEvent(new Event('woi-open-legal'));
    go(setCurrentPage, 'legal');
};

const linkStyle = { background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--hue-ink, var(--brand))', fontWeight: 600, font: 'inherit', textDecoration: 'underline' };

const Links = ({ links }) => {
    const { setCurrentPage } = useAppContext();
    if (!links?.length) return null;
    return (
        <p className="ds-row ds-wrap" style={{ '--gap': '6px 16px', margin: 'var(--s2) 0 0' }}>
            {links.map((l) => (
                <span key={l.label}>
                    {l.guide && <FieldGuideLink articleId={l.guide}>{l.label}</FieldGuideLink>}
                    {l.page && <button type="button" style={linkStyle} onClick={() => go(setCurrentPage, l.page)}>{l.label}</button>}
                    {l.legal && <button type="button" style={linkStyle} onClick={() => openLegal(setCurrentPage, l.legal)}>{l.label}</button>}
                </span>
            ))}
        </p>
    );
};

const Prose = ({ sections }) => sections.map((s) => (
    <section key={s.heading} style={{ marginBottom: 'var(--s5)' }}>
        <h2 className="ds-h2" style={{ marginBottom: 'var(--s2)' }}>{s.heading}</h2>
        {s.text && <p style={{ margin: 0, lineHeight: 1.65 }}>{s.text}</p>}
        {s.list && (
            <ul style={{ margin: 0, paddingLeft: '1.2rem', lineHeight: 1.6 }}>
                {s.list.map((item) => <li key={item} style={{ marginBottom: 6 }}>{item}</li>)}
            </ul>
        )}
        <Links links={s.links} />
    </section>
));

const AboutTab = () => (
    <div className="ds-two-col">
        <Card style={{ padding: 'clamp(16px, 4vw, 32px)' }}><Prose sections={ABOUT} /></Card>
        <Card quiet>
            <h2 className="ds-h2" style={{ marginBottom: 'var(--s2)' }}>Built in the open</h2>
            <p style={{ margin: '0 0 var(--s3)', lineHeight: 1.6 }}>The code is on GitHub under the AGPL-3.0 license. Found a bug or want to help build it? Open an issue or a pull request.</p>
            <a className="ds-btn ds-btn-secondary" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                <Github size={16} aria-hidden="true" /> World of Ideas on GitHub
            </a>
        </Card>
    </div>
);

const HowTab = () => {
    const { setCurrentPage } = useAppContext();
    return (
        <>
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--s3)' }}>
                {HOW_IT_WORKS.map((s, i) => (
                    <li key={s.step}>
                        <Card tone={STEP_TONES[i % STEP_TONES.length]} style={{ display: 'flex', gap: 'var(--s4)', alignItems: 'flex-start' }}>
                            <span className="ds-chapter-num" aria-hidden="true" style={{ flex: 'none', width: 36, height: 36, fontSize: 16 }}>{s.step}</span>
                            <div>
                                <h2 className="ds-h2" style={{ margin: '4px 0 var(--s2)' }}>{s.title}</h2>
                                <p style={{ margin: 0, lineHeight: 1.6 }}>{s.text}</p>
                            </div>
                        </Card>
                    </li>
                ))}
            </ol>
            <Section title="The scores, side by side" tone="ranks" style={{ marginTop: 'var(--s6)' }}>
                <Card flush>
                    <div style={{ overflowX: 'auto' }}>
                        <table className="ds-info-table">
                            <thead><tr><th scope="col">Score</th><th scope="col">Comes from</th><th scope="col">Can it be bought?</th></tr></thead>
                            <tbody>
                                {SCORES.map((s) => (
                                    <tr key={s.name}><th scope="row">{s.name}</th><td>{s.from}</td><td>{s.bought ? 'Yes, but no cash value' : 'No'}</td></tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </Section>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px', marginTop: 'var(--s5)' }}>
                <Button kind="primary" onClick={() => go(setCurrentPage, 'needs')}>Find a task to take</Button>
                <Button onClick={() => go(setCurrentPage, 'fieldguide')}>Read the Field Guide</Button>
            </div>
        </>
    );
};

const FaqItem = ({ item }) => {
    const [open, setOpen] = useState(false);
    const id = `faq-${item.q.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
    return (
        <div className="ds-faq-item">
            <button type="button" className="ds-faq-q" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
                <span>{item.q}</span>
                <ChevronDown size={18} aria-hidden="true" style={{ flex: 'none', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
            </button>
            {open && (
                <div id={id} className="ds-faq-a">
                    <p style={{ margin: 0, lineHeight: 1.65 }}>{item.a}</p>
                    <Links links={item.links} />
                </div>
            )}
        </div>
    );
};

const FaqTab = () => (
    <div style={{ display: 'grid', gap: 'var(--s5)' }}>
        {FAQ.map((g) => (
            <Section key={g.group} title={g.group}>
                <Card flush>{g.items.map((item) => <FaqItem key={item.q} item={item} />)}</Card>
            </Section>
        ))}
    </div>
);

const CopyButton = ({ text }) => {
    const [done, setDone] = useState(false);
    const copy = async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* clipboard blocked */ }
    };
    return (
        <Button size="sm" onClick={copy} aria-live="polite">
            {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {done ? 'Copied' : 'Copy'}
        </Button>
    );
};

const PitchTab = () => (
    <>
        <Card tone="ideas" style={{ padding: 'clamp(16px, 4vw, 32px)', marginBottom: 'var(--s5)' }}>
            <div className="ds-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 'var(--s2)' }}>
                <h2 className="ds-h2" style={{ margin: 0 }}>In one breath</h2>
                <CopyButton text={PITCH_SHORT} />
            </div>
            <p style={{ margin: 0, fontSize: 'var(--t-lg, 1.15rem)', lineHeight: 1.6 }}>{PITCH_SHORT}</p>
        </Card>
        <Card style={{ padding: 'clamp(16px, 4vw, 32px)' }}>
            <p className="ds-small" style={{ margin: '0 0 var(--s4)' }}>The longer version</p>
            <Prose sections={PITCH_LONG} />
        </Card>
    </>
);

const AboutScreen = () => {
    const [tab, setTab] = useState(initialTab);

    // Keep /?page=about&tab=... in step so the page can be linked and shared.
    useEffect(() => {
        const url = new URL(window.location.href);
        url.searchParams.set('page', 'about');
        if (tab === 'about') url.searchParams.delete('tab'); else url.searchParams.set('tab', tab);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        return () => {
            const leave = new URL(window.location.href);
            if (leave.searchParams.get('page') === 'about') { leave.searchParams.delete('page'); leave.searchParams.delete('tab'); }
            window.history.replaceState({}, '', `${leave.pathname}${leave.search}${leave.hash}`);
        };
    }, [tab]);

    // Other parts of the app can ask for a tab while the page is open.
    useEffect(() => {
        try { localStorage.removeItem(INFO_TAB_KEY); } catch { /* private mode */ }
        const onOpen = () => {
            try { const t = localStorage.getItem(INFO_TAB_KEY); localStorage.removeItem(INFO_TAB_KEY); if (t) setTab(validTab(t)); } catch { /* private mode */ }
        };
        window.addEventListener('woi-open-info', onOpen);
        return () => window.removeEventListener('woi-open-info', onOpen);
    }, []);

    return (
        <Page>
            <PageHeader icon={Info} title="About World of Ideas" subtitle={SITE_TAGLINE} />
            <Tabs tabs={INFO_TABS} value={tab} onChange={(t) => { setTab(t); window.scrollTo(0, 0); }} style={{ marginBottom: 'var(--s5)' }} />
            {tab === 'about' && <AboutTab />}
            {tab === 'how' && <HowTab />}
            {tab === 'faq' && <FaqTab />}
            {tab === 'pitch' && <PitchTab />}
        </Page>
    );
};

export default AboutScreen;
