// Renders sample share cards to share-card-previews/*.png so the design can be
// checked without deploying, and refreshes public/og-default.png. Uses the same
// template the server uses.
//   npm run cards:preview
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { buildCardTree, CARD_FONTS, CARD_THEMES, CARD_COLORWAYS, TYPE_LAYOUTS, CARD_WIDTH, CARD_HEIGHT } from '../src/share/cardTemplate.js';

const require = createRequire(import.meta.url);
const fonts = CARD_FONTS.map(({ name, weight, style, file }) => ({ name, weight, style, data: readFileSync(require.resolve(file)) }));
const dataUri = (path, mime) => `data:${mime};base64,${readFileSync(new URL(path, import.meta.url)).toString('base64')}`;
const photo = dataUri('../src/assets/map_bg.png', 'image/jpeg');
const face = dataUri('../src/assets/founder.png', 'image/png');
const origin = 'https://worldofideas.net';

const samples = {
    'idea-with-image': { kind: 'idea', data: {
        title: 'Solar canopies over every parking lot in America',
        description: 'Shade cars, charge EVs and power 30 million homes using land we have already paved over.',
        category: 'infrastructure', author_name: 'Campton Wilkins', author_avatar: face, title_image: photo,
        votes: 12840, comment_count: 412, forks: 96 } },
    'idea-text-only': { kind: 'idea', data: {
        title: 'A public library for tools',
        description: 'Borrow a drill, a sewing machine or a 3D printer the way you borrow a book. Neighborhood-run, membership funded.',
        category: 'philanthropy', author_name: 'Ada Rivers', votes: 342, comment_count: 28, forks: 4 } },
    'idea-long-title': { kind: 'idea', data: {
        title: 'Turn decommissioned shopping malls into vertical farms, maker spaces and affordable starter housing for young families',
        description: '<p>Malls are <b>dying</b> everywhere. Their roofs, loading docks and HVAC are perfect for indoor agriculture.</p>',
        category: 'ecology', author_name: 'Jordan Lee', votes: 1999, comment_count: 1, forks: 0 } },
    profile: { kind: 'profile', data: {
        display_name: 'Campton Wilkins', job: 'Founder', location: 'Austin, TX', avatar_url: face,
        bio: 'Building World of Ideas, a place where anyone can post an idea and find the people to make it real.',
        submissions: 37, followers_count: 2480, influence: 9150, border_color: '#7d5fff' } },
    club: { kind: 'club', data: {
        name: 'Climate Builders', category: 'Technology', color: '#1DD1A1', member_count: 1204,
        description: 'Engineers, policy nerds and tinkerers shipping real climate fixes, one idea at a time.' } },
    site: { kind: 'site' },
};

mkdirSync(new URL('../share-card-previews/', import.meta.url), { recursive: true });
for (const theme of CARD_THEMES) {
    for (const [name, input] of Object.entries(samples)) {
        if (theme !== 'midnight' && name === 'site') continue;
        const svg = await satori(buildCardTree({ ...input, origin, theme }), { width: CARD_WIDTH, height: CARD_HEIGHT, fonts });
        const png = new Resvg(svg, { fitTo: { mode: 'width', value: CARD_WIDTH } }).render().asPng();
        const file = theme === 'midnight' ? name : `${theme}-${name}`;
        writeFileSync(new URL(`../share-card-previews/${file}.png`, import.meta.url), png);
        console.log(`share-card-previews/${file}.png`);
    }
}

// Colorway x type layout grid for the dark-layout card (share-card-previews/looks/).
mkdirSync(new URL('../share-card-previews/looks/', import.meta.url), { recursive: true });
for (const colorway of CARD_COLORWAYS) {
    for (const type of Object.keys(TYPE_LAYOUTS)) {
        for (const name of ['idea-with-image', 'idea-text-only', 'profile', 'club']) {
            const svg = await satori(buildCardTree({ ...samples[name], origin, colorway, type }), { width: CARD_WIDTH, height: CARD_HEIGHT, fonts });
            const png = new Resvg(svg, { fitTo: { mode: 'width', value: CARD_WIDTH } }).render().asPng();
            writeFileSync(new URL(`../share-card-previews/looks/${colorway}-${type}-${name}.png`, import.meta.url), png);
        }
    }
}
console.log('share-card-previews/looks/');

// The site-wide card used by index.html when a link is not an idea, profile or
// club. Committed to public/, so re-run this after changing the design.
{
    const svg = await satori(buildCardTree({ kind: 'site' }), { width: CARD_WIDTH, height: CARD_HEIGHT, fonts });
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: CARD_WIDTH } }).render().asPng();
    writeFileSync(new URL('../public/og-default.png', import.meta.url), png);
    console.log('public/og-default.png');
}
