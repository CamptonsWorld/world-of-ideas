// A club page for a group that already exists, in one short form: what kind of
// group, its name and town, and a small first event that is already written.
// The words come from starters.js. Links: /?start=<kind>.
//
// The page is saved first. If the event then fails, the page stays and only the
// event is tried again. A new host's first in-person events wait for a person to
// check them (hostEvent says which happened).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Clock } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { useFeature } from '../../features';
import { askToJoin } from '../../auth/joinPrompt';
import { noteJoined } from '../../join/joined';
import BringFriend from '../../join/BringFriend';
import { FieldGuideLink } from '../../components/FieldGuide';
import { formatWhen, hostEvent } from '../../components/volunteer/api';
import { buildClubLink } from '../../utils/deepLinks';
import { dayKey } from '../../join/picks';
import { Page, PageHeader, Card, Button } from '../ui';
import * as api from '../../team/teamApi';
import { Field } from './shared';
import { setGroupProject } from '../../causes/causesApi';
import { STARTERS, firstSaturday, starterById, starterPage } from './starters';
import '../../join/join.css';
import './team.css';

const DRAFT_KEY = 'woi_ready_made_draft';
const KEEP_MS = 2 * 864e5; // long enough to find the sign-in email
const readDraft = () => {
    try {
        const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
        return d && Date.now() - d.at < KEEP_MS ? d.form : null;
    } catch { return null; }
};
const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* private mode */ } };
const saveDraft = (form) => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), form })); } catch { /* private mode */ } };

/** What the form starts with for one kind of group. */
const blank = (id) => {
    const s = starterById(id);
    return {
        kind: s ? s.id : null, name: '', place: '', about: s ? s.about : '', runs: false,
        event: true, title: s ? s.event.title : '', date: dayKey(firstSaturday()), start: '09:00', meet: '',
    };
};

export default function ReadyMade({ kind = null, onBack, onOpenClub }) {
    const { user, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const canEvent = useFeature('volunteer_days');
    // The project groups open with the campaigns they belong to.
    const projects = useFeature('campaign_builder');
    const kinds = STARTERS.filter((s) => !s.project || (projects && !(['homes', 'earth'].includes(s.project) && ageBand && ageBand !== '18+')));
    const [form, setForm] = useState(() => readDraft() || blank(kind));
    const [check, setCheck] = useState(null); // { problem, similar }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [made, setMade] = useState(null); // the club, once it is saved
    const [done, setDone] = useState(null); // { event: null | 'open' | 'waiting', when }
    const errorRef = useRef(null);
    useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [error]);

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));
    // Another kind brings its own words, except where someone already wrote theirs.
    const pickKind = (id) => setForm((f) => {
        const old = starterById(f.kind);
        const next = starterById(id);
        return {
            ...f, kind: id,
            about: !f.about || f.about === old?.about ? next.about : f.about,
            title: !f.title || f.title === old?.event.title ? next.event.title : f.title,
        };
    });

    useEffect(() => {
        const n = form.name.trim();
        if (made || n.length < 3) { setCheck(null); return undefined; }
        let live = true;
        const t = setTimeout(() => {
            api.checkNewClub(n, 'local', null, form.place || null).then((r) => { if (live) setCheck(r); }).catch(() => { if (live) setCheck(null); });
        }, 400);
        return () => { live = false; clearTimeout(t); };
    }, [form.name, form.place, made]);

    const starter = starterById(form.kind);
    const minor = !!ageBand && ageBand !== '18+';
    const wantsEvent = canEvent && form.event && !minor;
    const times = useMemo(() => {
        if (!form.date || !form.start || !starter) return null;
        const s = new Date(`${form.date}T${form.start}`);
        return Number.isNaN(s.getTime()) ? null : { startsAt: s.toISOString(), endsAt: new Date(s.getTime() + starter.event.hours * 36e5).toISOString() };
    }, [form.date, form.start, starter]);

    const missing = () => {
        if (!form.kind) return 'Pick what kind of group it is.';
        if (form.name.trim().length < 3) return 'Add your group’s name.';
        if (!made && check?.problem) return check.problem;
        if (form.place.trim().length < 2) return 'Add your town.';
        if (!form.runs) return 'Tick the box to say you help run this group.';
        if (!wantsEvent) return '';
        if (form.title.trim().length < 3) return 'Give the event a title.';
        if (!times) return 'Pick a day and a start time.';
        if (new Date(times.startsAt) <= new Date()) return 'Pick a day and time that is still to come.';
        if (form.meet.trim().length < 2) return 'Say where people meet. Pick a public place, like a park or library.';
        return '';
    };

    const save = async (e) => {
        e.preventDefault();
        const problem = missing();
        if (problem) { setError(problem); return; }
        setError('');
        if (!user) {
            saveDraft(form);
            askToJoin('Join to make your group’s page. It’s free, and what you typed is kept.', { start: form.kind });
            return;
        }
        setBusy(true);
        const page = starterPage(form.kind, form);
        let club = made;
        try {
            if (!club) {
                club = await api.createClub(user.id, { ...page, description: form.about, kind: 'local' });
                setMade(club);
                clearDraft();
                noteJoined();
                for (let i = 0; i < page.rules.length; i += 1) await api.addRule(club.id, page.rules[i][0], page.rules[i][1], i + 1).catch(() => {});
                // Without it the page still works: a lead can pick the project on its Project tab.
                if (starter.project && projects) await setGroupProject(club.id, starter.project).catch(() => {});
            }
            if (!wantsEvent) { setDone({ event: null }); window.scrollTo(0, 0); return; }
            const sent = await hostEvent({
                groupId: club.id, title: form.title.trim(), description: page.event.description, kind: page.event.kind, ...times,
                city: page.place, placeName: form.meet.trim(), spots: page.event.spots, bring: page.event.bring, safetyNotes: page.event.safety,
            });
            setDone({ event: sent.checkId ? 'waiting' : 'open', when: formatWhen(times.startsAt, times.endsAt) });
            window.scrollTo(0, 0);
        } catch (err) {
            setError(club ? `Your page is up, but the event didn’t go through: ${err.message}` : err.message);
        } finally { setBusy(false); }
    };

    if (done) {
        const link = buildClubLink(made.id);
        return (
            <Page>
                <PageHeader title={`${made.name} has a page`} subtitle="Anyone can read it. People who join can help from today." />
                <Card className="rm-form">
                    {done.event === 'open' && <p className="rm-status"><Check size={18} aria-hidden="true" /> <span>Your first event is open: <strong>{form.title}</strong>, {done.when}.</span></p>}
                    {done.event === 'waiting' && (
                        <p className="rm-status is-waiting"><Clock size={18} aria-hidden="true" />
                            <span><strong>{form.title}</strong>, {done.when}, is waiting for a check. A person looks at a new host’s first in-person events. We’ll tell you when it opens.</span></p>
                    )}
                    <BringFriend link={link} title="Invite your people" hint="Ask them one by one. A message with a name on it works far better than a post."
                        message={done.event === 'open' ? `${made.name} has a page now. Our first event is ${form.title}, ${done.when}. Want to come, and bring one friend?` : `${made.name} has a page now. Want to join, and bring one friend?`} />
                    <div className="jf-after-row">
                        <Button onClick={() => { if (starter?.project && projects) { try { sessionStorage.setItem(`woi_club_tab:${made.id}`, 'project'); } catch { /* private mode */ } } onOpenClub(made.id); }}>{starter?.project && projects ? 'Open our page and guide' : 'Open our page'}</Button>
                        {done.event && <Button onClick={() => { setCurrentPage('volunteer'); window.scrollTo(0, 0); }}>See our event</Button>}
                    </div>
                </Card>
            </Page>
        );
    }

    return (
        <Page>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> Clubs</button>
            <PageHeader title="A page for your group" subtitle="You already have the people. This gives you a page they can join and a first event that’s ready to go. It takes about two minutes." />
            <form className="ds-card rm-form" onSubmit={save} noValidate aria-label="A page for your group">
                {!made && (
                    <>
                        <div>
                            <p className="rm-label" id="rm-kind">What kind of group is it?</p>
                            <div className="jf-help" role="group" aria-labelledby="rm-kind">
                                {kinds.map((s) => <button key={s.id} type="button" aria-pressed={form.kind === s.id} onClick={() => pickKind(s.id)}><span aria-hidden="true">{s.emoji}</span> {s.label}</button>)}
                            </div>
                        </div>
                        {starter && (
                            <>
                                <div className="rm-row">
                                    <Field label="Group name"><input className="ts-input" value={form.name} maxLength={60} autoComplete="organization" onChange={(e) => set({ name: e.target.value })} aria-invalid={!!check?.problem} /></Field>
                                    <Field label="Town"><input className="ts-input" value={form.place} maxLength={80} autoComplete="address-level2" onChange={(e) => set({ place: e.target.value })} placeholder="e.g. Tempe, Arizona" /></Field>
                                </div>
                                {check?.problem && <p className="ts-field-error" role="alert">{check.problem}</p>}
                                {check?.similar?.length > 0 && (
                                    <div className="rm-similar">
                                        <p className="ds-small">Is your group already here?</p>
                                        <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>{check.similar.map((c) => <Button key={c.id} type="button" size="sm" onClick={() => onOpenClub(c.id)}>{c.name}</Button>)}</div>
                                    </div>
                                )}
                                <Field label="About" hint="Ready to use, or put it in your own words."><textarea className="ts-textarea" value={form.about} maxLength={2000} rows={3} onChange={(e) => set({ about: e.target.value })} /></Field>
                            </>
                        )}
                    </>
                )}
                {starter && canEvent && (
                    <fieldset className="rm-event">
                        <legend className="rm-label">Your first event</legend>
                        {minor ? <p className="ds-small">In-person events are hosted by adults (18+). You can still make the page.</p> : (
                            <>
                                <label className="rm-tick"><input type="checkbox" checked={form.event} onChange={(e) => set({ event: e.target.checked })} /> <span>Add a small first event</span></label>
                                {form.event && (
                                    <>
                                        <Field label="What you’ll do"><input className="ts-input" value={form.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} /></Field>
                                        <div className="rm-row">
                                            <Field label="Day"><input type="date" className="ts-input" value={form.date} min={dayKey(new Date())} onChange={(e) => set({ date: e.target.value })} /></Field>
                                            <Field label={`Starts (lasts ${starter.event.hours === 1 ? '1 hour' : `${starter.event.hours} hours`})`}><input type="time" className="ts-input" value={form.start} onChange={(e) => set({ start: e.target.value })} /></Field>
                                        </div>
                                        <Field label="Where people meet" hint="A public place, like a park or library. No home addresses."><input className="ts-input" value={form.meet} maxLength={120} onChange={(e) => set({ meet: e.target.value })} placeholder="e.g. Kiwanis Park, north lot" /></Field>
                                        <details className="rm-details">
                                            <summary>What the event page will say</summary>
                                            <p dir="auto">{starter.event.description}</p>
                                            <p><strong>Bring:</strong> {starter.event.bring}</p>
                                            <p><strong>Safety:</strong> {starter.event.safety}</p>
                                            <p className="ds-small">{starter.event.spots} places, 18 and over. You can change any of it later.</p>
                                        </details>
                                        <p className="ds-small">New here? A person checks your first events before they open. Good to read first: <FieldGuideLink articleId="ask-people-to-help" />.</p>
                                    </>
                                )}
                            </>
                        )}
                    </fieldset>
                )}
                {starter && !made && <label className="rm-tick"><input type="checkbox" checked={form.runs} onChange={(e) => set({ runs: e.target.checked })} /> <span>I help run this group, and I can set up a page for it</span></label>}
                {error && <p ref={errorRef} className="ts-field-error" role="alert">{error}</p>}
                {starter && (
                    <div className="jf-after-row">
                        <Button kind="primary" type="submit" disabled={busy}>{busy ? 'One moment…' : made ? 'Try the event again' : wantsEvent ? 'Make our page and event' : 'Make our page'}</Button>
                        {made && <Button type="button" onClick={() => { setError(''); setDone({ event: null }); }}>Skip the event for now</Button>}
                    </div>
                )}
            </form>
        </Page>
    );
}
