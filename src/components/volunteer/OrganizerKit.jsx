// The organizer kit: a checklist for every event, extra steps for each kind of
// event, safety basics, and a printable sign-in sheet.
import React, { useState } from 'react';
import { FieldGuideLink } from '../FieldGuide';
import { ui } from '../plan/ui';
import { EVENT_KINDS, KIT_STEPS, kindInfo, formatWhen, whereLabel } from './api';

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .woi-print-area, .woi-print-area * { visibility: visible !important; }
  .woi-print-area { position: absolute; left: 0; top: 0; width: 100%; padding: 0 12mm; color: #000; background: #fff; }
  .woi-no-print { display: none !important; }
  .woi-sheet td, .woi-sheet th { border: 1px solid #000 !important; }
}
`;

function SignInSheet({ event, people = [] }) {
    const blank = Math.max(12, 20 - people.length);
    const cell = { border: '1px solid var(--color-border)', padding: '0.5rem', textAlign: 'left', fontSize: '0.85rem', height: '1.6rem' };
    return (
        <div>
            <h3 style={{ margin: '0 0 0.2rem' }}>Sign-in sheet{event ? `: ${event.title}` : ''}</h3>
            {event && <div style={ui.muted}>{formatWhen(event.starts_at, event.ends_at)} · {whereLabel(event)}</div>}
            <table className="woi-sheet" style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.6rem' }}>
                <thead>
                    <tr>
                        <th style={{ ...cell, width: '2rem' }}>#</th>
                        <th style={cell}>Name (as on World of Ideas)</th>
                        <th style={{ ...cell, width: '5rem' }}>Arrived</th>
                        <th style={{ ...cell, width: '5rem' }}>Left</th>
                        <th style={{ ...cell, width: '4rem' }}>Hours</th>
                        <th style={{ ...cell, width: '6rem' }}>Initials</th>
                    </tr>
                </thead>
                <tbody>
                    {people.map((p, i) => (
                        <tr key={p.user_id}><td style={cell}>{i + 1}</td><td style={cell}>{p.display_name}</td><td style={cell} /><td style={cell} /><td style={cell} /><td style={cell} /></tr>
                    ))}
                    {Array.from({ length: blank }).map((_, i) => (
                        <tr key={`blank-${i}`}><td style={cell}>{people.length + i + 1}</td><td style={cell} /><td style={cell} /><td style={cell} /><td style={cell} /><td style={cell} /></tr>
                    ))}
                </tbody>
            </table>
            <p style={{ ...ui.muted, fontSize: '0.78rem', marginTop: '0.5rem' }}>
                Only write down what you need to check people in. Shred this sheet once everyone is checked in on World of Ideas.
            </p>
        </div>
    );
}

export default function OrganizerKit({ event = null, people = [], onBack }) {
    const [kind, setKind] = useState(event?.kind || 'cleanup');
    const k = kindInfo(kind);
    return (
        <div className="woi-print-area" style={{ display: 'grid', gap: '1rem' }}>
            <style>{PRINT_CSS}</style>
            <div className="woi-no-print" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontWeight: 700, fontSize: '0.88rem' }}>
                    Kind of event
                    <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ ...ui.input, width: 'auto' }}>
                        {Object.entries(EVENT_KINDS).map(([id, x]) => <option key={id} value={id}>{x.emoji} {x.label}</option>)}
                    </select>
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    {onBack && <button type="button" onClick={onBack} style={ui.btnGhost}>Back</button>}
                    <button type="button" onClick={() => window.print()} style={ui.btnPrimary}>Print kit</button>
                </div>
            </div>

            <section style={ui.card}>
                <h2 style={{ margin: '0 0 0.3rem', fontSize: '1.25rem' }}>Organizer kit: {k.emoji} {k.label}</h2>
                <p style={{ ...ui.muted, margin: 0 }}>
                    Everything you need to run a safe, useful volunteer day, from two weeks out to the thank-you note.
                </p>
            </section>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.8rem' }}>
                {KIT_STEPS.map((step) => (
                    <section key={step.heading} style={ui.card}>
                        <h3 style={ui.sectionTitle}>{step.heading}</h3>
                        <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'grid', gap: '0.4rem' }}>
                            {step.items.map((item) => (
                                <li key={item} style={{ display: 'flex', gap: '0.5rem', fontSize: '0.9rem', lineHeight: 1.45 }}>
                                    <span aria-hidden="true" style={{ width: 14, height: 14, border: '1.5px solid var(--color-text-muted)', borderRadius: 3, flexShrink: 0, marginTop: 3 }} />
                                    {item}
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>

            {(k.extra.length > 0 || k.safety) && (
                <section style={ui.card}>
                    <h3 style={ui.sectionTitle}>For a {k.label.toLowerCase()}</h3>
                    {k.extra.length > 0 && (
                        <ul style={{ margin: '0 0 0.6rem', paddingLeft: '1.1rem', display: 'grid', gap: '0.3rem', fontSize: '0.9rem' }}>
                            {k.extra.map((x) => <li key={x}>{x}</li>)}
                        </ul>
                    )}
                    {k.bring && <div style={{ fontSize: '0.9rem' }}><strong>Tell people to bring:</strong> {k.bring}</div>}
                    {k.safety && <div style={{ fontSize: '0.9rem', marginTop: '0.3rem' }}><strong>Safety talk:</strong> {k.safety}</div>}
                </section>
            )}

            <section style={ui.card}>
                <h3 style={ui.sectionTitle}>Safety basics</h3>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.3rem', fontSize: '0.9rem' }}>
                    <li>Meet in a public place. Never move an event to someone's home.</li>
                    <li>In-person events are for adults (18+). Teens are welcome at online events.</li>
                    <li>Have a first-aid kit, water, and a phone with signal. Know the address for emergency services.</li>
                    <li>Anyone can leave at any time, for any reason, without explaining.</li>
                    <li>If someone makes people feel unsafe, ask them to leave and report them on World of Ideas.</li>
                </ul>
                <div className="woi-no-print" style={{ ...ui.muted, marginTop: '0.6rem' }}>
                    More in the Field Guide: <FieldGuideLink articleId="before-you-meet" />, <FieldGuideLink articleId="on-the-day" /> and <FieldGuideLink articleId="after-and-proof" />.
                </div>
            </section>

            <section style={{ ...ui.card, breakBefore: 'page' }}>
                <SignInSheet event={event} people={people} />
            </section>
        </div>
    );
}
