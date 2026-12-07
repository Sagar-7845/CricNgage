import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // "prompt": a new version waits until the user taps Refresh, never silently swapped in.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'CricNgage',
        short_name: 'CricNgage',
        description: 'Watch a cricket match with friends: calls, duels and a room leaderboard.',
        theme_color: '#080E1F',
        background_color: '#080E1F',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // app shell, lazy chunks (story player, intro, QR), fonts, icons; the match data and the
        // model and odds JSON are imported into the bundles, so they are precached with them.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,json,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: '/index.html',
        // the caption function is never part of the offline shell, and its answers are never cached
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.startsWith('/api/'), handler: 'NetworkOnly' }],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // Tests get their own cache folder so they never collide with a running dev server.
  cacheDir: process.env.VITEST ? 'node_modules/.vitest-cache' : 'node_modules/.vite',
  test: {
    environment: 'node',
    fileParallelism: false,
    include: ['src/**/*.test.js'],
  },
});
