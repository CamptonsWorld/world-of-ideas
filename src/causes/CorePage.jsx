// A core campaign's own page: one picture, one number, one button. The words are
// in src/data/coreCampaigns.js; counts, towns and days are real and start at zero.
import React, { useState } from 'react';
import { ArrowLeft, CalendarDays, Check, MapPin, Share2, Users } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { Button, Card, Chip, Section, go } from '../redesign/ui';
import { askToJoin } from '../auth/joinPrompt';
import ShareSheet from '../share/ShareSheet';
import { CORE_CAMPAIGNS, GOAL } from '../data/coreCampaigns.js';
import { getProject } from '../data/projectGuides.js';
import { longDay } from './starters';
import ProjectGuide from './ProjectGuide';
import * as api from './causesApi';

// Drag to see the same place before and after. A made-up place, and it says so.
function BeforeAfter() {
    const [at, setAt] = useState(38);
    return (
        <figure className="cb-ba" style={{ '--at': `${at}%` }}>
            <img src="/campaigns/village-after.webp" alt="After: the same lot with small colorful homes, food gardens, a free grocery store and a shared kitchen" width="1408" height="792" />
            <img className="cb-ba-before" src="/campaigns/village-before.webp" alt="Before: an empty, fenced parking lot and a closed shop" width="1408" height="792" />
            <span className="cb-ba-line" aria-hidden="true" />
            <input type="range" min="0" max="100" value={at} aria-label="Slide between before and after" onChange={(e) => setAt(Number(e.target.value))} />
            <figcaption><span>Before</span><span className="cb-concept">Concept</span><span>After</span></figcaption>
        </figure>
    );
}
const PICTURES = {
    homes: 'Small colorful homes with porches, planters and solar roofs',
    earth: 'Homes with thick clay walls and solar roofs, and neighbors packing a new wall',
    garden: 'Raised beds full of vegetables with neighbors picking',
    store: 'A shop with a striped awning and a sign that says Free Grocery Store',
};
const Picture = ({ name }) => (
    <figure className="cb-pic"><img src={`/campaigns/${name}.webp`} alt={PICTURES[name]} width="960" height="540" /><figcaption className="cb-concept">Concept</figcaption></figure>
);
const Num = ({ n }) => (
    <Card className="cb-number"><strong>{n.value}</strong><p>{n.text} <a href={n.url} target="_blank" rel="noopener noreferrer">{n.source}</a></p></Card>
);

// The big goal: one picture, two numbers, three projects.
export function GoalPage({ live, onBack, onCore, onBuild }) {
    const [sharing, setSharing] = useState(false);
    return (
        <article className="cb-core" style={{ '--cz-hue': GOAL.color }}>
            <button type="button" className="ds-link cb-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" /> All causes</button>
            <BeforeAfter />
            <header className="cb-core-head">
                <h1 className="ds-h1">{GOAL.title}</h1>
                <p className="cb-hook">{GOAL.hook}</p>
                <p className="cb-why">{GOAL.why}</p>
                <div className="ds-row ds-wrap" style={{ '--gap': '10px' }}>
                    <Button kind="primary" className="cb-big" onClick={() => onBuild()}>Start in my town</Button>
                    <Button className="cb-big" kind="ghost" onClick={() => setSharing(true)}><Share2 size={16} aria-hidden="true" /> Share</Button>
                </div>
            </header>
            <Section title="Pick a project"><ProjectCards live={live} onCore={onCore} /></Section>
            <div className="cb-two">{GOAL.numbers.map((n) => <Num key={n.value} n={n} />)}</div>
            <Section title="How one town does it">
                <ol className="cb-how">
                    <li><b>Feed people first</b><span>Put up one free table this month. It costs little and shows you who’s in.</span></li>
                    <li><b>Grow it</b><span>Plant a garden on an empty lot. The table gets fresh food and you get a crew.</span></li>
                    <li><b>Then build homes</b><span>By now you have people, a partner charity and the city’s trust. Ask for the land.</span></li>
                </ol>
            </Section>
            {sharing && <ShareSheet kind="core" id={GOAL.slug} data={{ ...GOAL, towns: 0 }} title={`Share ${GOAL.title}`} onClose={() => setSharing(false)} />}
        </article>
    );
}

export const ProjectCards = ({ live = [], onCore }) => (
    <div className="cb-strip">
        {CORE_CAMPAIGNS.filter((w) => !live.length || live.some((c) => c.core_slug === w.slug)).map((w) => (
            <button key={w.slug} type="button" className="cb-strip-card" style={{ '--cz-hue': w.color }} onClick={() => onCore(w.slug)}>
                <img className="cb-strip-pic" src={`/campaigns/${w.picture}.webp`} alt="" width="960" height="540" loading="lazy" />
                <span className="cb-strip-body"><b>{w.title}</b><span>{w.short}</span></span>
            </button>
        ))}
    </div>
);

export default function CorePage({ words, live, run, busy, onGoal, onBuild, onOpen, onChanged }) {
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
    const project = getProject(words.starter);
    const groups = live?.groups || [];
    const makeGroup = () => { api.startGroup(project.group); go(setCurrentPage, 'groups'); };
    return (
        <article className="cb-core" style={{ '--cz-hue': words.color }}>
            <button type="button" className="ds-link cb-back" onClick={onGoal}><ArrowLeft size={15} aria-hidden="true" /> {GOAL.title}</button>
            {live && !open && <p className="cz-safety">Only staff can see this page. It opens when an admin sets this campaign live in Founder home, Causes.</p>}
            <Picture name={words.picture} />
            <header className="cb-core-head">
                <h1 className="ds-h1">{words.title}</h1>
                <p className="cb-hook">{words.hook}</p>
                <p className="cb-why">{words.why}</p>
                <div className="ds-row ds-wrap" style={{ '--gap': '10px' }}>
                    {canBuild && <Button kind="primary" className="cb-big" onClick={() => onBuild(words.starter)}>Start one in my town</Button>}
                    <Button className="cb-big" onClick={makeGroup}><Users size={16} aria-hidden="true" /> Make a group</Button>
                    {open && <Button className="cb-big" aria-pressed={!!mine} disabled={busy} onClick={toggle}>{mine ? <><Check size={16} aria-hidden="true" /> You’re in</> : 'I’m in'}</Button>}
                    <Button className="cb-big" kind="ghost" onClick={() => setSharing(true)}><Share2 size={16} aria-hidden="true" /> Share</Button>
                </div>
                {words.note && <p className="ds-muted cz-small">{words.note}</p>}
            </header>

            <Num n={words.number} />
            <ProjectGuide project={project} />

            <Section title="Towns taking part">
                {live && <p className="cb-counts">
                    <span><b>{api.fmt(towns.length)}</b> {towns.length === 1 ? 'town' : 'towns'}</span>
                    <span><b>{api.fmt(live.joined)}</b> {Number(live.joined) === 1 ? 'person' : 'people'} in</span>
                    <span><b>{api.fmt(real)}</b> {live.unit}</span>
                </p>}
                {next && <p className="cb-next"><CalendarDays size={16} aria-hidden="true" /> Next: <button type="button" className="ds-link" onClick={() => onOpen(next.id)}>{next.place}, {longDay(next.event_on)}</button></p>}
                {towns.length ? towns.map((t) => (
                    <button key={t.id} type="button" className="cz-fork" onClick={() => onOpen(t.id)}>
                        <span><MapPin size={13} aria-hidden="true" /> {t.place} · {t.title}</span>
                        <span className="ds-muted">{api.fmt(t.totals?.real)} / {api.fmt(t.target)}</span>
                    </button>
                )) : <p className="ds-muted">No towns yet. Yours could be the first.</p>}
            </Section>
            <Section title="Groups building this">
                {groups.length ? groups.map((g) => (
                    <button key={g.id} type="button" className="cz-fork" onClick={() => { api.openClub(g.id, 'project'); go(setCurrentPage, 'groups'); }}>
                        <span><span aria-hidden="true">{g.badge || '🏘️'}</span> {g.name}{g.place ? ` · ${g.place}` : ''}</span>
                        <span className="ds-muted">{g.done} of {project.stages.length} steps</span>
                    </button>
                )) : <p className="ds-muted">No groups yet. Make one and you get a page, a chat and this guide as a shared checklist.</p>}
            </Section>
            {sharing && <ShareSheet kind="core" id={words.slug} data={{ ...words, towns: towns.length }} title={`Share ${words.title}`} onClose={() => setSharing(false)} />}
        </article>
    );
}

export function CoreStrip({ live, onGoal, onCore, onBuild }) {
    return (
        <section className="cb-goal-box" aria-label={GOAL.title}>
            <button type="button" className="cb-goal-hero" onClick={onGoal}>
                <img src="/campaigns/village-after.webp" alt="" width="1408" height="792" />
                <span><b>{GOAL.title}</b><span>{GOAL.hook}</span></span>
            </button>
            <ProjectCards live={live} onCore={onCore} />
            <button type="button" className="cb-strip-card is-start" onClick={() => onBuild()}>
                <span className="cb-strip-body"><b>Start one in your town</b><span>Five questions. We write the flyer, the words and the plan.</span><Chip tone="brand">About two minutes</Chip></span>
            </button>
        </section>
    );
}
