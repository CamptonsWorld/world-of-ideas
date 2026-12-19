// Idea categories, grouped into a few themes that match what the site is for:
// getting real change done. A category's colour comes from its theme, so every
// chip, card and page shows the same, readable colour for the same subject.

export const THEMES = [
    { id: 'planet', label: 'Climate & nature', icon: '🌿', color: '#15803d' },
    { id: 'health', label: 'Health & food', icon: '🩺', color: '#be123c' },
    { id: 'cities', label: 'Cities & places', icon: '🏙️', color: '#c2410c' },
    { id: 'civic', label: 'Rights & government', icon: '⚖️', color: '#4f46e5' },
    { id: 'learning', label: 'Learning & thought', icon: '📚', color: '#0e7490' },
    { id: 'economy', label: 'Work & money', icon: '💼', color: '#a16207' },
    { id: 'tech', label: 'Tech & science', icon: '🤖', color: '#2563c9' },
    { id: 'culture', label: 'Arts & culture', icon: '🎨', color: '#7c3aed' },
    { id: 'community', label: 'Community', icon: '🤝', color: '#be185d' },
];
const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));

const BASE = [
    { id: 'apps', label: 'Apps', icon: '📱', placeholder: 'E.g., Decentralized Voting dApp', theme: 'tech' },
    { id: 'ai', label: 'AI', icon: '🤖', placeholder: 'E.g., Ethical AI Governance Model', theme: 'tech' },
    { id: 'arts', label: 'Arts', icon: '🎨', placeholder: 'E.g., Public Mural DAO', theme: 'culture' },
    { id: 'biotech', label: 'Biotech', icon: '🧬', placeholder: 'E.g., Open Source Insulin', theme: 'health' },
    { id: 'business', label: 'Business', icon: '💼', placeholder: 'E.g., DAO-Managed Food Trucks', theme: 'economy' },
    { id: 'civil_rights', label: 'Civil rights & justice', icon: '⚖️', placeholder: 'E.g., Transparent Legal Aid', theme: 'civic' },
    { id: 'community', label: 'Community', icon: '🤝', placeholder: 'E.g., Local Skills Exchange', theme: 'community' },
    { id: 'ecology', label: 'Ecology & environment', icon: '🌿', placeholder: 'E.g., Urban Mycoremediation', theme: 'planet' },
    { id: 'economics', label: 'Economics', icon: '📈', placeholder: 'E.g., Community Currency', theme: 'economy' },
    { id: 'education', label: 'Education', icon: '📚', placeholder: 'E.g., AI Tutor for Rural Schools', theme: 'learning' },
    { id: 'energy', label: 'Energy', icon: '⚡', placeholder: 'E.g., Neighborhood Microgrid', theme: 'planet' },
    { id: 'entertainment', label: 'Entertainment', icon: '🎬', placeholder: 'E.g., Open World Farming Sim', theme: 'culture' },
    { id: 'fashion', label: 'Fashion & design', icon: '👗', placeholder: 'E.g., Zero-Waste Clothing Lines', theme: 'culture' },
    { id: 'food', label: 'Food & farming', icon: '🌾', placeholder: 'E.g., Vertical Farming Co-op', theme: 'health' },
    { id: 'futurism', label: 'Futurism', icon: '🔭', placeholder: 'E.g., 100-Year City Plan', theme: 'learning' },
    { id: 'gaming', label: 'Gaming', icon: '🎮', placeholder: 'E.g., Civic Simulation MMO', theme: 'culture' },
    { id: 'global', label: 'Global affairs', icon: '🌍', placeholder: 'E.g., Cross-Border Water Treaty', theme: 'civic' },
    { id: 'health', label: 'Health care', icon: '🏥', placeholder: 'E.g., Mobile Mental Health Pods', theme: 'health' },
    { id: 'infrastructure', label: 'Infrastructure', icon: '🏗️', placeholder: 'E.g., High-Speed Maglev Loop', theme: 'cities' },
    { id: 'invention', label: 'Invention', icon: '🛠️', placeholder: 'E.g., Modular Solar Grid', theme: 'tech' },
    { id: 'literature', label: 'Literature', icon: '📖', placeholder: 'E.g., Interactive E-Book Platform', theme: 'learning' },
    { id: 'marketing', label: 'Marketing', icon: '📣', placeholder: 'E.g., Ethical Ad Network', theme: 'economy' },
    { id: 'media', label: 'Media & film', icon: '🎥', placeholder: 'E.g., Independent Journalism Hub', theme: 'culture' },
    { id: 'music', label: 'Music & audio', icon: '🎵', placeholder: 'E.g., Fair Share Streaming Protocol', theme: 'culture' },
    { id: 'offgrid', label: 'Off-grid living', icon: '🏕️', placeholder: 'E.g., Earthship Blueprints', theme: 'planet' },
    { id: 'philanthropy', label: 'Philanthropy', icon: '💚', placeholder: 'E.g., Micro-Grant Network', theme: 'community' },
    { id: 'philosophy', label: 'Philosophy', icon: '🧠', placeholder: 'E.g., The Ethics of Digital Ownership', theme: 'learning' },
    { id: 'policy', label: 'Policy', icon: '📜', placeholder: 'E.g., Universal Creative Income', theme: 'civic' },
    { id: 'robotics', label: 'Robotics', icon: '🦾', placeholder: 'E.g., Automated Trash Sorter', theme: 'tech' },
    { id: 'social_impact', label: 'Social impact', icon: '🤲', placeholder: 'E.g., Poverty Alleviation Algorithm', theme: 'community' },
    { id: 'space', label: 'Space', icon: '🚀', placeholder: 'E.g., Asteroid Mining Safety', theme: 'tech' },
    { id: 'spirituality', label: 'Spirituality', icon: '🕯️', placeholder: 'E.g., Interfaith Dialogue Platform', theme: 'learning' },
    { id: 'startups', label: 'Startups', icon: '🦄', placeholder: 'E.g., Incubator for non-profits', theme: 'economy' },
    { id: 'sustainability', label: 'Sustainability', icon: '♻️', placeholder: 'E.g., Plastic Alternative Pack', theme: 'planet' },
    { id: 'travel', label: 'Travel', icon: '✈️', placeholder: 'E.g., Eco-Tourism Passport', theme: 'cities' },
    { id: 'urban', label: 'Urban planning', icon: '🏙️', placeholder: 'E.g., Pedestrian-First City Center', theme: 'cities' },
    { id: 'wellness', label: 'Wellness', icon: '🧘', placeholder: 'E.g., Community Meditation Spaces', theme: 'health' },
    { id: 'wildcards', label: 'Something else', icon: '🃏', placeholder: 'E.g., An idea that fits nowhere else', theme: 'community' },
    { id: 'work', label: 'Work life', icon: '👔', placeholder: 'E.g., 4-Day Work Week Policy', theme: 'economy' },
];

// Every category carries its theme's colour and label. `group` is kept for older code.
export const CATEGORIES = BASE.map((c) => ({ ...c, color: THEME_BY_ID[c.theme].color, group: THEME_BY_ID[c.theme].label }));
const BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// Older ideas and imports use a few other spellings.
const ALIASES = {
    spiritual: 'spirituality', environment: 'ecology', climate: 'ecology', technology: 'apps', tech: 'apps',
    civil: 'civil_rights', 'civil rights': 'civil_rights', justice: 'civil_rights', social: 'social_impact',
    'social impact': 'social_impact', 'off-grid': 'offgrid', 'off grid': 'offgrid', film: 'media', art: 'arts',
    government: 'policy', politics: 'policy', healthcare: 'health', agriculture: 'food', city: 'urban', cities: 'urban',
    jobs: 'work', money: 'economics', finance: 'economics', science: 'invention', general: 'wildcards', other: 'wildcards',
};
const FALLBACK = { id: 'idea', label: 'Idea', icon: '💡', theme: 'community', color: '#475569', placeholder: 'E.g., A better way to…' };

const keyOf = (value) => String(value ?? '').trim().toLowerCase().replace(/[-\s]+/g, (m) => (m.includes('-') ? '-' : ' '));

// Look up a category by id, label or a known alias. Unknown values still get a tidy label.
export const getCategory = (value) => {
    const key = keyOf(value);
    if (!key) return FALLBACK;
    const id = BY_ID[key] ? key : BY_ID[key.replace(/ /g, '_')] ? key.replace(/ /g, '_') : ALIASES[key];
    if (id && BY_ID[id]) return BY_ID[id];
    const byLabel = CATEGORIES.find((c) => c.label.toLowerCase() === key);
    if (byLabel) return byLabel;
    const words = String(value).trim().replace(/_/g, ' ');
    return { ...FALLBACK, id: key, label: words.charAt(0).toUpperCase() + words.slice(1) };
};
export const categoryLabel = (value) => getCategory(value).label;
export const categoryColor = (value) => getCategory(value).color;
export const getTheme = (id) => THEME_BY_ID[id] || null;
export const categoriesInTheme = (themeId) => CATEGORIES.filter((c) => c.theme === themeId);
