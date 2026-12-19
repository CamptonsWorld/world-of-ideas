// Layout variants for review. ?variant=calm or ?variant=studio switches the app
// shell and the redesigned screens on; ?variant=current (or nothing) keeps the
// live layout. The choice sticks for the tab so in-app navigation keeps it.
export const VARIANTS = [
    { id: 'current', label: 'Current' },
    { id: 'calm', label: 'Calm' },
    { id: 'studio', label: 'Studio' },
];
const KEY = 'woi_layout_variant';
const valid = (v) => VARIANTS.some((x) => x.id === v);

export function getVariant() {
    if (typeof window === 'undefined') return 'current';
    const fromUrl = new URLSearchParams(window.location.search).get('variant');
    if (valid(fromUrl)) {
        try { sessionStorage.setItem(KEY, fromUrl); } catch { /* private mode */ }
        return fromUrl;
    }
    try {
        const saved = sessionStorage.getItem(KEY);
        if (valid(saved)) return saved;
    } catch { /* private mode */ }
    return 'current';
}

export function setVariant(id) {
    if (!valid(id)) return;
    try { sessionStorage.setItem(KEY, id); } catch { /* private mode */ }
    const url = new URL(window.location.href);
    url.searchParams.set('variant', id);
    window.location.assign(url.toString());
}

export const isRedesign = (v) => v === 'calm' || v === 'studio';

// Show the switcher once someone has opened a ?variant= link in this tab.
export function variantChosen() {
    if (typeof window === 'undefined') return false;
    if (new URLSearchParams(window.location.search).get('variant')) return true;
    try { return Boolean(sessionStorage.getItem(KEY)); } catch { return false; }
}
