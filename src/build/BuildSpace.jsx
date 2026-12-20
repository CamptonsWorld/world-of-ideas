// "Build it with TribeCode": one tap turns an idea (or a club) into a TribeCode
// build space, where the crew and their AI helpers build the app, game or website.
//
//   <BuildButton spaceType="idea" spaceId={id} title={idea.title} category="apps" about="…" source="https://…" />
//   <BuildCard spaceType="group" spaceId={club.id} title={club.name} />   (club Home)
//
// Once a space has a live build space, the button becomes a link to it. The
// people who run the idea or club put build spaces live; anyone else 18+ who is
// signed in can suggest one. See src/build/tribecode.js for the TribeCode side.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hammer, ExternalLink, Copy, Check } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useFeature } from '../features';
import { supabase } from '../supabaseClient';
import { Button, Card, Chip } from '../redesign/ui';
import { Sheet, Field } from '../redesign/club/shared';
import { openShell } from '../redesign/AppShell';
import {
    TRIBECODE_SITE, slugify, isTribeName, tribeUrl, tribeHost, tribeNameFromLink, buildWording,
    checkTribeName, createTribe, getBuildSpaces, addBuildSpace, chooseBuildSpace, removeBuildSpace,
} from './tribecode';
import { fetchProgress, progressLine } from './progress';
import '../redesign/club/team.css';
import './build.css';

const FEATURE = 'tribecode_builds';
const nameOf = (p) => p?.display_name || p?.username || 'Someone';

// How the build is going (src/build/progress.js): the counts the tribe shares, or nothing at all.
const useTribeProgress = (name) => {
    const [p, setP] = useState(null);
    useEffect(() => {
        let alive = true;
        setP(null);
        if (name) fetchProgress(name).then((x) => { if (alive) setP(x); });
        return () => { alive = false; };
    }, [name]);
    return p;
};
const BuildProgress = ({ name, block = false }) => {
    const p = useTribeProgress(name);
    if (!p) return null;
    const line = progressLine(p);
    return <span className={`bw-progress${block ? ' is-block' : ''}`} title="Shared by the tribe on TribeCode: counts only">{line}</span>;
};

// Loads the build spaces this person can see, and whether they decide.
const useBuildSpaces = (spaceType, spaceId) => {
    const { user } = useAppContext();
    const [rows, setRows] = useState([]);
    const [canManage, setCanManage] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const reload = useCallback(async () => {
        if (!spaceId) return;
        try {
            const [list, manage] = await Promise.all([
                getBuildSpaces(spaceType, spaceId),
                user?.id
                    ? supabase.rpc('woi_can_manage_build', { p_space_type: spaceType, p_space_id: spaceId, p_user: user.id })
                        .then(({ data }) => !!data, () => false)
                    : false,
            ]);
            setRows(list); setCanManage(manage);
        } catch { setRows([]); } finally { setLoaded(true); }
    }, [spaceType, spaceId, user?.id]);
    useEffect(() => { void reload(); }, [reload]);
    const live = rows.find((r) => r.status === 'live') || null;
    const suggested = rows.filter((r) => r.status === 'suggested');
    return { live, suggested, canManage, loaded, reload };
};

const openTab = (url) => { const w = window.open(url, '_blank', 'noopener,noreferrer'); return !!w; };
// An empty tab opened on the tap itself; it is sent to the tribe once TribeCode answers.
const openBlank = () => {
    try {
        const w = window.open('', '_blank');
        if (!w) return null;
        w.opener = null;
        try { w.document.title = 'Making your tribe\u2026'; w.document.body.style.cssText = 'font:16px system-ui;padding:2rem;color:#555'; w.document.body.textContent = 'Making your tribe on TribeCode\u2026'; } catch { /* */ }
        return w;
    } catch { return null; }
};

// The sheet: make a tribe in one tap, or add the link of one you already have.
const BuildSheet = ({ spaceType, spaceId, title, category, about, source, canManage, live, suggested, onClose, onChanged }) => {
    const { user } = useAppContext();
    const { ageBand, confirmAge } = usePlans();
    const words = spaceType === 'idea' ? buildWording(category) : { sheet: 'A build space for this club', what: 'what the club makes' };
    const [mode, setMode] = useState(!live || !canManage ? 'new' : 'manage');
    const [tribe, setTribe] = useState(String(title || '').slice(0, 48));
    const [link, setLink] = useState(() => slugify(title) || '');
    const [linkEdited, setLinkEdited] = useState(false);
    const [myName, setMyName] = useState(() => String(user?.display_name || user?.username || '').slice(0, 32));
    const [free, setFree] = useState(undefined); // undefined checking, true, false, null unknown
    const [pasted, setPasted] = useState('');
    const [birthDate, setBirthDate] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null); // { name, signin, saved, note }
    const [copied, setCopied] = useState(false);
    const after = useRef(null); // what to do once the age is confirmed

    // Follow the tribe name until the person edits the link themselves.
    useEffect(() => { if (!linkEdited) setLink(slugify(tribe)); }, [tribe, linkEdited]);

    useEffect(() => {
        if (mode !== 'new') return undefined;
        if (!isTribeName(link)) { setFree(false); return undefined; }
        setFree(undefined);
        const ctl = new AbortController();
        const t = setTimeout(() => { checkTribeName(link, ctl.signal).then(setFree, () => {}); }, 350);
        return () => { clearTimeout(t); ctl.abort(); };
    }, [link, mode]);

    const save = async (name, label) => {
        const row = await addBuildSpace(spaceType, spaceId, name, label);
        onChanged?.();
        return row;
    };

    // Ask for a birth date once, then carry on with what they tapped.
    const needAge = (next) => {
        if (ageBand === '18+') return false;
        if (ageBand) { setError('Building with TribeCode is for members 18 and over for now.'); return true; }
        after.current = next; setMode('age'); return true;
    };
    const confirm = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try {
            const band = await confirmAge(birthDate);
            if (band !== '18+') { setMode('new'); setError('Thanks. Building with TribeCode is for members 18 and over for now.'); return; }
            const next = after.current; after.current = null;
            setMode(next?.mode || 'new');
            if (next?.run) await next.run();
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    const start = async () => {
        setError('');
        if (!tribe.trim() || !myName.trim()) { setError('Give the tribe a name, and tell TribeCode yours.'); return; }
        if (!isTribeName(link)) { setError('The link needs 3 to 40 letters, numbers or dashes.'); return; }
        if (needAge({ mode: 'new', run: start })) return;
        // Open the tab now, while the tap still counts, so pop-up blockers let it through.
        const tab = openBlank();
        setBusy(true);
        try {
            const made = await createTribe({ tribe: tribe.trim(), name: myName.trim(), link, about, source });
            let saved = null; let note = '';
            try { saved = await save(made.name, tribe.trim()); } catch (err) { note = `It isn\u2019t linked here yet: ${err.message}`; }
            let opened = false;
            if (tab && made.signin) { try { tab.location.replace(made.signin); opened = true; } catch { /* blocked */ } }
            if (!opened && tab) tab.close();
            setDone({ name: made.name, signin: made.signin, saved, note, opened });
        } catch (err) {
            if (tab) tab.close();
            if (err.taken) { setFree(false); setError(`${tribeHost(link)} is taken. Try another link.`); } else setError(err.message);
        } finally { setBusy(false); }
    };

    const addExisting = async () => {
        setError('');
        const name = tribeNameFromLink(pasted);
        if (!name) { setError('Paste your tribe\u2019s link, like https://bakery.tribecode.org or tribecode.org/t/bakery.'); return; }
        if (needAge({ mode: 'link', run: addExisting })) return;
        setBusy(true);
        try {
            const saved = await save(name, tribe.trim());
            setDone({ name, signin: null, saved, note: '' });
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    const act = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); onChanged?.(); } catch (err) { setError(err.message); } finally { setBusy(false); }
    };

    const copy = async (text) => {
        try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* */ }
    };

    const footer = (() => {
        const row = (children) => <div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>{children}</div>;
        if (done) return row(<Button kind="primary" onClick={onClose}>Done</Button>);
        if (mode === 'new') return row(<>
            <Button onClick={onClose}>Not now</Button>
            <Button kind="go" disabled={busy || free === false} onClick={start}>{busy ? 'Making your tribe\u2026' : 'Start building'}</Button>
        </>);
        if (mode === 'link') return row(<>
            <Button onClick={() => { setMode('new'); setError(''); }}>Back</Button>
            <Button kind="go" disabled={busy || !pasted.trim()} onClick={addExisting}>Add it</Button>
        </>);
        if (mode === 'age') return null;
        return row(<Button onClick={onClose}>Close</Button>);
    })();

    const sheetTitle = done ? 'Your build space is ready' : mode === 'manage' ? 'Build space' : words.sheet;

    return (
        <Sheet title={sheetTitle} onClose={onClose} footer={footer}>
            {error && <div className="bw-error" role="alert">{error}</div>}

            {done && (
                <div className="bw-done">
                    <div className="bw-done-mark" aria-hidden="true">🔥</div>
                    <p style={{ marginTop: 0 }}>
                        {done.signin
                            ? <>Your tribe <b>{tribeHost(done.name)}</b> is live{done.opened ? ', and it opened in a new tab with you as its host' : ' and you are its host'}.</>
                            : <>Linked <b>{tribeHost(done.name)}</b>.</>}
                        {' '}{done.saved?.status === 'suggested'
                            ? `It\u2019s suggested to the people who run this ${spaceType === 'idea' ? 'idea' : 'club'}; once they use it, everyone sees it here.`
                            : done.saved ? `Everyone who opens this ${spaceType === 'idea' ? 'idea' : 'club'} now sees a link to it.` : ''}
                    </p>
                    {done.note && <p className="bw-error">{done.note}</p>}
                    <div className="ds-stack" style={{ '--gap': '8px' }}>
                        {done.signin && !done.opened && <Button kind="primary" block onClick={() => openTab(done.signin)}><ExternalLink size={14} /> Open my tribe</Button>}
                        {done.opened && <Button kind="primary" block onClick={() => openTab(tribeUrl(done.name))}><ExternalLink size={14} /> Open the tribe again</Button>}
                        <Button block onClick={() => copy(tribeUrl(done.name))}>
                            {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy the link for your crew</>}
                        </Button>
                    </div>
                    <p className="ds-small" style={{ marginBottom: 0 }}>
                        In the tribe: invite friends with its link, connect your AI (Claude, ChatGPT, Codex and others) in one line, and ask for changes in plain words.
                    </p>
                </div>
            )}

            {!done && mode === 'age' && (
                <form onSubmit={confirm}>
                    <p style={{ marginTop: 0 }}>TribeCode build spaces are for members 18 and over for now. What&apos;s your date of birth? We only keep your age group, privately.</p>
                    <Field label="Date of birth">
                        <input className="ts-input" type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
                    </Field>
                    <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'flex-end' }}>
                        <Button onClick={() => { setMode('new'); after.current = null; }}>Back</Button>
                        <Button kind="go" type="submit" disabled={busy || !birthDate}>Continue</Button>
                    </div>
                </form>
            )}

            {!done && mode === 'new' && (
                <>
                    <p style={{ marginTop: 0 }}>
                        <b>TribeCode</b> is a free place where you, your friends and your AI helpers build {words.what} together:
                        one chat, a task board, live preview, and nothing risky happens until a person taps yes. Nothing to install.
                    </p>
                    <Field label="Name your tribe">
                        <input className="ts-input" value={tribe} maxLength={48} onChange={(e) => setTribe(e.target.value)} />
                    </Field>
                    <Field label="Its link" hint={
                        !isTribeName(link) ? '3 to 40 letters, numbers or dashes.'
                            : free === undefined ? 'Checking\u2026'
                                : free === true ? '\u2713 Free'
                                    : free === false ? 'Taken. Try another.'
                                        : 'We\u2019ll check when you start.'}>
                        <span className="bw-link">
                            <input className="ts-input" value={link} maxLength={40} aria-label="Tribe link"
                                onChange={(e) => { setLinkEdited(true); setLink(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); }} />
                            <span className="bw-link-root">.tribecode.org</span>
                        </span>
                    </Field>
                    <Field label="Your name in the tribe">
                        <input className="ts-input" value={myName} maxLength={32} onChange={(e) => setMyName(e.target.value)} />
                    </Field>
                    {!canManage && (
                        <p className="ds-small">
                            You&apos;ll host the tribe. It&apos;s suggested to the people who run this {spaceType === 'idea' ? 'idea' : 'club'}, who can make it the official build space.
                        </p>
                    )}
                    <p className="ds-small" style={{ marginBottom: 0 }}>
                        Already on TribeCode? <button type="button" className="ds-link" onClick={() => { setMode('link'); setError(''); }}>Add your tribe&apos;s link</button>
                        {canManage && live && <> · <button type="button" className="ds-link" onClick={() => { setMode('manage'); setError(''); }}>Back to the build space</button></>}
                    </p>
                </>
            )}

            {!done && mode === 'link' && (
                <>
                    <p style={{ marginTop: 0 }}>Paste the link your tribe&apos;s people use. World of Ideas only keeps the link; the chat, files and code stay in TribeCode.</p>
                    <Field label="Tribe link">
                        <input className="ts-input" value={pasted} placeholder="https://bakery.tribecode.org" onChange={(e) => setPasted(e.target.value)} autoFocus />
                    </Field>
                </>
            )}

            {!done && mode === 'manage' && (
                <>
                    {live && (
                        <Card quiet style={{ marginBottom: 'var(--s3)' }}>
                            <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 700 }}>{live.title || live.tribe_name}</div>
                                    <div className="ds-small">{tribeHost(live.tribe_name)}</div>
                                </div>
                                <div className="ds-row" style={{ '--gap': '6px' }}>
                                    <Button size="sm" onClick={() => openTab(tribeUrl(live.tribe_name))}>Open</Button>
                                    <Button size="sm" kind="ghost" disabled={busy} onClick={() => act(() => removeBuildSpace(live.id))}>Remove</Button>
                                </div>
                            </div>
                        </Card>
                    )}
                    <Button block onClick={() => { setMode('new'); setError(''); }}><Hammer size={14} /> Start a new tribe instead</Button>
                </>
            )}

            {!done && canManage && suggested.length > 0 && mode !== 'age' && (
                <div style={{ marginTop: 'var(--s4)' }}>
                    <h3 className="ds-h3" style={{ margin: '0 0 var(--s2)' }}>Suggested by members</h3>
                    <div className="ds-stack" style={{ '--gap': '8px' }}>
                        {suggested.map((s) => (
                            <div key={s.id} className="ds-row" style={{ '--gap': '8px', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 600 }}>{s.title || s.tribe_name}</div>
                                    <div className="ds-small">{tribeHost(s.tribe_name)} · {nameOf(s.adder)}</div>
                                </div>
                                <div className="ds-row" style={{ '--gap': '6px' }}>
                                    <Button size="sm" onClick={() => openTab(tribeUrl(s.tribe_name))}>Look</Button>
                                    <Button size="sm" kind="go" disabled={busy} onClick={() => act(() => chooseBuildSpace(s.id))}>Use</Button>
                                    <Button size="sm" kind="ghost" disabled={busy} onClick={() => act(() => removeBuildSpace(s.id))} aria-label="Dismiss">✕</Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {!done && (
                <p className="ds-small bw-small-print">
                    <a href={TRIBECODE_SITE} target="_blank" rel="noopener noreferrer">TribeCode</a> is World of Ideas&apos; sister project:
                    free and open source. Your tribe&apos;s chat, files and code live in TribeCode; World of Ideas only keeps the link.
                    A tribe started here shows a few counts on this page (people, tasks done, when it was last active), never names
                    or messages, and its host can turn that off in TribeCode.
                </p>
            )}
        </Sheet>
    );
};

// On an idea page, next to Join.
export const BuildButton = ({ spaceType = 'idea', spaceId, title, category, about = '', source = '' }) => {
    const on = useFeature(FEATURE);
    const { user } = useAppContext();
    const { ageBand } = usePlans();
    const state = useBuildSpaces(spaceType, spaceId);
    const [open, setOpen] = useState(false);
    const words = buildWording(category);
    const { live, suggested, canManage, loaded, reload } = state;

    if (!on || !loaded) return null;
    const teen = !!user && !!ageBand && ageBand !== '18+';
    const begin = () => { if (!user) { openShell('signup'); return; } setOpen(true); };

    return (
        <>
            {live ? (
                <span className="bw-live">
                    <a className="bw-pill is-live" href={tribeUrl(live.tribe_name)} target="_blank" rel="noopener noreferrer"
                        title={`Open ${tribeHost(live.tribe_name)} on TribeCode`}>
                        <span aria-hidden="true">🔥</span> Build space <span className="bw-pill-sub">on TribeCode</span> <ExternalLink size={13} aria-hidden="true" />
                    </a>
                    {canManage && <button type="button" className="bw-manage" onClick={() => setOpen(true)}>
                        Manage{suggested.length ? ` · ${suggested.length} suggested` : ''}
                    </button>}
                    <BuildProgress name={live.tribe_name} />
                </span>
            ) : !teen && (
                <span className="bw-live">
                    <button type="button" className="bw-pill" onClick={begin}>
                        <Hammer size={14} aria-hidden="true" /> {words.button}
                    </button>
                    {canManage && suggested.length > 0 && <button type="button" className="bw-manage" onClick={() => setOpen(true)}>{suggested.length} suggested</button>}
                </span>
            )}
            {open && (
                <BuildSheet spaceType={spaceType} spaceId={spaceId} title={title} category={category} about={about} source={source}
                    canManage={canManage} live={live} suggested={suggested} onClose={() => setOpen(false)} onChanged={reload} />
            )}
        </>
    );
};

// On a club's Home tab. Members only (the database hides a club's build space from everyone else).
export const BuildCard = ({ spaceId, title, about = '', source = '', isMember }) => {
    const on = useFeature(FEATURE);
    const { ageBand } = usePlans();
    const { live, suggested, canManage, loaded, reload } = useBuildSpaces('group', spaceId);
    const [open, setOpen] = useState(false);
    const teen = !!ageBand && ageBand !== '18+';
    const summary = useMemo(() => (live ? live.title || live.tribe_name : null), [live]);

    if (!on || !loaded || !isMember) return null;
    if (!live && teen) return null;
    return (
        <Card className="bw-card" style={{ marginTop: 'var(--s4)' }}>
            <div className="ds-section-head" style={{ marginBottom: 'var(--s2)' }}>
                <h3 className="ds-h3" style={{ margin: 0 }}><Hammer size={16} style={{ verticalAlign: '-2px' }} /> Build space</h3>
                {canManage && (live || suggested.length > 0) && <button type="button" className="ds-link" onClick={() => setOpen(true)}>
                    Manage{suggested.length ? ` · ${suggested.length}` : ''}
                </button>}
            </div>
            {live ? (
                <>
                    <p className="ds-small" style={{ marginTop: 0 }}><b>{summary}</b> on TribeCode, where the club builds with its AI helpers.</p>
                    <BuildProgress name={live.tribe_name} block />
                    <a className="ds-btn ds-btn-primary is-block" href={tribeUrl(live.tribe_name)} target="_blank" rel="noopener noreferrer">
                        <span aria-hidden="true">🔥</span> Open the build space
                    </a>
                </>
            ) : (
                <>
                    <p className="ds-small" style={{ marginTop: 0 }}>
                        Making an app, a game or the club&apos;s website? Start a TribeCode tribe: one chat, a task board and your AI helpers, free.
                    </p>
                    <Button kind="go" block onClick={() => setOpen(true)}>{canManage ? 'Start one in one tap' : 'Suggest one'}</Button>
                    {canManage && suggested.length > 0 && <div className="ds-small" style={{ marginTop: 6 }}><Chip>{suggested.length} suggested</Chip></div>}
                </>
            )}
            {open && (
                <BuildSheet spaceType="group" spaceId={spaceId} title={title} category="" about={about} source={source}
                    canManage={canManage} live={live} suggested={suggested} onClose={() => setOpen(false)} onChanged={reload} />
            )}
        </Card>
    );
};

export default BuildButton;
