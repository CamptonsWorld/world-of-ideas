// The starter good deeds. Each one is posted and done as a mission (or a
// volunteer day), so it pins on the globe and lands on the Work Record when the
// poster and the doer both confirm it. `template` opens the mission form
// pre-filled (src/components/missions/templates.js).
// For now members aged 13 to 17 do online deeds only, as the site already rules.
export const DEEDS = [
    { id: 'cleanup', track: 'green', title: 'Block or park cleanup, with a litter count', time: '1 to 2 hours', where: 'in person', proof: 'Before and after photo, bag count', template: 'park-cleanup' },
    { id: 'tree-count', track: 'green', title: 'Count the trees and shade on one street', time: '2 hours', where: 'in person', proof: 'Your entries on the open map', template: 'access-map' },
    { id: 'garden', track: 'green', title: 'Plant or water a community garden bed', time: '1 to 3 hours', where: 'in person', proof: 'Organizer checks you in', template: 'garden-day' },
    { id: 'mapathon', track: 'green', title: 'Map buildings or paths for a disaster response', time: '1 hour', where: 'online', proof: 'Mapping task marked done' },
    { id: 'kits', track: 'neighbors', title: 'Pack food or hygiene kits', time: '2 hours', where: 'in person', proof: 'Organizer checks you in', template: 'food-bank-shift' },
    { id: 'elder-call', track: 'neighbors', title: 'A weekly phone check-in with an isolated elder, through a partner group', time: '30 minutes a week', where: 'online', proof: 'The partner group confirms', adultsOnly: true },
    { id: 'cooling', track: 'neighbors', title: 'Summer cooling kit drive: water, electrolytes, cooling towels', time: '3 hours', where: 'in person', proof: 'Kits counted by the organizer', template: 'food-drive' },
    { id: 'reading', track: 'learn', title: 'Online reading or homework buddy, in group sessions only', time: '1 hour a week', where: 'online', proof: 'Session log, the host confirms', minAge: 16 },
    { id: 'video-call', track: 'learn', title: 'Teach a senior to video-call their family', time: '1 hour', where: 'either', proof: 'The learner confirms', template: 'teach-skill' },
    { id: 'nonprofit-site', track: 'build', title: 'Build or fix a one-page site for a small nonprofit', time: '4 to 10 hours', where: 'online', proof: 'Live link, the nonprofit confirms' },
    { id: 'open-source', track: 'build', title: 'Fix a starter issue in an open-source project for good', time: '2 to 6 hours', where: 'online', proof: 'Link to the merged change' },
    { id: 'translate', track: 'build', title: 'Translate a Field Guide page or a kit page', time: '1 to 3 hours', where: 'online', proof: 'A reviewer confirms', template: 'translate-guide' },
    { id: 'ballot', track: 'civic', title: 'A plain-language, nonpartisan explainer of a local ballot measure', time: '3 hours', where: 'online', proof: 'A reviewer confirms', minAge: 16 },
    { id: 'council', track: 'civic', title: 'Watch a city council meeting and post plain notes', time: '2 hours', where: 'online', proof: 'Your notes, posted', template: 'town-hall-notes' },
    { id: 'cpr', track: 'ready', title: 'Take a CPR and first-aid class', time: '3 to 4 hours', where: 'in person', proof: 'Certificate photo, name hidden' },
    { id: 'prep-kit', track: 'ready', title: 'Make a family disaster-prep kit and plan, then help one neighbor do the same', time: '2 hours', where: 'either', proof: 'Checklist done, the neighbor confirms' },
];

// Never a deed. Shown on the Deeds tab and in the safety card.
export const NEVER = [
    'Power tools, ladders or roofs',
    'Work in or near traffic',
    'Needles or hazardous waste',
    'Going into a private home alone',
    'Handling cash for other people',
    'Work that replaces a paid job',
];

// Who can do a deed today: in person needs 18+; some online deeds need 16+.
export const canDo = (deed, ageBand) => {
    if (ageBand === '13-17') {
        if (deed.where === 'in person' || deed.adultsOnly) return false;
        return true; // 16+ deeds are checked by the host
    }
    return true;
};
