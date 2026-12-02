import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const API = 'http://127.0.0.1:4100';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'ContactBook',
        short_name: 'ContactBook',
        description: 'Business relations, events and reminders',
        theme_color: '#ffffff',
        background_color: '#f6f5fb',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Scan card', url: '/scan', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Add contact', url: '/contacts/new', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        importScripts: ['/push-sw.js'], // reminder notifications
        navigateFallbackDenylist: [/^\/api\//, /^\/vendor\//],
        runtimeCaching: [
          {
            // OCR engine + language data: cache after first use so scanning works offline
            urlPattern: ({ url }) => url.pathname.startsWith('/vendor/'),
            handler: 'CacheFirst',
            options: { cacheName: 'vendor', expiration: { maxEntries: 60 }, cacheableResponse: { statuses: [200] } },
          },
          {
            // card photos: viewable offline once seen
            urlPattern: ({ url }) => /^\/api\/attachments\/[^/]+\/file$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'attachments', expiration: { maxEntries: 500 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5180,
    proxy: { '/api': API, '/vendor': API },
  },
  preview: { port: 5181, proxy: { '/api': API, '/vendor': API } },
});
