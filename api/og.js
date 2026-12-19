// Serves /og/<kind>/<id>.png and /og/site.png (see vercel.json rewrites):
// the 1200x630 image social sites show in a link preview.
import { ImageResponse } from '@vercel/og';
import { KINDS, fetchRow, isValidId, siteOrigin } from './_lib/share.js';
import { buildCardTree, CARD_FONTS, CARD_WIDTH, CARD_HEIGHT } from '../src/share/cardTemplate.js';

// Node.js runtime, not edge: @vercel/og's image engine (resvg + yoga wasm) is
// about 1.3 MB, over the 1 MB edge-function limit on Vercel's Hobby plan.
export const config = { runtime: 'nodejs' };

async function loadFonts(origin) {
  const out = [];
  for (const f of CARD_FONTS || []) {
    try {
      const src = f.url || f.src || f.path;
      const res = await fetch(new URL(src, origin));
      if (res.ok) out.push({ name: f.name, weight: f.weight, style: f.style || 'normal', data: await res.arrayBuffer() });
    } catch { /* fall back to the bundled font */ }
  }
  return out;
}

export async function GET(req) {
  const url = new URL(req.url);
  const kind = url.searchParams.get('kind');
  const id = (url.searchParams.get('id') || '').replace(/\.png$/i, '');
  const origin = siteOrigin(req);
  const row = KINDS[kind] && isValidId(id) ? await fetchRow(kind, id) : null;

  const fonts = await loadFonts(origin);
  const template = row ? KINDS[kind].template : 'site';
  const render = async (data) => {
    const image = new ImageResponse(buildCardTree({ kind: template, data, origin }), {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      ...(fonts.length ? { fonts } : {}),
    });
    return image.arrayBuffer();  // forces the render here, so a failure can be caught
  };

  let png;
  try {
    png = await render(row);
  } catch {
    // Usually a picture that would not load (dead avatar link, huge inline image).
    // Draw the card again without pictures rather than fail the preview.
    const noImages = row && { ...row, author_avatar: null, title_image: null, thumbnail_url: null, avatar_url: null, banner_url: null };
    png = await render(noImages);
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
