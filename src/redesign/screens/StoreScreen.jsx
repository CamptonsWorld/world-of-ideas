// Coins and plans as a page: balance first, then top-ups, then plans.
import React, { useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { COIN_PACK_IDS, PLAN_IDS, startCheckout } from '../../payments/checkout';
import { Coins } from 'lucide-react';
import { Page, PageHeader, Section, Card, Button, Chip, Notice, compact, go } from '../ui';
import { openShell } from '../AppShell';
import { useFeatures } from '../../features';

const PACKS = [
    { amount: 300, price: '$4.99', bonus: 50, featured: true },
    { amount: 700, price: '$9.99', bonus: 150 },
    { amount: 2000, price: '$24.99', bonus: 500 },
];
const PLANS = [
    { name: 'Free', price: '$0', points: ['Post unlimited ideas', 'Vote, comment and join clubs', '100 welcome coins'] },
    { name: 'Pro', price: '$6.99', per: '/mo', featured: true, points: ['600 coins every month', '3 boosts a month', 'Pro badge', 'Create and lead clubs'] },
    { name: 'Visionary', price: '$21.99', per: '/mo', points: ['2,500 coins every month', '10 boosts a month', 'Visionary badge', 'Audience insights'] },
];

const PLAN_TONES = { Free: 'night', Pro: 'you', Visionary: 'staff' };

const StoreScreen = () => {
    const { user, setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    const [busy, setBusy] = useState(null);
    const [notice, setNotice] = useState('');
    const buy = async (itemId) => {
        if (!user) { openShell('signup'); return; }
        if (busy) return;
        setBusy(itemId);
        const res = await startCheckout(itemId);
        if (!res.ok) { setBusy(null); setNotice(res.reason || 'Checkout could not start. Please try again.'); }
    };
    const plan = String(user?.tier || 'Free').toLowerCase();

    return (
        <Page>
            <PageHeader icon={Coins} title="Coins and plans" subtitle="Coins let you tip people, back ideas and boost them in the feed. Every coin is tracked in a ledger you can trust." />

            <Card style={{ display: 'flex', alignItems: 'center', gap: 'var(--s4)', flexWrap: 'wrap', background: 'linear-gradient(135deg, var(--gold-soft), var(--surface))' }}>
                <div style={{ fontSize: 40 }} aria-hidden="true">🪙</div>
                <div style={{ flex: 1, minWidth: 160 }}>
                    <div className="ds-stat-label">Your balance</div>
                    <div className="ds-stat-value" style={{ fontSize: 'var(--t-3xl)' }}>{user ? compact(user.coins) : '—'}</div>
                </div>
                <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                    <Chip hue="you">Tip a person</Chip><Chip hue="needs">Back an idea</Chip><Chip hue="ideas">Boost for 5 coins</Chip>
                </div>
            </Card>

            {isOn('money_page') && (
                <p className="ds-small" style={{ margin: 'var(--s3) 0 0' }}>
                    Coins are store credit and can't be cashed out. Each month, part of what members spend on coins goes to the Idea Fund as a gift from World of Ideas.{' '}
                    <button type="button" className="ds-link" onClick={() => go(setCurrentPage, 'money')}>See where the money goes</button>
                </p>
            )}

            <Section title="Top up">
                <div className="ds-grid is-fit" style={{ '--min': '140px' }}>
                    {PACKS.map((p) => (
                        <button key={p.amount} type="button" className={`ds-pack${p.featured ? ' is-featured' : ''}`} disabled={!!busy} onClick={() => buy(COIN_PACK_IDS[p.amount])}>
                            {p.featured && <span className="ds-pack-flag"><Chip tone="gold">Best value</Chip></span>}
                            <span className="ds-stat-value">{p.amount.toLocaleString()}</span>
                            <span className="ds-small">{p.bonus ? `+${p.bonus} bonus` : 'coins'}</span>
                            <span className="ds-h3" style={{ marginTop: 6 }}>{busy === COIN_PACK_IDS[p.amount] ? 'Opening…' : p.price}</span>
                        </button>
                    ))}
                </div>
            </Section>

            <Section title="Plans">
                <div className="ds-grid is-fit" style={{ '--min': '240px' }}>
                    {PLANS.map((p) => {
                        const current = plan === p.name.toLowerCase();
                        return (
                            <Card key={p.name} className={`ds-plan is-toned${p.featured ? ' is-featured' : ''}`} data-tone={PLAN_TONES[p.name]}>
                                <div className="ds-row" style={{ justifyContent: 'space-between' }}>
                                    <h3 className="ds-h3">{p.name}</h3>
                                    {p.featured && <Chip tone="brand">Most popular</Chip>}
                                </div>
                                <div className="ds-price">{p.price}<small>{p.per || ''}</small></div>
                                <ul>{p.points.map((x) => <li key={x}>{x}</li>)}</ul>
                                {current ? <Button kind="secondary" block disabled>Your plan</Button>
                                    : p.name === 'Free' ? null
                                        : <Button kind="primary" block disabled={!!busy} onClick={() => buy(PLAN_IDS[p.name])}>{busy === PLAN_IDS[p.name] ? 'Opening…' : `Get ${p.name}`}</Button>}
                            </Card>
                        );
                    })}
                </div>
                <p className="ds-small" style={{ marginTop: 'var(--s3)' }}>Payments go through Stripe. You can cancel a plan any time.</p>
            </Section>
            <Notice text={notice} onClose={() => setNotice('')} />
        </Page>
    );
};

export default StoreScreen;
