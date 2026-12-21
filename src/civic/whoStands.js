// The rules behind Who stands for this, with no React or network, so
// whoStands.test.mjs can check them. See docs/WHO_STANDS.md.
//
// There is deliberately no function here that counts matches, scores or sorts
// officials: the page shows one item at a time, never a total.

export const STATUS = {
    match: 'Lines up',
    miss: 'Does not line up',
    mixed: 'Mixed record',
    absent: 'Absent, no position',
    none: 'No public record found',
    na: 'Not voted on by this office',
    record: 'On record',
};

export const recordsFor = (board, officialId, itemId) =>
    (board?.records || []).filter((r) => r.official_id === officialId && r.item_id === itemId);

// Where one official stands on one item, next to what the member picked.
// pick: 'for' | 'against' | undefined. During an election pause nothing is compared.
export const statusOf = (board, official, item, pick) => {
    const list = recordsFor(board, official.id, item.id);
    if (!list.length) return item.bodies.includes(official.body) ? 'none' : 'na';
    const sides = new Set(list.map((r) => r.side).filter((s) => s !== 'absent'));
    if (!sides.size) return 'absent';
    if (sides.size > 1) return 'mixed';
    if (!pick || board.pause) return 'record';
    return sides.has(pick) ? 'match' : 'miss';
};

// The officials for one pair of districts. Offices elected by the whole state
// always show. The board arrives sorted from local to federal office; keep it.
export const officialsFor = (board, { leg, cong }) => (board?.officials || []).filter((o) => {
    if (o.body === 'state_house' || o.body === 'state_senate') return !!leg && o.district === String(leg);
    if (o.body === 'us_house') return !!cong && o.district === String(cong);
    return o.body !== 'local';
});

export const districtsIn = (board, body) => [...new Set((board?.officials || []).filter((o) => o.body === body && o.district).map((o) => o.district))]
    .sort((a, b) => Number(a) - Number(b));

export const initials = (name) => String(name || '').split(/\s+/).filter((w) => /^\p{L}/u.test(w)).map((w) => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('');
