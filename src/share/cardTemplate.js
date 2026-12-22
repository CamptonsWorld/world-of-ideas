// Share card design for World of Ideas.
//
// One design, two renderers:
//   - On the server, buildCardTree() is passed to satori (or workers-og) to
//     make the 1200x630 PNG that X/Twitter, LinkedIn, iMessage, Discord and
//     friends show when someone pastes a link.
//   - In the app, src/share/CardPreview.jsx renders the same tree as plain
//     DOM, so the preview in the share sheet is exactly what people will see.
//
// Rules for this file: no imports, no window/document, no JSX. It runs in a
// Cloudflare Worker as well as in the browser. Every element is a plain
// { type, props: { style, children } } object, which is what satori accepts.
// No emoji either: satori needs extra assets to draw them.

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

// Fonts to load before calling satori (it reads .woff and .ttf, not .woff2).
// url: served by the site from public/fonts/. file: the same font inside the
// npm package @fontsource/inter, for Node scripts.
export const CARD_FONTS = [
    { name: 'Inter', weight: 500, style: 'normal', url: '/fonts/inter-latin-500-normal.woff', file: '@fontsource/inter/files/inter-latin-500-normal.woff' },
    { name: 'Inter', weight: 800, style: 'normal', url: '/fonts/inter-latin-800-normal.woff', file: '@fontsource/inter/files/inter-latin-800-normal.woff' },
    // Serif titles for the 'editorial' type layout.
    { name: 'Fraunces', weight: 700, style: 'normal', url: '/fonts/fraunces-latin-700-normal.woff', file: '@fontsource/fraunces/files/fraunces-latin-700-normal.woff' },
];

export const SITE_NAME = 'World of Ideas';

const CATEGORY_COLORS = {
    invention: '#FF7A45',
    policy: '#FF4D5E',
    business: '#5B8CFF',
    infrastructure: '#FF9F43',
    entertainment: '#B36BFF',
    philosophy: '#8E9BFF',
    apps: '#2FA8FF',
    philanthropy: '#1DD1A1',
    education: '#7C6CFF',
    ecology: '#22C55E',
    health: '#FF5C7A',
    offgrid: '#F7B731',
    gaming: '#C56CFF',
    arts: '#FF5FB0',
    spiritual: '#A3B1BD',
};
const DEFAULT_ACCENT = '#8B7BFF';

// The colors below are set per card by usePalette(), from the colorway
// buildCardTree() was asked for. Rendering is synchronous, so module-level
// values are safe here.
let INK = '#F5F5F7';
let MUTED = '#A1A1AA';
let FAINT = '#71717A';
let BG = '#09090F';
let GLOW = '';        // accent glow, top right
let GLOW2 = '';       // second glow, bottom left
let LOOK = 'midnight';
let TYPE = null;      // set from TYPE_LAYOUTS
const PAD_X = 72;
const PAD_Y = 60;
// satori sizes boxes like CSS content-box: width/height exclude padding.
const PADDED = { width: CARD_WIDTH - PAD_X * 2, height: CARD_HEIGHT - PAD_Y * 2, padding: `${PAD_Y}px ${PAD_X}px` };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const el = (type, style, children, extra = {}) => ({
    type,
    props: { style, children, ...extra },
});

const isHex = (value) => /^#[0-9a-f]{6}$/i.test(String(value || ''));
const accentFor = (value) => (isHex(value) ? value : DEFAULT_ACCENT);

// Mix two #RRGGBB colors; t = share of b.
const mix = (a, b, t) => {
    const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
    const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
    return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
};

// Colorways for the card (design pass, Dec 2026).
export const CARD_COLORWAYS = ['midnight', 'deep', 'cream', 'aurora'];
const usePalette = (accent) => {
    if (LOOK === 'deep') {
        BG = mix(accent, '#05050A', 0.84);
        INK = '#FFFFFF';
        MUTED = mix(BG, '#FFFFFF', 0.68);
        FAINT = mix(BG, '#FFFFFF', 0.48);
        GLOW = `${accent}99`;
        GLOW2 = '#00000055';
    } else if (LOOK === 'cream') {
        BG = '#FAF6EE';
        INK = '#1C1917';
        MUTED = '#57534E';
        FAINT = '#8A847C';
        GLOW = `${accent}40`;
        GLOW2 = `${accent}14`;
    } else if (LOOK === 'aurora') {
        BG = '#130E2B';
        INK = '#FFFFFF';
        MUTED = '#B9B3D9';
        FAINT = '#8D86B5';
        GLOW = '#7C5CFF88';
        GLOW2 = '#FF5FB055';
    } else {
        BG = '#09090F';
        INK = '#F5F5F7';
        MUTED = '#A1A1AA';
        FAINT = '#71717A';
        GLOW = `${accent}55`;
        GLOW2 = '#2B2B4A66';
    }
};

// Type layouts (design pass, Dec 2026).
export const TYPE_LAYOUTS = {
    // The launch layout: bold sans title, pill, blurb, three stats.
    classic: { titleFont: 'Inter', titleWeight: 800, titleSpacing: -1.5, titleLine: 1.05, boost: 0, blurb: true, stats: 3, pill: true, subline: true, host: true },
    // Serif title, category as a quiet label, fewer numbers.
    editorial: { titleFont: 'Fraunces', titleWeight: 700, titleSpacing: -0.5, titleLine: 1.08, boost: 4, blurb: true, stats: 2, pill: false, subline: false, host: false },
    // Biggest title, nothing else but the author and one number.
    poster: { titleFont: 'Inter', titleWeight: 800, titleSpacing: -2.5, titleLine: 1.0, boost: 14, blurb: false, stats: 1, pill: true, subline: false, host: false },
};
TYPE = TYPE_LAYOUTS.classic;
const titleStyle = (size) => ({
    fontSize: size + TYPE.boost, fontFamily: TYPE.titleFont, fontWeight: TYPE.titleWeight,
    lineHeight: TYPE.titleLine, letterSpacing: TYPE.titleSpacing, color: INK,
});

// Removes HTML tags and Markdown syntax, but keeps ordinary punctuation such
// as hyphens, brackets and exclamation marks.
const stripMarkup = (value) => String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')        // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')       // links keep their text
    .replace(/^[ \t]{0,3}(#{1,6}|>|[-*+])[ \t]+/gm, '') // headings, quotes, bullets
    .replace(/\*\*|__|~~|`|\*/g, '')                // emphasis and code marks
    .replace(/\s+/g, ' ')
    .trim();

// Drop emoji and other symbols satori cannot draw without extra assets.
const plain = (value) => stripMarkup(value)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

const clip = (value, max) => {
    const text = plain(value);
    if (text.length <= max) return text;
    return `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}\u2026`;
};

const compact = (n) => {
    const num = Number(n) || 0;
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(num >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1).replace(/\.0$/, '')}K`;
    return String(Math.max(0, Math.round(num)));
};

const safeImage = (url) => {
    const value = String(url || '').trim();
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(value)) return value;
    return /^https:\/\/[^\s"']+$/i.test(value) ? value : null;
};

const initials = (name) => {
    const parts = plain(name).split(' ').filter(Boolean);
    const letters = parts.slice(0, 2).map((p) => p[0]).join('');
    return (letters || 'W').toUpperCase();
};

const categoryLabel = (value) => {
    const text = plain(value);
    if (!text) return 'Idea';
    if (text.toLowerCase() === 'offgrid') return 'Off-grid';
    return text.charAt(0).toUpperCase() + text.slice(1);
};

// Title size steps down as the title gets longer, so short titles hit hard
// and long ones still fit in three lines.
const titleSize = (text, wide) => {
    const len = text.length;
    if (wide) {
        if (len <= 28) return 76;
        if (len <= 52) return 64;
        if (len <= 80) return 54;
        return 46;
    }
    if (len <= 24) return 68;
    if (len <= 44) return 58;
    if (len <= 70) return 48;
    return 42;
};

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

// Text clamped to a number of lines. The explicit maxHeight keeps satori's
// layout honest: without it the box is measured as if every line was shown.
const textBlock = (text, style, lines) => el('div', {
    display: 'block',
    lineClamp: lines,
    overflow: 'hidden',
    lineHeight: 1.2,
    ...style,
    maxHeight: Math.ceil(lines * (style.fontSize || 24) * (style.lineHeight || 1.2)) + 2,
    flexShrink: 0,
}, text);

const background = (accent) => [
    el('div', {
        position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, display: 'flex',
        backgroundImage: `radial-gradient(circle at 88% 0%, ${GLOW} 0%, ${GLOW.slice(0, 7)}00 55%)`,
    }, []),
    el('div', {
        position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, display: 'flex',
        backgroundImage: `radial-gradient(circle at 0% 100%, ${GLOW2} 0%, ${GLOW2.slice(0, 7)}00 50%)`,
    }, []),
    el('div', {
        position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: 6, display: 'flex',
        backgroundImage: `linear-gradient(90deg, ${accent} 0%, ${accent}00 85%)`,
    }, []),
];

const brand = (accent, host) => el('div', { display: 'flex', alignItems: 'center', gap: 14 }, [
    el('div', {
        display: 'flex', width: 34, height: 34, borderRadius: 999,
        backgroundImage: LOOK === 'cream' ? `linear-gradient(135deg, ${accent} 0%, ${accent} 100%)` : `linear-gradient(135deg, ${accent} 0%, #FFFFFF 140%)`,
        boxShadow: `0 0 24px ${accent}${LOOK === 'cream' ? '44' : '99'}`,
    }, []),
    el('div', { display: 'flex', flexDirection: 'column' }, [
        el('div', { display: 'flex', fontSize: 24, fontWeight: 800, color: INK, letterSpacing: -0.3 }, SITE_NAME),
        ...(host && TYPE.host ? [el('div', { display: 'flex', fontSize: 17, fontWeight: 500, color: FAINT }, host)] : []),
    ]),
]);

const pill = (label, accent) => (TYPE.pill
    ? el('div', {
        display: 'flex', alignItems: 'center', padding: '8px 18px', borderRadius: 999,
        border: `1.5px solid ${accent}88`, backgroundColor: `${accent}22`,
        color: INK, fontSize: 20, fontWeight: 800, letterSpacing: 1.2, textTransform: 'uppercase',
    }, label)
    : el('div', {
        display: 'flex', alignItems: 'center', color: LOOK === 'cream' ? mix(accent, '#000000', 0.25) : accent,
        fontSize: 21, fontWeight: 800, letterSpacing: 2, textTransform: 'uppercase',
    }, label));

const avatar = (url, name, size, accent) => {
    const src = safeImage(url);
    const ring = { width: size, height: size, borderRadius: 999, border: `3px solid ${accent}` };
    if (src) {
        return el('img', { ...ring, objectFit: 'cover' }, undefined, { src, width: size, height: size });
    }
    return el('div', {
        ...ring, display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundImage: `linear-gradient(135deg, ${accent} 0%, #1F1F2E 100%)`,
        color: '#FFFFFF', fontSize: Math.round(size * 0.38), fontWeight: 800,
    }, initials(name));
};

const stat = (value, label) => el('div', { display: 'flex', alignItems: 'baseline', gap: 8 }, [
    el('div', { display: 'flex', fontSize: 30, fontWeight: 800, color: INK }, compact(value)),
    el('div', { display: 'flex', fontSize: 20, fontWeight: 500, color: MUTED }, label),
]);

const stats = (items) => el('div', { display: 'flex', alignItems: 'center', gap: 28 }, items.slice(0, TYPE.stats).map(([v, l]) => stat(v, l)));

const cta = (text, accent) => el('div', {
    display: 'flex', alignItems: 'center', padding: '12px 22px', borderRadius: 999,
    backgroundColor: INK, color: BG, fontSize: 21, fontWeight: 800,
    boxShadow: `0 8px 30px ${accent}55`,
}, text);

const frame = (accent, children) => el('div', {
    position: 'relative', display: 'flex', width: CARD_WIDTH, height: CARD_HEIGHT,
    backgroundColor: BG, fontFamily: 'Inter', color: INK, overflow: 'hidden',
}, [...background(accent), ...children]);

const hostOf = (origin) => {
    try {
        return origin ? new URL(origin).host.replace(/^www\./, '') : '';
    } catch {
        return '';
    }
};

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

const ideaCard = (idea, host) => {
    const accent = CATEGORY_COLORS[String(idea.category || idea.type || '').toLowerCase()] || DEFAULT_ACCENT;
    usePalette(accent);
    const image = safeImage(idea.title_image || idea.titleImage || idea.thumbnail_url || idea.thumbnail);
    const wide = !image;
    const title = clip(idea.title || 'Untitled idea', 110);
    const blurb = clip(idea.description || idea.solution || idea.body || idea.markdown_body || '', 190);
    const authorName = clip(idea.author_name || idea.author || 'Anonymous', wide ? 30 : 20);
    const votes = idea.votes ?? 0;
    const comments = idea.comment_count ?? idea.commentCount ?? 0;
    const forks = idea.forks ?? 0;

    const left = el('div', {
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        width: wide ? CARD_WIDTH - PAD_X * 2 : CARD_WIDTH - PAD_X * 2 - 48 - 396, height: CARD_HEIGHT - PAD_Y * 2,
    }, [
        el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
            brand(accent, host),
            ...(wide ? [pill(categoryLabel(idea.category || idea.type), accent)] : []),
        ]),
        el('div', { display: 'flex', flexDirection: 'column', gap: 18 }, [
            ...(!wide ? [el('div', { display: 'flex' }, [pill(categoryLabel(idea.category || idea.type), accent)])] : []),
            textBlock(title, titleStyle(titleSize(title, wide)), 3),
            ...(blurb && TYPE.blurb ? [textBlock(blurb, { fontSize: 25, fontWeight: 500, lineHeight: 1.4, color: MUTED }, 2)] : []),
        ]),
        el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
            el('div', { display: 'flex', alignItems: 'center', gap: 14 }, [
                avatar(idea.author_avatar || idea.authorAvatar, authorName, 52, accent),
                el('div', { display: 'flex', flexDirection: 'column' }, [
                    el('div', { display: 'flex', fontSize: 22, fontWeight: 800, color: INK, whiteSpace: 'nowrap' }, authorName),
                    ...(TYPE.subline ? [el('div', { display: 'flex', fontSize: 18, fontWeight: 500, color: FAINT }, 'shared an idea')] : []),
                ]),
            ]),
            stats([
                [votes, Number(votes) === 1 ? 'spark' : 'sparks'],
                [comments, Number(comments) === 1 ? 'reply' : 'replies'],
                // The narrow layout (with a picture) only has room for two.
                ...(wide ? [[forks, Number(forks) === 1 ? 'fork' : 'forks']] : []),
            ]),
        ]),
    ]);

    const right = image ? [el('div', {
        display: 'flex', position: 'relative', width: 396, height: CARD_HEIGHT - 120, borderRadius: 28,
        overflow: 'hidden', border: LOOK === 'cream' ? '1.5px solid #00000014' : '1.5px solid #FFFFFF22', boxShadow: `0 30px 80px ${accent}40`,
    }, [
        el('img', { width: 396, height: CARD_HEIGHT - 120, objectFit: 'cover' }, undefined, { src: image, width: 396, height: CARD_HEIGHT - 120 }),
        ...(LOOK === 'cream' ? [] : [el('div', {
            position: 'absolute', left: 0, bottom: 0, width: 396, height: 160, display: 'flex',
            backgroundImage: `linear-gradient(180deg, ${BG}00 0%, ${BG}CC 100%)`,
        }, [])]),
    ])] : [];

    return frame(accent, [
        el('div', {
            position: 'relative', display: 'flex', ...PADDED, gap: 48, alignItems: 'center',
        }, [left, ...right]),
    ]);
};

// Badge pictures: lucide icon shapes (ISC licence), drawn as inline SVG so
// satori needs no extra assets. Keys match src/profile/badges.js.
const GLYPHS = {"lightbulb":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"}],["path",{"d":"M9 18h6"}],["path",{"d":"M10 22h4"}]],"user-check":[["path",{"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"}],["circle",{"cx":"9","cy":"7","r":"4"}],["polyline",{"points":"16 11 18 13 22 9"}]],"flag":[["path",{"d":"M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"}],["line",{"x1":"4","x2":"4","y1":"22","y2":"15"}]],"check-circle":[["path",{"d":"M22 11.08V12a10 10 0 1 1-5.93-9.14"}],["path",{"d":"m9 11 3 3L22 4"}]],"milestone":[["path",{"d":"M18 6H5a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h13l4-3.5L18 6Z"}],["path",{"d":"M12 13v8"}],["path",{"d":"M12 3v3"}]],"rocket":[["path",{"d":"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"}],["path",{"d":"m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"}],["path",{"d":"M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"}],["path",{"d":"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"}]],"search-check":[["path",{"d":"m8 11 2 2 4-4"}],["circle",{"cx":"11","cy":"11","r":"8"}],["path",{"d":"m21 21-4.3-4.3"}]],"heart-handshake":[["path",{"d":"M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"}],["path",{"d":"M12 5 9.04 7.96a2.17 2.17 0 0 0 0 3.08v0c.82.82 2.13.85 3 .07l2.07-1.9a2.82 2.82 0 0 1 3.79 0l2.96 2.66"}],["path",{"d":"m18 15-2-2"}],["path",{"d":"m15 18-2-2"}]],"calendar-check":[["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2","ry":"2"}],["line",{"x1":"16","x2":"16","y1":"2","y2":"6"}],["line",{"x1":"8","x2":"8","y1":"2","y2":"6"}],["line",{"x1":"3","x2":"21","y1":"10","y2":"10"}],["path",{"d":"m9 16 2 2 4-4"}]],"briefcase":[["rect",{"width":"20","height":"14","x":"2","y":"7","rx":"2","ry":"2"}],["path",{"d":"M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"}]],"thumbs-up":[["path",{"d":"M7 10v12"}],["path",{"d":"M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2h0a3.13 3.13 0 0 1 3 3.88Z"}]],"users":[["path",{"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"}],["circle",{"cx":"9","cy":"7","r":"4"}],["path",{"d":"M22 21v-2a4 4 0 0 0-3-3.87"}],["path",{"d":"M16 3.13a4 4 0 0 1 0 7.75"}]],"shield-check":[["path",{"d":"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"}],["path",{"d":"m9 12 2 2 4-4"}]],"folder-check":[["path",{"d":"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"}],["path",{"d":"m9 13 2 2 4-4"}]],"git-branch":[["line",{"x1":"6","x2":"6","y1":"3","y2":"15"}],["circle",{"cx":"18","cy":"6","r":"3"}],["circle",{"cx":"6","cy":"18","r":"3"}],["path",{"d":"M18 9a9 9 0 0 1-9 9"}]],"crown":[["path",{"d":"m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"}]],"sparkles":[["path",{"d":"m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"}],["path",{"d":"M5 3v4"}],["path",{"d":"M19 17v4"}],["path",{"d":"M3 5h4"}],["path",{"d":"M17 19h4"}]],"map-pin":[["path",{"d":"M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"}],["circle",{"cx":"12","cy":"10","r":"3"}]],"bug":[["path",{"d":"m8 2 1.88 1.88"}],["path",{"d":"M14.12 3.88 16 2"}],["path",{"d":"M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"}],["path",{"d":"M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"}],["path",{"d":"M12 20v-9"}],["path",{"d":"M6.53 9C4.6 8.8 3 7.1 3 5"}],["path",{"d":"M6 13H2"}],["path",{"d":"M3 21c0-2.1 1.7-3.9 3.8-4"}],["path",{"d":"M20.97 5c0 2.1-1.6 3.8-3.5 4"}],["path",{"d":"M22 13h-4"}],["path",{"d":"M17.2 17c2.1.1 3.8 1.9 3.8 4"}]],"book-open":[["path",{"d":"M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"}],["path",{"d":"M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"}]],"award":[["circle",{"cx":"12","cy":"8","r":"6"}],["path",{"d":"M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"}]],"check":[["path",{"d":"M20 6 9 17l-5-5"}]]};

// Section colours (src/redesign/ds.css) and medal colours for badge tiers.
const TONE_HEX = {
    ideas: '#C44A35', needs: '#0F7F61', clubs: '#6D4AD8', people: '#2563C9', guide: '#0E7490', ranks: '#C2410C',
    you: '#BE185D', inbox: '#0369A1', coins: '#A16207', staff: '#4F46E5', volunteer: '#4D7C0F',
};
const TIER_HEX = {
    Bronze: '#C98A5B', Silver: '#B9C3CF', Gold: '#E7B53B',
    Helper: '#86C24A', Builder: '#5B9BFF', Pillar: '#A58BFF', Mentor: '#FF8A73',
};

const glyph = (name, size, color, stroke = 2) => el('svg', {
    width: size, height: size, display: 'flex',
}, (GLYPHS[name] || GLYPHS.award).map(([tag, attrs]) => el(tag, {}, undefined, { ...attrs })), {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: color,
    strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round',
});

// A round medal: the badge's colour inside, the tier's metal as the ring.
const medal = (badge, size) => {
    const tone = TONE_HEX[badge?.tone] || DEFAULT_ACCENT;
    const ring = TIER_HEX[badge?.tier_label] || mix(tone, '#FFFFFF', 0.35);
    return el('div', {
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        width: size, height: size, borderRadius: 999, border: `${Math.max(3, Math.round(size / 14))}px solid ${ring}`,
        backgroundImage: `linear-gradient(140deg, ${mix(tone, '#FFFFFF', 0.18)} 0%, ${mix(tone, '#000000', 0.25)} 100%)`,
        boxShadow: `0 ${Math.round(size / 8)}px ${Math.round(size / 3)}px ${ring}55`,
    }, [glyph(badge?.icon, Math.round(size * 0.48), '#FFFFFF', 2)]);
};

const checkMark = (size, accent) => el('div', {
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    width: size, height: size, borderRadius: 999, backgroundColor: accent,
}, [glyph('check', Math.round(size * 0.66), '#FFFFFF', 3)]);

const TRUST_LABELS = { helper: 'Helper', builder: 'Builder', pillar: 'Pillar', mentor: 'Mentor' };

const profileCard = (profile, host) => {
    const accent = accentFor(profile.border_color || profile.borderColor);
    usePalette(accent);
    const name = clip(profile.display_name || profile.username || 'Someone', 40);
    const subtitle = clip([profile.job, profile.location].filter(Boolean).join('  \u00B7  '), 64);
    const bio = clip(profile.bio || 'Sharing ideas that could change the world.', 150);
    const badges = (Array.isArray(profile.badges) ? profile.badges : []).filter((b) => b && typeof b === 'object').slice(0, 3);
    const trust = TRUST_LABELS[profile.trust_level];
    const member = Number(profile.member_number) > 0 && Number(profile.member_number) <= 1000 ? `Founding member #${profile.member_number}` : null;
    const featured = clip(profile.featured_work || '', 56);
    const ideas = profile.ideas ?? profile.submissions ?? 0;

    return frame(accent, [
        el('div', {
            position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
            ...PADDED,
        }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(member || (trust ? `${trust} on World of Ideas` : 'Idea builder'), accent),
            ]),
            el('div', { display: 'flex', alignItems: 'center', gap: 40 }, [
                avatar(profile.avatar_url || profile.avatar, name, 176, accent),
                el('div', { display: 'flex', flexDirection: 'column', gap: 12, width: 780 }, [
                    el('div', { display: 'flex', alignItems: 'center', gap: 14 }, [
                        textBlock(name, { ...titleStyle(name.length > 22 ? 54 : 66), maxWidth: 720 }, 1),
                        ...(profile.is_verified ? [checkMark(34, '#2F6FDB')] : []),
                    ]),
                    ...(subtitle ? [el('div', { display: 'flex', fontSize: 25, fontWeight: 800, color: LOOK === 'cream' ? mix(accent, '#000000', 0.25) : mix(accent, '#FFFFFF', 0.35) }, subtitle)] : []),
                    ...(TYPE.blurb ? [textBlock(bio, { fontSize: 24, fontWeight: 500, lineHeight: 1.4, color: MUTED }, 2)] : []),
                    ...(badges.length ? [el('div', { display: 'flex', alignItems: 'center', gap: 22, marginTop: 6 }, badges.map((b) => (
                        el('div', { display: 'flex', alignItems: 'center', gap: 10 }, [
                            medal(b, 48),
                            el('div', { display: 'flex', flexDirection: 'column' }, [
                                el('div', { display: 'flex', fontSize: 19, fontWeight: 800, color: INK }, clip(b.name, 18)),
                                ...(b.tier_label ? [el('div', { display: 'flex', fontSize: 16, fontWeight: 500, color: FAINT }, b.tier_label)] : []),
                            ]),
                        ])
                    )))] : []),
                ]),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                featured
                    ? el('div', { display: 'flex', alignItems: 'center', gap: 10, fontSize: 21, fontWeight: 500, color: MUTED, maxWidth: 640 }, [
                        el('div', { display: 'flex', color: FAINT }, 'Featured work'),
                        el('div', { display: 'flex', color: INK, fontWeight: 800 }, featured),
                    ])
                    : stats([
                        [ideas, Number(ideas) === 1 ? 'idea' : 'ideas'],
                        [profile.impact_points ?? 0, 'impact points'],
                        [profile.followers_count ?? profile.followersCount ?? 0, 'followers'],
                    ]),
                cta('See their work', accent),
            ]),
        ]),
    ]);
};

// "<Name> earned <badge>": shared from the Badges tab.
const badgeCard = (profile, host) => {
    const b = profile.badge;
    const tone = TONE_HEX[b.tone] || accentFor(profile.border_color);
    usePalette(tone);
    const name = clip(profile.display_name || profile.username || 'Someone', 34);
    const title = clip(b.name || 'A badge', 40);
    const tier = b.tier_label ? clip(b.tier_label, 16) : null;
    const about = clip(b.description || '', 120);
    const progress = b.progress && b.unit && b.tier_count > 1 ? `${compact(b.progress)} ${clip(b.unit, 20)}` : null;
    const when = (() => {
        const d = new Date(b.tier_at || b.earned_at || '');
        return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    })();

    return frame(tone, [
        el('div', { position: 'relative', display: 'flex', ...PADDED, gap: 56, alignItems: 'center' }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 330, height: CARD_HEIGHT - PAD_Y * 2 }, [
                medal(b, 300),
            ]),
            el('div', {
                display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                width: CARD_WIDTH - PAD_X * 2 - 56 - 330, height: CARD_HEIGHT - PAD_Y * 2,
            }, [
                brand(tone, host),
                el('div', { display: 'flex', flexDirection: 'column', gap: 16 }, [
                    el('div', { display: 'flex', fontSize: 26, fontWeight: 800, color: MUTED }, `${name} earned`),
                    textBlock(title, titleStyle(title.length > 18 ? 60 : 76), 2),
                    el('div', { display: 'flex', alignItems: 'center', gap: 14 }, [
                        ...(tier ? [pill(tier, TIER_HEX[b.tier_label] || tone)] : []),
                        ...(progress ? [el('div', { display: 'flex', fontSize: 22, fontWeight: 800, color: INK }, progress)] : []),
                        ...(b.detail ? [el('div', { display: 'flex', fontSize: 22, fontWeight: 800, color: INK }, clip(b.detail, 20))] : []),
                    ]),
                    ...(about ? [textBlock(about, { fontSize: 24, fontWeight: 500, lineHeight: 1.4, color: MUTED }, 2)] : []),
                ]),
                el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                    el('div', { display: 'flex', alignItems: 'center', gap: 14 }, [
                        avatar(profile.avatar_url || profile.avatar, name, 52, tone),
                        el('div', { display: 'flex', flexDirection: 'column' }, [
                            el('div', { display: 'flex', fontSize: 22, fontWeight: 800, color: INK }, name),
                            ...(when ? [el('div', { display: 'flex', fontSize: 18, fontWeight: 500, color: FAINT }, when)] : []),
                        ]),
                    ]),
                    cta('Earn yours', tone),
                ]),
            ]),
        ]),
    ]);
};

const clubCard = (club, host) => {
    const accent = accentFor(club.color);
    usePalette(accent);
    const name = clip(club.name || 'A new club', 60);
    const about = clip(club.description || 'A club for people building ideas together.', 170);
    const members = club.member_count ?? club.memberCount ?? (Array.isArray(club.members) ? club.members.length : 0);
    const banner = safeImage(club.banner_url);

    return frame(accent, [
        ...(banner ? [
            el('img', { position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, objectFit: 'cover', opacity: 0.28 }, undefined, { src: banner, width: CARD_WIDTH, height: CARD_HEIGHT }),
            el('div', {
                position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, display: 'flex',
                backgroundImage: `linear-gradient(90deg, ${BG} 30%, ${BG}99 100%)`,
            }, []),
        ] : []),
        el('div', {
            position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
            ...PADDED,
        }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(clip(club.category || 'Club', 24), accent),
            ]),
            el('div', { display: 'flex', flexDirection: 'column', gap: 18, width: 960 }, [
                el('div', {
                    display: 'flex', alignItems: 'center', justifyContent: 'center', width: 96, height: 96, borderRadius: 26,
                    backgroundImage: `linear-gradient(135deg, ${accent} 0%, #1F1F2E 120%)`, color: '#FFFFFF',
                    fontSize: 44, fontWeight: 800, boxShadow: `0 20px 60px ${accent}55`,
                }, initials(name)),
                textBlock(name, titleStyle(name.length > 30 ? 60 : 76), 2),
                ...(TYPE.blurb ? [textBlock(about, { fontSize: 26, fontWeight: 500, lineHeight: 1.4, color: MUTED }, 2)] : []),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                stats([[members, members === 1 ? 'member' : 'members']]),
                cta('Join the club', accent),
            ]),
        ]),
    ]);
};


// A flagship mission (/m/<slug>): one big day when crews everywhere do the same
// good thing. data comes from src/data/flagshipMissions.js plus live totals.
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const flagshipCard = (f, host) => {
    const accent = accentFor(f.color);
    usePalette(accent);
    const name = clip(f.name || 'A flagship mission', 60);
    const [, mm, dd] = String(f.mainDay || f.startsOn || '').split('-');
    const month = MONTHS[Number(mm) - 1] || '';
    const people = Number(f.people) || 0;
    const crews = Number(f.crews) || 0;
    const cities = Number(f.cities) || 0;
    const states = Number(f.states) || 0;
    const counts = [
        ...(people ? [[people, people === 1 ? 'person in' : 'people in']] : []),
        ...(states ? [[states, states === 1 ? 'state lit' : 'states lit']] : []),
        ...(crews ? [[crews, crews === 1 ? 'crew' : 'crews']] : []),
        ...(cities ? [[cities, cities === 1 ? 'city' : 'cities']] : []),
    ];
    const action = f.kind === 'meetup' ? 'Find one near you' : f.kind === 'online' ? 'Join a team' : 'Join a crew';
    return frame(accent, [
        el('div', {
            position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
            ...PADDED,
        }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(clip(f.day || 'Flagship mission', 34), accent),
            ]),
            el('div', { display: 'flex', alignItems: 'center', gap: 40 }, [
                ...(month ? [el('div', {
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    width: 170, height: 190, borderRadius: 28, flexShrink: 0,
                    backgroundImage: `linear-gradient(160deg, ${accent} 0%, #1F1F2E 130%)`, color: '#FFFFFF',
                    boxShadow: `0 20px 60px ${accent}55`,
                }, [
                    el('div', { display: 'flex', fontSize: 34, fontWeight: 800, letterSpacing: 4 }, month),
                    el('div', { display: 'flex', fontSize: 96, fontWeight: 800, lineHeight: 1 }, String(Number(dd) || '')),
                ])] : []),
                el('div', { display: 'flex', flexDirection: 'column', gap: 16, width: month ? 800 : 1000 }, [
                    textBlock(name, titleStyle(name.length > 26 ? 60 : 74), 2),
                    textBlock(clip(f.hook || '', 90), { fontSize: 30, fontWeight: 700, color: INK }, 1),
                    ...(TYPE.blurb ? [textBlock(clip(f.dateLabel || '', 110), { fontSize: 24, fontWeight: 500, lineHeight: 1.35, color: MUTED }, 2)] : []),
                ]),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                counts.length ? stats(counts) : textBlock(f.kind === 'meetup' ? 'Go to one near you, host one, or join online.'
                    : f.kind === 'online' ? 'Join a team, or start one.' : 'Join a crew near you, or start one.', { fontSize: 24, fontWeight: 500, color: MUTED }, 1),
                cta(action, accent),
            ]),
        ]),
    ]);
};

// The daily question (/q/<id>): the question and its answers, never the
// results, so the card makes people want to tap through and answer.
const QUESTION_THEMES = {
    neighbors: ['Neighbors', '#E67E22'], planet: ['Planet', '#2E7D32'], city: ['Your city', '#0984E3'],
    ideas: ['Ideas', '#8B7BFF'], fun: ['Just for fun', '#D63384'], learning: ['Learning', '#00A8A8'],
    work: ['Work and helping', '#B8860B'], civic: ['Local government', '#5B6EE1'],
};
const questionCard = (q, host) => {
    const [themeLabel, themeColor] = QUESTION_THEMES[q.theme] || QUESTION_THEMES.fun;
    const accent = accentFor(themeColor);
    usePalette(accent);
    const question = clip(q.question || 'Today\u2019s question', 160);
    const choices = (Array.isArray(q.choices) ? q.choices : []).slice(0, 4).map((c) => clip(c, 40));
    const answers = Number(q.answers) || 0;
    return frame(accent, [
        el('div', { position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...PADDED }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(`Daily question \u00b7 ${themeLabel}`, accent),
            ]),
            el('div', { display: 'flex', flexDirection: 'column', gap: 22 }, [
                textBlock(question, titleStyle(question.length > 90 ? 48 : question.length > 50 ? 58 : 68), 3),
                el('div', { display: 'flex', flexWrap: 'wrap', gap: 14 }, choices.map((c) => el('div', {
                    display: 'flex', alignItems: 'center', gap: 12, padding: '12px 22px', borderRadius: 18,
                    border: `2px solid ${accent}99`, backgroundColor: `${accent}1f`, color: INK, fontSize: 24, fontWeight: 700,
                }, [
                    el('div', { display: 'flex', width: 20, height: 20, borderRadius: 999, border: `3px solid ${accent}` }, []),
                    el('div', { display: 'flex' }, c),
                ]))),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                answers >= 3 ? stats([[answers, answers === 1 ? 'answer so far' : 'answers so far']])
                    : textBlock('Tap an answer, then see how your state answered.', { fontSize: 24, fontWeight: 500, color: MUTED }, 1),
                cta('Answer it', accent),
            ]),
        ]),
    ]);
};

// A starter challenge (/ch/<slug>): the title, the hook and the first steps.
const challengeCard = (c, host) => {
    const accent = accentFor(c.color);
    usePalette(accent);
    const title = clip(c.title || 'A challenge', 50);
    const steps = (Array.isArray(c.steps) ? c.steps : []).slice(0, 3).map((t) => clip(t, 70));
    const people = Number(c.people) || 0;
    const finished = Number(c.finished) || 0;
    const counts = [
        ...(people ? [[people, people === 1 ? 'person started' : 'people started']] : []),
        ...(finished ? [[finished, 'finished']] : []),
    ];
    const nSteps = Array.isArray(c.steps) ? c.steps.length : 0;
    return frame(accent, [
        el('div', { position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...PADDED }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(`Challenge \u00b7 ${nSteps} steps \u00b7 ${Number(c.days) || nSteps} days`, accent),
            ]),
            el('div', { display: 'flex', flexDirection: 'column', gap: 14 }, [
                textBlock(title, titleStyle(title.length > 24 ? 62 : 76), 1),
                textBlock(clip(c.hook || '', 90), { fontSize: 30, fontWeight: 700, color: INK }, 1),
                el('div', { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 6 }, steps.map((t) => el('div', {
                    display: 'flex', alignItems: 'center', gap: 14, fontSize: 23, fontWeight: 500, color: MUTED,
                }, [
                    el('div', { display: 'flex', width: 24, height: 24, borderRadius: 6, border: `3px solid ${accent}`, flexShrink: 0 }, []),
                    textBlock(t, { fontSize: 23, fontWeight: 500, color: MUTED }, 1),
                ]))),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                counts.length ? stats(counts) : textBlock('Start today. Bring a friend.', { fontSize: 24, fontWeight: 500, color: MUTED }, 1),
                cta('Do it with me', accent),
            ]),
        ]),
    ]);
};

// A core campaign (/go/<slug>): the name, one line, and the picture people remember:
// the same place before and after, or the sign a town could put up. Both are made up and say "Concept".
const coreCard = (c, host, origin) => {
    const accent = accentFor(c.color);
    usePalette(accent);
    const towns = Number(c.towns) || 0;
    const words = el('div', { position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...PADDED, width: 750 - PAD_X * 2, flexShrink: 0 }, [
        brand(accent, host),
        el('div', { display: 'flex', flexDirection: 'column', gap: 18 }, [
            textBlock(c.title, titleStyle(68), 3),
            textBlock(clip(c.hook || '', 100), { fontSize: 30, fontWeight: 700, lineHeight: 1.3, color: INK }, 3),
        ]),
        el('div', { display: 'flex', alignItems: 'center', gap: 24 }, [
            cta('Run it in your town', accent),
            ...(towns ? [stats([[towns, towns === 1 ? 'town' : 'towns']])] : []),
        ]),
    ]);
    const concept = el('div', { position: 'absolute', right: 20, bottom: 18, display: 'flex', fontSize: 18, fontWeight: 500, color: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.55)', padding: '4px 12px', borderRadius: 99 }, 'Concept');
    const sign = el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, width: 380, height: 270, borderRadius: 24, border: '6px solid #FFFFFF', backgroundColor: '#1F6B45', color: '#FFFFFF', boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }, [
        el('div', { display: 'flex', fontSize: 24, fontWeight: 500 }, 'Welcome to'),
        el('div', { display: 'flex', fontSize: 50, fontWeight: 800 }, 'Your Town'),
        el('div', { display: 'flex', fontSize: 27, fontWeight: 800, color: '#FFD98A' }, 'We saved a child\u2019s life'),
    ]);
    const side = c.slug === 'save-a-child'
        ? el('div', { position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 450, flexShrink: 0, height: CARD_HEIGHT, backgroundImage: 'linear-gradient(180deg, #8ED1EA 0%, #FCE9C4 70%, #B9CF85 70%)' }, [sign, concept])
        : el('div', { position: 'relative', display: 'flex', width: 450, flexShrink: 0, height: CARD_HEIGHT }, [
            el('img', { width: 450, height: CARD_HEIGHT, objectFit: 'cover' }, undefined, { src: c.picture || `${origin || ''}/campaigns/bring-it-back-card.jpg`, width: 450, height: CARD_HEIGHT }), concept]);
    return frame(accent, [el('div', { position: 'relative', display: 'flex', width: CARD_WIDTH, height: CARD_HEIGHT }, [words, side])]);
};

// A mission (/mi/<id>): one real thing anyone can go and do. Counts are never
// shown here, only what to do, where and by when.
const MISSION_COLORS = {
    cleanup: '#0E9F6E', planting: '#15803D', water: '#0284C7', wildlife: '#65A30D', food: '#EA580C', repair: '#B45309',
    build: '#A16207', energy: '#CA8A04', teach: '#0E7490', care: '#DB2777', health: '#E11D48', animals: '#9333EA',
    civic: '#4F46E5', outreach: '#C026D3', research: '#2563EB', design: '#7C3AED', translate: '#0891B2', other: '#16A085',
};
const EFFORT_LABEL = { hour: 'About an hour', day: 'About a day', week: 'About a week' };
const missionCard = (m, host) => {
    const accent = accentFor(MISSION_COLORS[m.category] || '#16A085');
    usePalette(accent);
    const title = clip(m.title || 'A mission', 80);
    const where = m.is_remote ? 'Anywhere, from where you live' : clip([m.place_name, m.city].filter(Boolean).join(', ') || 'Near you', 60);
    const left = m.deadline ? Math.max(0, Math.ceil((new Date(m.deadline).getTime() - Date.now()) / 86400000)) : 0;
    const kind = m.kind === 'paid' ? 'Paid mission' : m.kind === 'reward' ? 'Reward mission' : 'Volunteer mission';
    return frame(accent, [
        el('div', { position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...PADDED }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(m.is_seed ? `${kind} \u00b7 Example` : kind, accent),
            ]),
            el('div', { display: 'flex', flexDirection: 'column', gap: 16 }, [
                textBlock(title, titleStyle(title.length > 40 ? 58 : 70), 2),
                ...(TYPE.blurb ? [textBlock(clip(m.description || '', 150), { fontSize: 26, fontWeight: 500, lineHeight: 1.35, color: MUTED }, 2)] : []),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                el('div', { display: 'flex', flexDirection: 'column', gap: 6 }, [
                    el('div', { display: 'flex', alignItems: 'center', gap: 12 }, [
                        el('div', { display: 'flex', width: 14, height: 14, borderRadius: 7, backgroundColor: accent, flexShrink: 0 }, []),
                        textBlock(where, { fontSize: 24, fontWeight: 700, color: INK }, 1),
                    ]),
                    textBlock(`${EFFORT_LABEL[m.effort] || 'Short and simple'}${left ? ` \u00b7 ${left} ${left === 1 ? 'day' : 'days'} left` : ''}`, { fontSize: 22, fontWeight: 500, color: MUTED }, 1),
                ]),
                cta('I\u2019ll do it', accent),
            ]),
        ]),
    ]);
};

// ---------------------------------------------------------------------------
// Polls and bills (supabase/migrations/20270104900000_idea_bar_polls_and_bills.sql)
// ---------------------------------------------------------------------------
const POLL_ACCENT = '#E11D48';
const WORLD_ACCENT = '#2563EB';
const BILL_ACCENT = '#5B8CFF';

// One result row: a bar filled to the share, the label and the percent.
const resultRow = (label, pct, accent, lead) => el('div', {
    position: 'relative', display: 'flex', alignItems: 'center', height: 54, width: CARD_WIDTH - PAD_X * 2,
    borderRadius: 14, backgroundColor: LOOK === 'cream' ? '#00000010' : '#FFFFFF12', overflow: 'hidden',
}, [
    el('div', {
        position: 'absolute', top: 0, left: 0, height: 54, display: 'flex', borderRadius: 14,
        width: Math.max(0, Math.round(((CARD_WIDTH - PAD_X * 2) * Math.min(100, Number(pct) || 0)) / 100)),
        backgroundColor: lead ? accent : `${accent}88`,
    }, []),
    el('div', { position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: CARD_WIDTH - PAD_X * 2 - 44, padding: '0 22px' }, [
        el('div', { display: 'flex', fontSize: 25, fontWeight: lead ? 800 : 500, color: INK, whiteSpace: 'nowrap', overflow: 'hidden', maxWidth: 820 }, clip(label, 48)),
        el('div', { display: 'flex', fontSize: 26, fontWeight: 800, color: INK }, `${Math.round(Number(pct) || 0)}%`),
    ]),
]);

// A choice people haven't seen results for: an outlined row.
const choiceRow = (label, accent) => el('div', {
    display: 'flex', alignItems: 'center', height: 50, width: CARD_WIDTH - PAD_X * 2 - 44, padding: '0 22px', gap: 16,
    borderRadius: 14, border: `2px solid ${accent}77`,
}, [
    el('div', { display: 'flex', width: 20, height: 20, borderRadius: 999, border: `3px solid ${accent}` }, []),
    el('div', { display: 'flex', fontSize: 25, fontWeight: 500, color: INK, whiteSpace: 'nowrap', overflow: 'hidden', maxWidth: 880 }, clip(label, 52)),
]);

// Agree/disagree polls: one bar in three parts.
const scaleBar = (options, accent) => {
    const pct = (i) => Number(options[i]?.pct) || 0;
    const parts = [
        ['Disagree', pct(0) + pct(1), '#94A3B8'],
        ['Not sure', pct(2), '#64748B'],
        ['Agree', pct(3) + pct(4), accent],
    ];
    const width = CARD_WIDTH - PAD_X * 2;
    const total = Math.max(1, parts.reduce((a, [, v]) => a + v, 0));
    return el('div', { display: 'flex', flexDirection: 'column', gap: 16 }, [
        el('div', { display: 'flex', width, height: 40, borderRadius: 999, overflow: 'hidden' },
            parts.map(([, v, color]) => el('div', { display: 'flex', height: 40, width: Math.round((width * v) / total), backgroundColor: color }, []))),
        el('div', { display: 'flex', justifyContent: 'space-between', width },
            parts.map(([label, v, color]) => el('div', { display: 'flex', alignItems: 'baseline', gap: 10 }, [
                el('div', { display: 'flex', fontSize: 40, fontWeight: 800, color: color === '#64748B' ? MUTED : INK }, `${Math.round((v * 100) / total)}%`),
                el('div', { display: 'flex', fontSize: 22, fontWeight: 500, color: MUTED }, label),
            ]))),
    ]);
};

const pollCard = (poll, host) => {
    const world = poll.scope === 'world';
    const accent = CATEGORY_COLORS[String(poll.topic || '').toLowerCase()] || (world ? WORLD_ACCENT : POLL_ACCENT);
    usePalette(accent);
    const question = clip(poll.question || 'A question for everyone', 140);
    const options = Array.isArray(poll.options) ? poll.options : [];
    const show = !!poll.show_results && options.some((o) => o.pct !== null && o.pct !== undefined);
    const voters = Number(poll.voters) || 0;
    const top = show ? Math.max(...options.map((o) => Number(o.pct) || 0)) : -1;
    const isScale = poll.kind === 'scale';
    const rows = isScale ? null : options.slice(0, show ? 4 : 3);
    const qSize = question.length <= 50 ? 58 : question.length <= 90 ? 48 : 40;
    const facts = [[voters, voters === 1 ? 'vote' : 'votes']];
    if (world && Number(poll.countries) > 1) facts.push([Number(poll.countries), 'countries']);
    const closed = poll.status === 'closed';

    return frame(accent, [
        el('div', { position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...PADDED }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(closed ? 'Results' : world ? 'World poll' : 'Poll', accent),
            ]),
            el('div', { display: 'flex', flexDirection: 'column', gap: 22 }, [
                textBlock(question, titleStyle(qSize), 2),
                isScale
                    ? (show ? scaleBar(options, accent) : el('div', { display: 'flex', gap: 10 }, options.map((o) => el('div', {
                        display: 'flex', padding: '10px 16px', borderRadius: 999, border: `2px solid ${accent}77`, fontSize: 20, fontWeight: 500, color: INK,
                    }, clip(o.label, 20)))))
                    : el('div', { display: 'flex', flexDirection: 'column', gap: 10 },
                        rows.map((o) => (show ? resultRow(o.label, o.pct, accent, Number(o.pct) === top) : choiceRow(o.label, accent)))),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                stats(facts),
                cta(closed ? 'See the results' : show ? 'Add your vote' : 'Vote to see the results', accent),
            ]),
        ]),
    ]);
};

const BILL_STEPS = [
    ['introduced', 'Introduced'], ['committee', 'Committee'], ['floor', 'Vote'], ['passed', 'Passed'], ['law', 'Law'],
];
const billStep = (stage) => ({
    introduced: 0, committee: 1, floor: 2, ballot: 2, passed_one: 3, passed_both: 3, signed: 4, enacted: 4,
}[stage] ?? -1);

const billCard = (bill, host) => {
    const accent = CATEGORY_COLORS[String(bill.topic || '').toLowerCase()] || BILL_ACCENT;
    usePalette(accent);
    const title = clip(bill.title || 'A bill', 110);
    const where = clip([bill.bill_number, bill.jurisdiction].filter(Boolean).join(' \u00b7 '), 40);
    const step = billStep(bill.stage);
    const ended = ['vetoed', 'failed', 'withdrawn'].includes(bill.stage);
    const voters = Number(bill.voters) || 0;
    const width = CARD_WIDTH - PAD_X * 2;

    return frame(accent, [
        el('div', { position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...PADDED }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill(where || 'Bill', accent),
            ]),
            el('div', { display: 'flex', flexDirection: 'column', gap: 26 }, [
                textBlock(title, titleStyle(title.length <= 40 ? 64 : title.length <= 80 ? 52 : 44), 2),
                ended
                    ? el('div', { display: 'flex', fontSize: 30, fontWeight: 800, color: MUTED }, clip(bill.stage_label || bill.stage, 30))
                    : el('div', { display: 'flex', alignItems: 'center', width }, BILL_STEPS.map(([, label], i) => el('div', {
                        display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10, width: Math.floor(width / BILL_STEPS.length),
                    }, [
                        el('div', { display: 'flex', alignItems: 'center', width: Math.floor(width / BILL_STEPS.length) }, [
                            el('div', {
                                display: 'flex', width: 26, height: 26, borderRadius: 999,
                                backgroundColor: i <= step ? accent : 'transparent', border: `3px solid ${i <= step ? accent : `${MUTED}88`}`,
                                boxShadow: i === step ? `0 0 0 8px ${accent}44` : 'none',
                            }, []),
                            ...(i < BILL_STEPS.length - 1 ? [el('div', { display: 'flex', height: 4, flexGrow: 1, marginLeft: 6, marginRight: 6, backgroundColor: i < step ? accent : `${MUTED}55` }, [])] : []),
                        ]),
                        el('div', { display: 'flex', fontSize: 20, fontWeight: i === step ? 800 : 500, color: i === step ? INK : MUTED }, label),
                    ]))),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                stats([[voters, voters === 1 ? 'person weighed in' : 'people weighed in'], [Number(bill.followers) || 0, 'following']]),
                cta('Where do you stand?', accent),
            ]),
        ]),
    ]);
};

const fallbackCard = (host) => (usePalette(DEFAULT_ACCENT), frame(DEFAULT_ACCENT, [
    el('div', {
        position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        ...PADDED,
    }, [
        brand(DEFAULT_ACCENT, host),
        el('div', { display: 'flex', flexDirection: 'column', gap: 20 }, [
            textBlock('Fix something in your town. Find people to help.', titleStyle(72), 3),
            textBlock('Join a cleanup, a club or a small job near you, or start one of your own.', { fontSize: 28, fontWeight: 500, color: MUTED }, 2),
        ]),
        el('div', { display: 'flex' }, [cta('Join in', DEFAULT_ACCENT)]),
    ]),
]));

/**
 * Build the satori element tree for a share card.
 * @param {{ kind: 'idea'|'profile'|'club'|'flagship'|'question'|'challenge'|'core'|'mission'|'site', data?: object, origin?: string, colorway?: string, type?: string }} input
 *   data is the raw Supabase row (ideas, profiles or groups); the app's
 *   camelCase objects work too. origin is the site URL.
 *   colorway: 'deep' (default, a dark shade of the category color),
 *   'midnight', 'cream' or 'aurora'. type: 'editorial' (default, serif
 *   title), 'classic' or 'poster'. Campton picked Deep + Editorial on 2026-12-19.
 */
export const DEFAULT_COLORWAY = 'deep';
export const DEFAULT_TYPE = 'editorial';

export function buildCardTree({ kind, data, origin, colorway = DEFAULT_COLORWAY, type = DEFAULT_TYPE } = {}) {
    const host = hostOf(origin);
    LOOK = CARD_COLORWAYS.includes(colorway) ? colorway : DEFAULT_COLORWAY;
    TYPE = TYPE_LAYOUTS[type] || TYPE_LAYOUTS[DEFAULT_TYPE];
    if (!data) return fallbackCard(host);
    if (kind === 'idea') return ideaCard(data, host);
    if (kind === 'profile') return data.badge?.key ? badgeCard(data, host) : profileCard(data, host);
    if (kind === 'club') return clubCard(data, host);
    if (kind === 'flagship') return flagshipCard(data, host);
    if (kind === 'poll') return pollCard(data, host);
    if (kind === 'bill') return billCard(data, host);
    if (kind === 'question') return questionCard(data, host);
    if (kind === 'challenge') return challengeCard(data, host);
    if (kind === 'core') return coreCard(data, host, origin);
    if (kind === 'mission') return missionCard(data, host);
    return fallbackCard(host);
}

/**
 * Text for og:title / og:description / twitter:title / twitter:description.
 */
export function buildShareMeta({ kind, data } = {}) {
    if (!data) {
        return {
            title: `${SITE_NAME}: fix something in your town`,
            description: 'Join a cleanup, a club or a small job near you, or start one of your own.',
        };
    }
    if (kind === 'profile' && data.badge?.key) {
        const who = plain(data.display_name || data.username || 'Someone');
        const badge = plain(data.badge.name || 'a badge') + (data.badge.tier_label ? ` (${plain(data.badge.tier_label)})` : '');
        return {
            title: `${who} earned ${badge} on ${SITE_NAME}`,
            imageAlt: `${badge} badge earned by ${who}`,
            description: clip(`${data.badge.description || ''} Badges on ${SITE_NAME} come only from work someone else confirmed.`, 200),
        };
    }
    if (kind === 'idea') {
        const author = plain(data.author_name || data.author || '');
        return {
            title: clip(data.title || 'An idea', 90),
            description: clip(
                `${clip(data.description || data.solution || data.markdown_body || '', 150)}${author ? ` Shared by ${author} on ${SITE_NAME}.` : ''}`.trim()
                || `An idea on ${SITE_NAME}.`,
                200,
            ),
        };
    }
    if (kind === 'profile') {
        const name = plain(data.display_name || data.username || 'Someone');
        return {
            title: `${name} on ${SITE_NAME}`,
            imageAlt: `${name}'s profile card on ${SITE_NAME}`,
            description: clip(data.bio || `See the ideas ${name} is building on ${SITE_NAME}.`, 200),
        };
    }
    if (kind === 'flagship') {
        const name = plain(data.name || 'A flagship mission');
        return {
            title: `${name}: ${plain(data.day || 'a flagship mission')} on ${SITE_NAME}`,
            imageAlt: `${name}, ${plain(data.dateLabel || '')}`,
            description: clip(`${data.hook || ''} ${data.summary || ''}`.trim() || `Join a crew near you, or start one.`, 200),
        };
    }
    if (kind === 'question') {
        const q = plain(data.question || 'Today\u2019s question');
        const choices = (Array.isArray(data.choices) ? data.choices : []).map(plain).join(', ');
        return {
            title: clip(`${q} | Daily question on ${SITE_NAME}`, 110),
            imageAlt: clip(`Daily question: ${q} Answers: ${choices}`, 200),
            description: clip(`${choices ? `${choices}? ` : ''}Tap your answer, then see how everyone and your state answered.`, 200),
        };
    }
    if (kind === 'core') {
        return {
            title: `${plain(data.title)} | ${SITE_NAME}`,
            imageAlt: clip(`${plain(data.title)}. ${plain(data.hook)}`, 200),
            description: clip(`${data.hook} ${data.why}`, 200),
        };
    }
    if (kind === 'challenge') {
        const title = plain(data.title || 'A challenge');
        return {
            title: `${title}: a challenge on ${SITE_NAME}`,
            imageAlt: `${title}, ${Array.isArray(data.steps) ? data.steps.length : 0} steps`,
            description: clip(`${data.hook || ''} ${data.why || ''}`.trim() || 'Short steps you can start today.', 200),
        };
    }
    if (kind === 'mission') {
        const title = plain(data.title || 'A mission');
        const where = data.is_remote ? 'anywhere' : plain([data.place_name, data.city].filter(Boolean).join(', ') || 'near you');
        return {
            title: clip(`${title} | a mission on ${SITE_NAME}`, 110),
            imageAlt: clip(`Mission: ${title}, ${where}`, 200),
            description: clip(`${data.description || ''} Sign up, do it, and post your proof on ${SITE_NAME}.`.trim(), 200),
        };
    }
    if (kind === 'club') {
        const name = plain(data.name || 'A club');
        return {
            title: `${name}, a club on ${SITE_NAME}`,
            imageAlt: `${name}, a club on ${SITE_NAME}`,
            description: clip(data.description || `Join ${name} and build ideas together.`, 200),
        };
    }
    if (kind === 'poll') {
        const n = Number(data.voters) || 0;
        return {
            title: clip(data.question || 'A poll', 100),
            imageAlt: `Poll: ${clip(data.question || '', 120)}`,
            description: clip(`${n ? `${n.toLocaleString('en-US')} ${n === 1 ? 'person has' : 'people have'} voted. ` : ''}${data.show_results ? 'See how people answered and add your vote' : 'Vote to see how everyone answered'} on ${SITE_NAME}.`, 200),
        };
    }
    if (kind === 'bill') {
        const where = plain([data.bill_number, data.jurisdiction].filter(Boolean).join(', '));
        return {
            title: clip(`${data.title || 'A bill'}${where ? ` (${where})` : ''}`, 110),
            imageAlt: `${plain(data.title || 'A bill')}: ${plain(data.stage_label || '')}`,
            description: clip(`${data.summary || ''} Where do you stand? Support, oppose or not sure, on ${SITE_NAME}.`, 200),
        };
    }
    return buildShareMeta({});
}
