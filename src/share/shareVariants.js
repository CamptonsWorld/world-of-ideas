// Design mockups for the share sheet and share card. Pick one with
// ?variant=<id> in the URL; without it the live design shows. Ids start with
// "share-" so they never clash with other mockups that use ?variant=.
export const SHARE_VARIANTS = [
    { id: 'current', label: 'Current', card: 'midnight', blurb: 'The live share sheet and dark card, unchanged.' },
    { id: 'share-calm', label: 'A · Calm', card: 'midnight', blurb: 'Same dark card. Two main buttons, one row of small icons, post text tucked behind "Edit post".' },
    { id: 'share-row', label: 'B · Quick row', card: 'paper', blurb: 'Short sheet like a phone share menu: a small preview and one grid of big icons. Light card.' },
    { id: 'share-card', label: 'C · Card first', card: 'bold', blurb: 'The card fills the sheet; under it just Post on X, Share and Copy. Bold one-color card.' },
];

const IDS = new Set(SHARE_VARIANTS.map((v) => v.id));

export const getShareVariant = () => {
    if (typeof window === 'undefined') return SHARE_VARIANTS[0];
    const id = new URLSearchParams(window.location.search).get('variant');
    return SHARE_VARIANTS.find((v) => v.id === id && IDS.has(id)) || SHARE_VARIANTS[0];
};

export const isShareMockup = () => getShareVariant().id !== 'current'
    || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('variant') === 'share-current');

// Card colorway and type layout for variant A, from ?card= and ?type=.
export const CARD_LOOKS = {
    colorways: [
        { id: 'midnight', label: 'Midnight' },
        { id: 'deep', label: 'Deep' },
        { id: 'cream', label: 'Cream' },
        { id: 'aurora', label: 'Aurora' },
    ],
    types: [
        { id: 'classic', label: 'Classic' },
        { id: 'editorial', label: 'Editorial' },
        { id: 'poster', label: 'Poster' },
    ],
};

export const getCardLook = () => {
    const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
    const colorway = CARD_LOOKS.colorways.some((c) => c.id === params.get('card')) ? params.get('card') : 'midnight';
    const type = CARD_LOOKS.types.some((t) => t.id === params.get('type')) ? params.get('type') : 'classic';
    return { colorway, type };
};

export const setCardLook = (key, value) => {
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    window.location.assign(`${url.pathname}${url.search}${url.hash}`);
};

export const setShareVariant = (id) => {
    const url = new URL(window.location.href);
    url.searchParams.set('variant', id === 'current' ? 'share-current' : id);
    window.location.assign(`${url.pathname}${url.search}${url.hash}`);
};
