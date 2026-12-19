// Layout variants. Studio is the app's layout; ?variant=current brings back the
// old layout for comparison while the new one settles in. The choice sticks for
// the tab so in-app navigation keeps it.
export const VARIANTS = [
    { id: 'studio', label: 'New' },
    { id: 'current', label: 'Old' },
];
export const DEFAULT_VARIANT = 'studio';
const KEY = 'woi_layout_variant';
const valid = (v) => VARIANTS.some((x) => x.id === v);

export function getVariant() {
    if (typeof window === 'undefined') return DEFAULT_VARIANT;
    const fromUrl = new URLSearchParams(window.location.search).get('variant');
    if (valid(fromUrl)) {
        try { sessionStorage.setItem(KEY, fromUrl); } catch { /* private mode */ }
        return fromUrl;
    }
    try {
        const saved = sessionStorage.getItem(KEY);
        if (valid(saved)) return saved;
    } catch { /* private mode */ }
    return DEFAULT_VARIANT;
}

export function setVariant(id) {
    if (!valid(id)) return;
    try { sessionStorage.setItem(KEY, id); } catch { /* private mode */ }
    const url = new URL(window.location.href);
    url.searchParams.set('variant', id);
    window.location.assign(url.toString());
}

export const isRedesign = (v) => v === 'studio';

// Show the switcher only to people who opened a ?variant= link in this tab.
export function variantChosen() {
    if (typeof window === 'undefined') return false;
    if (new URLSearchParams(window.location.search).get('variant')) return true;
    try { return Boolean(sessionStorage.getItem(KEY)); } catch { return false; }
}
