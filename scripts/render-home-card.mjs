// Renders the fixed link previews (1200x630) with a headless browser, so the
// cards use the site's real fonts, icon and colors.
//   npm run cards:home     scripts/home-card/home-card.html -> public/og-default.png
//   npm run cards:agents   scripts/agents-card/agents-card.html -> public/og-agents.png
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

const CARDS = {
    home: ['./home-card/home-card.html', 'public/og-default.png'],
    agents: ['./agents-card/agents-card.html', 'public/og-agents.png'],
};
const [from, to] = CARDS[process.argv[2] || 'home'];
const page = fileURLToPath(new URL(from, import.meta.url));
const out = fileURLToPath(new URL(`../${to}`, import.meta.url));

const browser = await chromium.launch();
try {
    const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await tab.goto(`file://${page}`);
    await tab.evaluate(() => document.fonts.ready);
    await tab.waitForLoadState('networkidle');
    await tab.screenshot({ path: out, type: 'png' });
    console.log(to);
} finally {
    await browser.close();
}
