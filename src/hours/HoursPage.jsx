// Hours That Count: /?page=hours. The first page explains it and holds the
// coordinator's groups. The door, card and check pages open from links and are
// not behind the switch, so records already handed out keep checking out.
import React, { useCallback, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Gate } from '../features';
import { askToJoin } from '../auth/joinPrompt';
import { STATES_ALPHA } from '../data/usStates';
import { Page, PageHeader, Section, Card, Button, Chip, List, Item, Empty } from '../redesign/ui';
import { cleanCode, myGroups, places } from './api';
import { say, startLang } from './words';
import { Say } from './bits';
import Door from './Door';
import MyHours from './MyHours';
import Check from './Check';
import GroupBoard from './GroupBoard';
import GroupForm from './GroupForm';
import './hours.css';

const KINDS = { nonprofit: 'Nonprofit', faith: 'Faith group', school: 'School', public: 'Public agency' };
const readView = () => {
    try {
        const q = new URLSearchParams(window.location.search);
        const card = new URLSearchParams(window.location.hash.slice(1)).get('card');
        if (q.get('door')) return { name: 'door', code: q.get('door') };
        if (q.has('check')) return { name: 'check', code: q.get('check') };
        if (card || q.has('mine')) return { name: 'mine', code: cleanCode(card || '') };
    } catch { /* fall through */ }
    return { name: 'home' };
};
const link = (query) => `${window.location.pathname}?page=hours${query}`;

function Places() {
    const [state, setState] = useState('');
    const [list, setList] = useState(null);
    useEffect(() => {
        let live = true;
        places(state).then((l) => live && setList(l)).catch(() => live && setList([]));
        return () => { live = false; };
    }, [state]);
    return (
        <Section title="Find a place to help">
            <label className="hc-field hc-short"><span className="hc-label">State</span>
                <select className="ds-input" value={state} onChange={(e) => setState(e.target.value)}>
                    <option value="">All states</option>
                    {STATES_ALPHA.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                </select>
            </label>
            {list && list.length === 0 && <p className="ds-muted">No groups are listed here yet. Know a food bank, church or school that has volunteers? Show them this page.</p>}
            {list && list.length > 0 && (
                <List>{list.map((g, i) => (
                    <Item key={i} title={g.name} meta={<>{KINDS[g.kind]} · {g.city}, {g.state}{g.about && <><br />{g.about}</>}<br />{[g.contact_name, g.contact_phone, g.contact_email].filter(Boolean).join(' · ')}</>} />
                ))}</List>
            )}
        </Section>
    );
}

function Home({ open }) {
    const { user } = useAppContext();
    const [groups, setGroups] = useState(null);
    const [group, setGroup] = useState(null);
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState('');
    const load = useCallback(() => {
        if (!user) { setGroups([]); return; }
        myGroups().then(setGroups).catch((e) => { setGroups([]); setError(e.message); });
    }, [user]);
    useEffect(load, [load]);

    if (group) return <GroupBoard id={group} onBack={() => { setGroup(null); load(); }} />;
    if (adding) {
        return (
            <Page className="hc-page hc-narrow">
                <PageHeader icon={Clock} title="Set up your group" subtitle="Takes about three minutes. Our team checks each group before its records count." />
                <Card><GroupForm onSaved={(id) => { setAdding(false); setGroup(id); }} onCancel={() => setAdding(false)} /></Card>
            </Page>
        );
    }
    const start = () => (user ? setAdding(true) : askToJoin('Join to set up your group. It\'s free.'));
    return (
        <Page className="hc-page">
            <PageHeader icon={Clock} title="Hours That Count" subtitle="Free volunteer sign-in for nonprofits, churches, schools and public agencies, and a monthly record each volunteer can show."
                actions={<Button kind="primary" onClick={start}>Set up your group</Button>} />
            {error && <Say text={error} />}
            {groups?.length > 0 && (
                <Section title="Your groups">
                    <List>{groups.map((g) => (
                        <Item key={g.id} onClick={() => setGroup(g.id)} title={g.name} meta={`${g.city}, ${g.state}`}
                            trailing={<span className="ds-row" style={{ '--gap': '6px' }}>
                                {g.waiting > 0 && <Chip tone="gold">{g.waiting} to confirm</Chip>}
                                {g.status !== 'active' && <Chip>{g.status === 'pending' ? 'Being checked' : 'Paused'}</Chip>}
                            </span>} />
                    ))}</List>
                </Section>
            )}
            <div className="hc-doors">
                <Card>
                    <h2 className="ds-h3">I volunteer</h2>
                    <p>See your hours and make a record for a month with your card code. No account.</p>
                    <Button onClick={() => open('&mine=1', { name: 'mine', code: '' })}>See my hours</Button>
                </Card>
                <Card>
                    <h2 className="ds-h3">I run a group</h2>
                    <p>Put a QR code by the door. Volunteers sign in and out on a phone. You confirm the time once a week.</p>
                    <Button onClick={start}>Set up your group</Button>
                </Card>
                <Card>
                    <h2 className="ds-h3">I check records</h2>
                    <p>For caseworkers, schools, courts and employers. Type the code on the record.</p>
                    <Button onClick={() => open('&check=', { name: 'check', code: '' })}>Check a record</Button>
                </Card>
            </div>
            <Section title="Why it matters">
                <Card className="hc-copy">
                    <p>Starting in 2027, many adults on Medicaid will have to show 80 hours a month of work, school, job training or community service. In Arizona this is planned for July 2027. People who already do the hours can still lose their coverage if they can&apos;t show them.</p>
                    <p><strong>What counts as community service.</strong> Unpaid work, for the good of the community, through a public or nonprofit organization that keeps track of what you did, the dates and the hours, and has a person who can confirm them. This page keeps that record.</p>
                    <p><strong>What doesn&apos;t count.</strong> Helping one person on your own, campaigning for a party or candidate, and activities that are only for fun. Missions on World of Ideas don&apos;t count by themselves either; the hours have to be with a group like the ones above.</p>
                    <p><strong>Check if you are exempt first.</strong> Many people don&apos;t need any hours: for example, many parents and caregivers of young children, people who are pregnant, and people with a serious health condition. Your state&apos;s Medicaid office can tell you.</p>
                    <p className="hc-soft">This is general information, not legal advice. Each state decides which proof it accepts, and most have not said yet. The same record also works for school service hours, court-ordered service and job applications, if they accept it.</p>
                    <p><a href="/explain/hours-that-count.md" target="_blank" rel="noopener noreferrer">How it works, step by step</a></p>
                </Card>
            </Section>
            <Places />
            {groups && groups.length === 0 && !user && <Empty icon="🕒" title="Run a volunteer program?" action={<Button kind="primary" onClick={start}>Set up your group</Button>}>Free, with no volunteer accounts to manage.</Empty>}
        </Page>
    );
}

export default function HoursPage() {
    const [view, setView] = useState(readView);
    const [lang, setLang] = useState(startLang);
    const t = say(lang);
    // A card link's code leaves the address bar as soon as it is read.
    useEffect(() => {
        if (window.location.hash.startsWith('#card=')) window.history.replaceState(window.history.state, '', link('&mine=1'));
        const back = () => setView(readView());
        window.addEventListener('popstate', back);
        window.addEventListener('hashchange', back);
        return () => { window.removeEventListener('popstate', back); window.removeEventListener('hashchange', back); };
    }, []);
    // Leaving for another page tidies the address, so a later reload doesn't come back here.
    useEffect(() => () => {
        const u = new URL(window.location.href);
        if (u.searchParams.get('page') !== 'hours') return;
        ['page', 'door', 'check', 'mine'].forEach((k) => u.searchParams.delete(k));
        window.history.replaceState(window.history.state, '', u);
    }, []);
    const open = (query, next) => { window.history.pushState(window.history.state, '', link(query)); setView(next); window.scrollTo(0, 0); };
    const shared = { t, lang, setLang };
    if (view.name === 'door') return <Door code={view.code} {...shared} />;
    if (view.name === 'check') return <Check first={view.code} {...shared} />;
    if (view.name === 'mine') return <MyHours first={view.code} {...shared} />;
    return <Gate page feature="hours_that_count"><Home open={open} /></Gate>;
}
