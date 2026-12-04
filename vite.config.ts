import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const DAY = 24 * 60 * 60;

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  plugins: [
    tailwindcss(),
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png', 'splash/*.png'],
      manifest: {
        id: './',
        name: 'Rodeln – Rodelbahnen und Bahnberichte',
        short_name: 'Rodeln',
        description: 'Rodelbahnen in deiner Nähe mit aktuellen Bahnberichten. Daten von winterrodeln.org.',
        lang: 'de',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0B1628',
        theme_color: '#0B1628',
        categories: ['sports', 'travel', 'navigation'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        globIgnores: ['splash/**'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/\/data\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // current conditions: always try the network first, fall back to the last copy offline
            urlPattern: ({ url }) => url.pathname.endsWith('/data/conditions.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'rodeln-conditions', networkTimeoutSeconds: 4, expiration: { maxEntries: 2 } },
          },
          {
            urlPattern: ({ url }) => /\/data\/(tracks|geo)\.json$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'rodeln-index', expiration: { maxEntries: 4 } },
          },
          {
            // details of tracks the user opened
            urlPattern: ({ url }) => /\/data\/tracks\/\d+\.json$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'rodeln-details', expiration: { maxEntries: 60, maxAgeSeconds: 30 * DAY } },
          },
          {
            urlPattern: ({ url }) => /^(styles|fonts|icons)\.maptoolkit\.org$/.test(url.hostname) || (url.hostname === 'api.maptiler.com' && /^\/(maps|fonts)\//.test(url.pathname)),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'map-styles', expiration: { maxEntries: 400, maxAgeSeconds: 14 * DAY }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // recently viewed map tiles; bounded so we stay a small, short-lived cache
            urlPattern: ({ url }) => /^(tiles\.maptoolkit\.org|tiles\.mapterhorn\.com|tiles\.maps\.eox\.at)$/.test(url.hostname) || (url.hostname === 'api.maptiler.com' && url.pathname.startsWith('/tiles/')),
            handler: 'CacheFirst',
            options: { cacheName: 'map-tiles', expiration: { maxEntries: 1500, maxAgeSeconds: 7 * DAY, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'www.winterrodeln.org' && url.pathname.startsWith('/mediawiki/images/'),
            handler: 'CacheFirst',
            options: { cacheName: 'photos', expiration: { maxEntries: 80, maxAgeSeconds: 30 * DAY, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
});
