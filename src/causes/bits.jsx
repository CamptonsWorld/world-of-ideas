// Small pieces the core page, the builder and the guide share.
import React, { useRef, useState } from 'react';
import { Copy, Printer } from 'lucide-react';
import { Button } from '../redesign/ui';
import Qr from '../hours/Qr';

export function CopyBox({ label, text }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* the words are on screen */ }
    };
    const share = async () => { try { await navigator.share({ text }); } catch { /* they closed it */ } };
    return (
        <div className="cb-copy">
            {label && <p className="cb-copy-label">{label}</p>}
            <p className="cb-copy-text" dir="auto">{text}</p>
            <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                <Button size="sm" onClick={copy} aria-label={`Copy: ${label || 'this'}`}><Copy size={14} aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}</Button>
                {navigator.share && <Button size="sm" kind="ghost" onClick={share}>Send</Button>}
            </div>
        </div>
    );
}

// One page, big words, tear it off the printer. The QR code is drawn here, not by an outside service.
export function Flyer({ kit, link, print = false }) {
    const f = kit.flyer;
    const paper = useRef(null);
    // Prints a copy at the top of the page, so nothing else on screen takes up paper.
    const doPrint = () => {
        const root = document.createElement('div');
        root.className = 'cb-print-root';
        root.append(paper.current.cloneNode(true));
        document.body.append(root);
        const done = () => { root.remove(); document.body.classList.remove('cb-printing'); window.removeEventListener('afterprint', done); };
        document.body.classList.add('cb-printing');
        window.addEventListener('afterprint', done);
        window.print();
    };
    return (
        <>
            <div ref={paper} className="cb-flyer" role="img" aria-label={`Flyer: ${f.head}. ${f.why} ${f.when}.`}>
                <p className="cb-flyer-kicker">{kit.city}, let’s do this</p>
                <p className="cb-flyer-head">{f.head}</p>
                <p className="cb-flyer-why">{f.why}</p>
                <p className="cb-flyer-when">{f.when}</p>
                <div className="cb-flyer-foot">
                    <div><p><b>Bring:</b> {f.bring}</p><p>{f.ask}</p></div>
                    {link && <div className="cb-flyer-qr"><Qr text={link} size={92} /><span>Scan to join</span></div>}
                </div>
            </div>
            {print && <Button onClick={doPrint}><Printer size={15} aria-hidden="true" /> Print the flyer</Button>}
        </>
    );
}
