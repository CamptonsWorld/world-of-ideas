// Home, the same page for everyone, in this order:
//   1. The welcome: tagline, your town, "Show me around" until they have been
//   2. Ideas: one featured, four rows, then Swipe and More ideas (Feed)
//   3. The globe of missions and ideas (HomeGlobe)
//   4. Three real things to join (JoinFirst)
//   5. Your turn: post an idea, or spot something
//   6. Groups to join and people to follow, the same rows as in the welcome
//   7. The Commons: what people are talking about, voting on and writing down
// Parts 3 to 7 load as the reader gets near them. An open idea replaces the page.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, MapPin, Sparkles, Sun } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useI18n } from '../i18n/index.jsx';
import { useFeature } from '../features';
import { useLessMotion } from '../a11y/settings';
import { go } from '../redesign/ui';
import HomeBrand from '../components/HomeBrand';
import QuickSubmit from '../components/QuickSubmit';
import Feed from '../components/Feed';
import FlagshipBanner from '../components/flagship/FlagshipBanner';
import CommonsRow from '../commons/CommonsRow';
import { GroupList, PeopleList, startGroup, useSuggestions } from '../onboarding/Suggestions';
import { useFollow } from '../onboarding/useFollow';
import { useWelcome } from '../onboarding/welcomeState';
import { pickThree } from './picks';
import { getMyTown, loadJoinables, setMyTown } from './api';
import HomeGlobe, { GLOBE_SPACE } from './HomeGlobe';
import JoinFirst, { PICKS_SPACE } from './JoinFirst';
import TownRow from './TownRow';
import WhenNear from './WhenNear';
import './join.css';

export const openWelcome = () => window.dispatchEvent(new Event('woi-open-welcome'));

function GroupsAndPeople() {
    const { setCurrentPage, setSelectedProfileUserId } = useAppContext();
    const { t } = useI18n();
    const { interests } = useWelcome();
    const follow = useFollow({ ask: true });
    const { loading, clubs, people } = useSuggestions(interests);
    return (
        <section className="hm-part" aria-labelledby="hm-people">
            <h2 id="hm-people" className="jf-title">{t('home.people')}</h2>
            {follow.error && <p className="jf-note is-error" role="alert">{follow.error}</p>}
            <div className="hm-two">
                <div className="ds-card hm-panel">
                    <div className="hm-panel-head"><h3 className="ds-h3">{t('nav.groups')}</h3><button type="button" className="ds-link" onClick={() => go(setCurrentPage, 'groups')}>{t('common.seeAll')}</button></div>
                    {!loading && <GroupList clubs={clubs} follow={follow} onStart={(kind) => startGroup(kind, setCurrentPage)} />}
                </div>
                <div className="ds-card hm-panel">
                    <div className="hm-panel-head"><h3 className="ds-h3">{t('nav.people')}</h3><button type="button" className="ds-link" onClick={() => go(setCurrentPage, 'people')}>{t('common.seeAll')}</button></div>
                    <PeopleList people={people} follow={follow} onOpen={(id) => setSelectedProfileUserId(String(id))} />
                </div>
            </div>
        </section>
    );
}

/** The globe, and under it three real things to join. Both follow the town. */
function GlobeAndPicks({ town, onTown }) {
    const { user, ideas } = useAppContext();
    const [rows, setRows] = useState(null); // { missions, events, failed }
    const [turn, setTurn] = useState(0);
    useEffect(() => {
        let live = true;
        loadJoinables().then((r) => { if (live) setRows(r); });
        return () => { live = false; };
    }, [user?.id]);
    useEffect(() => setTurn(0), [town]);
    const { picks, more } = useMemo(() => pickThree({ ...(rows || {}), ideas: ideas || [], origin: town, turn, userId: user?.id }), [rows, ideas, town, turn, user?.id]);
    return (
        <>
            <HomeGlobe town={town} onTown={onTown} picks={picks} />
            <JoinFirst rows={rows} picks={picks} onOthers={more ? () => setTurn((n) => n + 1) : null} />
        </>
    );
}

export default function HomeScreen({ onPost, newHere }) {
    const { selectedIdea, setCurrentPage } = useAppContext();
    const { t } = useI18n();
    const canSpot = useFeature('spots');
    const deeds = useFeature('good_deeds');
    const { finished } = useWelcome();
    const still = useLessMotion();
    const nearTown = useRef(null);
    const [town, setTown] = useState(getMyTown);
    const pickTown = (next) => { setMyTown(next); setTown(next); };
    // What's near a town is further down the page, so a town typed at the top takes them there:
    // after the next draw, because the list of places above it goes away and moves everything up.
    const [trips, setTrips] = useState(0);
    const goToTown = (next) => { pickTown(next); if (next) setTrips((n) => n + 1); };
    useEffect(() => {
        if (!trips) return;
        nearTown.current?.focus({ preventScroll: true });
        nearTown.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
    }, [trips]); // eslint-disable-line react-hooks/exhaustive-deps

    const home = !selectedIdea;
    return (
        <>
            {home && (
                <div className="hero-section home-hero">
                    <HomeBrand />
                    <TownRow town={town} onTown={goToTown} />
                    {!finished && (
                        <button type="button" className="hm-around" onClick={openWelcome}>
                            <Sparkles size={16} aria-hidden="true" /> <span><strong>{t('home.new')}</strong> {t('home.around')}</span>
                            <span className="hm-around-time">{t('home.minute')}</span><ArrowRight size={16} aria-hidden="true" />
                        </button>
                    )}
                </div>
            )}
            {home && !newHere && <FlagshipBanner />}
            {/* Always in the same place: Feed also draws the open idea. */}
            <Feed simple={newHere} />
            {home && <div ref={nearTown} className="hm-near" tabIndex={-1}><WhenNear height={GLOBE_SPACE + PICKS_SPACE}><GlobeAndPicks town={town} onTown={pickTown} /></WhenNear></div>}
            {home && (onPost || canSpot || deeds) && (
                <section className="hm-part home-hero" aria-labelledby="hm-turn">
                    <h2 id="hm-turn" className="jf-title">{t('join.ownIdea')}</h2>
                    {onPost && <QuickSubmit onExpand={onPost} />}
                    {deeds && (
                        <button type="button" className="ds-card jf-spot" onClick={() => go(setCurrentPage, 'deeds')}>
                            <Sun size={20} aria-hidden="true" />
                            <span><strong>{t('nav.deeds')}</strong> {t('deeds.see')}</span>
                        </button>
                    )}
                    {canSpot && (
                        <button type="button" className="ds-card jf-spot" onClick={() => go(setCurrentPage, 'spots')}>
                            <MapPin size={20} aria-hidden="true" />
                            <span><strong>{t('spot.title')}</strong> {t('spot.see')}</span>
                        </button>
                    )}
                </section>
            )}
            {home && <WhenNear height={360}><GroupsAndPeople /></WhenNear>}
            {home && <WhenNear height={220}><CommonsRow /></WhenNear>}
        </>
    );
}
