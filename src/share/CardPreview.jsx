import React, { useEffect, useRef, useState } from 'react';
import { buildCardTree, CARD_WIDTH, CARD_HEIGHT } from './cardTemplate';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/fraunces/latin-700.css';

const SVG_TAGS = new Set(['svg', 'path', 'circle', 'line', 'polyline', 'polygon', 'rect', 'ellipse']);

// Turns a satori element tree into React DOM, so the in-app preview is the
// same design the server renders into the PNG.
const toReact = (node, key) => {
    if (node === null || node === undefined || node === false) return null;
    if (typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) return node.map((child, i) => toReact(child, i));
    const { style = {}, children, ...rest } = node.props || {};
    const domStyle = { boxSizing: 'content-box', margin: 0, ...style };
    if (style.lineClamp) {
        delete domStyle.lineClamp;
        Object.assign(domStyle, {
            display: '-webkit-box', WebkitLineClamp: style.lineClamp, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        });
    }
    if (node.type === 'img') {
        return <img key={key} alt="" draggable={false} {...rest} style={domStyle} />;
    }
    // Badge pictures are inline SVG: their shapes need their attributes (d, cx, points...).
    if (SVG_TAGS.has(node.type)) {
        return React.createElement(node.type, { key, ...rest, style: node.type === 'svg' ? domStyle : undefined }, toReact(children));
    }
    return React.createElement(node.type, { key, style: domStyle }, toReact(children));
};

export default function CardPreview({ kind, data, origin, colorway, type, radius = 16 }) {
    const wrapRef = useRef(null);
    const [scale, setScale] = useState(0.4);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return undefined;
        const update = () => setScale(Math.max(0.1, el.clientWidth / CARD_WIDTH));
        update();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const tree = buildCardTree({ kind, data, origin, colorway, type });

    return (
        <div
            ref={wrapRef}
            aria-label="Preview of the card people will see"
            style={{
                position: 'relative', width: '100%', aspectRatio: `${CARD_WIDTH} / ${CARD_HEIGHT}`,
                borderRadius: radius, overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,0.35)',
                border: '1px solid rgba(255,255,255,0.08)', background: '#09090F',
                fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif",
            }}
        >
            <div style={{
                position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT,
                transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: 'none',
            }}>
                {toReact(tree)}
            </div>
        </div>
    );
}
