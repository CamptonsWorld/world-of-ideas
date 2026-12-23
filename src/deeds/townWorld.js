// Draws the town (town.js) with one instanced mesh per shape. Loaded only when
// the map is on screen, because three.js is large.
import * as THREE from 'three';
import { SPOTS, buildTown } from './town';

const YAW = 0.42;
const PITCH = 0.9;
const clamp = (t, a = 0, b = 1) => Math.max(a, Math.min(b, t));
const pop = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

function shapes() {
    const up = (g) => g.translate(0, 0.5, 0);
    const gable = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
    return {
        tile: up(new THREE.BoxGeometry(1, 1, 1)), box: up(new THREE.BoxGeometry(1, 1, 1)),
        cyl: up(new THREE.CylinderGeometry(0.5, 0.5, 1, 9)), ico: up(new THREE.IcosahedronGeometry(0.5, 1)),
        cone: up(new THREE.ConeGeometry(0.5, 1, 8)), pyr: up(new THREE.ConeGeometry(0.7071, 1, 4).rotateY(Math.PI / 4)),
        roof: new THREE.ExtrudeGeometry(gable, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5),
    };
}

/**
 * onFrame(project, width) runs after each drawing, so labels can follow places.
 * Throws where WebGL is missing; the page then shows its cards alone.
 */
export function createTown(canvas, { still = false, onFrame = () => {} } = {}) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#bfe9f2');
    scene.fog = new THREE.Fog(scene.background, 105, 190);
    const camera = new THREE.PerspectiveCamera(34, 1, 1, 400);
    scene.add(new THREE.HemisphereLight('#ffffff', '#b9a78a', 1.9));
    const sun = new THREE.DirectionalLight('#fff0d2', 2.5);
    sun.position.set(-50, 80, 45);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, far: 240 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.2;
    scene.add(sun);

    // --- The parts ---
    const { parts, jobs } = buildTown();
    const geometry = shapes();
    const material = new THREE.MeshLambertMaterial({ flatShading: true });
    const byShape = {};
    for (const p of parts) {
        (byShape[p.g] ||= []).push(p);
        p.tired = new THREE.Color(p.c0);
        p.alive = new THREE.Color(p.c1);
    }
    for (const [shape, list] of Object.entries(byShape)) {
        const mesh = new THREE.InstancedMesh(geometry[shape], material, list.length);
        mesh.castShadow = shape !== 'tile';
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        scene.add(mesh);
        list.forEach((p, i) => { p.mesh = mesh; p.i = i; });
    }

    const now = SPOTS.map(() => 0); // how awake each place is drawn
    const goal = SPOTS.map(() => 0); // how awake it should be
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    // One small thing in a place (a bag of litter, a garden bed) flips at a time, as the place wakes.
    const partAwake = (p) => {
        const w = now[p.p];
        if (p.task >= 0) return clamp(w * jobs[p.p] - p.task);
        return clamp(w * 1.6 - p.delay);
    };
    const put = (p) => {
        const t = partAwake(p);
        const size = p.show === 'both' ? 1 : p.show === 'alive' ? (t <= 0 ? 0 : pop(t)) : 1 - t;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.ry, p.rz);
        dummy.scale.set(p.sx * size + 1e-4, p.sy * size + 1e-4, p.sz * size + 1e-4);
        dummy.updateMatrix();
        p.mesh.setMatrixAt(p.i, dummy.matrix);
        p.mesh.setColorAt(p.i, color.copy(p.tired).lerp(p.alive, p.show === 'both' ? t : 0));
        p.mesh.instanceMatrix.needsUpdate = true;
        p.mesh.instanceColor.needsUpdate = true;
    };
    const redraw = (place) => {
        for (const p of parts) if (place === undefined || p.p === place) put(p);
        renderer.shadowMap.needsUpdate = true;
    };
    redraw();

    // --- Birds over places that are fully awake ---
    const flock = [];
    const birdMaterials = [];
    const birdPart = (shape, c, sx, sy, sz, x, y, z) => {
        const m = new THREE.MeshLambertMaterial({ color: c, flatShading: true });
        birdMaterials.push(m);
        const mesh = new THREE.Mesh(geometry[shape], m);
        mesh.scale.set(sx, sy, sz);
        mesh.position.set(x, y, z);
        return mesh;
    };
    const COATS = [['#f3ece0', '#c9b8a0'], ['#2f9e6b', '#e0417a'], ['#f5821f', '#15202b'], ['#a58a72', '#d9402f'], ['#24507d', '#b5502f'], ['#fff3df', '#35a9a2']];
    SPOTS.forEach((spot, place) => {
        for (let i = 0; i < 2; i += 1) {
            const [body, head] = COATS[place];
            const bird = new THREE.Group();
            const wings = [-1, 1].map((side) => {
                const wing = new THREE.Group();
                wing.add(birdPart('box', body, 1.6, 0.1, 1.1, side * 0.8, 0, 0));
                wing.position.set(side * 0.4, 0.7, 0);
                return wing;
            });
            const beak = birdPart('cone', '#ffc23d', 0.22, 0.6, 0.22, 0, 1.2, 1.35);
            beak.rotation.x = Math.PI / 2;
            bird.add(birdPart('ico', body, 1.2, 1.1, 2, 0, 0, 0), birdPart('ico', head, 1, 1, 1, 0, 0.75, 0.95), beak, ...wings);
            bird.visible = false;
            scene.add(bird);
            flock.push({ bird, wings, spot, place, i });
        }
    });
    const flyBirds = (time) => {
        for (const { bird, wings, spot, place, i } of flock) {
            bird.visible = now[place] >= 1;
            if (!bird.visible) continue;
            const a = (still ? 1 : time / 1000) * 0.6 + i * Math.PI + place;
            bird.position.set(spot.x + Math.cos(a) * 9, 9 + Math.sin(a * 2) + i, spot.z + Math.sin(a) * 6);
            bird.rotation.y = -a;
            const flap = Math.sin(a * 14) * 0.6;
            wings[0].rotation.z = -flap;
            wings[1].rotation.z = flap;
        }
    };

    // --- Camera ---
    const look = { x: -3, z: 0, d: 92 };
    const cur = { ...look };
    let wide = true;
    let W = 1;
    let H = 1;
    const fit = (width) => {
        const t = Math.tan((camera.fov * Math.PI) / 360);
        return Math.max(width / (2 * t * camera.aspect), (width * 0.9) / (2 * t));
    };
    const resize = () => {
        W = canvas.clientWidth || 1;
        H = canvas.clientHeight || 1;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(W, H, false);
        camera.aspect = W / H;
        camera.fov = W < H ? 50 : 34;
        camera.updateProjectionMatrix();
        if (wide) look.d = fit(76);
    };
    const point = new THREE.Vector3();
    const project = (x, y, z) => { point.set(x, y, z).project(camera); return [((point.x + 1) * W) / 2, ((1 - point.y) * H) / 2]; };
    const focus = (place) => {
        wide = place === null || place === undefined;
        if (wide) Object.assign(look, { x: -3, z: 0, d: fit(76) });
        else Object.assign(look, { x: SPOTS[place].x, z: SPOTS[place].z + (place === 0 ? -4 : 1), d: fit(34) });
    };

    let frameId = 0;
    let last = 0;
    let shown = true;
    const frame = (time) => {
        frameId = requestAnimationFrame(frame);
        if (document.hidden || !shown) { last = time; return; }
        const dt = Math.min(60, time - last);
        last = time;
        const ease = still ? 1 : 1 - Math.exp(-dt / 160);
        for (const k of ['x', 'z', 'd']) cur[k] += (look[k] - cur[k]) * ease;
        goal.forEach((g, place) => {
            if (now[place] === g) return;
            const step = still ? 1 : dt / 1800;
            now[place] = Math.abs(g - now[place]) <= step ? g : now[place] + Math.sign(g - now[place]) * step;
            redraw(place);
        });
        flyBirds(time);
        camera.position.set(cur.x + Math.sin(YAW) * Math.cos(PITCH) * cur.d, Math.sin(PITCH) * cur.d, cur.z + Math.cos(YAW) * Math.cos(PITCH) * cur.d);
        camera.lookAt(cur.x, 0, cur.z);
        scene.fog.near = cur.d + 22;
        scene.fog.far = cur.d + 78;
        camera.updateMatrixWorld();
        renderer.render(scene, camera);
        onFrame(project, W, H);
    };

    // --- Dragging sideways moves along the town; up and down still scrolls the page (touch-action in deeds.css) ---
    let dragX = null;
    const down = (e) => { dragX = e.clientX; };
    const move = (e) => {
        if (dragX === null) return;
        const k = (look.d * 2 * Math.tan((camera.fov * Math.PI) / 360)) / H;
        look.x = clamp(look.x - (e.clientX - dragX) * Math.cos(YAW) * k, -46, 46);
        look.z = clamp(look.z + (e.clientX - dragX) * Math.sin(YAW) * k, -44, 38);
        dragX = e.clientX;
    };
    const drop = () => { dragX = null; };
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => { shown = entry.isIntersecting; });
    seen.observe(canvas);
    resize();
    Object.assign(cur, look);
    frameId = requestAnimationFrame(frame);

    return {
        focus,
        /** levels: how awake each place is, 0 to 1, in the order of PLACES. */
        setAwake(levels) { levels.forEach((l, i) => { goal[i] = clamp(l); }); },
        dispose() {
            cancelAnimationFrame(frameId);
            sizes.disconnect();
            seen.disconnect();
            canvas.removeEventListener('pointerdown', down);
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', drop);
            window.removeEventListener('pointercancel', drop);
            Object.values(geometry).forEach((g) => g.dispose());
            [material, ...birdMaterials].forEach((m) => m.dispose());
            sun.shadow.map?.dispose();
            renderer.dispose();
        },
    };
}
