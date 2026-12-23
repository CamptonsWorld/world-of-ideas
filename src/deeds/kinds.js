// The good deeds people can log, and the part of the town map each one wakes.
// The database has the same list (woi_deed_place and woi_deed_photo_optional in
// supabase/migrations/20270108000000_good_deeds.sql);
// supabase/tests/deeds.test.mjs keeps the two equal.
export const PLACES = [
    { id: 'water', emoji: '🌊', name: 'The waterside', line: 'A beach, a river, a canal or a wash.' },
    { id: 'street', emoji: '🌳', name: 'The street', line: 'Shade and trees for people on foot.' },
    { id: 'garden', emoji: '🌻', name: 'The garden', line: 'An empty lot that grows food and flowers.' },
    { id: 'store', emoji: '🥫', name: 'The free store', line: 'Food anyone can take, no questions.' },
    { id: 'wall', emoji: '🎨', name: 'The wall', line: 'Shared things, fixed and painted.' },
    { id: 'library', emoji: '📚', name: 'The library steps', line: 'Neighbors teaching and helping neighbors.' },
];
export const PLACE_BY_ID = Object.fromEntries(PLACES.map((p) => [p.id, p]));

// noPhoto: a photo would show the people being helped, so words are enough.
export const DEED_KINDS = [
    { id: 'litter', place: 'water', emoji: '🗑️', name: 'Picked up litter', did: 'picked up litter' },
    { id: 'drain', place: 'water', emoji: '🍂', name: 'Cleared a drain', did: 'cleared a drain' },
    { id: 'tree', place: 'street', emoji: '🌳', name: 'Planted or watered a tree', did: 'looked after a tree' },
    { id: 'shade', place: 'street', emoji: '🧊', name: 'Put out water or shade', did: 'put out water or shade' },
    { id: 'garden', place: 'garden', emoji: '🥕', name: 'Worked in a community garden', did: 'worked in a community garden' },
    { id: 'native', place: 'garden', emoji: '🌻', name: 'Planted native plants', did: 'planted native plants' },
    { id: 'pantry', place: 'store', emoji: '🥫', name: 'Stocked a free pantry', did: 'stocked a free pantry' },
    { id: 'kitchen', place: 'store', emoji: '🍲', name: 'Helped at a food bank or kitchen', did: 'helped at a food bank or kitchen', noPhoto: true },
    { id: 'fix', place: 'wall', emoji: '🔧', name: 'Fixed something people share', did: 'fixed something people share' },
    { id: 'paint', place: 'wall', emoji: '🎨', name: 'Painted a wall, with permission', did: 'painted a wall' },
    { id: 'teach', place: 'library', emoji: '📖', name: 'Taught someone for free', did: 'taught someone for free', noPhoto: true },
    { id: 'neighbor', place: 'library', emoji: '🤝', name: 'Helped a neighbor', did: 'helped a neighbor', noPhoto: true },
];
export const KIND_BY_ID = Object.fromEntries(DEED_KINDS.map((k) => [k.id, k]));

/** Checked deeds that wake a part of the map fully. */
export const TO_WAKE = 5;
/** How awake a part is, 0 to 1. */
export const awake = (count) => Math.max(0, Math.min(1, (Number(count) || 0) / TO_WAKE));
export const awakeWords = (count) => (count >= TO_WAKE ? 'Awake' : count > 0 ? 'Waking up' : 'Asleep');
