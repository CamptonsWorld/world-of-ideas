// Motion for the Studio layout: how pages and tabs flow into each other.
//
//  - flow(update): moving to another page. Where the browser supports view
//    transitions, the old page fades out while the new one comes in, and the
//    top bar, sidebar and tab bar stay put. Elsewhere the page just changes.
//    The new page's content rises in (motion.css), wherever it came from.
//  - useGlide(): the highlight behind the current item in the sidebar, the
//    phone tab bar and every tab list slides to the item you picked instead of
//    jumping. It follows aria-current / aria-selected / aria-pressed / .active,
//    so it works for menus whatever code changes them.
//
// "Reduce motion" (the app setting or the device setting) turns all of it off.
import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { prefersLessMotion } from '../a11y/settings';

const root = () => document.documentElement;

export function flow(update) {
    if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function'
        || prefersLessMotion() || document.visibilityState !== 'visible') {
        update();
        return;
    }
    root().dataset.flow = 'page';
    let vt;
    try {
        vt = document.startViewTransition(() => { flushSync(update); });
    } catch {
        delete root().dataset.flow;
        update();
        return;
    }
    const done = () => { if (root().dataset.flow === 'page') delete root().dataset.flow; };
    vt.finished.then(done, done);
    // A transition the browser skipped (another one started, the tab was hidden)
    // must not leave its error unhandled.
    vt.ready.catch(() => {});
}

// ---------- gliding highlight ----------

// Lists that get a gliding highlight, and which child is the current one.
const GLIDE_LISTS = [
    { list: '.ds-sidebar', item: '.ds-side-item[aria-current="page"]' },
    { list: '.ds-topnav', item: 'button[aria-current="page"]' },
    { list: '.ds-tabbar', item: '.ds-tab[aria-current="page"] .ds-tab-ico' },
    { list: '.ds-tabs', item: '[role="tab"][aria-selected="true"]' },
    { list: '.ds-filters', item: 'button[aria-pressed="true"]' },
    { list: '.feed-primary-tabs', item: '.feed-primary-tab.active' },
];

const place = (list, item) => {
    const s = list.style;
    if (!item || item.offsetParent === null) {
        if (list.classList.contains('has-glide-item')) list.classList.remove('has-glide-item');
        return;
    }
    const l = list.getBoundingClientRect();
    const r = item.getBoundingClientRect();
    const x = r.left - l.left + list.scrollLeft - list.clientLeft;
    const y = r.top - l.top + list.scrollTop - list.clientTop;
    s.setProperty('--glide-x', `${x}px`);
    s.setProperty('--glide-y', `${y}px`);
    s.setProperty('--glide-w', `${r.width}px`);
    s.setProperty('--glide-h', `${r.height}px`);
    const tone = item.closest('[data-tone]');
    const hue = tone && tone !== list && list.contains(tone) ? getComputedStyle(tone).getPropertyValue('--hue').trim() : '';
    if (hue) s.setProperty('--glide-hue', hue); else s.removeProperty('--glide-hue');
    // Only touch classes that change: the observer below watches class changes.
    if (!list.classList.contains('has-glide-item')) list.classList.add('has-glide', 'has-glide-item');
    // The first placement jumps; only later moves slide.
    if (!list.classList.contains('glide-ready')) requestAnimationFrame(() => list.classList.add('glide-ready'));
};

const update = () => {
    GLIDE_LISTS.forEach(({ list: listSel, item }) => {
        document.querySelectorAll(listSel).forEach((list) => place(list, list.querySelector(item)));
    });
};

// Watches the page for menu changes and moves the highlights, at most once a frame.
export function useGlide() {
    useEffect(() => {
        if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
        let frame = 0;
        const schedule = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => { frame = 0; update(); });
        };
        const mo = new MutationObserver(schedule);
        mo.observe(document.body, {
            subtree: true, childList: true, attributes: true,
            attributeFilter: ['aria-current', 'aria-selected', 'aria-pressed', 'class', 'data-tone'],
        });
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
        ro?.observe(document.body);
        window.addEventListener('resize', schedule);
        document.fonts?.ready?.then(schedule).catch(() => {});
        schedule();
        return () => {
            mo.disconnect();
            ro?.disconnect();
            window.removeEventListener('resize', schedule);
            if (frame) cancelAnimationFrame(frame);
        };
    }, []);
}

// ---------- warm the menu pages ----------

// The pages in the main menu load their code on first visit, which showed a
// spinner mid-transition. Once the site is idle, fetch them quietly so moving
// between them is instant. Skipped on Data Saver and slow connections.
const MENU_PAGES = [
    () => import('./screens/ClubsScreen'),
    () => import('./screens/PeopleScreen'),
    () => import('./screens/NeedsScreen'),
    () => import('./screens/YouScreen'),
    () => import('./screens/LeaderboardScreen'),
    () => import('./screens/FieldGuideScreen'),
    () => import('../library/LibraryScreen'),
];

export function useWarmPages() {
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const c = navigator.connection;
        if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return undefined;
        let cancelled = false;
        const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
        const stopIdle = window.cancelIdleCallback || clearTimeout;
        let handle = 0;
        const start = setTimeout(() => {
            const next = (i) => {
                if (cancelled || i >= MENU_PAGES.length) return;
                handle = idle(() => { MENU_PAGES[i]().catch(() => {}).finally(() => next(i + 1)); });
            };
            next(0);
        }, 2500);
        return () => { cancelled = true; clearTimeout(start); if (handle) stopIdle(handle); };
    }, []);
}
