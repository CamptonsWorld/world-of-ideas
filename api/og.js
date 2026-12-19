// Serves /og/<kind>/<id>.png and /og/site.png (see vercel.json rewrites):
// the 1200x630 image social sites show in a link preview.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { ImageResponse } from '@vercel/og';
import { KINDS, fetchRow, isValidId, siteOrigin } from './_lib/share.js';
import { buildCardTree, CARD_FONTS, CARD_WIDTH, CARD_HEIGHT } from '../src/share/cardTemplate.js';

// Node.js runtime, not edge: @vercel/og's image engine (resvg + yoga wasm) is
// about 1.3 MB, over the 1 MB edge-function limit on Vercel's Hobby plan.
export const config = { runtime: 'nodejs' };

// woff, ttf or otf: anything else (an HTML login page, a 404 page) would crash the renderer.
const isFontFile = (buf) => {
  const sig = Buffer.from(buf).subarray(0, 4).toString('latin1');
  return sig === 'wOFF' || sig === 'OTTO' || sig === 'true' || sig === '\0\x01\0\0';
};

// The same fonts as public/fonts, from the @fontsource/inter package. Written
// out literally so Vercel's file tracing ships them inside this function; add a
// line here if src/share/cardTemplate.js gains a font.
const require = createRequire(import.meta.url);
const PACKAGE_FONTS = {
  '@fontsource/inter/files/inter-latin-500-normal.woff': require.resolve('@fontsource/inter/files/inter-latin-500-normal.woff'),
  '@fontsource/inter/files/inter-latin-800-normal.woff': require.resolve('@fontsource/inter/files/inter-latin-800-normal.woff'),
};

// Read the fonts from disk first. Fetching them from the site fails on
// password-protected preview deployments, which answer with a login page.
async function loadFonts(origin) {
  const out = [];
  for (const f of CARD_FONTS || []) {
    const src = f.url || f.src || f.path;
    if (!src) continue;
    let data = null;
    try {
      if (PACKAGE_FONTS[f.file]) data = await readFile(PACKAGE_FONTS[f.file]);
    } catch { /* not bundled: try the network */ }
    if (!data || !isFontFile(data)) {
      try {
        const res = await fetch(new URL(src, origin));
        if (res.ok) data = Buffer.from(await res.arrayBuffer());
      } catch { /* fall back to the bundled default font */ }
    }
    if (data && isFontFile(data)) out.push({ name: f.name, weight: f.weight, style: f.style || 'normal', data });
  }
  return out;
}

export async function GET(req) {
  const url = new URL(req.url);
  const kind = url.searchParams.get('kind');
  const id = (url.searchParams.get('id') || '').replace(/\.png$/i, '');
  const origin = siteOrigin(req);
  // Card theme for the design mockups (?theme=paper|bold); the default is the live dark card.
  const theme = ['paper', 'bold'].includes(url.searchParams.get('theme')) ? url.searchParams.get('theme') : 'midnight';
  const colorway = url.searchParams.get('colorway') || 'midnight';
  const type = url.searchParams.get('type') || 'classic';
  const row = KINDS[kind] && isValidId(id) ? await fetchRow(kind, id) : null;

  const fonts = await loadFonts(origin);
  const template = row ? KINDS[kind].template : 'site';
  const render = async (data) => {
    const image = new ImageResponse(buildCardTree({ kind: template, data, origin, theme, colorway, type }), {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      ...(fonts.length ? { fonts } : {}),
    });
    return image.arrayBuffer();  // forces the render here, so a failure can be caught
  };

  let png;
  try {
    png = await render(row);
  } catch (err) {
    // Usually a picture that would not load (dead avatar link, huge inline image).
    // Draw the card again without pictures rather than fail the preview.
    console.warn('og render failed, retrying without pictures:', err?.message);
    const noImages = row && { ...row, author_avatar: null, title_image: null, thumbnail_url: null, avatar_url: null, banner_url: null };
    try {
      png = await render(noImages);
    } catch (err2) {
      console.error('og render failed again, sending the site card:', err2?.message);
      return Response.redirect(`${origin}/og-default.png`, 302);
    }
  }
  return new Response(png, {
    headers: {
      'content-type': 'image/png',
      'cache-control': row
        ? 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=604800'
        : 'public, max-age=300, s-maxage=300',
    },
  });
}
