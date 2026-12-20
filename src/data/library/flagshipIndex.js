// Small lookup of which ideas have a flagship plan, so idea pages can show the
// Blueprint tab without loading every plan. Keep in step with flagships.js
// (npm run test:library checks it).
export const FLAGSHIP_INDEX = [
    { slug: 'zero-hunger-grid', ideaTitle: 'Zero Hunger Grid' },
    { slug: 'clean-water-commons', ideaTitle: 'Clean Water Commons' },
    { slug: 'solar-commons', ideaTitle: 'Solar Commons: Neighborhood-Owned Microgrids' },
    { slug: 'community-land-trust', ideaTitle: 'Community Land Trusts at Scale' },
    { slug: 'health-every-village', ideaTitle: 'Health in Every Village' },
    { slug: 'cool-cities', ideaTitle: 'Cool Cities: Shade, Green Roofs and Cool Streets' },
    { slug: 'plastic-to-bricks', ideaTitle: 'Plastic to Bricks' },
    { slug: 'open-farm-robots', ideaTitle: 'Open-Source Farm Robots' },
    { slug: 'heat-pumps-every-home', ideaTitle: 'Heat Pumps for Every Home' },
    { slug: 'community-mesh', ideaTitle: 'Universal Basic Connectivity' },
];
const SLUGS = new Set(FLAGSHIP_INDEX.map((f) => f.slug));
const BY_TITLE = Object.fromEntries(FLAGSHIP_INDEX.map((f) => [f.ideaTitle.toLowerCase(), f.slug]));

/** The flagship plan slug for an idea, if it has one (by idea_data.flagship, else by title). */
export function flagshipSlugForIdea(idea) {
    if (!idea) return null;
    let data = idea.idea_data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { data = null; } }
    const slug = data?.flagship || idea.flagship;
    if (slug && SLUGS.has(slug)) return slug;
    return BY_TITLE[String(idea.title || '').toLowerCase()] || null;
}
