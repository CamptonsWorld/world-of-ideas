// The 3D globe: ideas, upcoming in-person events and open missions as pins,
// plus small check marks for work already done. Zoomed in, a click on the map
// drops a pin for a new mission. Loaded on demand (React.lazy) so three.js
// stays out of the main bundle. Pins are built with textContent only: titles
// come from users. On Home (`zoomLabels`) it is part of a page people scroll: no
// box around it, the mouse wheel scrolls the page, buttons do the zooming, and
// the list beside it (`onList`) says what a pin is.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLessMotion } from '../../a11y/settings';
import Globe from 'react-globe.gl';
import earthDay from '../../assets/earth-day.jpg'; // NASA Blue Marble, via the three-globe examples
import { PIN_COLORS, MISSION_KINDS, MISSION_CATEGORIES } from './api';

const TYPE_LABEL = { idea: 'Idea', event: 'Volunteer day', mission: 'Mission', done: 'Done' };
const DROP_ALTITUDE = 0.8; // close enough to a town to drop a pin

// Groups pins closer than `deg` degrees. Zoomed in, the threshold shrinks so
// a city's pins separate.
function cluster(pins, deg) {
    const out = [];
    for (const p of pins) {
        const near = out.find((c) => Math.abs(c.lat - p.lat) < deg && Math.abs(c.lng - p.lng) < deg);
        if (near) near.items.push(p);
        else out.push({ lat: p.lat, lng: p.lng, items: [p] });
    }
    return out;
}

// A group of different pins gets a ring that shows how much of each colour is in it.
const ringFor = (items) => {
    const share = {};
    for (const p of items) share[colorFor(p)] = (share[colorFor(p)] || 0) + 100 / items.length;
    let at = 0;
    const stops = Object.entries(share).map(([color, part]) => { const from = at; at += part; return `${color} ${from}% ${at}%`; });
    return `radial-gradient(circle closest-side, #2d3436 72%, transparent 75%), conic-gradient(${stops.join(',')})`;
};
const colorFor = (p) => (p.pin_type === 'mission' ? (MISSION_KINDS[p.kind]?.color || PIN_COLORS.mission) : PIN_COLORS[p.pin_type] || '#2d3436');
const shortDate = (d) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function kickerFor(p) {
    if (p.pin_type === 'mission') return `${MISSION_CATEGORIES[p.category]?.emoji || '✨'} ${MISSION_KINDS[p.kind]?.label || ''} mission`;
    if (p.pin_type === 'done') return `✓ Done${p.kind === 'event' ? ' · volunteer day' : ''}`;
    return TYPE_LABEL[p.pin_type];
}

function el(tag, style, text) {
    const node = document.createElement(tag);
    if (style) node.style.cssText = style;
    if (text != null) node.textContent = text;
    return node;
}

// The pin someone just dropped for a new mission: dashed, and not clickable.
function buildDraft() {
    const root = el('div', 'transform: translate(-50%, -100%); pointer-events: none;');
    root.innerHTML = `<svg width="30" height="42" viewBox="0 0 24 34" aria-hidden="true" style="display:block;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35))">
        <path d="M12 1C5.9 1 1 5.9 1 12c0 8.4 11 20.5 11 20.5S23 20.4 23 12C23 5.9 18.1 1 12 1z" fill="rgba(255,255,255,.85)" stroke="#c44a35" stroke-width="2" stroke-dasharray="3 2"/>
        <text x="12" y="16" text-anchor="middle" font-size="11" font-weight="800" fill="#c44a35">+</text></svg>`;
    root.setAttribute('aria-label', 'New mission goes here');
    return root;
}

function buildPin(c, { onSelect, onZoomTo, onHover, tips }) {
    if (c.draft) return buildDraft();
    const root = el('div', 'transform: translate(-50%, -100%); cursor: pointer; pointer-events: auto; position: relative;');
    root.setAttribute('role', 'button');
    root.tabIndex = 0;
    // Otherwise the globe under the pin counts it as a click too, and closes the list this pin just opened.
    root.onpointerdown = (e) => e.stopPropagation();
    if (c.items.length > 1) {
        const types = new Set(c.items.map((p) => p.pin_type));
        const color = types.size === 1 ? colorFor(c.items[0]) : ringFor(c.items);
        const allDone = types.size === 1 && types.has('done');
        const size = allDone ? 24 : 34;
        const bubble = el('div', `display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:50%;
            background:${color};border:2px solid #fff;color:#fff;font:800 ${allDone ? 11 : 13}px system-ui,sans-serif;box-shadow:0 4px 10px rgba(0,0,0,.35);
            opacity:${allDone ? 0.85 : 1};transform: translateY(${size / 2}px);`, allDone ? `✓${c.items.length}` : String(c.items.length));
        root.appendChild(bubble);
        root.setAttribute('aria-label', `${c.items.length} pins here. Zoom in`);
        root.onclick = () => onZoomTo(c);
        root.onkeydown = (e) => { if (e.key === 'Enter') onZoomTo(c); };
    } else {
        const p = c.items[0];
        const color = colorFor(p);
        if (p.pin_type === 'done') {
            // A small check mark sitting on the spot, quieter than live pins.
            root.style.transform = 'translate(-50%, -50%)';
            root.appendChild(el('div', `width:18px;height:18px;border-radius:50%;background:${color};border:2px solid #fff;color:#fff;opacity:.9;
                display:flex;align-items:center;justify-content:center;font:900 11px system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35);`, '✓'));
        } else {
            root.innerHTML = `<svg width="26" height="36" viewBox="0 0 24 34" aria-hidden="true" style="display:block;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35))">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 9 12 22 12 22s12-13 12-22C24 5.37 18.63 0 12 0z" fill="${color}"/>
            <circle cx="12" cy="12" r="5" fill="white"/></svg>`;
        }
        const kicker = kickerFor(p);
        root.setAttribute('aria-label', `${kicker}: ${p.title}`);
        root.onclick = () => onSelect(p);
        root.onkeydown = (e) => { if (e.key === 'Enter') onSelect(p); };
        root.onmouseenter = () => onHover(true);
        root.onmouseleave = () => onHover(false);
        if (!tips) { root.title = p.title; return root; }
        const tip = el('div', `position:absolute;bottom:42px;left:50%;transform:translateX(-50%);width:230px;background:#fff;color:#2d3436;
            border-radius:12px;border-top:4px solid ${color};padding:10px 12px;box-shadow:0 12px 30px rgba(0,0,0,.3);
            font:13px system-ui,sans-serif;opacity:0;pointer-events:none;transition:opacity .15s;text-align:left;z-index:5;`);
        tip.appendChild(el('div', `font-size:11px;font-weight:800;text-transform:uppercase;color:${color};letter-spacing:.04em;`, kicker));
        tip.appendChild(el('div', 'font-weight:800;font-size:14px;line-height:1.25;margin:2px 0 4px;', p.title));
        const bits = p.pin_type === 'done'
            ? [p.city, p.reward, p.starts_at ? shortDate(p.starts_at) : null].filter(Boolean)
            : [p.city, p.reward, p.spots_left != null && p.pin_type !== 'idea' ? `${p.spots_left} spots left` : null,
                p.starts_at ? shortDate(p.starts_at) : null].filter(Boolean);
        if (bits.length) tip.appendChild(el('div', 'color:#636e72;font-size:12px;', bits.join(' · ')));
        root.appendChild(tip);
        root.onmouseenter = () => { tip.style.opacity = '1'; root.style.zIndex = '10'; onHover(true); };
        root.onmouseleave = () => { tip.style.opacity = '0'; root.style.zIndex = ''; onHover(false); };
    }
    return root;
}

export default function MissionGlobe({ pins, onSelect, focus, height = 560, draft = null, onDropPin = null, onZoomChange = null, start = null, zoomLabels = null, onList = null }) {
    const globeRef = useRef();
    const boxRef = useRef();
    const [width, setWidth] = useState(800);
    const [altitude, setAltitude] = useState(2.2);
    const altRef = useRef(2.2);
    const [picked, setPicked] = useState(null); // a cluster too tight to split: list its pins
    const touched = useRef(false);
    const listening = useRef(false);
    // No spinning for people who asked for less motion, here or on their device.
    const still = useLessMotion();
    const inPage = !!zoomLabels;
    const zoom = (by) => globeRef.current?.pointOfView({ altitude: Math.min(3, Math.max(0.1, altRef.current * by)) }, 400);

    useEffect(() => { if (start && !focus) globeRef.current?.pointOfView(start); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Scrolled out of view, the globe stops drawing: it would only drain the battery.
    useEffect(() => {
        const box = boxRef.current;
        if (!box) return undefined;
        const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => {
            if (e.isIntersecting) globeRef.current?.resumeAnimation(); else globeRef.current?.pauseAnimation();
        }) : null;
        io?.observe(box);
        const wheel = (e) => { if (!e.ctrlKey) e.stopPropagation(); }; // ctrl + wheel is also a trackpad pinch
        if (inPage) box.addEventListener('wheel', wheel, { capture: true, passive: true });
        return () => { io?.disconnect(); box.removeEventListener('wheel', wheel, { capture: true }); };
    }, [inPage]);

    useEffect(() => {
        const measure = () => { if (boxRef.current) setWidth(boxRef.current.clientWidth); };
        measure();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        if (ro && boxRef.current) ro.observe(boxRef.current);
        else window.addEventListener('resize', measure);
        return () => { if (ro) ro.disconnect(); else window.removeEventListener('resize', measure); };
    }, []);

    useEffect(() => {
        const g = globeRef.current;
        if (!g) return;
        const controls = g.controls();
        // Turn slowly until someone touches it; never for people who prefer less motion.
        controls.autoRotate = !focus && !still && !touched.current;
        controls.autoRotateSpeed = 0.35;
        if (!listening.current) {
            listening.current = true;
            // Phones: a swipe up or down over the globe scrolls the page (the
            // controls set touch-action: none); a sideways swipe still turns it.
            const canvas = g.renderer?.()?.domElement;
            if (canvas) canvas.style.touchAction = 'pan-y';
            controls.addEventListener('start', () => { touched.current = true; controls.autoRotate = false; });
        }
        if (focus) g.pointOfView({ lat: focus.lat, lng: focus.lng, altitude: focus.altitude ?? 0.2 }, 1500);
        else if (start && altRef.current < 1.5) g.pointOfView({ altitude: start.altitude }, 1200);
        setPicked(null);
    }, [focus, still, start]);

    // Cluster less as you zoom in (altitude 2.5 = whole Earth, 0.2 = a city).
    // About 60 px on screen at any zoom.
    const bucket = Math.max(0.05, Math.round(altitude * 3 * 20) / 20);
    const points = useMemo(() => {
        // Done check marks cluster on their own, so a live count never includes past work.
        const out = [...cluster(pins.filter((p) => p.pin_type !== 'done'), bucket), ...cluster(pins.filter((p) => p.pin_type === 'done'), bucket)];
        if (draft) out.push({ lat: draft.lat, lng: draft.lng, items: [], draft: true });
        return out;
    }, [pins, bucket, draft]);

    const handlers = useMemo(() => ({
        // It holds still from then on, so the pin they are reading about stays in view.
        onSelect: (p) => { touched.current = true; if (globeRef.current) globeRef.current.controls().autoRotate = false; onSelect(p); },
        // Zoom into a cluster; once zoomed all the way in, or when its pins share one spot, list what's there.
        onZoomTo: (c) => {
            if (altRef.current <= 0.26 || c.items.every((p) => Math.abs(p.lat - c.lat) < 0.05 && Math.abs(p.lng - c.lng) < 0.05)) { if (onList) onList(c.items); else setPicked(c); return; }
            globeRef.current?.pointOfView({ lat: c.lat, lng: c.lng, altitude: Math.max(0.2, altRef.current / 3) }, 900);
        },
        tips: !inPage,
        onHover: (on) => { const g = globeRef.current; if (g && !touched.current && !still) g.controls().autoRotate = !on && !focus; },
    }), [onSelect, onList, inPage, focus, still]);

    return (
        // Always left to right: the pins are placed from the left edge, so in Arabic they would land outside the box.
        <div ref={boxRef} dir="ltr" style={{ width: '100%', height, position: 'relative', ...(inPage ? {} : { borderRadius: 20, overflow: 'hidden', background: 'radial-gradient(circle at 50% 40%, #0b1a33, #020409 70%)' }) }}>
            {/* On Home the picture is cut to a circle, so zoomed in it still sits on the page like a globe.
                Isolated, because pins carry a z-index each and would show through the list of pins. */}
            <div style={{ isolation: 'isolate', ...(inPage ? { clipPath: 'circle()' } : {}) }}>
            <Globe
                ref={globeRef}
                // The opening spin would leave pins hidden when nothing moves after it, and less motion means no spin.
                animateIn={!still}
                width={width}
                height={height}
                backgroundColor="rgba(0,0,0,0)"
                globeImageUrl={earthDay}
                atmosphereColor="#87CEEB"
                atmosphereAltitude={0.15}
                htmlElementsData={points}
                htmlLat="lat"
                htmlLng="lng"
                htmlAltitude={() => 0.005}
                htmlElement={(c) => buildPin(c, handlers)}
                onGlobeClick={({ lat, lng }) => {
                    setPicked(null);
                    onList?.([]);
                    if (onDropPin && altRef.current <= DROP_ALTITUDE) onDropPin({ lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 });
                }}
                onZoom={(pov) => {
                    altRef.current = pov?.altitude ?? 2.2;
                    const a = Math.round(altRef.current * 20) / 20;
                    setAltitude((prev) => (prev === a ? prev : a));
                    onZoomChange?.(altRef.current <= DROP_ALTITUDE);
                }}
            />
            </div>
            {inPage && (
                <div className="jf-zoom">
                    {[[0.55, '+'], [1.8, '−']].map(([by, sign], i) => (
                        <button key={sign} type="button" onClick={() => zoom(by)} aria-label={zoomLabels[i]} title={zoomLabels[i]}>{sign}</button>
                    ))}
                </div>
            )}
            {picked && (
                <div role="dialog" aria-label="Pins here" style={{ position: 'absolute', right: 12, top: 12, width: 260, maxHeight: height - 24, overflowY: 'auto',
                    background: '#fff', color: '#2d3436', borderRadius: 12, boxShadow: '0 12px 30px rgba(0,0,0,.35)', padding: '0.6rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong style={{ fontSize: 13 }}>{picked.items.length} here</strong>
                        <button type="button" onClick={() => setPicked(null)} aria-label="Close" style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>×</button>
                    </div>
                    {picked.items.map((p) => (
                        <button key={`${p.pin_type}-${p.id}`} type="button" onClick={() => { setPicked(null); onSelect(p); }}
                            style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', borderLeft: `4px solid ${colorFor(p)}`, background: '#f8f9fa',
                                borderRadius: 8, padding: '6px 8px', marginBottom: 6, cursor: 'pointer', fontFamily: 'inherit' }}>
                            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: '#636e72' }}>
                                {kickerFor(p)}{p.reward ? ` · ${p.reward}` : ''}
                            </div>
                            <div style={{ fontSize: 13, fontWeight: 700 }}>{p.title}</div>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
