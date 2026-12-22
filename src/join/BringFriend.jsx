// "Bring one friend": a ready message with a link, to send however they like.
import React, { useState } from 'react';
import { Copy, MessageCircle, Send } from 'lucide-react';
import { useT } from '../i18n/index.jsx';
import { Button } from '../redesign/ui';
import './join.css';

const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

export default function BringFriend({ message, link, title, hint }) {
    const t = useT();
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try { await navigator.clipboard.writeText(`${message} ${link}`); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* the link is on screen */ }
    };
    const send = async () => {
        try { await navigator.share({ text: message, url: link }); } catch { /* they closed it */ }
    };
    return (
        <div className="jf-after-part">
            <h3 className="ds-h3">{title || t('after.friend')}</h3>
            <p className="ds-small">{hint || t('after.friendHint')}</p>
            <p className="jf-message">{message} <span dir="ltr">{link}</span></p>
            <div className="jf-after-row">
                {navigator.share ? <Button kind="primary" onClick={send}><Send size={15} aria-hidden="true" /> {t('after.send')}</Button> : null}
                {isPhone() && <a className="ds-btn ds-btn-secondary" href={`sms:?&body=${encodeURIComponent(`${message} ${link}`)}`}><MessageCircle size={15} aria-hidden="true" /> {t('after.text')}</a>}
                <Button kind={navigator.share ? 'secondary' : 'primary'} onClick={copy}><Copy size={15} aria-hidden="true" /> {copied ? t('after.copied') : t('after.copy')}</Button>
            </div>
        </div>
    );
}
