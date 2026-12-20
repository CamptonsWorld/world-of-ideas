// The profile showcase sections: head badges, links card, profile strength,
// teammate asks, and the Overview, Work and Badges tabs.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Link2, Flag, CheckCircle2, Circle, Gift } from 'lucide-react';
import { Card, Button, Empty, Avatar } from '../redesign/ui';
import * as api from './api';
import { BADGES, BADGE_FAMILIES, describeBadge } from './badges';
import { Medal, LinkRow, LinkIcon, WorkCard, BadgeTile } from './parts';
import { kindInfo } from './linkKinds';

// Loads the showcase. `undefined` while loading, `null` when the server
// doesn't have it yet (the page then looks like it did before).
export const useShowcase = (userId, isSelf) => {
    const [data, setData] = useState(undefined);
    const load = useCallback(async ({ refresh = false } = {}) => {
        if (!userId) return null;
        try {
            if (refresh && isSelf) await api.refreshMyBadges();
            const next = await api.getShowcase(userId);
            setData(next || null);
            return next;
        } catch {
            setData(null);
            return null;
        }
    }, [userId, isSelf]);
    useEffect(() => { setData(undefined); void load({ refresh: true }); }, [load]);
    return [data, load];
};

// Pinned badges, or the best three when none are pinned.
export const topBadges = (showcase, n = 3) => {
    const all = (showcase?.badges || []).map(describeBadge);
    const pinned = all.filter((b) => b.pinned);
    return (pinned.length ? pinned : all).slice(0, n);
};

export const HeadBadges = ({ showcase, onOpen }) => {
    const top = topBadges(showcase);
    // The Founding member badge already says it; then show the join date instead.
    const n = top.some((b) => b.key === 'founding_member') ? 0 : Number(showcase?.member_number) || 0;
    const joined = showcase?.joined_at ? new Date(showcase.joined_at) : null;
    if (!showcase) return null;
    return (
        <div className="pf-head-badges">
            {n > 0 && n <= 1000
                ? <span className="pf-member"><Flag size={13} />Founding member #{n}</span>
                : joined && !Number.isNaN(joined.getTime()) && <span className="pf-member">Joined {joined.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>}
            {top.map((b) => (
                <button key={b.key} type="button" className="pf-head-badge" onClick={() => onOpen(b)} title={b.description}>
                    <Medal badge={b} size={22} />{b.name}{b.tier_label && <small>{b.tier_label}</small>}
                </button>
            ))}
        </div>
    );
};

// Phones see the sidebar last, so their links also sit under the name as icons.
export const HeadLinks = ({ links }) => {
    if (!links?.length) return null;
    return (
        <div className="pf-head-links ds-only-mobile">
            {links.slice(0, 8).map((l) => (
                <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc"
                    aria-label={`${l.label || kindInfo(l.kind).label}${l.proof_status === 'proven' ? ' (proven)' : ''}`}>
                    <LinkIcon kind={l.kind} size={30} />
                    {l.proof_status === 'proven' && <CheckCircle2 size={13} className="pf-head-link-ok" aria-hidden="true" />}
                </a>
            ))}
        </div>
    );
};

export const LinksCard = ({ links, isSelf, onManage }) => {
    if (!isSelf && !links.length) return null;
    const proven = links.filter((l) => l.proof_status === 'proven').length;
    return (
        <Card>
            <div className="pf-section-head" style={{ marginBottom: 6 }}>
                <h3 className="ds-h3">Links</h3>
                {isSelf && links.length > 0 && <button type="button" className="pf-mini" onClick={onManage} aria-label="Edit links">Edit</button>}
            </div>
            {links.length ? (
                <>
                    <div className="pf-links">{links.map((l) => <LinkRow key={l.id} link={l} />)}</div>
                    {proven > 0 && <div className="ds-small" style={{ marginTop: 8 }}><CheckCircle2 size={12} color="var(--go)" style={{ verticalAlign: '-2px' }} /> {proven === links.length ? 'All' : proven} proven to be theirs</div>}
                </>
            ) : (
                <>
                    <p className="ds-small" style={{ margin: '0 0 10px' }}>Add your GitHub, LinkedIn, website or portfolio. We check the ones we can.</p>
                    <Button size="sm" onClick={onManage}><Link2 size={14} />Add links</Button>
                </>
            )}
        </Card>
    );
};

// Steps to a profile people can work with. Finishing the first five earns "Ready to build".
const strengthSteps = (profile, showcase) => {
    const skills = Math.max((profile.skills || []).length, (profile.expertise || []).length);
    const links = showcase?.links || [];
    const work = showcase?.work || [];
    return [
        { id: 'photo', label: 'Add a photo', done: !!profile.avatar_url, act: 'edit' },
        { id: 'job', label: 'Add a headline', done: !!String(profile.job || '').trim(), act: 'edit' },
        { id: 'bio', label: 'Write a short bio', done: String(profile.bio || '').trim().length >= 20, act: 'edit' },
        { id: 'skills', label: 'List two skills', done: skills >= 2, act: 'edit' },
        { id: 'link', label: 'Add a link', done: links.length > 0, act: 'links' },
        { id: 'proven', label: 'Prove a link', done: links.some((l) => l.proof_status === 'proven'), act: 'links' },
        { id: 'work', label: 'Show a piece of work', done: work.length > 0, act: 'work' },
    ];
};

export const ProfileStrength = ({ profile, showcase, onAct }) => {
    const steps = strengthSteps(profile, showcase);
    const done = steps.filter((s) => s.done).length;
    if (done === steps.length) return null;
    const pct = Math.round((done / steps.length) * 100);
    return (
        <Card tone="you">
            <div className="pf-strength">
                <div className="pf-section-head" style={{ marginBottom: 0 }}>
                    <h3 className="ds-h3">Finish your profile</h3>
                    <span className="ds-small">{done} of {steps.length}</span>
                </div>
                <div className="pf-bar" aria-hidden="true"><span style={{ width: `${Math.max(4, pct)}%` }} /></div>
                <ul className="pf-steps">
                    {steps.map((s) => (
                        <li key={s.id} className={s.done ? 'is-done' : ''}>
                            {s.done ? <CheckCircle2 size={15} color="var(--go)" /> : <Circle size={15} />}
                            {s.done ? s.label : <button type="button" onClick={() => onAct(s.act)}>{s.label}</button>}
                        </li>
                    ))}
                </ul>
                <div className="ds-small">The first five earn the <strong>Ready to build</strong> badge.</div>
            </div>
        </Card>
    );
};

export const AnswerAsks = ({ asks, onAnswer, onOpenPerson, busy }) => {
    if (!asks?.length) return null;
    return (
        <Card tone="people">
            <h3 className="ds-h3" style={{ marginBottom: 10 }}>Teammates asked you to confirm their work</h3>
            <div className="ds-stack" style={{ '--gap': '10px' }}>
                {asks.map((a) => (
                    <div key={a.item_id} className="pf-answer">
                        <button type="button" onClick={() => onOpenPerson(a.owner_id)} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
                            <Avatar src={a.owner_avatar} name={a.owner_name} size={28} />
                        </button>
                        <span style={{ flex: 1, minWidth: 160 }}><strong>{a.owner_name}</strong> says you worked together on <strong>{a.title}</strong>.</span>
                        <button type="button" className="ds-btn ds-btn-go is-sm" disabled={busy} onClick={() => onAnswer(a.item_id, true)}>Yes, confirm</button>
                        <button type="button" className="ds-btn ds-btn-ghost is-sm" disabled={busy} onClick={() => onAnswer(a.item_id, false)}>Not me</button>
                    </div>
                ))}
            </div>
            <p className="ds-small" style={{ margin: '10px 0 0' }}>Only say yes if you saw their work yourself. Two yeses make it proven.</p>
        </Card>
    );
};

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
export const OverviewTab = ({ profile, showcase, isSelf, work, onTab, onAct, onAnswerAsk, cardProps, ideasNode, busy }) => {
    const featured = work.filter((w) => w.featured);
    const shown = (featured.length ? featured : work).slice(0, 3);
    const top = topBadges(showcase, 3);
    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s5)' }}>
            {isSelf && <ProfileStrength profile={profile} showcase={showcase} onAct={onAct} />}
            {isSelf && <AnswerAsks asks={showcase?.to_answer} onAnswer={onAnswerAsk} onOpenPerson={cardProps.onOpenPerson} busy={busy} />}

            {(shown.length > 0 || isSelf) && (
                <section>
                    <div className="pf-section-head">
                        <h3 className="ds-h3">{featured.length ? 'Featured work' : 'Work'}</h3>
                        {work.length > shown.length
                            ? <button type="button" className="pf-mini" onClick={() => onTab('work')}>See all {work.length}</button>
                            : isSelf && shown.length > 0 && <button type="button" className="pf-mini" onClick={() => onAct('work')}><Plus size={12} />Add work</button>}
                    </div>
                    {shown.length
                        ? <div className="pf-work-grid">{shown.map((w) => <WorkCard key={w.id} item={w} isSelf={isSelf} layout="grid" {...cardProps} />)}</div>
                        : <Card quiet><Empty icon="🧰" title="Show what you've built" action={<Button kind="primary" onClick={() => onAct('work')}><Plus size={14} />Add work</Button>}>
                            Projects, code, designs, writing, research, volunteering. Link an idea or ask two teammates and it shows as proven.
                        </Empty></Card>}
                </section>
            )}

            {(top.length > 0 || isSelf) && (
                <section>
                    <div className="pf-section-head">
                        <h3 className="ds-h3">Badges</h3>
                        <button type="button" className="pf-mini" onClick={() => onTab('badges')}>{top.length ? `See all ${(showcase?.badges || []).length}` : 'How to earn them'}</button>
                    </div>
                    {top.length
                        ? <div className="pf-badges">{top.map((b) => <BadgeTile key={b.key} badge={b} isSelf={false} />)}</div>
                        : <Card quiet><Empty icon="🏅" title="No badges yet">Badges come from real work: finishing tasks, proving your work, helping others. See the Badges tab for how.</Empty></Card>}
                </section>
            )}

            {ideasNode && (
                <section>
                    <div className="pf-section-head">
                        <h3 className="ds-h3">Latest ideas</h3>
                        <button type="button" className="pf-mini" onClick={() => onTab('ideas')}>See all</button>
                    </div>
                    {ideasNode}
                </section>
            )}
        </div>
    );
};

export const WorkTab = ({ work, isSelf, onAdd, cardProps }) => (
    <div className="ds-stack">
        {isSelf && (
            <div className="ds-row" style={{ justifyContent: 'space-between' }}>
                <span className="ds-small">{work.length ? `${work.filter((w) => w.proof_status === 'proven').length} of ${work.length} proven` : 'Nothing here yet'}</span>
                <Button kind="primary" size="sm" disabled={work.length >= 30} onClick={onAdd}><Plus size={14} />Add work</Button>
            </div>
        )}
        {work.length
            ? <div className="pf-work-list">{work.map((w) => <WorkCard key={w.id} item={w} isSelf={isSelf} layout="list" {...cardProps} />)}</div>
            : <Card quiet><Empty icon="🧰" title={isSelf ? 'Show what you\u2019ve built' : 'No work listed yet'}>
                {isSelf ? 'Add projects, code, designs, writing or volunteering. Proven work earns the Show your work badge.' : 'When they add projects, you\u2019ll see them here.'}
            </Empty></Card>}
    </div>
);

export const BadgesTab = ({ showcase, isSelf, isAdmin, busy, onPin, onShare, onGive, onRemove }) => {
    const earned = useMemo(() => (showcase?.badges || []).map(describeBadge), [showcase]);
    const pinnedCount = earned.filter((b) => b.pinned).length;
    const have = new Set(earned.map((b) => b.key));
    const values = new Map((showcase?.progress || []).map((p) => [p.key, p.value]));
    const toEarn = Object.entries(BADGES).filter(([k, b]) => !b.staff && !have.has(k));
    return (
        <div className="ds-stack" style={{ '--gap': 'var(--s5)' }}>
            {isAdmin && !isSelf && (
                <div className="ds-row" style={{ justifyContent: 'flex-end' }}>
                    <Button size="sm" onClick={onGive}><Gift size={14} />Give a team badge</Button>
                </div>
            )}
            {earned.length ? (
                <section>
                    {isSelf && <p className="ds-small" style={{ marginTop: 0 }}>Pin up to 3. Pinned badges show at the top of your profile and on your share card.</p>}
                    <div className="pf-badges">
                        {earned.map((b) => (
                            <BadgeTile key={b.key} badge={b} isSelf={isSelf} pinnedCount={pinnedCount} busy={busy}
                                onPin={onPin} onShare={onShare} onRemove={isAdmin && !isSelf ? onRemove : undefined} />
                        ))}
                    </div>
                </section>
            ) : (
                <Card quiet><Empty icon="🏅" title="No badges yet">
                    {isSelf ? 'Badges come from real work that other people confirmed. Here\u2019s how to earn each one.' : 'Badges come from real work that other people confirmed.'}
                </Empty></Card>
            )}
            {isSelf && toEarn.length > 0 && BADGE_FAMILIES.filter((f) => toEarn.some(([, b]) => b.family === f.id)).map((f) => (
                <section key={f.id}>
                    <h3 className="ds-h3" style={{ marginBottom: 10 }}>To earn: {f.label.toLowerCase()}</h3>
                    <div className="pf-badges">
                        {toEarn.filter(([, b]) => b.family === f.id).map(([k, b]) => (
                            <BadgeTile key={k} badge={{ key: k, ...b }} value={values.get(k) || 0} locked />
                        ))}
                    </div>
                </section>
            ))}
            {!isSelf && (
                <p className="ds-small" style={{ margin: 0 }}>Badges can&apos;t be bought or traded. Most come from work a teammate or organizer confirmed, and they go away if that work is reversed.</p>
            )}
        </div>
    );
};
