// Layout mockups for the idea card, the idea post page and the create flow.
// Each area has its own URL key: ?card=, ?post=, ?flow=, ?read=. 'current' (or no key)
// is the live design; nothing here changes it.
export const GROUPS = [
    {
        key: 'card',
        label: 'Idea card',
        options: [
            { id: 'current', label: 'Current', blurb: 'The live card.' },
            { id: 'text', label: 'A · Text-first', blurb: 'No picture; title and three lines of the idea. Shorter cards, more per screen.' },
            { id: 'cover', label: 'B · Cover photo', blurb: 'Edge-to-edge picture on top, then title and two lines.' },
            { id: 'row', label: 'C · List rows', blurb: 'Wide rows, two per line: thumbnail on the left, text on the right.' },
        ],
    },
    {
        key: 'post',
        label: 'Post page',
        options: [
            { id: 'current', label: 'Current', blurb: 'The live pop-up.' },
            { id: 'side', label: 'A · Side panel', blurb: 'Wider pop-up; votes, coins and share move to a column on the right.' },
            { id: 'page', label: 'B · Full page', blurb: 'A real page with a cover picture instead of a pop-up.' },
            { id: 'drawer', label: 'C · Drawer', blurb: 'Slides in from the right; the feed stays visible behind it.' },
        ],
    },
    {
        key: 'flow',
        label: 'Create flow',
        options: [
            { id: 'current', label: 'Current', blurb: 'Six steps, starting with "What is an Idea?".' },
            { id: 'short', label: 'A · Skip the intro', blurb: 'Starts at the category step; five steps.' },
            { id: 'quick', label: 'B · Quick post', blurb: 'One small card: title, a sentence, a category. Plan, team and resources are optional extras.' },
            { id: 'preview', label: 'C · Live preview', blurb: 'The steps on the left, the finished idea card building up on the right.' },
        ],
    },
    {
        key: 'read',
        label: 'Reading an idea',
        options: [
            { id: 'current', label: 'Current', blurb: 'Header, tabs and bars stay on screen.' },
            { id: 'focus', label: 'Full-screen reading', blurb: 'Scroll down an idea: the site header, title block, tabs and vote bar slide away. Scroll up a little and they come back.' },
        ],
    },
];

const read = (key) => {
    if (typeof window === 'undefined') return 'current';
    const group = GROUPS.find((g) => g.key === key);
    const value = new URLSearchParams(window.location.search).get(key);
    return group && group.options.some((o) => o.id === value) ? value : 'current';
};

export const getCardVariant = () => read('card');
export const getPostVariant = () => read('post');
export const getFlowVariant = () => read('flow');
export const getReadVariant = () => read('read');

export const hasAnyVariant = () => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return GROUPS.some((g) => params.has(g.key));
};

export const setVariant = (key, id) => {
    const url = new URL(window.location.href);
    if (!id || id === 'current') url.searchParams.delete(key);
    else url.searchParams.set(key, id);
    if (![...GROUPS.map((g) => g.key)].some((k) => url.searchParams.has(k))) url.searchParams.set('mockups', '1');
    window.location.assign(`${url.pathname}${url.search}${url.hash}`);
};
