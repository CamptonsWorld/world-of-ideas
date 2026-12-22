// The cards in the swipe feed. Each fills the screen; actions sit in a rail on
// the right (thumb reach on phones), the words sit low on the card.
import React, { useRef, useState } from 'react';
import { ideaCoverSrc } from '../data/ideaCovers';
import {
    ArrowBigUp, MessageCircle, Bookmark, BookmarkCheck, Share2, MoreHorizontal, UserPlus, UserCheck,
    Users, HeartHandshake, Coffee, Moon, Sparkles, Lightbulb, MapPin, Clock, Wifi, ChevronRight, Vote, CheckCircle2,
} from 'lucide-react';
import { getCategory, getTheme } from '../data/categories';
import { Avatar, compact, timeAgo } from '../redesign/ui';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import VoteCount from '../components/VoteCount';

const SIZE_WORDS = { hour: 'About an hour', day: 'About a day', week: 'About a week', month: 'A month or more' };
const themeColor = (theme) => getTheme(theme)?.color || null;
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const plain = (s) => String(s || '').replace(/[#*_`>[\]()!]/g, ' ');

const RailButton = ({ icon: Icon, label, count, pressed, onClick, tone }) => (
    <button type="button" className={`sw-rail-btn${pressed ? ' is-on' : ''}`} data-tone={tone} aria-label={label} aria-pressed={pressed === undefined ? undefined : !!pressed} onClick={onClick}>
        <span className="sw-rail-ico" aria-hidden="true"><Icon size={24} /></span>
        {count !== undefined && <span className="sw-rail-count" aria-hidden="true">{count}</span>}
    </button>
);

const Reason = ({ item }) => (
    <div className="sw-chips">
        {item.reason && <span className="sw-chip is-reason"><Sparkles size={12} aria-hidden="true" /> {item.reason}</span>}
        {SHOW_EXAMPLE_LABELS && item.data?.is_seed && <span className="sw-chip" title="Demo content that shows how the site works">Example</span>}
    </div>
);

// Double tap on the picture votes (like a heart on other apps). Never takes a vote back.
const useDoubleTap = (onDouble) => {
    const last = useRef({ t: 0, x: 0, y: 0 });
    return {
        onPointerUp: (e) => {
            if (e.pointerType === 'mouse') return;
            const now = Date.now();
            const near = Math.abs(e.clientX - last.current.x) < 30 && Math.abs(e.clientY - last.current.y) < 30;
            if (now - last.current.t < 320 && near) { last.current.t = 0; onDouble(e); }
            else last.current = { t: now, x: e.clientX, y: e.clientY };
        },
        onDoubleClick: (e) => onDouble(e),
    };
};

export const IdeaCard = ({ item, a, posinset }) => {
    const idea = item.data;
    const cat = getCategory(idea.type || idea.category);
    const cover = idea.titleImage || idea.title_image || idea.thumbnail || idea.thumbnail_url || ideaCoverSrc(idea);
    const voted = a.isVoted(idea.id);
    const saved = a.isSaved(idea.id);
    const [burst, setBurst] = useState(0);
    const tap = useDoubleTap(() => { if (!voted) a.vote(item); setBurst((n) => n + 1); });
    const blurb = clip(plain(idea.description || idea.subtitle || idea.problem || idea.body), 220);
    const titleId = `sw-t-${item.key}`;
    return (
        <article className="sw-card is-idea" aria-labelledby={titleId} aria-posinset={posinset} aria-setsize={-1}
            style={{ '--th': cat.color }} data-has-cover={cover ? 'true' : undefined}>
            {cover ? <img className="sw-cover" src={cover} alt="" loading="lazy" decoding="async" /> : <div className="sw-glyph" aria-hidden="true">{cat.icon}</div>}
            <div className="sw-shade" aria-hidden="true" />
            <div className="sw-tapzone" {...tap} aria-hidden="true" />
            {burst > 0 && <span key={burst} className="sw-burst" aria-hidden="true"><ArrowBigUp size={96} /></span>}
            <div className="sw-body">
                <Reason item={item} />
                <div className="sw-eyebrow"><span className="sw-cat">{cat.icon} {cat.label}</span>{idea.stage && idea.stage !== 'idea' ? <span className="sw-cat">{idea.stage === 'active' ? 'In progress' : idea.stage === 'planned' ? 'Has a plan' : idea.stage}</span> : null}</div>
                <button type="button" className="sw-open" onClick={() => a.openIdea(item)}>
                    <h2 className="sw-title" id={titleId} dir="auto">{idea.title}</h2>
                    {blurb && <p className="sw-text" dir="auto">{blurb}</p>}
                </button>
                <div className="sw-byline">
                    <button type="button" className="sw-author" onClick={() => idea.author_id && a.viewProfile(idea.author_id)} disabled={!idea.author_id}>
                        <Avatar src={idea.authorAvatar} name={idea.author} size={28} />
                        <span>{idea.author || 'Member'}</span>
                    </button>
                    <span className="sw-dim">{timeAgo(idea.created_at || idea.timestamp)}</span>
                </div>
                <div className="sw-cta">
                    <button type="button" className="sw-btn is-solid" onClick={() => a.openIdea(item)}>Open idea <ChevronRight size={16} aria-hidden="true" /></button>
                    {['planned', 'active'].includes(idea.stage) && <button type="button" className="sw-btn" onClick={() => a.openIdea(item, 'plan')}>See the plan</button>}
                </div>
            </div>
            <div className="sw-rail">
                <RailButton icon={ArrowBigUp} label={voted ? `Remove your vote, ${idea.votes} votes` : `Vote for this idea, ${idea.votes || 'no'} votes`} count={idea.votes ? compact(idea.votes) : <VoteCount />} pressed={voted} onClick={() => a.vote(item)} />
                <RailButton icon={MessageCircle} label={`Comments, ${idea.commentCount || 0}`} count={compact(idea.commentCount || 0)} onClick={() => a.openIdea(item, 'discussion')} />
                <RailButton icon={saved ? BookmarkCheck : Bookmark} label={saved ? 'Saved. Tap to unsave' : 'Save for later'} count={saved ? 'Saved' : 'Save'} pressed={saved} onClick={() => a.save(item)} />
                <RailButton icon={Share2} label="Share this idea" count="Share" onClick={() => a.share(item)} />
                <RailButton icon={MoreHorizontal} label="More options" onClick={() => a.menu(item)} />
            </div>
        </article>
    );
};

export const TaskCard = ({ item, a, posinset }) => {
    const t = item.data;
    const cat = getCategory(t.idea_category);
    const titleId = `sw-t-${item.key}`;
    return (
        <article className="sw-card is-plain" data-tone="needs" aria-labelledby={titleId} aria-posinset={posinset} aria-setsize={-1}>
            <div className="sw-glyph is-soft" aria-hidden="true"><HeartHandshake size={160} /></div>
            <div className="sw-shade" aria-hidden="true" />
            <div className="sw-body">
                <Reason item={item} />
                <div className="sw-eyebrow"><span className="sw-cat"><HeartHandshake size={14} aria-hidden="true" /> Needs you</span><span className="sw-cat">{cat.icon} {cat.label}</span></div>
                <h2 className="sw-title" id={titleId} dir="auto">{t.title}</h2>
                {t.details && <p className="sw-text" dir="auto">{clip(plain(t.details), 200)}</p>}
                <p className="sw-text sw-small">For the idea <strong>{t.idea_title}</strong>{t.milestone_title ? `, step "${t.milestone_title}"` : ''}</p>
                <div className="sw-chips is-facts">
                    {t.size && <span className="sw-chip"><Clock size={12} aria-hidden="true" /> {SIZE_WORDS[t.size] || t.size}</span>}
                    {t.is_remote ? <span className="sw-chip"><Wifi size={12} aria-hidden="true" /> From anywhere</span> : t.city ? <span className="sw-chip"><MapPin size={12} aria-hidden="true" /> {t.city}</span> : null}
                    {(t.skills || []).slice(0, 3).map((s) => <span key={s} className="sw-chip">{s}</span>)}
                </div>
                <div className="sw-cta">
                    <button type="button" className="sw-btn is-solid" onClick={() => a.helpTask(item)}>I can help</button>
                    <button type="button" className="sw-btn" onClick={() => a.less(item)}>Not for me</button>
                </div>
            </div>
            <div className="sw-rail">
                <RailButton icon={Lightbulb} label="Open the idea" count="Idea" onClick={() => a.helpTask(item, 'details')} />
                <RailButton icon={MoreHorizontal} label="More options" onClick={() => a.menu(item)} />
            </div>
        </article>
    );
};

export const PersonCard = ({ item, a, posinset }) => {
    const p = item.data;
    const following = a.isFollowing(p.id);
    const skills = ((p.expertise && p.expertise.length ? p.expertise : p.skills) || []).slice(0, 4);
    const titleId = `sw-t-${item.key}`;
    return (
        <article className="sw-card is-plain is-center" data-tone="people" aria-labelledby={titleId} aria-posinset={posinset} aria-setsize={-1}>
            <div className="sw-shade" aria-hidden="true" />
            <div className="sw-body">
                <Reason item={item} />
                <button type="button" className="sw-face" onClick={() => a.viewProfile(p.id)} aria-label={`Open ${p.username}'s profile`}>
                    <Avatar src={p.avatar} name={p.username} size={112} />
                </button>
                <h2 className="sw-title" id={titleId} dir="auto">{p.username}{p.isVerified ? <span className="sw-verified" title="Verified" aria-label="Verified"> ✓</span> : null}</h2>
                <p className="sw-dim">{[p.handle ? `@${p.handle}` : null, p.jobTitle, p.location].filter(Boolean).join(' · ') || 'Member'}</p>
                {p.bio && <p className="sw-text" dir="auto">{clip(plain(p.bio), 180)}</p>}
                {skills.length > 0 && <div className="sw-chips is-facts is-center">{skills.map((s) => <span key={s} className="sw-chip">{s}</span>)}</div>}
                <p className="sw-dim sw-small">{[`${compact(p.influence)} influence`, p.followersCount ? `${compact(p.followersCount)} followers` : null].filter(Boolean).join(' · ')}</p>
                <div className="sw-cta is-center">
                    <button type="button" className={`sw-btn${following ? '' : ' is-solid'}`} aria-pressed={following} onClick={() => a.follow(item)}>
                        {following ? <><UserCheck size={16} aria-hidden="true" /> Following</> : <><UserPlus size={16} aria-hidden="true" /> Follow</>}
                    </button>
                    <button type="button" className="sw-btn" onClick={() => a.message(item)}><MessageCircle size={16} aria-hidden="true" /> Message</button>
                    <button type="button" className="sw-btn" onClick={() => a.viewProfile(p.id)}>Profile</button>
                </div>
            </div>
            <div className="sw-rail">
                <RailButton icon={MoreHorizontal} label="More options" onClick={() => a.menu(item)} />
            </div>
        </article>
    );
};

export const ClubCard = ({ item, a, posinset }) => {
    const c = item.data;
    const count = Number(c.memberCount ?? c.member_count ?? (c.members || []).length) || 0;
    const joined = a.isMember(c);
    const titleId = `sw-t-${item.key}`;
    return (
        <article className="sw-card is-plain is-center" data-tone="clubs" aria-labelledby={titleId} aria-posinset={posinset} aria-setsize={-1}>
            <div className="sw-shade" aria-hidden="true" />
            <div className="sw-body">
                <Reason item={item} />
                <div className="sw-badge" aria-hidden="true">{c.badge || '🏠'}</div>
                <div className="sw-eyebrow is-center"><span className="sw-cat"><Users size={14} aria-hidden="true" /> Club</span>{themeColor(item.theme) && <span className="sw-cat">{getTheme(item.theme).label}</span>}</div>
                <h2 className="sw-title" id={titleId} dir="auto">{c.name}</h2>
                {c.description && <p className="sw-text" dir="auto">{clip(plain(c.description), 220)}</p>}
                <p className="sw-dim sw-small">{compact(count)} {count === 1 ? 'member' : 'members'}{c.join_policy === 'request' ? ' · Ask to join' : ''}</p>
                <div className="sw-cta is-center">
                    {joined
                        ? <button type="button" className="sw-btn is-solid" onClick={() => a.openClub(item)}>Open club</button>
                        : <button type="button" className="sw-btn is-solid" onClick={() => a.joinClub(item)}>{c.join_policy === 'request' ? 'Ask to join' : 'Join club'}</button>}
                    {!joined && <button type="button" className="sw-btn" onClick={() => a.openClub(item)}>Look inside</button>}
                </div>
            </div>
            <div className="sw-rail">
                <RailButton icon={MoreHorizontal} label="More options" onClick={() => a.menu(item)} />
            </div>
        </article>
    );
};

export const PollCard = ({ item, a, posinset }) => {
    const p = item.data;
    const titleId = `sw-t-${item.key}`;
    const showCounts = p.canSee && p.options.some((o) => o.votes !== null && o.votes !== undefined);
    const total = Math.max(1, p.options.reduce((s, o) => s + (Number(o.votes) || 0), 0));
    return (
        <article className="sw-card is-plain" data-tone="votes" aria-labelledby={titleId} aria-posinset={posinset} aria-setsize={-1}>
            <div className="sw-glyph is-soft" aria-hidden="true"><Vote size={160} /></div>
            <div className="sw-shade" aria-hidden="true" />
            <div className="sw-body">
                <Reason item={item} />
                <div className="sw-eyebrow"><span className="sw-cat"><Vote size={14} aria-hidden="true" /> Poll</span>{p.closesAt && <span className="sw-cat">Closes {new Date(p.closesAt).toLocaleDateString()}</span>}</div>
                <h2 className="sw-title" id={titleId} dir="auto">{p.question}</h2>
                {p.details && <p className="sw-text" dir="auto">{clip(plain(p.details), 160)}</p>}
                <div className="sw-poll" role="group" aria-label="Choices">
                    {p.options.map((o) => {
                        const mine = p.myChoice === o.id;
                        const pct = showCounts ? Math.round(((Number(o.votes) || 0) / total) * 100) : null;
                        return (
                            <button key={o.id} type="button" className={`sw-poll-opt${mine ? ' is-mine' : ''}`} aria-pressed={mine}
                                disabled={!p.canVote && !mine} onClick={() => a.pollVote(item, mine ? null : o.id)}>
                                {pct !== null && <span className="sw-poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />}
                                <span className="sw-poll-label">{mine && <CheckCircle2 size={16} aria-hidden="true" />} {o.label}</span>
                                {pct !== null && <span className="sw-poll-pct">{pct}%</span>}
                            </button>
                        );
                    })}
                </div>
                <p className="sw-dim sw-small">{compact(p.total)} {p.total === 1 ? 'person has' : 'people have'} voted{!showCounts ? ' · Results show after you vote' : ''}{p.whyNot ? ` · ${p.whyNot}` : ''}</p>
                {p.ideaId && <div className="sw-cta"><button type="button" className="sw-btn" onClick={() => a.openIdeaById(p.ideaId)}>See the idea</button></div>}
            </div>
            <div className="sw-rail">
                <RailButton icon={MoreHorizontal} label="More options" onClick={() => a.menu(item)} />
            </div>
        </article>
    );
};

export const BreakCard = ({ item, a, posinset }) => {
    const late = item.data?.why === 'late';
    const minutes = Math.max(1, Math.round((item.data?.minutes || 0)));
    return (
        <article className="sw-card is-plain is-center" data-tone="night" aria-labelledby={`sw-t-${item.key}`} aria-posinset={posinset} aria-setsize={-1}>
            <div className="sw-body">
                <div className="sw-badge" aria-hidden="true">{late ? <Moon size={56} /> : <Coffee size={56} />}</div>
                <h2 className="sw-title" id={`sw-t-${item.key}`}>{late ? "It's getting late" : 'Time for a breather?'}</h2>
                <p className="sw-text">
                    {late
                        ? `You've been swiping for ${minutes} minutes. The ideas will still be here tomorrow.`
                        : `You've been swiping for ${minutes} minutes. Stretch, drink some water, or turn one of these ideas into something real.`}
                </p>
                <div className="sw-cta is-center is-stack">
                    <button type="button" className="sw-btn is-solid" onClick={a.postIdea}><Lightbulb size={16} aria-hidden="true" /> Post an idea</button>
                    <button type="button" className="sw-btn" onClick={a.done}>Done for now</button>
                    <button type="button" className="sw-btn is-ghost" onClick={() => a.next(posinset)}>Keep going</button>
                </div>
                <p className="sw-dim sw-small">Change or turn off this reminder in Tune.</p>
            </div>
        </article>
    );
};

export const CaughtUpCard = ({ item, a, posinset }) => {
    const end = item.data?.end;
    return (
        <article className="sw-card is-plain is-center" data-tone="ideas" aria-labelledby={`sw-t-${item.key}`} aria-posinset={posinset} aria-setsize={-1}>
            <div className="sw-body">
                <div className="sw-badge" aria-hidden="true">{end ? '🌙' : '✨'}</div>
                <h2 className="sw-title" id={`sw-t-${item.key}`}>{end ? "That's everything for now" : "You're all caught up"}</h2>
                <p className="sw-text">
                    {end
                        ? 'You have seen every card we have. Come back later, or add something of your own.'
                        : "You've seen everything new since your last visit. Want to see earlier posts, or start something of your own?"}
                </p>
                <div className="sw-cta is-center is-stack">
                    {!end && <button type="button" className="sw-btn is-solid" onClick={a.earlier}>See earlier posts</button>}
                    <button type="button" className={`sw-btn${end ? ' is-solid' : ''}`} onClick={a.postIdea}><Lightbulb size={16} aria-hidden="true" /> Post an idea</button>
                    <button type="button" className="sw-btn is-ghost" onClick={a.findClubs}><Users size={16} aria-hidden="true" /> Find a club</button>
                </div>
            </div>
        </article>
    );
};

export const CARD_BY_KIND = {
    idea: IdeaCard, task: TaskCard, person: PersonCard, club: ClubCard, poll: PollCard,
    break: BreakCard, caughtup: CaughtUpCard,
};
