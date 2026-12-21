// The menu under your picture in the desktop top bar: who you're signed in as,
// the account pages people look for most, quick settings, and Sign out.
// It is a menu button: Enter, Space or a click opens it, arrow keys move,
// Escape or a click outside closes it and puts focus back on the picture.
import React, { useEffect, useId, useRef, useState } from 'react';
import { LayoutDashboard, Download, MessageCircle, Coins, Shield, Languages, BellRing, Moon, Sun, LifeBuoy, LogOut, ChevronRight, MessageSquareHeart } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useI18n } from '../i18n/index.jsx';
import { Avatar } from './ui';
import './account-menu.css';

const Row = ({ icon: Icon, label, hint, onClick, tone, danger, disabled }) => (
    <button type="button" role="menuitem" className={`ds-acct-item${danger ? ' is-danger' : ''}`} data-tone={tone} onClick={onClick} disabled={disabled}>
        <span className="ds-acct-ico" aria-hidden="true"><Icon size={17} /></span>
        <span className="ds-acct-label">{label}</span>
        {hint && <span className="ds-acct-hint">{hint}</span>}
    </button>
);

const AccountMenu = ({ nav, openInbox, openSettings, openNotify, storeOpen, alertsOpen }) => {
    const { user, logout, viewProfile, canModerate, isAdmin, isDarkMode, toggleTheme } = useAppContext();
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const boxRef = useRef(null);
    const btnRef = useRef(null);
    const menuId = useId();

    const items = () => [...(boxRef.current?.querySelectorAll('[role="menuitem"]') || [])];
    const close = (refocus = true) => { setOpen(false); if (refocus) btnRef.current?.focus({ preventScroll: true }); };

    useEffect(() => {
        if (!open) return undefined;
        items()[0]?.focus({ preventScroll: true });
        const onDown = (e) => { if (!boxRef.current?.contains(e.target)) close(false); };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!user) return null;

    const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); close(); return; }
        if (e.key === 'Tab') { close(false); return; }
        const list = items();
        const at = list.indexOf(document.activeElement);
        let next = null;
        if (e.key === 'ArrowDown') next = (at + 1) % list.length;
        if (e.key === 'ArrowUp') next = (at - 1 + list.length) % list.length;
        if (e.key === 'Home') next = 0;
        if (e.key === 'End') next = list.length - 1;
        if (next !== null) { e.preventDefault(); list[next]?.focus(); }
    };
    const onBtnKey = (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); }
    };

    // Runs a menu choice and closes the menu first, so sheets it opens get focus.
    const pick = (fn) => () => { close(false); fn(); };
    const signOut = async () => {
        setLeaving(true);
        try { await logout?.(); } finally { setLeaving(false); setOpen(false); nav('home'); }
    };

    const name = user.display_name || user.username;
    const coins = Number(user.coins ?? 0).toLocaleString();

    return (
        <div className="ds-acct ds-only-desktop" ref={boxRef} onKeyDown={open ? onKey : undefined}>
            <button type="button" ref={btnRef} className="ds-iconbtn ds-acct-btn" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
                aria-label={t('account.menu', null, 'Your account')} onClick={() => setOpen((v) => !v)} onKeyDown={onBtnKey}>
                <Avatar src={user.avatar} name={user.username} size={30} />
            </button>
            {open && (
                <div className="ds-acct-menu" id={menuId} role="menu" aria-label={t('account.menu', null, 'Your account')}>
                    <button type="button" role="menuitem" className="ds-acct-head" onClick={pick(() => viewProfile?.(user.id))}>
                        <Avatar src={user.avatar} name={user.username} size={40} />
                        <span className="ds-acct-who">
                            <b>{name}</b>
                            {user.email && <span>{user.email}</span>}
                        </span>
                        <span className="ds-acct-view">{t('account.viewProfile', null, 'View profile')} <ChevronRight size={14} aria-hidden="true" /></span>
                    </button>
                    <div className="ds-acct-sep" role="separator" />
                    <Row icon={LayoutDashboard} tone="you" label={t('nav.yourSpace')} onClick={pick(() => nav('you'))} />
                    <Row icon={MessageCircle} tone="inbox" label={t('nav.messages')} onClick={pick(openInbox)} />
                    {storeOpen && <Row icon={Coins} tone="coins" label={t('nav.coins')} hint={`🪙 ${coins}`} onClick={pick(() => nav('store'))} />}
                    {canModerate && <Row icon={Shield} tone="staff" label={isAdmin ? t('nav.founderHome') : t('nav.moderation')} onClick={pick(() => nav('admin'))} />}
                    <div className="ds-acct-sep" role="separator" />
                    <Row icon={Languages} tone="night" label={t('settings.title')} onClick={pick(openSettings)} />
                    {alertsOpen && <Row icon={BellRing} tone="inbox" label={t('account.alerts', null, 'Alerts and email')} onClick={pick(openNotify)} />}
                    {/* Download your data or delete your account (src/account/AccountSheet.jsx, opened by the shell). */}
                    <Row icon={Download} tone="night" label={t('account.yourData', null, 'Your data')} hint={t('account.yourDataHint', null, 'Download or delete')}
                        onClick={pick(() => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'account' })))} />
                    <Row icon={isDarkMode ? Sun : Moon} tone="night" label={isDarkMode ? t('nav.lightMode') : t('nav.darkMode')} onClick={() => { toggleTheme(); }} />
                    <Row icon={MessageSquareHeart} tone="inbox" label={t('account.feedback', null, 'Send feedback')} hint={t('account.feedbackHint', null, 'Bugs and ideas')}
                        onClick={pick(() => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'feedback' })))} />
                    <Row icon={LifeBuoy} tone="guide" label={t('account.help', null, 'Help and safety')} onClick={pick(() => nav('safety'))} />
                    <div className="ds-acct-sep" role="separator" />
                    <Row icon={LogOut} danger disabled={leaving} label={leaving ? t('account.signingOut', null, 'Signing out…') : t('account.signOut', null, 'Sign out')} onClick={signOut} />
                </div>
            )}
        </div>
    );
};

export default AccountMenu;
