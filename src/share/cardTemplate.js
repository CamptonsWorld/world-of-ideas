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

// Colorways for the dark-layout card (design pass, Dec 2026).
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

const profileCard = (profile, host) => {
    const accent = accentFor(profile.border_color || profile.borderColor);
    usePalette(accent);
    const name = clip(profile.display_name || profile.username || 'Someone', 40);
    const subtitle = clip([profile.job, profile.location].filter(Boolean).join('  \u00B7  '), 70);
    const bio = clip(profile.bio || 'Sharing ideas that could change the world.', 170);

    return frame(accent, [
        el('div', {
            position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
            ...PADDED,
        }, [
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                brand(accent, host),
                pill('Creator', accent),
            ]),
            el('div', { display: 'flex', alignItems: 'center', gap: 44 }, [
                avatar(profile.avatar_url || profile.avatar, name, 200, accent),
                el('div', { display: 'flex', flexDirection: 'column', gap: 14, width: 740 }, [
                    textBlock(name, titleStyle(name.length > 22 ? 58 : 72), 2),
                    ...(subtitle ? [el('div', { display: 'flex', fontSize: 26, fontWeight: 800, color: accent }, subtitle)] : []),
                    ...(TYPE.blurb ? [textBlock(bio, { fontSize: 25, fontWeight: 500, lineHeight: 1.4, color: MUTED }, 3)] : []),
                ]),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                stats([
                    [profile.followers_count ?? profile.followersCount ?? 0, 'followers'],
                    [profile.submissions ?? 0, 'ideas'],
                    [profile.influence ?? 0, 'influence'],
                ]),
                cta('Follow their ideas', accent),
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

const fallbackCard = (host) => (usePalette(DEFAULT_ACCENT), frame(DEFAULT_ACCENT, [
    el('div', {
        position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        ...PADDED,
    }, [
        brand(DEFAULT_ACCENT, host),
        el('div', { display: 'flex', flexDirection: 'column', gap: 20 }, [
            textBlock('Submit your idea. Change the world.', titleStyle(80), 2),
            textBlock('Post an idea, find people to build it with, and watch it spread.', { fontSize: 28, fontWeight: 500, color: MUTED }, 2),
        ]),
        el('div', { display: 'flex' }, [cta('Share yours', DEFAULT_ACCENT)]),
    ]),
]));

// ---------------------------------------------------------------------------
// Alternative themes (design pass, Dec 2026). Same data, calmer layouts.
// 'paper': light, airy, matches the app's cream background.
// 'bold': one solid accent color, a huge title and almost nothing else.
// Both show one stat instead of three, so the card reads at phone size.
// ---------------------------------------------------------------------------

// The fields every theme needs, pulled from an idea, profile or club row.
const facts = (kind, data) => {
    if (kind === 'idea') {
        const votes = data.votes ?? 0;
        return {
            accent: CATEGORY_COLORS[String(data.category || data.type || '').toLowerCase()] || DEFAULT_ACCENT,
            eyebrow: categoryLabel(data.category || data.type),
            title: clip(data.title || 'Untitled idea', 100),
            blurb: clip(data.description || data.solution || data.body || data.markdown_body || '', 140),
            image: safeImage(data.title_image || data.titleImage || data.thumbnail_url || data.thumbnail),
            person: clip(data.author_name || data.author || '', 28),
            personAvatar: data.author_avatar || data.authorAvatar,
            stat: [votes, Number(votes) === 1 ? 'spark' : 'sparks'],
            badge: null,
        };
    }
    if (kind === 'profile') {
        const name = clip(data.display_name || data.username || 'Someone', 36);
        const followers = data.followers_count ?? data.followersCount ?? 0;
        return {
            accent: accentFor(data.border_color || data.borderColor),
            eyebrow: clip([data.job, data.location].filter(Boolean).join('  \u00B7  ') || 'Creator', 48),
            title: name,
            blurb: clip(data.bio || 'Sharing ideas that could change the world.', 120),
            image: null,
            person: '',
            personAvatar: data.avatar_url || data.avatar,
            stat: [followers, Number(followers) === 1 ? 'follower' : 'followers'],
            badge: 'avatar',
        };
    }
    const members = data.member_count ?? data.memberCount ?? (Array.isArray(data.members) ? data.members.length : 0);
    return {
        accent: accentFor(data.color),
        eyebrow: clip(data.category || 'Club', 24),
        title: clip(data.name || 'A new club', 56),
        blurb: clip(data.description || 'A club for people building ideas together.', 120),
        image: safeImage(data.banner_url),
        person: '',
        personAvatar: null,
        stat: [members, Number(members) === 1 ? 'member' : 'members'],
        badge: 'initials',
    };
};

const paperCard = (kind, data) => {
    const f = facts(kind, data);
    const ink = '#18181B';
    const muted = '#52525B';
    const bg = '#FBFAF7';
    const withImage = Boolean(f.image) && kind === 'idea';
    const textWidth = withImage ? CARD_WIDTH - PAD_X * 2 - 48 - 380 : CARD_WIDTH - PAD_X * 2;
    const titleText = f.title;
    const size = kind === 'idea' ? titleSize(titleText, !withImage) : (titleText.length > 22 ? 64 : 80);

    const lead = f.badge === 'avatar'
        ? [avatar(f.personAvatar, f.title, 120, f.accent)]
        : f.badge === 'initials'
            ? [el('div', {
                display: 'flex', alignItems: 'center', justifyContent: 'center', width: 96, height: 96, borderRadius: 26,
                backgroundColor: f.accent, color: '#FFFFFF', fontSize: 42, fontWeight: 800,
            }, initials(f.title))]
            : [];

    const textCol = el('div', {
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: textWidth, height: CARD_HEIGHT - PAD_Y * 2,
    }, [
        el('div', { display: 'flex', alignItems: 'center', gap: 12 }, [
            el('div', { display: 'flex', width: 14, height: 14, borderRadius: 999, backgroundColor: f.accent }, []),
            el('div', { display: 'flex', fontSize: 24, fontWeight: 800, color: ink, letterSpacing: -0.3 }, SITE_NAME),
        ]),
        el('div', { display: 'flex', flexDirection: 'column', gap: 18 }, [
            ...lead,
            el('div', { display: 'flex', fontSize: 22, fontWeight: 800, color: f.accent, letterSpacing: 1.5, textTransform: 'uppercase' }, f.eyebrow),
            textBlock(titleText, { fontSize: size, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1.5, color: ink }, kind === 'idea' ? 3 : 2),
            ...(f.blurb && kind !== 'idea' ? [textBlock(f.blurb, { fontSize: 26, fontWeight: 500, lineHeight: 1.4, color: muted }, 2)] : []),
        ]),
        el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
            f.person
                ? el('div', { display: 'flex', alignItems: 'center', gap: 12 }, [
                    avatar(f.personAvatar, f.person, 44, f.accent),
                    el('div', { display: 'flex', fontSize: 22, fontWeight: 800, color: ink, whiteSpace: 'nowrap' }, f.person),
                ])
                : el('div', { display: 'flex' }, []),
            el('div', { display: 'flex', alignItems: 'baseline', gap: 8 }, [
                el('div', { display: 'flex', fontSize: 30, fontWeight: 800, color: ink }, compact(f.stat[0])),
                el('div', { display: 'flex', fontSize: 21, fontWeight: 500, color: muted }, f.stat[1]),
            ]),
        ]),
    ]);

    return el('div', {
        position: 'relative', display: 'flex', width: CARD_WIDTH, height: CARD_HEIGHT,
        backgroundColor: bg, fontFamily: 'Inter', color: ink, overflow: 'hidden',
    }, [
        el('div', {
            position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, display: 'flex',
            backgroundImage: `radial-gradient(circle at 100% 0%, ${f.accent}33 0%, ${f.accent}00 45%)`,
        }, []),
        el('div', { position: 'relative', display: 'flex', ...PADDED, gap: 48, alignItems: 'center' }, [
            textCol,
            ...(withImage ? [el('img', {
                width: 380, height: CARD_HEIGHT - PAD_Y * 2, objectFit: 'cover', borderRadius: 28,
                boxShadow: '0 24px 60px rgba(24,24,27,0.18)',
            }, undefined, { src: f.image, width: 380, height: CARD_HEIGHT - PAD_Y * 2 })] : []),
        ]),
    ]);
};

const boldCard = (kind, data) => {
    const f = facts(kind, data);
    const titleText = f.title;
    const size = titleText.length <= 24 ? 96 : titleText.length <= 48 ? 80 : 64;

    const lead = f.badge === 'avatar'
        ? [avatar(f.personAvatar, f.title, 132, '#FFFFFF')]
        : [];

    return el('div', {
        position: 'relative', display: 'flex', width: CARD_WIDTH, height: CARD_HEIGHT,
        backgroundColor: f.accent, fontFamily: 'Inter', color: '#FFFFFF', overflow: 'hidden',
    }, [
        el('div', {
            position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, display: 'flex',
            backgroundImage: 'linear-gradient(160deg, rgba(255,255,255,0.18) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.35) 100%)',
        }, []),
        el('div', {
            position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', ...PADDED,
        }, [
            el('div', { display: 'flex', fontSize: 24, fontWeight: 800, letterSpacing: 2, textTransform: 'uppercase', color: 'rgba(255,255,255,0.8)' }, f.eyebrow),
            el('div', { display: 'flex', alignItems: 'center', gap: 40 }, [
                ...lead,
                textBlock(titleText, {
                    fontSize: size, fontWeight: 800, lineHeight: 1.0, letterSpacing: -2.5, color: '#FFFFFF',
                    width: lead.length ? CARD_WIDTH - PAD_X * 2 - 172 : CARD_WIDTH - PAD_X * 2,
                }, 3),
            ]),
            el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                el('div', { display: 'flex', alignItems: 'center', gap: 12 }, [
                    el('div', { display: 'flex', width: 16, height: 16, borderRadius: 999, backgroundColor: '#FFFFFF' }, []),
                    el('div', { display: 'flex', fontSize: 26, fontWeight: 800 }, SITE_NAME),
                    ...(f.person ? [el('div', { display: 'flex', fontSize: 24, fontWeight: 500, color: 'rgba(255,255,255,0.75)' }, `\u00B7  by ${f.person}`)] : []),
                ]),
                el('div', { display: 'flex', alignItems: 'baseline', gap: 8 }, [
                    el('div', { display: 'flex', fontSize: 32, fontWeight: 800 }, compact(f.stat[0])),
                    el('div', { display: 'flex', fontSize: 22, fontWeight: 500, color: 'rgba(255,255,255,0.8)' }, f.stat[1]),
                ]),
            ]),
        ]),
    ]);
};

export const CARD_THEMES = ['midnight', 'paper', 'bold'];

/**
 * Build the satori element tree for a share card.
 * @param {{ kind: 'idea'|'profile'|'club'|'site', data?: object, origin?: string, theme?: string }} input
 *   data is the raw Supabase row (ideas, profiles or groups); the app's
 *   camelCase objects work too. origin is the site URL, shown under the logo.
 *   theme is 'midnight' (default), 'paper' or 'bold'. For the midnight layout,
 *   colorway ('midnight', 'deep', 'cream', 'aurora') and type ('classic',
 *   'editorial', 'poster') change its colors and typography.
 */
export function buildCardTree({ kind, data, origin, theme = 'midnight', colorway = 'midnight', type = 'classic' } = {}) {
    const host = hostOf(origin);
    LOOK = CARD_COLORWAYS.includes(colorway) ? colorway : 'midnight';
    TYPE = TYPE_LAYOUTS[type] || TYPE_LAYOUTS.classic;
    if (!data) return fallbackCard(host);
    const known = kind === 'idea' || kind === 'profile' || kind === 'club';
    if (known && theme === 'paper') return paperCard(kind, data);
    if (known && theme === 'bold') return boldCard(kind, data);
    if (kind === 'idea') return ideaCard(data, host);
    if (kind === 'profile') return profileCard(data, host);
    if (kind === 'club') return clubCard(data, host);
    return fallbackCard(host);
}

/**
 * Text for og:title / og:description / twitter:title / twitter:description.
 */
export function buildShareMeta({ kind, data } = {}) {
    if (!data) {
        return {
            title: `${SITE_NAME}: submit your idea, change the world`,
            description: 'Post an idea, find people to build it with, and watch it spread.',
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
            description: clip(data.bio || `See the ideas ${name} is building on ${SITE_NAME}.`, 200),
        };
    }
    if (kind === 'club') {
        const name = plain(data.name || 'A club');
        return {
            title: `${name}, a club on ${SITE_NAME}`,
            description: clip(data.description || `Join ${name} and build ideas together.`, 200),
        };
    }
    return buildShareMeta({});
}
