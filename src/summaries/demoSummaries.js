// Example summaries shown when the database can't be reached (local demo,
// screenshots). Same content as supabase/seed_summaries.sql, matched by the
// post's title because demo posts have made-up ids.
const ago = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();
const days = (d) => ago(d * 24);

const base = (over) => ({
    feature: true, found: true, on: true, status: 'ready', example: true, demo: true,
    can_manage: false, can_hide: false, my_feedback: null, requested: false, new_since: 0,
    ...over,
});

const BY_TITLE = {
    'micro-modular solar grids': base({
        id: 'demo-summary-1', mood: 'mostly_positive', counts: { positive: 21, neutral: 9, critical: 6 },
        summary: 'Most people like the plug-together idea and want an open connector spec so tiles from different makers work together. The main doubt is the "no permits" promise: several point to plug-in balcony solar rules as a model, and a few warn that joining the grid still needs a utility\u2019s sign-off in most places.',
        themes: [
            { label: 'Open connector spec', count: 9, mood: 'positive' },
            { label: 'Permits and utility rules', count: 8, mood: 'critical' },
            { label: 'Battery safety', count: 5, mood: 'neutral' },
            { label: 'Cost per tile', count: 4, mood: 'neutral' },
        ],
        questions: [
            { text: 'Which places already allow plug-in balcony solar without a permit?', answered: true },
            { text: 'What happens to the strip when one tile fails?', answered: false },
            { text: 'Is there a target price per tile?', answered: false },
        ],
        suggestions: [
            { text: 'Publish the tile connector as an open spec so makers can build compatible tiles', count: 6 },
            { text: 'Start with a balcony-sized kit that fits existing plug-in rules', count: 4 },
            { text: 'Put a fuse or breaker on every tile', count: 3 },
        ],
        concerns: [
            { text: 'Joining the grid still needs utility approval in most places' },
            { text: 'Cheap tiles without certified parts could be a fire risk' },
        ],
        source_count: 36, comments: 36, generated_at: ago(3), accurate: 5, inaccurate: 0,
        history: [
            { mood: 'mixed', counts: { positive: 6, neutral: 4, critical: 4 }, at: days(9) },
            { mood: 'mostly_positive', counts: { positive: 13, neutral: 6, critical: 5 }, at: days(5) },
            { mood: 'mostly_positive', counts: { positive: 21, neutral: 9, critical: 6 }, at: ago(3) },
        ],
        reach: { share_visits_7d: 14, comments_7d: 9 },
    }),
    'federal right to disconnect': base({
        id: 'demo-summary-2', mood: 'mixed', counts: { positive: 38, neutral: 14, critical: 27 },
        summary: 'People broadly agree that after-hours email is a real problem but split on a flat ban. Supporters point to right-to-disconnect laws already in place in France, Portugal and Australia; critics worry about on-call jobs, time zones and small businesses. The most liked middle ground is an opt-in with extra pay for on-call roles.',
        themes: [
            { label: 'Laws in other countries', count: 12, mood: 'positive' },
            { label: 'On-call and shift work', count: 11, mood: 'critical' },
            { label: 'Time zones and remote teams', count: 8, mood: 'critical' },
            { label: 'Fines paid to employees', count: 6, mood: 'neutral' },
        ],
        questions: [
            { text: 'How would this work for on-call roles?', answered: false },
            { text: 'Would it cover contractors and gig workers?', answered: false },
            { text: 'Who enforces it: a labour board or the courts?', answered: true },
        ],
        suggestions: [
            { text: 'Allow opt-in on-call time with extra pay', count: 9 },
            { text: 'Pilot it in public-sector jobs first', count: 5 },
            { text: 'Count quiet hours in the employee\u2019s own time zone', count: 4 },
        ],
        concerns: [
            { text: 'Small businesses may struggle with a fixed cut-off time' },
            { text: 'A flat 6 pm rule does not fit shift workers' },
        ],
        source_count: 79, comments: 79, generated_at: ago(5), accurate: 6, inaccurate: 2,
        history: [
            { mood: 'mostly_critical', counts: { positive: 9, neutral: 4, critical: 15 }, at: days(8) },
            { mood: 'mixed', counts: { positive: 22, neutral: 9, critical: 21 }, at: days(4) },
            { mood: 'mixed', counts: { positive: 38, neutral: 14, critical: 27 }, at: ago(5) },
        ],
        reach: { share_visits_7d: 31, comments_7d: 12 },
    }),
    'open-source earthship blueprints': base({
        id: 'demo-summary-3', mood: 'positive', counts: { positive: 17, neutral: 6, critical: 2 },
        summary: 'Readers love that the designs are free and already tested, and the greywater section gets the most praise. The main requests are a cold-climate version and notes on building codes by region, since that is where most builds stall.',
        themes: [
            { label: 'Greywater system', count: 7, mood: 'positive' },
            { label: 'Cold climates', count: 5, mood: 'neutral' },
            { label: 'Building codes', count: 5, mood: 'neutral' },
            { label: 'Recycled materials', count: 4, mood: 'positive' },
        ],
        questions: [
            { text: 'Could there be a cold-climate version?', answered: false },
            { text: 'Which regions have approved an earthship build?', answered: false },
        ],
        suggestions: [
            { text: 'Add a cold-climate version with more insulation', count: 5 },
            { text: 'Add building code notes for each region', count: 4 },
        ],
        concerns: [{ text: 'Tyre walls may not pass code in some places' }],
        source_count: 25, comments: 25, generated_at: ago(8), accurate: 7, inaccurate: 0,
        history: [
            { mood: 'positive', counts: { positive: 9, neutral: 3, critical: 1 }, at: days(6) },
            { mood: 'positive', counts: { positive: 17, neutral: 6, critical: 2 }, at: ago(8) },
        ],
        reach: { share_visits_7d: 6, comments_7d: 4 },
    }),
    'which blueprints should the wiki have first?': base({
        id: 'demo-summary-4', mood: 'positive', counts: { positive: 11, neutral: 3, critical: 0 },
        summary: 'People want practical, low-cost builds first. Water filters and community fridges come up most, then a neonatal incubator and tool libraries. Several offer to write or test a page.',
        themes: [
            { label: 'Water filters', count: 5, mood: 'positive' },
            { label: 'Community fridges', count: 4, mood: 'positive' },
            { label: 'Medical devices', count: 2, mood: 'neutral' },
        ],
        questions: [{ text: 'Who checks that a blueprint is safe before it is published?', answered: true }],
        suggestions: [
            { text: 'A low-cost incubator for neonatal care', count: 2 },
            { text: 'Start a tool-library page with a lending checklist', count: 2 },
        ],
        concerns: [],
        source_count: 14, comments: 14, generated_at: ago(6), accurate: 8, inaccurate: 0,
        history: [{ mood: 'positive', counts: { positive: 11, neutral: 3, critical: 0 }, at: ago(6) }],
        reach: { share_visits_7d: 0, comments_7d: 3 },
    }),
};

export const demoSummary = (title) => BY_TITLE[String(title || '').trim().toLowerCase()] || { feature: true, found: true, on: false, status: 'off', demo: true, can_manage: false };
