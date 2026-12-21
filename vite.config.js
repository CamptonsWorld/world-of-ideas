import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from "vite-plugin-singlefile"
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Social sites only accept absolute image URLs in og:image, so index.html
// writes __SITE_URL__ and the build fills it in. Set VITE_SITE_URL to the
// live address (no trailing slash) in the hosting dashboard.
const DEFAULT_SITE_URL = 'https://worldofideas.earth'

const SRC = fileURLToPath(new URL('./src', import.meta.url))

// Staff-only screens (Founder home, inbox, safety queue, admin tools) live in
// src/admin/. They are kept out of every public file:
//  - the build puts them in /admin-assets, which middleware.js serves only to
//    signed-in staff;
//  - builds without src/admin/ (CI, the single-file build, copies without
//    access to the private staff-tools repository) get AdminUnavailable;
//  - the build fails if any public file ends up holding or loading staff code.
const ADMIN_DIR = path.join(SRC, 'admin')
const ADMIN_OUT = 'admin-assets/'
const hasAdmin = () => fs.existsSync(path.join(ADMIN_DIR, 'AdminScreen.jsx'))
const isAdminModule = (id) => {
  const file = path.normalize(String(id).split('?')[0])
  return file.startsWith(ADMIN_DIR + path.sep)
}
// Names of the chunks that hold staff code, so their CSS goes with them.
const adminChunkNames = new Set()
const adminChunkFileName = (chunk) => {
  if (!chunk.moduleIds.some(isAdminModule)) return 'assets/[name]-[hash].js'
  adminChunkNames.add(chunk.name)
  return `${ADMIN_OUT}[name]-[hash].js`
}
const adminAwareAssetFileName = (asset) => {
  const name = (asset.names && asset.names[0]) || asset.name || ''
  const isAdminCss = name.endsWith('.css') && adminChunkNames.has(name.slice(0, -4))
  return isAdminCss ? `${ADMIN_OUT}[name]-[hash][extname]` : 'assets/[name]-[hash][extname]'
}

function woiAdmin({ include }) {
  const pick = (file) => (include && hasAdmin() ? path.join(ADMIN_DIR, file) : path.join(SRC, 'AdminUnavailable.jsx'))
  return {
    name: 'woi-admin',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'virtual:woi-admin/screen') return pick('AdminScreen.jsx')
      if (id === 'virtual:woi-admin/page') return pick('AdminPage.jsx')
      return null
    },
    generateBundle(_options, bundle) {
      if (!include) return
      const problems = []
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue
        const css = [...(file.viteMetadata?.importedCss || [])]
        if (file.fileName.startsWith(ADMIN_OUT)) {
          const open = css.filter((name) => !name.startsWith(ADMIN_OUT))
          if (open.length && Object.keys(file.modules).some((m) => isAdminModule(m) && /\.css$/.test(m))) {
            problems.push(`${file.fileName} keeps its styles in public files: ${open.join(', ')}`)
          }
          continue
        }
        const adminCss = css.filter((name) => name.startsWith(ADMIN_OUT))
        if (adminCss.length) problems.push(`${file.fileName} needs staff-only styles ${adminCss.join(', ')}`)
        const leaked = Object.keys(file.modules).filter(isAdminModule)
        if (leaked.length) problems.push(`${file.fileName} contains ${leaked.map((m) => path.relative(SRC, m)).join(', ')}`)
        const loads = file.imports.filter((name) => name.startsWith(ADMIN_OUT))
        if (loads.length) problems.push(`${file.fileName} loads ${loads.join(', ')} for everyone (only a dynamic import is allowed)`)
      }
      if (problems.length) {
        this.error(`Staff-only code would be public. Move the shared code out of src/admin/ or stop importing src/admin/ from public code.\n  ${problems.join('\n  ')}`)
      }
    },
  }
}

// https://vitejs.dev/config/
//
// `npm run build` makes the hosted site: separate, cacheable JS/CSS/image files
// under /assets, loaded from absolute paths so deep links like /i/<id> work.
// `npm run build:standalone` makes the old single index.html with everything
// inlined, for opening the site straight from disk. It never includes staff tools.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const siteUrl = String(env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')
  const standalone = mode === 'standalone'
  return {
    resolve: {
      alias: { '@': SRC },
    },
    // True only on a Vercel preview deployment (a branch or pull request).
    // src/features.jsx uses it to show a switch the database doesn't know yet.
    define: { __WOI_PREVIEW__: JSON.stringify(process.env.VERCEL_ENV === 'preview') },
    plugins: [
      woiAdmin({ include: !standalone }),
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
          // Staff code (and its styles) goes under /admin-assets.
          chunkFileNames: adminChunkFileName,
          assetFileNames: adminAwareAssetFileName,
        },
      },
    },
  }
})
