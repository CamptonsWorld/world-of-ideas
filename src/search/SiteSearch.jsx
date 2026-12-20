// The search entry points in the top bar: a search field on wider screens and a
// search icon on phones. Ctrl/Cmd+K or "/" opens it from anywhere, so does a
// link with ?search=<words>, and so does window event "woi-open-search".
import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import './search.css';

const SearchSheet = lazy(() => import('./SearchSheet'));

export const openSearch = (query = '') => window.dispatchEvent(new CustomEvent('woi-open-search', { detail: query }));

const typingIn = (el) => !!el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');

export default function SiteSearch() {
    const [open, setOpen] = useState(null); // null = closed, string = opening query

    useEffect(() => {
        const onKey = (e) => {
            if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey) && !e.altKey) {
                e.preventDefault();
                setOpen((o) => (o === null ? '' : null));
                return;
            }
            if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !typingIn(document.activeElement)) {
                e.preventDefault();
                setOpen('');
            }
        };
        const onOpen = (e) => setOpen(typeof e.detail === 'string' ? e.detail : '');
        window.addEventListener('keydown', onKey);
        window.addEventListener('woi-open-search', onOpen);
        // /?search=solar opens with that search filled in.
        const url = new URL(window.location.href);
        const fromLink = url.searchParams.get('search');
        if (fromLink) {
            setOpen(fromLink.slice(0, 100));
            url.searchParams.delete('search');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('woi-open-search', onOpen);
        };
    }, []);

    return (
        <>
            <div className="srch-trigger-wrap">
                <button type="button" className="srch-trigger" onClick={() => setOpen('')} aria-label="Search World of Ideas" aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}>
                    <Search size={16} aria-hidden="true" />
                    <span>Search ideas, people, clubs…</span>
                    <kbd aria-hidden="true">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
                </button>
            </div>
            <button type="button" className="ds-iconbtn srch-iconbtn" onClick={() => setOpen('')} aria-label="Search">
                <Search size={20} />
            </button>
            {/* The top bar is its own layer (blur, slide away), so the panel goes straight into <body>. */}
            {open !== null && createPortal(
                <Suspense fallback={null}>
                    <SearchSheet initialQuery={open} onClose={() => setOpen(null)} />
                </Suspense>,
                document.body,
            )}
        </>
    );
}
