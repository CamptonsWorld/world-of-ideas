// "Where the money goes": the public report on the site's own money (coin sales,
// plans, sponsor spots), how each month is split, and how coin money reaches the
// Idea Fund. Gifts to the Idea Fund have their own ledger on the fund page.
import React, { useEffect, useState } from 'react';
import { Landmark, Sprout, Server, UserRound, PiggyBank, CheckCircle2, Clock } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { Page, PageHeader, Section, Card, Chip, Stat, Empty, Button, go } from '../redesign/ui';
import { dollars } from '../fund/fundApi';
import { loadMoney, pct, monthName, packExample } from './moneyApi';
import './money.css';

const COST_LABELS = { hosting: 'Hosting', ai: 'AI', tools: 'Tools', people: 'People', legal_accounting: 'Legal and accounting', other: 'Other' };

const Split = ({ policy }) => (
    <ol className="money-split">
        <li><strong>{pct(policy.coin_match_bps)} to the Idea Fund</strong>, as a gift from World of Ideas. We call it the Coin Match.</li>
        <li><strong>Running costs</strong>: hosting, AI, tools and anyone paid to run the site.</li>
        <li><strong>{pct(policy.founder_share_bps)} founder share</strong>, paid only once the first two are covered.</li>
        <li><strong>A reserve</strong> of {Number(policy.reserve_months)} months of running costs, so the site survives a slow month.</li>
        <li><strong>Anything above that</strong>: {pct(policy.surplus_founder_bps)} to the founder and {pct(10000 - policy.surplus_founder_bps)} to the Idea Fund.</li>
    </ol>
);

const MonthCard = ({ m }) => {
    const costs = Object.entries(m.costs || {}).filter(([, v]) => v > 0);
    return (
        <Card className="money-month">
            <div className="ds-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--s2)' }}>
                <h3 className="ds-h3">{monthName(m.month)}</h3>
                {m.to_fund_owed_cents > 0 && (m.fund_confirmed
                    ? <Chip tone="go"><CheckCircle2 size={12} aria-hidden /> Fund ledger confirms the gift</Chip>
                    : <Chip hue="needs"><Clock size={12} aria-hidden /> Gift to the fund not confirmed yet</Chip>)}
            </div>
            <div className="ds-grid is-fit" style={{ '--min': '150px', marginTop: 'var(--s3)' }}>
                <Stat label="Coin and plan sales" value={dollars(m.coin_sales_cents)} hint={`${Number(m.coins_sold).toLocaleString()} coins, ${m.purchases} purchases`} />
                <Stat label="Sponsor spots" value={dollars(m.sponsor_spots_cents)} />
                <Stat label="Card fees and refunds" value={`−${dollars(m.fees_and_refunds_cents)}`} />
                <Stat label="Net revenue" value={dollars(m.net_cents)} />
                <Stat label="Running costs" value={dollars(m.costs_cents)} hint={costs.map(([k, v]) => `${COST_LABELS[k]} ${dollars(v)}`).join(' · ') || 'none'} />
                <Stat label="To the Idea Fund" value={dollars(m.to_fund_owed_cents)} hint={`${dollars(m.to_fund_sent_cents)} sent so far`} />
                <Stat label="Founder share" value={dollars(m.founder_owed_cents)} hint={`${dollars(m.founder_paid_cents)} paid so far`} />
                <Stat label="Reserve after" value={dollars(m.reserve_after_cents)} hint={`${m.reserve_change_cents >= 0 ? '+' : '−'}${dollars(Math.abs(m.reserve_change_cents))} this month`} />
            </div>
            {m.note ? <p className="ds-small" style={{ marginTop: 'var(--s3)' }}>{m.note}</p> : null}
        </Card>
    );
};

export default function MoneyPage() {
    const { setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        loadMoney().then(setData).catch((e) => setError(e.message));
    }, []);

    if (error) return <Page><p role="alert">Could not load the money report: {error}</p></Page>;
    if (!data?.policy) return <Page><p className="ds-small">Loading…</p></Page>;
    const { policy, months = [], totals = {}, open } = data;
    const ex = packExample(999, policy);

    return (
        <Page className="money-page">
            <PageHeader icon={Landmark} title="Where the money goes"
                subtitle="World of Ideas keeps two kinds of money apart: gifts, which belong to the Idea Fund, and the site's own revenue, which keeps the site running. This page shows the site's side, month by month." />

            <div className="ds-grid is-fit" style={{ '--min': '260px' }}>
                <Card tone="fund">
                    <h3 className="ds-h3"><Sprout size={16} aria-hidden /> Gifts go to the Idea Fund</h3>
                    <p>Donations and sponsor grants go to the fund, held by a nonprofit fiscal sponsor. World of Ideas takes no cut, and every dollar in and out is listed on the fund's own page.</p>
                    {isOn('idea_fund') && <Button kind="secondary" onClick={() => go(setCurrentPage, 'fund')}>Open the Idea Fund</Button>}
                </Card>
                <Card tone="coins">
                    <h3 className="ds-h3"><Server size={16} aria-hidden /> Site revenue keeps the site running</h3>
                    <p>Coin packs, plans and labelled sponsor spots are paid to the company that runs World of Ideas. Each month, its revenue after card fees and refunds is split in this order:</p>
                    <Split policy={policy} />
                </Card>
            </div>

            <Section title="What coins are">
                <Card>
                    <ul className="money-list">
                        <li>Coins are store credit for doing things here: backing ideas, mission bounties, tips and boosts.</li>
                        <li>They can't be cashed out, sold back or turned into dollars, and they never buy votes or grant decisions.</li>
                        <li>Coins put behind an idea stay with that idea. Its team can only spend them on the idea: bounties, and thank-yous to people whose work was confirmed.</li>
                        <li>Coin money reaches real grants through the Coin Match. Of a {dollars(ex.cents, { exact: true })} pack, about {dollars(ex.fee, { exact: true })} is the card fee and about {dollars(ex.toFund, { exact: true })} goes to the Idea Fund.</li>
                        <li>Buying coins is for members 18 and over, up to {dollars(policy.daily_buy_cap_cents)} a day and {dollars(policy.monthly_buy_cap_cents)} in 30 days.</li>
                    </ul>
                </Card>
            </Section>

            <Section title="Month by month">
                {!open ? (
                    <Empty icon="🗓️" title="The first report comes out after the first month of sales">Coins and sponsor spots are not on sale yet.</Empty>
                ) : months.length === 0 ? (
                    <Empty icon="🗓️" title="No month has closed yet">Each month is added here once its books are closed.</Empty>
                ) : (
                    <>
                        <div className="ds-grid is-fit" style={{ '--min': '200px', marginBottom: 'var(--s4)' }}>
                            <Stat icon={Sprout} label="Sent to the Idea Fund" value={dollars(totals.to_fund_sent_cents)} hint={`over ${totals.months_closed} months`} />
                            <Stat icon={UserRound} label="Paid to the founder" value={dollars(totals.founder_paid_cents)} />
                            <Stat icon={PiggyBank} label="Reserve now" value={dollars(months[0]?.reserve_after_cents)} />
                        </div>
                        <div className="money-months">
                            {months.map((m) => <MonthCard key={m.month} m={m} />)}
                        </div>
                    </>
                )}
            </Section>
        </Page>
    );
}
