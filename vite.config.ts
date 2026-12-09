import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import { copyFile } from 'node:fs/promises'

// GitHub Pages: https://dequintalegione-boop.github.io/Nexora/
const base = process.env.GITHUB_PAGES === 'true' ? '/Nexora/' : '/'

const windowsWidgets = [
  ["calendar", "Календарь Nexora", "Задачи на сегодня"],
  ["quick-task", "Быстрая задача", "Быстрое добавление во входящие"],
  ["timer", "Таймер Nexora", "Состояние текущей сессии"],
].map(([tag, name, description]) => ({
  tag,
  name,
  description,
  template: tag,
  ms_ac_template: `widgets/${tag}.json`,
  screenshots: [{ src: `widgets/${tag}.png`, sizes: "300x304", label: name }],
  multiple: false,
}))

let resolvedRoot = process.cwd()
let resolvedOutDir = 'dist'

const githubPagesSpaFallback = {
  name: 'github-pages-spa-fallback',
  apply: 'build' as const,
  configResolved(config: { base: string; root: string; build: { outDir: string } }) {
    resolvedRoot = config.root
    resolvedOutDir = config.build.outDir
    if (process.env.GITHUB_PAGES === 'true' && config.base !== '/Nexora/') {
      throw new Error(`GitHub Pages build must use /Nexora/ as its Vite base; received: ${config.base}`)
    }
  },
  generateBundle(this: { emitFile: (asset: { type: 'asset'; fileName: string; source: string }) => void }, _options: unknown, bundle: Record<string, unknown>) {
    const index = bundle['index.html'] as { type?: string; source?: string | Uint8Array } | undefined
    if (!index || index.type !== 'asset' || index.source == null) return
    this.emitFile({
      type: 'asset',
      fileName: '404.html',
      source: typeof index.source === 'string' ? index.source : new TextDecoder().decode(index.source),
    })
  },
  // Copy after every plugin has finished writing index.html (including PWA injection).
  async closeBundle() {
    const outputDirectory = path.resolve(resolvedRoot, resolvedOutDir)
    await copyFile(path.resolve(outputDirectory, 'index.html'), path.resolve(outputDirectory, '404.html'))
  },
}

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Do not force-reload an open app when a new service worker is installed.
      // Let the browser finish the current session and activate the worker on a
      // normal navigation/reload, avoiding an update/reload race on GitHub Pages.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg'],
      manifest: {
        ...{ widgets: windowsWidgets },
        name: 'Nexora',
        short_name: 'Nexora',
        description: 'Персональная система управления жизнью, задачами и временем',
        theme_color: '#05060a',
        background_color: '#05060a',
        display: 'standalone',
        start_url: base,
        scope: base,
        lang: 'ru',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // Keep old cached assets available to already-open tabs until the new
        // worker takes control; clean only obsolete precache revisions.
        importScripts: ['pwa-worker.js'],
        skipWaiting: false,
        clientsClaim: false,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}', 'widgets/*.json'],
        navigateFallback: 'index.html',
      },
    }),
    // GitHub Pages serves 404.html for nested SPA routes; publish the built app shell there too.
    githubPagesSpaFallback,
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
