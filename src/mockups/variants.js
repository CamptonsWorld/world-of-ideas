// Layout mockups for the home hero + feed. Pick one with ?variant=<id> in the URL.
// 'current' is the live layout; nothing here changes it.
export const VARIANTS = [
    { id: 'current', label: 'Current', blurb: 'The live layout, unchanged.' },
    { id: 'tight', label: 'A · Tightened', blurb: 'Same order, about half the spacing. Feed header becomes one toolbar row.' },
    { id: 'split', label: 'B · Split hero', blurb: 'Brand + idea box on the left, Featured idea on the right.' },
    { id: 'banner', label: 'C · Slim banner', blurb: 'One-row brand bar; Featured becomes a wide card inside the grid.' },
    { id: 'sidebar', label: 'D · Feed + sidebar', blurb: 'Feed in the main column; Featured and live activity in a sticky sidebar.' },
    { id: 'strip', label: 'E · Feed-first', blurb: 'Smallest hero; Featured shrinks to a one-line strip above the grid.' },
];

const VARIANT_IDS = new Set(VARIANTS.map((v) => v.id));

export const getVariant = () => {
    if (typeof window === 'undefined') return 'current';
    const fromUrl = new URLSearchParams(window.location.search).get('variant');
    return fromUrl && VARIANT_IDS.has(fromUrl) ? fromUrl : 'current';
};

export const setVariant = (id) => {
    const url = new URL(window.location.href);
    if (!id || id === 'current') url.searchParams.delete('variant');
    else url.searchParams.set('variant', id);
    window.location.assign(`${url.pathname}${url.search}${url.hash}`);
};
