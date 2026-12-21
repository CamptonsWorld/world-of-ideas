// Browser tests for the paths a new member walks (e2e/). They build the site,
// serve it, and answer every Supabase call with fixed data (e2e/stub.mjs), so
// they need no live database and never touch the real one.
//   npm run e2e            (first time: npx playwright install chromium)
import { defineConfig } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
    testDir: 'e2e',
    timeout: 30_000,
    expect: { timeout: 10_000 },
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: { baseURL: `http://localhost:${PORT}`, trace: 'off', viewport: { width: 1280, height: 900 } },
    projects: [
        { name: 'desktop', use: { browserName: 'chromium' } },
        { name: 'phone', use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    ],
    webServer: {
        command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
        port: PORT,
        timeout: 180_000,
        reuseExistingServer: !process.env.CI,
        env: { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'e2e-placeholder', VITE_TURNSTILE_SITE_KEY: '' },
    },
});
