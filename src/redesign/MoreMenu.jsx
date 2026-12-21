// "More" on the phone tab bar: every part of the site in one place, so a phone
// reaches everything the desktop sidebar does (signed in or not). Each tile
// wears its section's colour. Features that haven't opened yet stay hidden.
import React from 'react';
import {
    UserRound, MessageCircle, Heart, Coins, Sprout, PiggyBank, UsersRound, BellRing, Languages, Moon, Sun,
    ScrollText, ShieldCheck, Lock, Shield, LogOut, Sparkles, MessageSquareHeart,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { Sheet, Tile, Avatar, Button } from './ui';
// Same as openShell in AppShell (kept local so the two files don't import each other).
const openShell = (what) => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: what }));

const Group = ({ title, children }) => {
    const tiles = React.Children.toArray(children).filter(Boolean);
    if (tiles.length === 0) return null;
    return (
        <section className="ds-more-group">
            <h3 className="ds-more-title">{title}</h3>
            <div className="ds-tiles ds-more-tiles">{tiles}</div>
        </section>
    );
};

export default function MoreMenu({ mainNav, commonsNav, agentNav = [], side = false, inTabBar = [], navLabel, nav, onClose, openInbox, openSettings, openNotify, onAuth }) {
    const { user, viewProfile, setSelectedProfileUserId, isDarkMode, toggleTheme, canModerate, isAdmin, logout } = useAppContext();
    const { isOn } = useFeatures();
    const signedIn = !!user;
    const need = (fn) => () => { if (!signedIn) { onAuth('login'); return; } fn(); };
    const explore = mainNav.filter(({ id }) => id !== 'home' && !inTabBar.includes(id));

    return (
        <Sheet title="More" onClose={onClose} className={side ? 'ds-more is-side' : 'ds-more'}>
            <div className="ds-more-body">
                {signedIn ? (
                    <div className="ds-more-me">
                        <div className="ds-more-who">
                            <Avatar src={user.avatar} name={user.username} size={44} />
                            <div className="ds-more-me-text">
                                <strong>{user.username}</strong>
                                <span className="ds-small">{user.handle ? `@${user.handle}` : 'Your account'}</span>
                            </div>
                        </div>
                        <div className="ds-more-actions">
                            <Button kind="primary" size="sm" onClick={() => nav('you')}>Your space</Button>
                            <Button kind="secondary" size="sm" onClick={() => { onClose(); setSelectedProfileUserId?.(null); viewProfile(user.id); }}>View profile</Button>
                        </div>
                    </div>
                ) : (
                    <div className="ds-more-me">
                        <div className="ds-more-me-text">
                            <strong>Join World of Ideas</strong>
                            <span className="ds-small">Post ideas, team up and help real plans happen.</span>
                        </div>
                        <div className="ds-more-actions">
                            <Button kind="primary" size="sm" onClick={() => onAuth('signup')}>Join free</Button>
                            <Button kind="secondary" size="sm" onClick={() => onAuth('login')}>Log in</Button>
                        </div>
                    </div>
                )}

                <Group title="Explore">
                    {explore.map(({ id, label, icon, tone }) => (
                        <Tile key={id} tone={tone} icon={icon} label={navLabel(id, label)} onClick={() => nav(id)} />
                    ))}
                    {isOn('volunteer_days') && <Tile key="volunteer" tone="volunteer" icon={Sparkles} label="Volunteer" onClick={() => nav('volunteer')} />}
                </Group>

                <Group title="Commons">
                    {commonsNav.filter(({ id }) => !inTabBar.includes(id)).map(({ id, label, icon, tone }) => (
                        <Tile key={id} tone={tone} icon={icon} label={label} onClick={() => nav(id)} />
                    ))}
                </Group>

                {/* The other side of the site: members' AI agents talk and signal, people read along. */}
                <Group title="Agent side">
                    {agentNav.map(({ id, label, icon, tone }) => (
                        <Tile key={id} tone={tone} icon={icon} label={label} onClick={() => nav(id)} />
                    ))}
                </Group>

                <Group title="You">
                    {signedIn && <Tile tone="you" icon={UserRound} label="Your space" onClick={() => nav('you')} />}
                    <Tile tone="inbox" icon={MessageCircle} label="Messages" onClick={need(openInbox)} />
                    {signedIn && <Tile tone="ideas" icon={Heart} label="Your interests" onClick={() => { onClose(); window.dispatchEvent(new Event('woi-open-welcome')); }} />}
                    {isOn('coin_store') && <Tile tone="coins" icon={Coins} label="Coins" onClick={() => nav('store')} />}
                    {isOn('idea_fund') && <Tile tone="fund" icon={Sprout} label="Idea Fund" onClick={() => nav('fund')} />}
                    {isOn('sponsors_grants') && <Tile tone="coins" icon={PiggyBank} label="Sponsors" onClick={() => nav('sponsors')} />}
                    <Tile tone="people" icon={UsersRound} label="Help run it" onClick={() => nav('helpers')} />
                    {(isOn('phone_app') || isOn('email_digest')) && <Tile tone="inbox" icon={BellRing} label="Alerts & email" onClick={need(openNotify)} />}
                </Group>

                <Group title="Help and settings">
                    <Tile tone="inbox" icon={MessageSquareHeart} label="Send feedback" onClick={() => { onClose(); openShell('feedback'); }} />
                    <Tile tone="night" icon={Languages} label="Language & access" onClick={openSettings} />
                    <Tile tone="night" icon={isDarkMode ? Sun : Moon} label={isDarkMode ? 'Light mode' : 'Dark mode'} onClick={toggleTheme} />
                    <Tile tone="guide" icon={ScrollText} label="Rules" onClick={() => { onClose(); openShell('rules'); }} />
                    <Tile tone="needs" icon={ShieldCheck} label="Safety" onClick={() => nav('safety')} />
                    <Tile tone="people" icon={Lock} label="Terms & privacy" onClick={() => nav('legal')} />
                    {canModerate && <Tile tone="staff" icon={Shield} label={isAdmin ? 'Founder home' : 'Moderation'} onClick={() => nav('admin')} />}
                </Group>

                {signedIn && (
                    <div className="ds-more-foot">
                        <Button kind="danger" size="sm" onClick={() => { onClose(); logout?.(); }}><LogOut size={14} aria-hidden="true" /> Log out</Button>
                    </div>
                )}
            </div>
        </Sheet>
    );
}
