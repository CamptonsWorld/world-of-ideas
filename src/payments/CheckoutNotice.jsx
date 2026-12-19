import React, { useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { consumeCheckoutResult } from './checkout';

// Shown when Stripe sends someone back. The coins arrive by webhook, usually
// within a few seconds, so this re-reads the wallet a few times.
const CheckoutNotice = () => {
    const { user, refreshWallet } = useAppContext();
    const [result] = useState(() => consumeCheckoutResult());
    const [visible, setVisible] = useState(!!result);
    const [message, setMessage] = useState(
        result === 'success' ? 'Payment received. Adding your coins…' : 'Checkout cancelled. You were not charged.'
    );

    useEffect(() => {
        if (result !== 'success' || !user?.id || !refreshWallet) return undefined;
        let stopped = false;
        const startCoins = Number(user.coins || 0);
        const startTier = user.tier;
        let tries = 0;
        const tick = async () => {
            if (stopped) return;
            tries += 1;
            const fresh = await refreshWallet();
            if (fresh && (Number(fresh.coins) !== startCoins || fresh.tier !== startTier)) {
                setMessage(`All set! Your balance is now ${Number(fresh.coins).toLocaleString()} coins.`);
                return;
            }
            if (tries < 10) setTimeout(tick, 2000);
            else setMessage('Payment received. Your coins can take a minute to appear; refresh if you don’t see them.');
        };
        tick();
        return () => { stopped = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [result, user?.id]);

    useEffect(() => {
        if (!visible) return undefined;
        const t = setTimeout(() => setVisible(false), 12000);
        return () => clearTimeout(t);
    }, [visible, message]);

    if (!visible) return null;
    return (
        <div role="status" onClick={() => setVisible(false)} style={{
            position: 'fixed', bottom: '1.5rem', left: '50%', transform: 'translateX(-50%)', zIndex: 3000,
            background: result === 'success' ? '#00b894' : '#636e72', color: '#fff', padding: '0.9rem 1.4rem',
            borderRadius: '14px', boxShadow: '0 10px 30px rgba(0,0,0,0.25)', fontWeight: 700, maxWidth: '90vw', cursor: 'pointer'
        }}>
            {message}
        </div>
    );
};

export default CheckoutNotice;
