import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from "vite-plugin-singlefile"

// Social sites only accept absolute image URLs in og:image, so index.html
// writes __SITE_URL__ and the build fills it in. Set VITE_SITE_URL to the
// live address (no trailing slash) in the hosting dashboard.
const DEFAULT_SITE_URL = 'https://world-of-ideas.vercel.app'

// https://vitejs.dev/config/
//
// `npm run build` makes the hosted site: separate, cacheable JS/CSS/image files
// under /assets, loaded from absolute paths so deep links like /i/<id> work.
// `npm run build:standalone` makes the old single index.html with everything
// inlined, for opening the site straight from disk.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const siteUrl = String(env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')
  const standalone = mode === 'standalone'
  return {
    plugins: [
      react(),
      ...(standalone ? [viteSingleFile()] : []),
      {
        name: 'woi-site-url',
        transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', siteUrl),
      },
    ],
    base: standalone ? './' : '/',
    build: standalone ? {} : {
      rollupOptions: {
        output: {
          // Vendor code changes rarely; in its own files, returning visitors
          // only re-download the app code after a deploy.
          manualChunks: (id) => {
            if (!id.includes('node_modules')) return undefined
            if (id.includes('@supabase')) return 'supabase'
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react'
            return undefined
          },
        },
      },
    },
  }
})
