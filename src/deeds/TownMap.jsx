// The town that wakes up: a 3D picture with a button on each of its six places.
// Where 3D can't run, nothing is lost: the cards under it say the same.
import React, { useEffect, useRef, useState } from 'react';
import { useLessMotion } from '../a11y/settings';
import { PLACES, awake, awakeWords } from './kinds';
import { SPOTS } from './town';

const LABEL_HEIGHT = [6, 6, 5, 9, 10, 10];

export default function TownMap({ counts, picked, onPick, label }) {
    const still = useLessMotion();
    const canvas = useRef(null);
    const pins = useRef([]);
    const world = useRef(null);
    const [state, setState] = useState('loading'); // loading | ready | none
    const latest = useRef({ counts, picked });
    latest.current = { counts, picked };

    useEffect(() => {
        let live = true;
        let made = null;
        const follow = (project, W, H) => pins.current.forEach((pin, i) => {
            if (!pin) return;
            const [x, y] = project(SPOTS[i].x, LABEL_HEIGHT[i], SPOTS[i].z);
            const half = pin.offsetWidth / 2 + 6;
            const inside = x > -20 && x < W + 20 && y > -20 && y < H + 20;
            pin.style.visibility = inside ? 'visible' : 'hidden';
            pin.style.transform = `translate(${Math.round(Math.max(half, Math.min(W - half, x)))}px, ${Math.round(Math.max(46, Math.min(H - 8, y)))}px) translate(-50%, -100%)`;
        });
        import('./townWorld').then(({ createTown }) => {
            if (!live) return;
            made = createTown(canvas.current, { still, onFrame: follow });
            world.current = made;
            made.setAwake(PLACES.map((p) => awake(latest.current.counts[p.id])));
            made.focus(latest.current.picked ? PLACES.findIndex((p) => p.id === latest.current.picked) : null);
            setState('ready');
        }).catch(() => { if (live) setState('none'); });
        return () => { live = false; world.current = null; made?.dispose(); };
    }, [still]);

    useEffect(() => { world.current?.setAwake(PLACES.map((p) => awake(counts[p.id]))); }, [counts]);
    useEffect(() => { world.current?.focus(picked ? PLACES.findIndex((p) => p.id === picked) : null); }, [picked]);

    if (state === 'none') return null;
    return (
        <div className={`gd-map is-${state}`} role="group" aria-label={label}>
            <canvas ref={canvas} aria-hidden="true" />
            {PLACES.map((p, i) => (
                <button key={p.id} ref={(el) => { pins.current[i] = el; }} type="button" className="gd-pin" aria-pressed={picked === p.id}
                    aria-label={`${p.name}: ${awakeWords(counts[p.id] || 0)}`} onClick={() => onPick(picked === p.id ? null : p.id)}>
                    <span aria-hidden="true">{p.emoji}</span>
                    <i aria-hidden="true"><b style={{ width: `${awake(counts[p.id]) * 100}%` }} /></i>
                </button>
            ))}
            {picked && <button type="button" className="gd-back" onClick={() => onPick(null)}>Whole town</button>}
        </div>
    );
}
