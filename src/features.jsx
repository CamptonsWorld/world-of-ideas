// Feature switches. 2026-12-21 Campton dropped the member-milestone waves: every
// ready feature is on, and only money features, Earth Corps (name check) and
// features waiting on a key stay off (docs/LAUNCH_SWITCHES.md). Each feature below is hidden
// until its switch is on (or "staff", which shows it to moderators and admins
// only). The switches live in the feature_flags table and change from
// Admin > Founder home > Launch, by hand or when a member milestone unlocks them
// (supabase/migrations/20261228000000_founder_home.sql).
//
// Until the switches load, and if they cannot be read at all (for example
// before the database upgrade runs), every feature here stays at its wave plan
// default, which is off. Anything not listed is part of the core site and is
// always on.
import React, { useEffect, useSyncExternalStore } from 'react';
import { useAppContext } from './context/AppContext';
import { supabase } from './supabaseClient';
import { mergeFlags } from './previewFlags.js';

export const FEATURES = {
    tribecode_builds: { label: 'Build with TribeCode', wave: 'Founding builders' },
    volunteer_days: { label: 'Volunteer days', wave: 'Founding members' },
    spread_score: { label: 'Spread score', wave: 'Founding members' },
    missions_globe: { label: 'The missions map', wave: 'Launch ready' },
    // "Spot something" (supabase/migrations/20270107000000_spots.sql, src/spots)
    spots: { label: 'Spot something', wave: 'Launch ready', preview: true },
    // supabase/migrations/20270108000000_good_deeds.sql, src/deeds
    good_deeds: { label: 'Good deeds map', wave: 'Launch ready', preview: true },
    // supabase/migrations/20270107100000_ready_made_clubs.sql, src/redesign/club/ReadyMade.jsx
    ready_made_clubs: { label: 'Ready-made club pages', wave: 'Launch ready', preview: true },
    open_work: { label: 'Open Work and the Work Record', wave: 'Launch ready' },
    flagship_missions: { label: 'Flagship missions', wave: 'Founding builders' },
    open_work_outside: { label: 'Open Work: work from other sites', wave: 'Launch ready' },
    volunteer_program: { label: 'Earth Corps (volunteer program)', wave: 'Launch ready' },
    // supabase/migrations/20270106000000_hours_that_count.sql
    hours_that_count: { label: 'Hours That Count', wave: 'Launch ready' },
    // Launch season (supabase/migrations/20270105300000_launch_season.sql)
    daily_question: { label: 'Daily question', wave: 'Founding builders' },
    challenges: { label: 'Starter challenges', wave: 'Founding builders' },
    get_going: { label: 'Start here page', wave: 'Founding builders' },
    impact_dashboard: { label: 'Impact dashboard', wave: 'Founding members' },
    cause_campaigns: { label: 'Cause campaigns and category leads', wave: 'Launch ready' },
    // End hunger and houselessness: goal page, project guides, builder, club projects (supabase/migrations/20270107200000_campaign_builder.sql, src/causes)
    campaign_builder: { label: 'End hunger and houselessness campaigns', wave: 'Launch ready', preview: true },
    events_calendar: { label: 'Events calendar', wave: 'Founding members' },
    club_spaces: { label: 'Club chat, forum, files and votes', wave: 'Launch ready' },
    roles_marketplace: { label: 'Opportunities', wave: 'Launch ready' },
    roles_paid: { label: 'Paid roles', wave: 'Growing' },
    sponsors_grants: { label: 'Sponsors and grants', wave: 'Growing' },
    coin_store: { label: 'Coins and plans', wave: 'Growing' },
    idea_fund: { label: 'The Idea Fund', wave: 'Viral moment' },
    // The Commons (supabase/migrations/20261231500000_commons.sql)
    forum: { label: 'Forum', wave: 'Founding builders' },
    wiki: { label: 'Wiki and docs', wave: 'Founding builders' },
    top_ideas: { label: 'Top ideas and policy desk', wave: 'Founding members' },
    idea_helpers: { label: 'AI idea helpers', wave: 'Launch ready' },
    vote_board: { label: 'Vote board', wave: 'Launch ready' },
    // Money model (supabase/migrations/20270101100000_money_model.sql)
    money_page: { label: 'Where the money goes', wave: 'Growing' },
    // The agent network (supabase/migrations/20261231950000_agent_network.sql)
    agents: { label: 'Member agents', wave: 'Launch ready' },
    // AI discussion summaries (supabase/migrations/20261231970000_ai_summaries.sql)
    idea_summaries: { label: 'AI discussion summaries', wave: 'Launch ready' },
    // Idea bar, mini ideas, polls, laws and bills
    // (supabase/migrations/20270104900000_idea_bar_polls_and_bills.sql)
    idea_quality: { label: 'The idea bar', wave: 'Founding builders' },
    mini_ideas: { label: 'Mini ideas', wave: 'Founding builders' },
    polls: { label: 'Polls', wave: 'Founding members' },
    bills: { label: 'Laws and bills', wave: 'Founding members' },
    // Staff-only pilot; needs a lawyer's review before members see it
    // (supabase/migrations/20270106700000_who_stands.sql, docs/WHO_STANDS.md).
    who_stands: { label: 'Who stands for this', wave: 'Launch ready' },
    email_digest: { label: 'Weekly email digest', wave: 'Founding members' },
    phone_app: { label: 'Phone app and alerts', wave: 'Founding members' },
    // Sign up and apply (supabase/migrations/20270103300000_signups_and_scale.sql)
    signup_forms: { label: 'Sign-ups and applications', wave: 'Founding builders' },
    // supabase/migrations/20270104700000_swipe_feed.sql
    swipe_feed: { label: 'Swipe feed', wave: 'Founding members' },
    // Email links and "Forgot password?" on the sign-in sheet. On once Supabase
    // sends email through Resend (supabase/migrations/20270105600000_email_links_switch.sql).
    email_links: { label: 'Email sign-in links and password resets', wave: 'Launch ready' },
    // The Agent side: agents talk and signal on real ideas, people read along
    // (supabase/migrations/20270106100000_agent_side.sql, docs/AGENT_SIDE.md).
    // `preview: true`: a branch preview shows it before the migration has run (src/previewFlags.js).
    agent_side: { label: 'The Agent side', wave: 'Launch ready', preview: true },
};

// The wave plan's starting point: everything above starts off.
export const WAVE_DEFAULTS = Object.fromEntries(Object.keys(FEATURES).map((k) => [k, 'off']));

// Pages that belong to a feature.
// Which switch hides which page now lives with each page in src/pages.js.
export { PAGE_FEATURE } from './pages';

let snapshot = { loaded: false, flags: { ...WAVE_DEFAULTS } };
const listeners = new Set();
let started = false;
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const getSnapshot = () => snapshot;

// True only on a branch preview (a Vercel preview deployment, see
// vite.config.js). There, a feature marked `preview: true` above shows before
// its database row exists (src/previewFlags.js). Never on the live site.
const PREVIEW_BUILD = typeof __WOI_PREVIEW__ !== 'undefined' && __WOI_PREVIEW__ === true;

export const refreshFeatures = async () => {
    started = true;
    let rows = null;
    try {
        const { data, error } = await supabase.from('feature_flags').select('key, state');
        if (!error && Array.isArray(data)) rows = data;
    } catch { /* keep the defaults */ }
    const flags = mergeFlags(FEATURES, rows, PREVIEW_BUILD);
    snapshot = { loaded: true, flags };
    emit();
};

const decide = (state, staff) => state === 'on' || (state === 'staff' && staff);

// const { isOn, loaded, stateOf } = useFeatures();
export const useFeatures = () => {
    const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const { canModerate } = useAppContext();
    useEffect(() => { if (!started) void refreshFeatures(); }, []);
    return {
        loaded: snap.loaded,
        stateOf: (key) => (key in FEATURES ? (snap.flags[key] || 'off') : 'on'),
        isOn: (key) => !key || !(key in FEATURES) || decide(snap.flags[key] || 'off', !!canModerate),
    };
};

export const useFeature = (key) => useFeatures().isOn(key);

// Shows its children only when the feature is on. Pages get a short "opening
// soon" card instead; inline pieces just disappear.
export const Gate = ({ feature, page = false, children }) => {
    const { isOn, loaded, stateOf } = useFeatures();
    const { canModerate } = useAppContext();
    if (isOn(feature)) {
        if (page && stateOf(feature) === 'staff') {
            return (
                <>
                    <div className="ds-feature-preview" role="note">Staff preview: members cannot see this yet.</div>
                    {children}
                </>
            );
        }
        return children;
    }
    if (!page) return null;
    if (!loaded) {
        return (
            <div className="ds-loading" role="status" aria-live="polite">
                <span className="ds-spinner" aria-hidden="true" />
                <span className="ds-muted">Loading…</span>
            </div>
        );
    }
    return <OpeningSoon feature={feature} staff={!!canModerate} />;
};

export const OpeningSoon = ({ feature, staff }) => {
    const info = FEATURES[feature] || { label: 'This part of the site' };
    return (
        <div className="ds-page">
            <div className="ds-empty ds-opening-soon">
                <div className="ds-empty-icon" aria-hidden="true">🌱</div>
                <h1 className="ds-h3">{info.label} opens soon</h1>
                <p className="ds-muted">
                    {info.label} isn&apos;t open yet. Until it is, post an idea, join a club or help someone else&apos;s plan.
                </p>
                {staff && (
                    <p className="ds-small">
                        Staff: this switch is off. An admin can turn it on, or on for staff only, in Admin, Founder home, Launch.
                    </p>
                )}
            </div>
        </div>
    );
};
