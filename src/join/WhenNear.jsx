// Draws its children only once the reader is about to reach them. The lower
// parts of Home wait like this, so opening the page stays quick (three.js alone
// is bigger than the rest of the app). `height` keeps the page from jumping.
import React, { useEffect, useRef, useState } from 'react';

export default function WhenNear({ height = 200, children }) {
    const box = useRef(null);
    const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
    useEffect(() => {
        if (near) return undefined;
        const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '600px 0px' });
        seen.observe(box.current);
        return () => seen.disconnect();
    }, [near]);
    return <div ref={box} style={near ? undefined : { minHeight: height }}>{near ? children : null}</div>;
}
