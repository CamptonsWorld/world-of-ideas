// Badges people can earn on World of Ideas.
//
// The database (badge_catalog in supabase/migrations/20261231200000_profile_showcase.sql)
// decides who has which badge; this file only knows how to show them, so the
// Badges tab can also list the ones you haven't earned yet. Keep the keys in
// step with the catalog (npm run test:showcase checks it).
//
// Earned badges come only from work someone else confirmed. They can't be
// bought, traded or voted in, and they go away if the work behind them is
// reversed by a moderator. "Team" badges are given by the World of Ideas team.

export const BADGE_FAMILIES = [
    { id: 'start', label: 'Getting started' },
    { id: 'build', label: 'Building' },
    { id: 'help', label: 'Helping' },
    { id: 'community', label: 'Community' },
    { id: 'proof', label: 'Proof of work' },
    { id: 'staff', label: 'From the team' },
];

const T3 = (a, b, c) => [{ at: a, label: 'Bronze' }, { at: b, label: 'Silver' }, { at: c, label: 'Gold' }];

export const BADGES = {
    first_idea: { name: 'First idea', family: 'start', icon: 'lightbulb', tone: 'ideas', description: 'Shared an idea with the world.', how: 'Post your first idea.' },
    profile_ready: { name: 'Ready to build', family: 'start', icon: 'user-check', tone: 'you', description: 'Set up a profile people can work with.', how: 'Add a photo, a headline, a short bio, two skills and a link.' },
    founding_member: { name: 'Founding member', family: 'start', icon: 'flag', tone: 'staff', description: 'One of the first 1,000 people on World of Ideas.', how: 'Join before the first 1,000 members.' },
    finisher: { name: 'Finisher', family: 'build', icon: 'check-circle', tone: 'needs', tiers: T3(1, 10, 50), unit: 'tasks', description: 'Finished tasks that a teammate confirmed.', how: 'Finish plan tasks and get them confirmed.' },
    milestone_maker: { name: 'Milestone maker', family: 'build', icon: 'milestone', tone: 'needs', tiers: T3(1, 5, 20), unit: 'milestones', description: 'Helped a plan reach a confirmed milestone.', how: 'Be on the crew when a milestone is confirmed.' },
    idea_proven: { name: 'Proven idea', family: 'build', icon: 'rocket', tone: 'ideas', tiers: T3(1, 3, 10), unit: 'ideas', description: 'Started an idea that people are really building.', how: 'Start an idea that reaches the Proven stage.' },
    reviewer: { name: 'Careful reviewer', family: 'help', icon: 'search-check', tone: 'guide', tiers: T3(5, 25, 100), unit: 'reviews', description: "Checked other people's work before it counted.", how: 'Review proof of work for ideas you steward.' },
    volunteer: { name: 'Volunteer', family: 'help', icon: 'heart-handshake', tone: 'volunteer', tiers: T3(5, 25, 100), unit: 'hours', description: 'Gave time at volunteer days, checked in by the organizer.', how: 'Volunteer at events and get checked in.' },
    organizer: { name: 'Organizer', family: 'help', icon: 'calendar-check', tone: 'volunteer', tiers: T3(1, 5, 20), unit: 'events', description: 'Ran volunteer days that people showed up to.', how: 'Host an event where 3 or more people check in.' },
    food_and_homes: { name: 'Food and homes', family: 'help', icon: 'heart-handshake', tone: 'volunteer', tiers: T3(1, 5, 20), unit: 'days', description: 'Worked to end hunger and houselessness, confirmed by people who saw it.', how: 'Log what you did on a campaign and have two people confirm it.' },
    campaign_lead: { name: 'Campaign lead', family: 'help', icon: 'flag', tone: 'volunteer', tiers: T3(5, 25, 100), unit: 'people', description: 'Started a campaign and got other people moving.', how: 'Start a campaign where 5 other people do confirmed work.' },
    role_done: { name: 'Role filled', family: 'help', icon: 'briefcase', tone: 'needs', tiers: T3(1, 5, 20), unit: 'roles', description: 'Finished volunteer roles for ideas and clubs.', how: 'Finish a volunteer role and get it confirmed.' },
    vouched: { name: 'Vouched for', family: 'community', icon: 'thumbs-up', tone: 'people', tiers: T3(3, 10, 30), unit: 'teammates', description: 'Teammates vouched for their skills.', how: 'Work with people who then vouch for your skills.' },
    club_starter: { name: 'Club starter', family: 'community', icon: 'users', tone: 'clubs', tiers: T3(1, 3, 10), unit: 'clubs', description: 'Started a club that people joined.', how: 'Start a club that reaches 5 members.' },
    trusted: {
        name: 'Trusted', family: 'community', icon: 'shield-check', tone: 'ranks', unit: 'Trust',
        tiers: [{ at: 50, label: 'Helper' }, { at: 300, label: 'Builder' }, { at: 1000, label: 'Pillar' }, { at: 3000, label: 'Mentor' }],
        description: 'Trust earned from confirmed work over time.', how: 'Earn Trust from confirmed work.',
    },
    show_your_work: { name: 'Show your work', family: 'proof', icon: 'folder-check', tone: 'you', tiers: T3(1, 5, 15), unit: 'proven pieces', description: 'Work on their profile with real proof behind it.', how: 'Add work and prove it: link it to an idea, sign in with GitHub, or ask two teammates.' },
    open_source: { name: 'Open source', family: 'proof', icon: 'git-branch', tone: 'people', description: 'Proved their GitHub account and shared code.', how: 'Prove your GitHub link and add a proven code project.' },
    founder: { name: 'Founder', family: 'staff', icon: 'crown', tone: 'coins', staff: true, description: 'Started World of Ideas.', how: 'Given by the team.' },
    launch_crew: { name: 'Launch crew', family: 'staff', icon: 'sparkles', tone: 'staff', staff: true, description: 'Helped build or test World of Ideas before launch.', how: 'Given by the team.' },
    hub_lead: { name: 'Hub lead', family: 'staff', icon: 'map-pin', tone: 'clubs', staff: true, description: 'Leads a Local Hub for their city.', how: 'Given by the team to Local Hub leads.' },
    bug_hunter: { name: 'Bug hunter', family: 'staff', icon: 'bug', tone: 'staff', staff: true, description: 'Found and reported a real bug or safety issue.', how: 'Given by the team for a confirmed report.' },
    guide_author: { name: 'Field Guide author', family: 'staff', icon: 'book-open', tone: 'guide', staff: true, description: 'Wrote an official Field Guide chapter.', how: 'Given by the team.' },
};

// Medal colours for tiers. A badge with no tiers uses its section colour.
export const TIER_COLORS = {
    Bronze: { ring: '#b4693a', fill: '#f6e3d5', ink: '#7a3f1c' },
    Silver: { ring: '#7c8796', fill: '#eceff3', ink: '#3e4652' },
    Gold: { ring: '#c79a1c', fill: '#fbf1cf', ink: '#7a5b06' },
    Helper: { ring: '#4d7c0f', fill: '#ecf5df', ink: '#355708' },
    Builder: { ring: '#2563c9', fill: '#e2ecfb', ink: '#1b4892' },
    Pillar: { ring: '#6d4ad8', fill: '#ece6fb', ink: '#4c2fa6' },
    Mentor: { ring: '#c44a35', fill: '#fbe6e2', ink: '#8f2f1f' },
};

export const badgeInfo = (key) => BADGES[key] || {
    name: String(key || 'Badge').replace(/_/g, ' '), family: 'staff', icon: 'award', tone: 'ranks',
    description: '', how: '',
};

// Merges what the server says someone has with what the app knows about each badge.
export const describeBadge = (award) => {
    const info = badgeInfo(award?.key);
    return { ...info, ...award, name: award?.name || info.name, icon: award?.icon || info.icon, tone: award?.tone || info.tone };
};

// Next step for a badge: { at, label, value } or null when it's maxed out.
export const nextTier = (key, value) => {
    const tiers = BADGES[key]?.tiers;
    if (!tiers) return Number(value) > 0 ? null : { at: 1, label: null, value: Number(value) || 0 };
    const next = tiers.find((t) => (Number(value) || 0) < t.at);
    return next ? { ...next, value: Number(value) || 0 } : null;
};

export const tierText = (b) => [b?.tier_label, b?.detail].filter(Boolean).join(' · ');
