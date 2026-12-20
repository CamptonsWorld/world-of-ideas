import React, { useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { CATEGORY_LABELS, SUPPORT_LINKS, fetchTransparencyReport } from './safetyApi';

// The community rules page. The database enforces what this page says:
// supabase/migrations/20261221000000_trust_and_safety.sql. Keep them in step.
const CommunityRules = () => {
    const { setCurrentPage, user } = useAppContext();
    const go = (page) => { setCurrentPage(page); window.scrollTo(0, 0); };

    return (
        <div className="feed-container" style={{ maxWidth: '780px', margin: '0 auto', padding: '1rem 1rem 4rem', lineHeight: 1.6, color: 'var(--color-text-main)' }}>
            <h1 style={{ fontFamily: 'var(--font-title)', marginBottom: '0.3rem' }}>Community rules</h1>
            <p style={{ fontSize: '1.1rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
                Protect people, not opinions. Argue hard about ideas; never threaten, target or exploit a person.
            </p>

            <Section title="Always welcome">
                <ul>
                    <li>Disagreeing, even bluntly. Saying an idea is naive, unworkable or wrong.</li>
                    <li>Criticizing public figures, governments, companies, and World of Ideas itself, including our moderators.</li>
                    <li>Talking about hard subjects (violence, abuse, addiction, scams, extremism) to understand or fight them.</li>
                    <li>Satire, jokes and strong language that aren't aimed at hurting a real person.</li>
                    <li>Unpopular political, religious or scientific views, stated without attacking people for who they are.</li>
                </ul>
            </Section>

            <Section title="Never allowed: the account is banned on the first offense">
                <ul>
                    <li><b>Sexual content involving anyone under 18</b>, or trying to groom a young person. We also report it to the National Center for Missing &amp; Exploited Children.</li>
                    <li><b>Credible threats</b> to kill or hurt someone, or calls to attack a place or group.</li>
                    <li><b>Doxxing to harm</b>: posting someone's home address, ID numbers or bank details so others can target them.</li>
                    <li><b>Coming back after a ban</b> with a new account. Appeal instead: a different moderator reviews it.</li>
                </ul>
            </Section>

            <Section title="Not allowed: these earn a strike">
                <ul>
                    <li><b>Harassment</b>: bullying, piling on, telling someone to hurt themselves, repeated unwanted contact.</li>
                    <li><b>Hate</b>: attacking people for race, ethnicity, nationality, religion, disability, sex, gender identity or sexual orientation. Slurs aimed at people.</li>
                    <li><b>Scams</b>: asking for gift cards, wallet seed phrases or passwords; fake investments; "double your money".</li>
                    <li><b>Sexual content</b>: explicit material, or asking people for nude photos.</li>
                    <li><b>Dangerous instructions</b>: how to build weapons or explosives or make hard drugs.</li>
                    <li><b>Private information</b>: sharing someone's contact details, address or documents without their consent.</li>
                    <li><b>Impersonation</b>: pretending to be a real person or organization.</li>
                    <li><b>Voting lies</b>: wrong dates, places or ways to vote (like "vote by text"). Arguing about candidates and policies is fine.</li>
                    <li><b>Spam</b>: repeated ads, link dumps, fake engagement.</li>
                    <li><b>Stolen work</b>: posting someone else's idea or writing as your own. Forking with credit is fine.</li>
                </ul>
            </Section>

            <Section title="Money and fundraising">
                <p style={{ marginTop: 0 }}>
                    Posts can't ask for money outside World of Ideas. We can't check who gets it, scams run on urgent stories,
                    and money raised that way never shows on a public ledger. Talking about fundraising is fine.
                </p>
                <ul>
                    <li><b>No outside fundraising</b>: no GoFundMe, Kickstarter, Indiegogo, Patreon or Ko-fi links, no "Venmo, Cash App, PayPal or Zelle me", no crypto addresses, no "DM me to donate". This covers ideas, comments, club posts, chats, messages and profiles.</li>
                    <li><b>Money for an idea goes through the site</b>: apply to the Idea Fund, list a sponsor pledge, gather backing, or post a paid role for real work.</li>
                    <li><b>No investment offers</b>: no selling shares, tokens or a cut of future profits, and no promised returns.</li>
                    <li><b>No buying or selling</b> coins, accounts, votes, backing, reviews or badges.</li>
                    <li><b>Never ask a member under 18</b> for money or payment details.</li>
                    <li><b>No pay to join</b>: ideas and clubs can't charge entry fees or dues.</li>
                    <li><b>Say when you're paid</b>: if a company paid for your post, say so.</li>
                    <li><b>Personal hardship</b>: we can't check personal appeals, so moderators will point you to local help (211 in the US) instead.</li>
                </ul>
                <p>
                    The first time, a moderator removes the link and tells you why, with no strike. Doing it again earns a strike.
                    A fake cause, or pretending to be a charity, counts as a scam.
                </p>
            </Section>

            <Section title="If you're struggling">
                <p>
                    Talking about self-harm or suicide is never against the rules, and it never earns a strike. If a post suggests you might be
                    in danger, we'll privately send you support resources. People who report a worry about someone else are doing a kind thing.
                </p>
                <SupportLinks />
            </Section>

            <Section title="How enforcement works">
                <ol>
                    <li><b>Checks and reports.</b> A few narrow automatic checks look for things like direct threats, ID numbers and known scam lines. Anyone can report a post, comment, club post, chat message, or a direct message sent to them.</li>
                    <li><b>Held for review.</b> In the clearest cases (a direct threat, someone's ID number, a scam request) the post is hidden from others until a moderator checks it. You can still see it, and we tell you why. Most automatic matches are only flagged and stay up. Posts reported by several established members can also be held.</li>
                    <li><b>New accounts linked to a banned one.</b> If a new account shares a browser or email with a banned account, its posts wait for a moderator before others see them. You're told, and you can explain. Families and housemates share computers, so a person always decides.</li>
                    <li><b>A person decides.</b> Machines never delete posts or give strikes. A moderator does, and tells you which rule and why. If you reported something, we tell you what happened.</li>
                    <li><b>Strikes add up, then fade.</b> 1st strike: a warning. 2nd: 24 hours without posting. 3rd: 7 days. 4th: ban. Strikes expire after 90 days.</li>
                </ol>
                <p>We don't shadow-ban. If something of yours is hidden or removed, you're told.</p>
            </Section>

            <Section title="Appeals">
                <p>
                    You can appeal any strike within 30 days from your{' '}
                    {user ? <a href="/safety" onClick={(e) => { e.preventDefault(); go('safety'); }}>account standing page</a> : 'account standing page'}.
                    Banned accounts can appeal right after signing in. A different moderator from the one who gave the strike reviews it.
                    If they agree it was a mistake, the strike is removed and any suspension or ban is lifted.
                </p>
            </Section>

            <Section title="Emergencies">
                <p>
                    If someone is in immediate danger, call your local emergency number (911 in the US) first. We are not an emergency service,
                    and reports here can take hours to review.
                </p>
            </Section>

            <TransparencyReport />
        </div>
    );
};

const Section = ({ title, children }) => (
    <section style={{ marginTop: '2rem' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '0.4rem' }}>{title}</h2>
        {children}
    </section>
);

export const SupportLinks = () => (
    <ul style={{ paddingLeft: '1.1rem' }}>
        {SUPPORT_LINKS.map((l) => (
            <li key={l.href}><a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a></li>
        ))}
    </ul>
);

const monthLabel = (d) => new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });

// Public monthly totals: counts only, never content or names.
export const TransparencyReport = () => {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let live = true;
        fetchTransparencyReport(6).then((res) => {
            if (!live) return;
            setRows(res.rows);
            setError(res.success ? '' : 'The report could not be loaded right now.');
        });
        return () => { live = false; };
    }, []);

    const months = [...new Set((rows || []).map((r) => String(r.month).slice(0, 10)))];
    const cols = [['reports', 'Reports'], ['auto_flags', 'Auto flags'], ['removals', 'Removed'], ['strikes', 'Strikes'], ['bans', 'Bans'], ['appeals', 'Appeals'], ['overturned', 'Overturned']];

    return (
        <Section title="Transparency report">
            <p style={{ color: 'var(--color-text-muted)', marginTop: 0 }}>
                Every month we publish how many reports, automatic flags, removals, strikes and appeals there were, by rule. Counts only, never names or posts.
            </p>
            {error && <p role="alert">{error}</p>}
            {rows === null && !error && <p style={{ color: 'var(--color-text-muted)' }}>Loading…</p>}
            {rows && rows.length === 0 && !error && <p style={{ color: 'var(--color-text-muted)' }}>Nothing to report yet.</p>}
            {months.map((m) => {
                const monthRows = rows.filter((r) => String(r.month).slice(0, 10) === m);
                const total = (k) => monthRows.reduce((n, r) => n + (r[k] || 0), 0);
                return (
                    <div key={m} style={{ marginBottom: '1.2rem', overflowX: 'auto' }}>
                        <h3 style={{ fontSize: '1rem', margin: '0.6rem 0' }}>{monthLabel(m)}</h3>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem', fontVariantNumeric: 'tabular-nums' }}>
                            <thead>
                                <tr>
                                    <th style={th('left')}>Rule</th>
                                    {cols.map(([k, label]) => <th key={k} style={th('right')}>{label}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {monthRows.map((r) => (
                                    <tr key={r.category}>
                                        <td style={td('left')}>{CATEGORY_LABELS[r.category] || CATEGORY_LABELS.other}</td>
                                        {cols.map(([k]) => <td key={k} style={td('right')}>{r[k] || 0}</td>)}
                                    </tr>
                                ))}
                                <tr>
                                    <td style={{ ...td('left'), fontWeight: 700 }}>Total</td>
                                    {cols.map(([k]) => <td key={k} style={{ ...td('right'), fontWeight: 700 }}>{total(k)}</td>)}
                                </tr>
                            </tbody>
                        </table>
                    </div>
                );
            })}
        </Section>
    );
};

const th = (align) => ({ textAlign: align, padding: '0.4rem 0.5rem', borderBottom: '2px solid var(--color-border)', fontWeight: 700, whiteSpace: 'nowrap' });
const td = (align) => ({ textAlign: align, padding: '0.35rem 0.5rem', borderBottom: '1px solid var(--color-border)' });

export default CommunityRules;
