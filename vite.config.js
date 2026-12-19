import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from "vite-plugin-singlefile"

// Social sites only accept absolute image URLs in og:image, so index.html
// writes __SITE_URL__ and the build fills it in. Set VITE_SITE_URL to the
// live address (no trailing slash) in the hosting dashboard.
const DEFAULT_SITE_URL = 'https://world-of-ideas.vercel.app'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const siteUrl = String(env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')
  return {
    plugins: [
      react(),
      viteSingleFile(),
      {
        name: 'woi-site-url',
        transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', siteUrl),
      },
    ],
    base: './',
  }
})
