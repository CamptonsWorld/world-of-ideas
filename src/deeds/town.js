// The town on the Good deeds page: a small made-up place, the same for every
// town, so nobody mistakes it for a street map. Every block, tree and house is a
// "part" with a tired look and an awake look. A part belongs to the nearest
// place in SPOTS (same order as PLACES in kinds.js), so waking a place sends a
// wave of color out from it.
export const SPOTS = [
    { id: 'water', x: -17, z: 35 },
    { id: 'street', x: -27, z: -15 },
    { id: 'garden', x: -29, z: 8 },
    { id: 'store', x: 20, z: 9 },
    { id: 'wall', x: 25, z: -31 },
    { id: 'library', x: -20, z: -37 },
];
export function buildTown() {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
        rr = (a, b) => a + rnd() * (b - a),
        pick = (a) => a[Math.floor(rnd() * a.length)];
    const parts = [],
        near = (x, z) => {
            let b = 0,
                d = 1e9;
            SPOTS.forEach((p, i) => {
                const e = Math.hypot(p.x - x, p.z - z);
                if (e < d) {
                    d = e;
                    b = i;
                }
            });
            return [b, d];
        };
    const LEAF = ['#3f9b4c', '#5ab545', '#2f8a55', '#86c440'],
        DRY = ['#a99c78', '#b3a684', '#9d9274'];
    const HOME = ['#f26b4e', '#ffc23d', '#35a9a2', '#fff3df', '#f79a7e', '#7fc9e8'],
        DULL = ['#c9c0b2', '#bdb5a8', '#d1c8ba', '#b5aea3'];
    // show: both (recolors), tired (shrinks away), alive (grows in). key: which progress value drives it.
    const add = (g, x, y, z, sx, sy, sz, c0, c1, o = {}) => {
        const [n, d] = near(x, z);
        const p = o.p ?? n;
        parts.push({
            g,
            x,
            y,
            z,
            sx,
            sy,
            sz,
            c0,
            c1: c1 || c0,
            show: o.show || 'both',
            ry: o.ry || 0,
            rz: o.rz || 0,
            p,
            task: o.task ?? -1,
            delay: o.task >= 0 ? 0 : Math.min(0.6, (o.d ?? d) / 60),
        });
    };
    const A = { show: 'alive' },
        T = { show: 'tired' };
    const tree = (x, z, h, o = {}) => {
        const y = o.y || 0,
            k = { ...o };
        add('cyl', x, y, z, h * 0.1, h * 0.5, h * 0.1, '#8d7a63', '#7b5538', k);
        const r = rnd() * 6;
        add('ico', x, y + h * 0.34, z, h * 0.66, h * 0.66, h * 0.66, pick(DRY), pick(LEAF), { ...k, ry: r });
        add('ico', x + h * 0.17, y + h * 0.58, z + h * 0.08, h * 0.42, h * 0.42, h * 0.42, pick(DRY), pick(LEAF), { ...k, ry: r });
    };
    const palm = (x, z, h) => {
        add('cyl', x, 0, z, 0.55, h, 0.55, '#94866f', '#9a6f45');
        for (let i = 0; i < 7; i++)
            add('box', x + Math.cos(i * 0.9) * 1.5, h - 0.25 - (i % 2) * 0.3, z - Math.sin(i * 0.9) * 1.5, 3.3, 0.18, 0.75, '#aaa07e', '#48a24f', {
                ry: i * 0.9,
                rz: -0.22,
            });
    };
    const person = (x, z, o = {}) => {
        add('cyl', x, 0, z, 0.8, 1.7, 0.8, pick(HOME), 0, { ...A, ...o });
        add('ico', x, 1.6, z, 0.82, 0.82, 0.82, pick(['#8d5a3b', '#c98f68', '#5b3a28', '#e2b48f']), 0, { ...A, ...o });
    };
    const house = (x, z, w, d, f, o = {}) => {
        const c0 = pick(DULL),
            c1 = pick(HOME),
            h = f * 2.5;
        add('box', x, 0, z, w, h, d, c0, c1, o);
        if (o.flat) {
            add('box', x, h, z, w + 0.4, 0.4, d + 0.4, '#a59d92', '#fff7e8', o);
            add('box', x, h + 0.4, z, w * 0.86, 0.2, d * 0.86, '#a59d92', '#74b84f', o);
            for (let i = -1; i < 2; i++) add('box', x + i * w * 0.27, h + 0.9, z, w * 0.2, 0.16, d * 0.6, '#1f4a73', 0, { ...o, ...A, rz: 0.2 });
        } else add('roof', x, h, z, w + 0.8, 2.4, d + 0.8, '#98897c', pick(['#b5452f', '#1f6f78', '#d1603c']), o);
        for (let j = 0; j < f; j++)
            for (let i = 0, n = Math.max(2, Math.round(w / 2.4)); i < n; i++)
                add('box', x - w / 2 + ((i + 0.5) * w) / n, j * 2.5 + 0.8, z + d / 2, (w / n) * 0.45, 1.1, 0.14, '#8f9797', '#ffe7a3', o);
        add('box', x + w * 0.05, 0, z + d / 2, 1, 1.7, 0.18, '#857868', '#1c3f52', o);
    };
    const lamp = (x, z) => {
        add('cyl', x, 0, z, 0.2, 3.6, 0.2, '#6d6a66', '#2e3f49');
        add('ico', x, 3.4, z, 0.8, 0.8, 0.8, '#b9b3a6', '#ffd257');
    };
    // ground
    for (let i = -19; i < 19; i++)
        for (let j = -19; j < 16; j++) {
            const x = i * 4 + 2,
                z = j * 4 + 2;
            let c0,
                c1,
                y = -1;
            if (z > 43) {
                c0 = pick(['#8fb0ae', '#94b5b2']);
                c1 = pick(['#22b5c4', '#2abdca', '#1dabbd']);
                y = -1.5;
            } else if (z > 27) {
                c0 = pick(['#cfc4aa', '#c8bda4']);
                c1 = pick(['#ffe2a0', '#fbdb95']);
            } else {
                c0 = pick(['#bdb79f', '#b7b199', '#c3bca6']);
                c1 = pick(['#93d160', '#8acb59', '#9bd76a']);
            }
            add('tile', x, y, z, 4.02, 1, 4.02, c0, c1);
        }
    for (let x = -74; x < 76; x += 4) add('box', x, -0.62, 44 + Math.sin(x) * 0.5, 4.2, 0.2, 1, '#b7c7c2', '#ffffff');
    // roads
    const road = (x, z, w, d) => {
        const h = w > d;
        for (let k = 0; k < (h ? w : d); k += 5) {
            const X = h ? x - w / 2 + k + 2.5 : x,
                Z = h ? z : z - d / 2 + k + 2.5;
            add('box', X, -0.02, Z, h ? 5.02 : d > w ? w : d, 0.1, h ? d : 5.02, '#8e8d8b', '#5c6670');
            add('box', X, 0.08, Z, h ? 2 : 0.25, 0.03, h ? 0.25 : 2, '#c9c4b6', '#ffe9a6');
        }
    };
    road(0, 24, 152, 5);
    road(0, -15, 152, 5);
    road(1, -26, 5, 102);
    // houses that fill the blocks
    for (const [x, z, w, d, f] of [
        [-44, 2, 6, 6, 2],
        [-44, 14, 6, 6, 1],
        [-13, 4, 6, 6, 2],
        [-12, 15, 6, 5, 1],
        [-52, 10, 6, 7, 1],
        [8.5, 2, 5, 6, 2],
        [9, 15, 5, 5, 1],
        [36, 3, 7, 6, 2],
        [38, 15, 6, 6, 1],
        [47, 8, 7, 7, 2],
        [-44, -26, 6, 6, 2],
        [-45, -37, 7, 6, 1],
        [-53, -30, 6, 7, 2],
        [-7, -26, 6, 6, 1],
        [-7, -38, 6, 7, 2],
        [9, -26, 5, 6, 2],
        [9, -38, 5, 6, 1],
        [46, -24, 7, 6, 2],
        [46, -40, 7, 7, 1],
        [-34, -49, 7, 6, 2],
        [-12, -50, 6, 6, 1],
        [12, -50, 6, 6, 2],
        [30, -51, 7, 6, 1],
        [56, -6, 6, 6, 2],
        [-60, -6, 6, 6, 1],
        [60, 14, 7, 7, 1],
        [-62, 18, 7, 6, 2],
    ])
        house(x, z, w, d, f, { flat: rnd() > 0.55 });
    for (let i = 0; i < 70; i++) {
        const x = rr(-70, 70),
            z = rr(-68, 20);
        if (Math.abs(z + 15) < 4 || Math.abs(z - 24) < 4 || Math.abs(x - 1) < 4 || (x > 20 && x < 30 && z < -14) || near(x, z)[1] < 11) continue;
        if (rnd() > 0.4) tree(x, z, rr(2.8, 4.6));
        else add('ico', x, -0.2, z, rr(1, 1.8), rr(0.8, 1.4), rr(1, 1.8), pick(DRY), pick(LEAF));
    }
    for (let x = -66; x < 70; x += 11) palm(x, 29.5, rr(5.6, 7));
    for (let x = -60; x < 64; x += 13) if (Math.abs(x - 1) > 4) lamp(x, 20.6);
    // 0 beach
    let p = SPOTS[0];
    const lit = [
        [-7, -3.2],
        [-1.4, -4],
        [4.6, -2.6],
        [-4.6, 2],
        [1.4, 1.6],
        [7, 2.6],
    ];
    lit.forEach(([a, b], k) => {
        const o = { show: 'tired', p: 0, task: k },
            X = p.x + a,
            Z = p.z + b;
        add('cyl', X, 0, Z, 0.7, 1.3, 0.7, '#4d8f84', 0, { ...o, rz: 1.3 });
        add('box', X + 0.9, 0, Z + 0.5, 1, 0.5, 0.8, '#d9d4c6', 0, { ...o, ry: 0.5 });
        add('ico', X - 0.6, 0, Z + 0.7, 1.2, 0.9, 1, '#5a5f66', 0, o);
        add('box', X + 0.2, 0, Z - 0.8, 1.3, 0.25, 0.5, '#cc6a55', 0, { ...o, ry: 1 });
    });
    for (const [a, b, c] of [
        [-11, -2, '#f26b4e'],
        [10, -1, '#ffc23d'],
        [17, 1, '#35a9a2'],
        [-19, 0, '#fff3df'],
    ]) {
        add('cyl', p.x + a, 0, p.z + b, 0.2, 3.2, 0.2, '#fff', 0, { ...A, p: 0 });
        add('cone', p.x + a, 2.6, p.z + b, 4.6, 1.4, 4.6, c, 0, { ...A, p: 0 });
        add('box', p.x + a + 1, 0, p.z + b + 1.6, 1.4, 0.15, 2.6, '#fff7e8', 0, { ...A, p: 0 });
    }
    for (const [a, b] of [
        [-9, 3],
        [-2, -1],
        [3, 4.5],
        [9, 4],
        [12, -3],
        [-14, 2],
    ])
        person(p.x + a, p.z + b, { p: 0 });
    // 1 street trees
    p = SPOTS[1];
    [-12, -6, 0, 6, 12].forEach((a, k) => {
        const X = p.x + a,
            Z = p.z + 4.2,
            o = { p: 1, task: k };
        add('box', X, 0, Z, 2, 0.25, 2, '#a59a84', '#8a5a35', o);
        add('cyl', X, 0, Z, 0.3, 2.6, 0.3, '#8d7a63', '#7b5538', o);
        add('ico', X, 1.9, Z, 1.2, 1.1, 1.2, '#b5a578', 0, { ...o, show: 'tired' });
        add('ico', X, 1.5, Z, 3.3, 3.3, 3.3, LEAF[k % 4], 0, { ...o, show: 'alive' });
        add('ico', X + 0.8, 3.2, Z + 0.3, 2.2, 2.2, 2.2, LEAF[(k + 1) % 4], 0, { ...o, show: 'alive' });
        add('ico', X - 0.9, 2.6, Z + 1.2, 0.7, 0.7, 0.7, '#f26b4e', 0, { ...o, show: 'alive' });
    });
    for (const a of [-9, -3, 4, 9]) person(p.x + a, p.z + 5.2, { p: 1 });
    for (const a of [-10, 1, 9]) {
        add('box', p.x + a, 0.3, p.z - 4, 2.6, 0.25, 0.9, '#a89d8b', '#d98a4a', { p: 1 });
    }
    // 2 garden lot
    p = SPOTS[2];
    add('box', p.x, 0.0, p.z, 19, 0.12, 17, '#ab9f86', '#d8a766', { p: 2 });
    const g = [
        [-5.6, -3.6],
        [0, -3.6],
        [5.6, -3.6],
        [-5.6, 2.6],
        [0, 2.6],
        [5.6, 2.6],
    ];
    g.forEach(([a, b], k) => {
        const X = p.x + a,
            Z = p.z + b,
            o = { p: 2, task: k };
        add('ico', X, 0, Z, 1.6, 1, 1.4, '#97896a', 0, { ...o, show: 'tired' });
        add('cone', X + 1, 0, Z + 0.6, 0.8, 1.6, 0.8, '#a3956f', 0, { ...o, show: 'tired' });
        if (k % 2) add('cyl', X - 0.9, 0, Z, 1.6, 0.6, 1.6, '#5a5a5a', 0, { ...o, show: 'tired' });
        add('box', X, 0, Z, 4, 0.9, 2.4, '#b06a36', 0, { ...o, show: 'alive' });
        for (let i = 0; i < 4; i++) {
            add('ico', X - 1.4 + i * 0.95, 0.7, Z + (i % 2 ? 0.4 : -0.4), 1.1, 1.2, 1.1, LEAF[(i + k) % 4], 0, { ...o, show: 'alive' });
            add('ico', X - 1.4 + i * 0.95, 1.6, Z + (i % 2 ? 0.4 : -0.4), 0.45, 0.45, 0.45, ['#f26b4e', '#ffc23d', '#fff'][(i + k) % 3], 0, { ...o, show: 'alive' });
        }
    });
    add('box', p.x - 7.4, 0, p.z - 7.6, 3.4, 2.6, 2.4, '#d98a4a', 0, { ...A, p: 2 });
    add('roof', p.x - 7.4, 2.6, p.z - 7.6, 4, 1.2, 3, '#1f6f78', 0, { ...A, p: 2 });
    for (const [a, b] of [
        [-2.6, 0.2],
        [3, 0],
        [7.8, -0.6],
        [-8.4, 5.6],
        [2.6, 6],
    ])
        person(p.x + a, p.z + b, { p: 2 });
    // 3 store
    p = SPOTS[3];
    add('box', p.x, 0, p.z - 3.4, 16, 5, 7.5, '#b9b0a4', '#fff3df', { p: 3 });
    add('box', p.x, 5, p.z - 3.4, 16.6, 0.5, 8.1, '#9b938a', '#1f6f78', { p: 3 });
    add('box', p.x, 0.3, p.z + 0.4, 13, 2.9, 0.2, '#8b8a88', '#9fe0e6', { p: 3 });
    for (let i = 0; i < 8; i++) add('box', p.x - 6.1 + i * 1.75, 3.3, p.z + 1.3, 1.76, 0.25, 2.6, i % 2 ? '#aaa297' : '#b7afa3', i % 2 ? '#f26b4e' : '#fff', { p: 3 });
    add('box', p.x, 5.5, p.z - 0.3, 9, 1.5, 0.4, '#8f877d', '#ffc23d', { p: 3 });
    for (let i = 0; i < 3; i++) add('box', p.x - 4.4 + i * 4.4, 0.4, p.z + 0.62, 3.6, 2.4, 0.12, '#99785a', 0, { ...T, p: 3 });
    [[-6.4], [-3.2], [0], [3.2], [6.4]].forEach(([a], k) => {
        const X = p.x + a,
            Z = p.z + 4.6,
            o = { p: 3, task: k };
        add('box', X, 0, Z, 1.6, 1.2, 1.3, '#a98f6d', 0, { ...o, show: 'tired' });
        add('box', X, 0, Z, 2.5, 1.1, 1.8, '#d98a4a', 0, { ...o, show: 'alive' });
        for (let i = 0; i < 5; i++)
            add('ico', X - 0.8 + i * 0.4, 1, Z + (i % 2 ? 0.35 : -0.35), 0.75, 0.75, 0.75, ['#e5402f', '#ffc23d', '#5ab545', '#f08a24', '#fff3df'][(i + k) % 5], 0, {
                ...o,
                show: 'alive',
            });
    });
    for (const [a, b] of [
        [-5, 7],
        [-1.6, 7.4],
        [1.6, 6.8],
        [5, 7.2],
        [8.6, 5],
    ])
        person(p.x + a, p.z + b, { p: 3 });
    // 4 underpass wall
    p = SPOTS[4];
    add('box', p.x, 7, p.z - 3, 46, 1, 8, '#a7a39c', '#cfd8d8', { p: 4 });
    add('box', p.x, 8, p.z + 0.8, 46, 1, 0.4, '#99958e', '#fff', { p: 4 });
    add('box', p.x, 8, p.z - 6.8, 46, 1, 0.4, '#99958e', '#fff', { p: 4 });
    for (const a of [-18, 18]) add('box', p.x + a, 0, p.z - 3, 3, 7, 6, '#a19c94', '#cfd8d8', { p: 4 });
    const M = ['#f26b4e', '#ffc23d', '#35a9a2', '#1f6f78', '#f79a7e', '#7fc9e8'];
    for (let k = 0; k < 6; k++) {
        const X = p.x - 12.5 + k * 5;
        add('box', X, 0, p.z - 1, 5.02, 6.6, 1, '#aaa59c', M[k], { p: 4, task: k });
        const o = { p: 4, task: k, show: 'alive' },
            Z = p.z - 0.45;
        if (k == 1 || k == 4) add('ico', X, 1.8, Z - 0.6, 3.4, 3.4, 1.6, k == 1 ? '#fff3df' : '#ffc23d', 0, o);
        else {
            add('cone', X - 1, 0, Z - 0.4, 2.4, 4.6, 1.2, LEAF[k % 4], 0, o);
            add('cone', X + 1, 0, Z - 0.3, 2, 3.2, 1.1, LEAF[(k + 2) % 4], 0, o);
        }
    }
    for (const [a, b] of [
        [-8, 4],
        [-3, 5],
        [4, 4.4],
        [9, 5],
    ])
        person(p.x + a, p.z + b, { p: 4 });
    for (const a of [-10, 0, 10]) add('ico', p.x + a, 0, p.z + 1.2, 1.8, 1.2, 1.4, '#9d9274', '#5ab545', { p: 4 });
    // 5 plaza and library
    p = SPOTS[5];
    add('box', p.x, 0, p.z + 1, 18, 0.14, 12, '#b5aea3', '#ffe9c4', { p: 5 });
    add('box', p.x, 0, p.z - 7.5, 15, 5.4, 6, '#b9b0a4', '#f79a7e', { p: 5 });
    add('roof', p.x, 5.4, p.z - 7.5, 16, 3, 7, '#98897c', '#1f6f78', { p: 5 });
    for (let i = 0; i < 5; i++) add('cyl', p.x - 6 + i * 3, 0, p.z - 4, 0.8, 5.2, 0.8, '#c9c0b2', '#fff', { p: 5 });
    for (const [a, c] of [
        [-5.5, '#ffc23d'],
        [0, '#fff'],
        [5.5, '#35a9a2'],
    ]) {
        add('box', p.x + a, 0, p.z + 2.4, 3.2, 1.1, 1.5, '#d98a4a', 0, { ...A, p: 5 });
        add('pyr', p.x + a, 2.7, p.z + 2.4, 4.4, 1.5, 4.4, c, 0, { ...A, p: 5 });
        for (const [i, j] of [
            [-1.7, -1.7],
            [1.7, -1.7],
            [-1.7, 1.7],
            [1.7, 1.7],
        ])
            add('cyl', p.x + a + i, 0, p.z + 2.4 + j, 0.16, 2.8, 0.16, '#fff', 0, { ...A, p: 5 });
        add('ico', p.x + a - 0.6, 1.1, p.z + 2.4, 0.7, 0.7, 0.7, '#1f6f78', 0, { ...A, p: 5 });
    }
    for (const [a, b] of [
        [-7.6, 5],
        [-3, 4.6],
        [-1.4, 5.4],
        [3, 5],
        [7.4, 4.6],
        [8, 0],
    ])
        person(p.x + a, p.z + b, { p: 5 });
    tree(p.x - 10, p.z + 4, 4.4, { p: 5 });
    tree(p.x + 10.4, p.z + 5, 4.8, { p: 5 });
    // How many separate small things each place has.
    return { parts, jobs: [lit.length, 5, g.length, 5, 6, 0] };
}
