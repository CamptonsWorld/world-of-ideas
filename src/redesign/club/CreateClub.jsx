// Start a club: pick a type, a name (checked as you type, with similar clubs
// to join instead), what it's about, and who can post. The database runs the
// same checks again when the club is saved.
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { THEMES } from '../../data/categories';
import { Page, PageHeader, Card, Button } from '../ui';
import * as api from '../../team/teamApi';
import { Field, useToast, useAction } from './shared';
import './team.css';

const EMOJI = ['🏠', '🌱', '💡', '🌍', '🚀', '🧠', '⚙️', '🎨', '🏥', '📚', '🏛️', '🤝', '🎯', '📍'];
const STARTER_RULES = [
    ['Be kind and assume good faith', 'Disagree with ideas, not people.'],
    ['Stay on topic', 'Keep posts about what this club is for.'],
    ['Keep private details private', 'Everything here is public. No phone numbers, home addresses or other people\u2019s details.'],
];

const CreateClub = ({ onBack, onCreated, onOpenClub }) => {
    const { user, isAdmin } = useAppContext();
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);
    const [kind, setKind] = useState('cause');
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [place, setPlace] = useState('');
    const [ideaId, setIdeaId] = useState('');
    const [myIdeas, setMyIdeas] = useState(null);
    const [theme, setTheme] = useState(THEMES[0]?.label || 'Community');
    const [badge, setBadge] = useState('🏠');
    const [posting, setPosting] = useState('members');
    const [joinPolicy, setJoinPolicy] = useState('open');
    const [starterRules, setStarterRules] = useState(true);
    const [check, setCheck] = useState(null); // { problem, similar }

    const kinds = useMemo(() => Object.entries(api.CLUB_KINDS).filter(([id]) => id !== 'official' || isAdmin), [isAdmin]);

    useEffect(() => { setPosting(kind === 'official' ? 'leads' : 'members'); }, [kind]);
    useEffect(() => {
        if (kind !== 'idea_team' || myIdeas || !user) return;
        api.getMyIdeas(user.id).then(setMyIdeas).catch(() => setMyIdeas([]));
    }, [kind, myIdeas, user]);

    // Check the name and type a moment after typing stops.
    useEffect(() => {
        const n = name.trim();
        if (n.length < 3) { setCheck(null); return undefined; }
        let live = true;
        const t = setTimeout(() => {
            api.checkNewClub(n, kind, ideaId || null, place || null)
                .then((r) => { if (live) setCheck(r); })
                .catch(() => { if (live) setCheck(null); });
        }, 400);
        return () => { live = false; clearTimeout(t); };
    }, [name, kind, ideaId, place]);

    const ready = name.trim().length >= 3 && !check?.problem
        && (kind !== 'local' || place.trim().length >= 2) && (kind !== 'idea_team' || !!ideaId);

    const create = async () => {
        const color = THEMES.find((t) => t.label === theme)?.color || '#7d5fff';
        const club = await run(() => api.createClub(user.id, {
            name, description, kind, ideaId: ideaId || null, place, badge, color, category: theme, posting, joinPolicy,
        }));
        if (!club) return;
        if (starterRules) {
            for (let i = 0; i < STARTER_RULES.length; i += 1) {
                await api.addRule(club.id, STARTER_RULES[i][0], STARTER_RULES[i][1], i + 1).catch(() => {});
            }
        }
        onCreated?.(club);
    };

    return (
        <Page>
            <button type="button" className="ts-back" onClick={onBack}><ArrowLeft size={16} /> Clubs</button>
            <PageHeader title="Start a club" subtitle="A space with chat, a forum, files and links, rules and votes. Every club is public, so anyone can read along." />
            <div className="ts-layout">
                <div>
                    <Field label="What kind of club?">
                        <div className="ts-options ts-kinds" role="radiogroup" aria-label="Club type">
                            {kinds.map(([id, k]) => (
                                <button key={id} type="button" className="ts-option" aria-pressed={kind === id} onClick={() => setKind(id)}>
                                    {k.icon} {k.label}<small>{k.says}</small>
                                </button>
                            ))}
                        </div>
                    </Field>
                    {kind === 'idea_team' && (
                        <Field label="Which of your ideas?" hint="Each idea has one team. Only the person who posted it can start it.">
                            <select className="ts-select" value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
                                <option value="">{myIdeas === null ? 'Loading your ideas…' : myIdeas.length ? 'Pick an idea' : 'You haven\u2019t posted an idea yet'}</option>
                                {(myIdeas || []).map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
                            </select>
                        </Field>
                    )}
                    {kind === 'local' && (
                        <Field label="Where?" hint="Town, city or neighbourhood. No street addresses.">
                            <input className="ts-input" value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Tempe, Arizona" />
                        </Field>
                    )}
                    <Field label="Name" hint="3 to 60 characters. No web addresses; add links inside the club.">
                        <input className="ts-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-invalid={!!check?.problem} />
                    </Field>
                    {check?.problem && <p className="ts-field-error" role="alert">{check.problem}</p>}
                    {check?.similar?.length > 0 && (
                        <Card quiet style={{ marginBottom: 'var(--s3)' }}>
                            <div className="ds-small" style={{ marginBottom: 6 }}>Clubs with similar names. Joining one may be quicker:</div>
                            <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                                {check.similar.map((c) => (
                                    <Button key={c.id} size="sm" onClick={() => onOpenClub?.(c.id)}>{api.CLUB_KINDS[c.kind]?.icon} {c.name}</Button>
                                ))}
                            </div>
                        </Card>
                    )}
                    <Field label="What's it for?">
                        <textarea className="ts-textarea" value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)}
                            placeholder="The goal, who it's for, and how people can help" />
                    </Field>
                    <Field label="Theme">
                        <select className="ts-select" value={theme} onChange={(e) => setTheme(e.target.value)}>
                            {THEMES.map((t) => <option key={t.id} value={t.label}>{t.icon} {t.label}</option>)}
                        </select>
                    </Field>
                    <Field label="Badge">
                        <div className="ds-row ds-wrap" style={{ '--gap': '4px' }} role="radiogroup" aria-label="Badge">
                            {EMOJI.map((e) => (
                                <button key={e} type="button" className="ts-emoji" aria-pressed={badge === e} onClick={() => setBadge(e)}>{e}</button>
                            ))}
                        </div>
                    </Field>
                </div>
                <aside>
                    <Card>
                        <Field label="Who can post">
                            <select className="ts-select" value={posting} onChange={(e) => setPosting(e.target.value)}>
                                {Object.entries(api.POSTING).filter(([id]) => id !== 'closed').map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
                            </select>
                            <em className="ts-hint" style={{ fontStyle: 'normal' }}>{api.POSTING[posting]?.says}</em>
                        </Field>
                        <Field label="Joining">
                            <select className="ts-select" value={joinPolicy} onChange={(e) => setJoinPolicy(e.target.value)}>
                                {Object.entries(api.JOIN_POLICY).map(([id, j]) => <option key={id} value={id}>{j.label}</option>)}
                            </select>
                            <em className="ts-hint" style={{ fontStyle: 'normal' }}>{api.JOIN_POLICY[joinPolicy]?.says} Anyone can still read.</em>
                        </Field>
                        <label className="ds-row" style={{ '--gap': '8px', marginBottom: 'var(--s3)', alignItems: 'flex-start' }}>
                            <input type="checkbox" checked={starterRules} onChange={(e) => setStarterRules(e.target.checked)} style={{ marginTop: 3 }} />
                            <span className="ds-small">Start with three simple rules (be kind, stay on topic, keep private details private). You can change them later.</span>
                        </label>
                        <p className="ds-small">You&apos;ll be the leader. You can add co-leads and moderators, write a charter, and later hand decisions to members by vote.</p>
                        <Button kind="primary" block disabled={!user || busy || !ready} onClick={create}>{busy ? 'Starting…' : 'Start the club'}</Button>
                    </Card>
                </aside>
            </div>
            {toastNode}
        </Page>
    );
};

export default CreateClub;
