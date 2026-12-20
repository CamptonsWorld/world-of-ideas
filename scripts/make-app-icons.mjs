// Draws the app icons (home screen, splash, alert badge) from one SVG, so they
// stay sharp at every size. Writes public/icons/*.png.
//   node scripts/make-app-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public/icons');
fs.mkdirSync(out, { recursive: true });

// The logo: an open book with three arrows rising from it, on the teal to
// amber glow of the original. `scale` shrinks the drawing toward the centre
// (maskable icons keep everything inside the middle 80%).
const glyph = (color = '#fff', scale = 1) => `
  <g transform="translate(50 50) scale(${scale}) translate(-50 -51)" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M50 27 V47" stroke-width="9"/>
    <path d="M37 31 L50 16 L63 31 Z" fill="${color}" stroke-width="3"/>
    <path d="M28 36 V45" stroke-width="4"/>
    <path d="M22.5 38 L28 31.5 L33.5 38 Z" fill="${color}" stroke-width="2"/>
    <path d="M72 36 V45" stroke-width="4"/>
    <path d="M66.5 38 L72 31.5 L77.5 38 Z" fill="${color}" stroke-width="2"/>
    <path d="M50 57 C43 52.5 33 51.5 24 53 V77 C33 75.5 43 76.5 50 81 Z" stroke-width="3.4"/>
    <path d="M50 57 C57 52.5 67 51.5 76 53 V77 C67 75.5 57 76.5 50 81 Z" stroke-width="3.4"/>
    <path d="M18 58 V83 C30 81 42 82 50 86.5 C58 82 70 81 82 83 V58" stroke-width="3.4"/>
    <path d="M30 60 C36 59.5 41 60.5 45 62.5 M30 67 C36 66.5 41 67.5 45 69.5 M55 62.5 C59 60.5 64 59.5 70 60 M55 69.5 C59 67.5 64 66.5 70 67" stroke-width="2.2" opacity=".85"/>
  </g>`;

const background = `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2f8f86"/>
      <stop offset=".5" stop-color="#6f9a62"/>
      <stop offset="1" stop-color="#e0a052"/>
    </linearGradient>
    <radialGradient id="p" cx=".12" cy=".92" r=".7">
      <stop offset="0" stop-color="#7a5aa8" stop-opacity=".85"/>
      <stop offset="1" stop-color="#7a5aa8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="l" cx=".35" cy=".25" r=".6">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>`;

const square = (scale, rounded) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${background}
  <rect width="100" height="100" rx="${rounded ? 22 : 0}" fill="url(#g)"/>
  <rect width="100" height="100" rx="${rounded ? 22 : 0}" fill="url(#p)"/>
  <rect width="100" height="100" rx="${rounded ? 22 : 0}" fill="url(#l)"/>
  ${glyph('#fff', scale)}</svg>`;

// Android shows the alert badge as a white silhouette.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${glyph('#fff', 1.12)}</svg>`;

const write = (name, svg, size) => {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  fs.writeFileSync(path.join(out, name), png);
  console.log(`public/icons/${name} (${size}px, ${png.length} bytes)`);
};

write('icon-192.png', square(0.92, true), 192);
write('icon-512.png', square(0.92, true), 512);
write('maskable-512.png', square(0.72, false), 512);
write('maskable-192.png', square(0.72, false), 192);
write('apple-touch-icon.png', square(0.82, false), 180);
write('badge-96.png', badge, 96);
fs.writeFileSync(path.join(out, 'icon.svg'), square(0.92, true));
