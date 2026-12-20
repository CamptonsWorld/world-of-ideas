import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { useFeature } from '../../features';

// Small coin controls shared by idea pages, cards and comments. All coin moves
// run in the database (tip_user, boost_idea); these only ask and show the result.

const TIP_AMOUNTS = [1, 5, 10, 25];
export const BOOST_COST = 5;

const pillStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    background: 'none',
    border: 'none',
    padding: 0,
    cursor: 'pointer',
    color: 'inherit',
    font: 'inherit',
};

const useFlash = () => {
    const [message, setMessage] = useState(null);
    const timer = useRef(null);
    useEffect(() => () => clearTimeout(timer.current), []);
    const flash = (text, tone = 'ok') => {
        clearTimeout(timer.current);
        setMessage({ text, tone });
        timer.current = setTimeout(() => setMessage(null), 3500);
    };
    return [message, flash];
};

const Flash = ({ message }) => (message ? (
    <span
        role="status"
        style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            color: message.tone === 'error' ? '#d63031' : '#00b894',
            whiteSpace: 'nowrap',
        }}
    >
        {message.text}
    </span>
) : null);

// Coins open in a later launch wave: every coin control below stays hidden
// until the "Coins and plans" switch (coin_store) is on. Staff see them when
// the switch is set to "staff".
export const CoinBalance = ({ onClick }) => {
    const { user } = useAppContext();
    const coinsOpen = useFeature('coin_store');
    if (!user || !coinsOpen) return null;
    const balance = Number(user.coins ?? user.cash ?? 0) || 0;
    return (
        <button
            type="button"
            onClick={onClick}
            title="Your coins"
            style={{
                ...pillStyle,
                background: 'var(--bg-pill)',
                border: '1px solid var(--color-border)',
                borderRadius: '30px',
                padding: '3px 10px',
                marginRight: '0.4rem',
                fontWeight: 600,
                fontSize: '0.85rem',
                color: 'var(--color-text-main)',
            }}
        >
            <span aria-hidden="true" style={{ fontSize: '0.8rem' }}>🪙</span>
            <span>{balance.toLocaleString()}</span>
        </button>
    );
};

// "Tip" opens a row of amounts; picking one sends that many coins to recipientId.
export const TipButton = ({ recipientId, recipientName, compact = false }) => {
    const { user, tipUser } = useAppContext();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, flash] = useFlash();
    const coinsOpen = useFeature('coin_store');

    if (!coinsOpen || !user || !recipientId || recipientId === user.id) return null;

    const send = async (amount) => {
        if (busy) return;
        setBusy(true);
        const result = await tipUser(recipientId, amount);
        setBusy(false);
        setOpen(false);
        if (result?.success) flash(`Sent ${amount} ${amount === 1 ? 'coin' : 'coins'}${recipientName ? ` to ${recipientName}` : ''}`);
        else flash(result?.reason || 'Tip failed', 'error');
    };

    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }} onClick={(e) => e.stopPropagation()}>
            <button type="button" style={pillStyle} onClick={() => setOpen((v) => !v)} title={recipientName ? `Tip ${recipientName}` : 'Tip'}>
                <span aria-hidden="true">🪙</span>{!compact && <span>Tip</span>}
            </button>
            {open && TIP_AMOUNTS.map((amount) => (
                <button
                    key={amount}
                    type="button"
                    disabled={busy}
                    onClick={() => send(amount)}
                    style={{
                        ...pillStyle,
                        border: '1px solid var(--color-border)',
                        borderRadius: '10px',
                        padding: '1px 7px',
                        fontSize: '0.75rem',
                        opacity: busy ? 0.5 : 1,
                    }}
                >
                    {amount}
                </button>
            ))}
            <Flash message={message} />
        </span>
    );
};

// Spends BOOST_COST coins to push an idea up the trending feed.
export const BoostButton = ({ ideaId, compact = false }) => {
    const { user, boostIdea } = useAppContext();
    const [busy, setBusy] = useState(false);
    const [message, flash] = useFlash();
    const coinsOpen = useFeature('coin_store');

    if (!coinsOpen || !user || !ideaId || String(ideaId).startsWith('local_')) return null;

    const boost = async (e) => {
        e.stopPropagation();
        if (busy) return;
        setBusy(true);
        const result = await boostIdea(ideaId);
        setBusy(false);
        if (result?.success) flash('Boosted');
        else flash(result?.reason || 'Boost failed', 'error');
    };

    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }} onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                onClick={boost}
                disabled={busy}
                title={`Boost for ${BOOST_COST} coins`}
                style={{ ...pillStyle, opacity: busy ? 0.5 : 1 }}
            >
                <span aria-hidden="true">🚀</span>{!compact && <span>Boost · {BOOST_COST}</span>}
            </button>
            <Flash message={message} />
        </span>
    );
};
