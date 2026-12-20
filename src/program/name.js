// The volunteer program's public name, in one place. Code, tables and the
// switch use neutral names (program_*, volunteer_program) so a rename after
// the legal name check only changes this file and the kit pages.
export const PROGRAM_NAME = 'Earth Corps';
export const PROGRAM_TAGLINE = 'Do good every week, with a crew, and build a record of it that counts.';

// The ladder. Worked out by the database from confirmed work (never stored).
export const LEVELS = [
    { id: 'joined', label: 'Starting out', short: 'Joined', blurb: 'Signed up and read the kit. Three confirmed deeds make you a Seedling.' },
    { id: 'seedling', label: 'Seedling', short: 'Seedling', blurb: '3 confirmed deeds.' },
    { id: 'sprout', label: 'Sprout', short: 'Sprout', blurb: '20 hours (or 10 deeds), 1 vouch, and a crew.' },
    { id: 'member', label: 'Corps Member', short: 'Member', blurb: '40 hours, 3 vouches, a deed you led, and a reflection.' },
    { id: 'fellow', label: 'Earth Fellow', short: 'Fellow', blurb: 'A Corps Member who captains a crew.' },
];
export const levelInfo = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];
export const levelIndex = (id) => Math.max(0, LEVELS.findIndex((l) => l.id === id));

export const GOALS = [
    { id: 'help', label: 'Help out' },
    { id: 'experience', label: 'Experience for a job' },
    { id: 'earn', label: 'Earn some money (later)' },
    { id: 'mentor', label: 'Find a mentor' },
    { id: 'school_hours', label: 'Service hours for school' },
];
export const HOURS = [
    { id: '1', label: 'About 1 hour a week' },
    { id: '2-4', label: '2 to 4 hours' },
    { id: '5-10', label: '5 to 10 hours' },
    { id: '10+', label: 'More than 10' },
];
export const TIMES = [{ id: 'weekday', label: 'Weekdays' }, { id: 'evening', label: 'Evenings' }, { id: 'weekend', label: 'Weekends' }];
export const GETTING_AROUND = [{ id: 'walk', label: 'Walk' }, { id: 'bike', label: 'Bike' }, { id: 'transit', label: 'Bus or train' }, { id: 'car', label: 'Car' }];

// Same as the program_tracks table, for before it loads.
export const TRACKS = [
    { id: 'green', label: 'Green', blurb: 'Cleanups, tree care, gardens, litter and tree counts', emoji: '🌱' },
    { id: 'neighbors', label: 'Neighbors', blurb: 'Food drives, elder check-ins, shelter meals, cooling kits', emoji: '🤝' },
    { id: 'learn', label: 'Learn and Teach', blurb: 'Tutoring in groups, reading buddies, digital help for seniors', emoji: '📚' },
    { id: 'build', label: 'Build', blurb: 'Sites for small nonprofits, open-source fixes, maps', emoji: '🛠️' },
    { id: 'civic', label: 'Civic', blurb: 'Nonpartisan voter info, public meetings, local research', emoji: '🏛️' },
    { id: 'ready', label: 'Ready', blurb: 'First aid and CPR, disaster prep, heat safety', emoji: '⛑️' },
];
export const trackInfo = (id) => TRACKS.find((t) => t.id === id) || { id, label: id, blurb: '', emoji: '•' };
