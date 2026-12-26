import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import { seo } from './scripts/seo.ts'

export default defineConfig({
  // Relative, so the same build works at any GitHub Pages path or custom domain.
  base: './',
  define: { 'process.env.IS_PREACT': JSON.stringify('false') },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      // Two pages: the app, and the user guide at /docs/.
      input: { main: 'index.html', docs: 'docs/index.html' },
      output: {
        // Kept apart so the service worker can leave them out of the offline download.
        chunkFileNames: (chunk) =>
          chunk.facadeModuleId?.includes('/locales/')
            ? 'assets/locales/[name]-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
  plugins: [
    react(),
    seo(),
    VitePWA({
      // "prompt": a new version downloads in the background, then the user picks
      // when to switch, so an update never interrupts a drawing.
      registerType: 'prompt',
      manifest: {
        name: 'Boardwright',
        short_name: 'Boardwright',
        description: 'Free online whiteboard, docs, diagram as code and 3D. No login; everything stays in your browser.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f4f6fa',
        theme_color: '#2456d6',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The Chinese handwriting font is 13 MB and the UI is English only.
        globIgnores: ['**/fonts/Xiaolai/**', '**/assets/locales/**', 'og.png'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        // The guide is its own page, not a route of the app.
        navigateFallbackDenylist: [/\/docs\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\/(fonts\/Xiaolai|assets\/locales)\//.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'on-demand', expiration: { maxEntries: 400 } },
          },
        ],
      },
    }),
  ],
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
})
