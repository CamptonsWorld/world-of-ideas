// Renders the home page's link preview, public/og-default.png (1200x630),
// from scripts/home-card/home-card.html with a headless browser, so the card
// uses the site's real fonts, icon and colors.
//   npm run cards:home
// Needs Playwright with Chromium (npx playwright install chromium) once.
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

let chromium;
try {
    ({ chromium } = await import('playwright'));
} catch {
    try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* below */ }
}
if (!chromium) {
    console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
    process.exit(1);
}

const page = fileURLToPath(new URL('./home-card/home-card.html', import.meta.url));
const out = fileURLToPath(new URL('../public/og-default.png', import.meta.url));

const browser = await chromium.launch();
try {
    const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await tab.goto(`file://${page}`);
    await tab.evaluate(() => document.fonts.ready);
    await tab.waitForLoadState('networkidle');
    await tab.screenshot({ path: out, type: 'png' });
    console.log('public/og-default.png');
} finally {
    await browser.close();
}
