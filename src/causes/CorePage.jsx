// A core campaign's own page: one picture, one number, one button. The words are
// in src/data/coreCampaigns.js; counts, towns and days are real and start at zero.
import React, { useState } from 'react';
import { ArrowLeft, CalendarDays, Check, MapPin, Share2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { Button, Card, Chip, Section, go } from '../redesign/ui';
import { askToJoin } from '../auth/joinPrompt';
import ShareSheet from '../share/ShareSheet';
import { getMyTown } from '../join/api';
import { cityOf, longDay } from './starters';
import * as api from './causesApi';

const NETS_PER_LIFE = 920;

// Drag to see the same place before and after. A made-up place, and it says so.
function BeforeAfter() {
    const [at, setAt] = useState(50);
    return (
        <figure className="cb-ba" style={{ '--at': `${at}%` }}>
            <img src="/campaigns/bring-it-back-after.webp" alt="After: the same mall with homes, shade trees, a market and a pond" width="1400" height="788" />
            <img className="cb-ba-before" src="/campaigns/bring-it-back-before.webp" alt="Before: an empty strip mall and a cracked parking lot" width="1400" height="788" />
            <span className="cb-ba-line" aria-hidden="true" />
            <input type="range" min="0" max="100" value={at} aria-label="Slide between before and after" onChange={(e) => setAt(Number(e.target.value))} />
            <figcaption><span>Before</span><span className="cb-concept">Concept</span><span>After</span></figcaption>
        </figure>
    );
}

function TownSign({ town }) {
    return (
        <figure className="cb-sign-scene">
            <div className="cb-sign" role="img" aria-label={`A town sign that says: ${town}. We saved a child's life.`}>
                <span className="cb-sign-small">Welcome to</span>
                <span className="cb-sign-town" style={{ '--len': Math.max(8, town.length) }}>{town}</span>
                <span className="cb-sign-line">We saved a child’s life</span>
            </div>
            <span className="cb-sign-concept">Concept</span>
        </figure>
    );
}

export function CoreVisual({ slug }) {
    if (slug === 'bring-it-back') return <BeforeAfter />;
    return <TownSign town={cityOf(getMyTown()?.city) || 'Your Town'} />;
}

export default function CorePage({ words, live, run, busy, onBack, onBuild, onOpen, onChanged }) {
    const { user, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const [sharing, setSharing] = useState(false);
    const open = live?.status === 'live';
    const towns = live?.towns || [];
    const real = Number(live?.totals?.real || 0);
    const next = towns.filter((t) => t.event_on).sort((a, b) => a.event_on.localeCompare(b.event_on))[0];
    const canBuild = !(words.adults && ageBand === '13-17');
    const mine = live?.mine;
    const toggle = async () => {
        if (!user) { askToJoin(`Join to be part of ${words.title}.`, { core: words.slug }); return; }
        if (await run(() => (mine ? api.leave(live.id) : api.join(live.id)), mine ? 'You’re out. Come back any time.' : 'You’re in. Now bring one friend.')) onChanged();
    };
    const lives = Math.floor(real / NETS_PER_LIFE);
    return (
        <article className="cb-core" style={{ '--cz-hue': words.color }}>
            <button type="button" className="ds-link cb-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" /> All causes</button>
            {live && !open && <p className="cz-safety">Only staff can see this page. It opens when an admin sets this campaign live in Founder home, Causes.</p>}
            <CoreVisual slug={words.slug} />
            <header className="cb-core-head">
                <h1 className="ds-h1">{words.title}</h1>
                <p className="cb-hook">{words.hook}</p>
                <p className="cb-why">{words.why}</p>
                <div className="ds-row ds-wrap" style={{ '--gap': '10px' }}>
                    {canBuild && <Button kind="primary" className="cb-big" onClick={() => onBuild(words.starter)}>Run this in my town</Button>}
                    {open && <Button className="cb-big" aria-pressed={!!mine} disabled={busy} onClick={toggle}>{mine ? <><Check size={16} aria-hidden="true" /> You’re in</> : 'I’m in'}</Button>}
                    <Button className="cb-big" kind="ghost" onClick={() => setSharing(true)}><Share2 size={16} aria-hidden="true" /> Share</Button>
                </div>
                {words.note && <p className="ds-muted cz-small">{words.note}</p>}
            </header>

            <Card className="cb-number">
                <strong>{words.number.value}</strong>
                <p>{words.number.text} <a href={words.number.url} target="_blank" rel="noopener noreferrer">{words.number.source}</a></p>
            </Card>

            <Section title="How it works">
                <ol className="cb-how">{words.how.map(([head, text]) => <li key={head}><b>{head}</b><span>{text}</span></li>)}</ol>
                {words.first && <Button onClick={() => go(setCurrentPage, words.first.page)}>{words.first.label}</Button>}
            </Section>

            <Section title="Towns taking part">
                {live && <p className="cb-counts">
                    <span><b>{api.fmt(towns.length)}</b> {towns.length === 1 ? 'town' : 'towns'}</span>
                    <span><b>{api.fmt(live.joined)}</b> {Number(live.joined) === 1 ? 'person' : 'people'} in</span>
                    <span><b>{api.fmt(real)}</b> {live.unit}</span>
                    {words.slug === 'save-a-child' && <span>{lives > 0 ? <>about <b>{api.fmt(lives)}</b> {lives === 1 ? 'life' : 'lives'}</> : <><b>{api.fmt(NETS_PER_LIFE - real)}</b> nets to the first life</>}</span>}
                </p>}
                {next && <p className="cb-next"><CalendarDays size={16} aria-hidden="true" /> Next: <button type="button" className="ds-link" onClick={() => onOpen(next.id)}>{next.place}, {longDay(next.event_on)}</button></p>}
                {towns.length ? towns.map((t) => (
                    <button key={t.id} type="button" className="cz-fork" onClick={() => onOpen(t.id)}>
                        <span><MapPin size={13} aria-hidden="true" /> {t.place} · {t.title}</span>
                        <span className="ds-muted">{api.fmt(t.totals?.real)} / {api.fmt(t.target)}</span>
                    </button>
                )) : <p className="ds-muted">No towns yet. Yours could be the first.</p>}
            </Section>
            {sharing && <ShareSheet kind="core" id={words.slug} data={{ ...words, towns: towns.length }} title={`Share ${words.title}`} onClose={() => setSharing(false)} />}
        </article>
    );
}

export function CoreStrip({ words, onOpen, onBuild }) {
    return (
        <section className="cb-strip" aria-label="Core campaigns">
            {words.map((w) => (
                <button key={w.slug} type="button" className="cb-strip-card" style={{ '--cz-hue': w.color }} onClick={() => onOpen(w.slug)}>
                    <span className={`cb-strip-pic is-${w.slug}`} aria-hidden="true">{w.slug === 'save-a-child' && <i>We saved a<br />child’s life</i>}</span>
                    <span className="cb-strip-body"><b>{w.title}</b><span>{w.hook}</span></span>
                </button>
            ))}
            <button type="button" className="cb-strip-card is-start" onClick={() => onBuild()}>
                <span className="cb-strip-body"><b>Start your own</b><span>Five questions. We write the flyer, the words and the plan.</span><Chip tone="brand">About two minutes</Chip></span>
            </button>
        </section>
    );
}
