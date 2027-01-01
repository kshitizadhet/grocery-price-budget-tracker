import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

const base = '/grocery-price-budget-tracker/';

export default defineConfig({
  base,
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt', // never auto-reload mid-review (ARCHITECTURE §4)
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Grocery Tracker',
        short_name: 'Groceries',
        description: 'Grocery prices, receipts and budget',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f2f2f7',
        theme_color: '#f2f2f7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        // The Claude SDK chunk (~100 KB gz) loads on first use only: AI needs the network anyway, so it isn't precached.
        globIgnores: ['**/anthropic-*.js'],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
});
