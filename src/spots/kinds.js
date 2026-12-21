// What people can spot, and who fixes it. The database has the same list
// (woi_spot_lane in supabase/migrations/20270107000000_spots.sql);
// supabase/tests/spots.test.mjs keeps the two equal. Names are in the language
// files as spot.kind.<id>.
export const SPOT_KINDS = [
    { id: 'litter', lane: 'neighbors', emoji: '🗑️' },
    { id: 'drain', lane: 'neighbors', emoji: '🍂' },
    { id: 'garden', lane: 'neighbors', emoji: '🌱' },
    { id: 'other', lane: 'neighbors', emoji: '🔧' },
    { id: 'pothole', lane: 'city', emoji: '🕳️' },
    { id: 'streetlight', lane: 'city', emoji: '💡' },
    { id: 'sidewalk', lane: 'city', emoji: '🚶' },
    { id: 'sign', lane: 'city', emoji: '🚦' },
    { id: 'dumping', lane: 'city', emoji: '🛋️' },
    { id: 'graffiti', lane: 'city', emoji: '🎨' },
    { id: 'leak', lane: 'city', emoji: '💧' },
];
export const KIND_BY_ID = Object.fromEntries(SPOT_KINDS.map((k) => [k.id, k]));

/** The next few weekend days, far enough off for a check and for people to see it. */
export function meetDays(now = new Date(), count = 3) {
    const days = [];
    for (let n = 2; days.length < count && n < 30; n += 1) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 23, 59, 0);
        if ([0, 6].includes(d.getDay())) days.push(d);
    }
    return days;
}
