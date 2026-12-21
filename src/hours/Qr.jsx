// A QR code drawn in the page, so nothing is sent to an outside service.
import React, { useMemo } from 'react';
import qrcode from 'qrcode-generator';

export default function Qr({ text, size = 160 }) {
    const { path, n } = useMemo(() => {
        const qr = qrcode(0, 'M');
        qr.addData(text);
        qr.make();
        const count = qr.getModuleCount();
        let d = '';
        for (let r = 0; r < count; r += 1) for (let c = 0; c < count; c += 1) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
        return { path: d, n: count + 8 };
    }, [text]);
    return (
        <svg className="hc-qr" width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" aria-hidden="true">
            <rect width={n} height={n} fill="#fff" /><path d={path} fill="#000" />
        </svg>
    );
}
