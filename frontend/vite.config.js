import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: false, // public/manifest.json ni ishlatamiz
      workbox: {
        importScripts: ['/push-sw.js'], // push xabarini ko'rsatadi
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // API va media — network-first (yangi ma'lumotlar muhim)
        runtimeCaching: [
          {
            urlPattern: /^https?:\/\/.*\/api\//,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              networkTimeoutSeconds: 10,
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https?:\/\/.*\/media\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'media-cache',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],

  // Barcha xabarlar markazdagi modal oynada chiqsin: react-hot-toast o'rniga
  // o'z modulimiz ishlatiladi (chaqiruv API si bir xil).
  resolve: {
    alias: {
      'react-hot-toast': fileURLToPath(new URL('./src/components/ui/notify.jsx', import.meta.url)),
    },
  },

  server: {
    port: 3000,
    proxy: {
      '/api':   'http://localhost:8000',
      '/media': 'http://localhost:8000',
    },
  },

  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor':     ['react', 'react-dom', 'react-router-dom'],
          'reactflow-vendor': ['@xyflow/react'],
          'ui-vendor':        ['zustand', 'axios'],
        },
      },
    },
  },

  // Smoke test build qilingan fayllar ustida ishlaydi. Build'dagi
  // VITE_API_URL keyin o'zgarmaydi, shuning uchun preview ham
  // dev server kabi backend'ga yo'naltiradi.
  preview: {
    port: 4173,
    proxy: {
      '/api':   process.env.E2E_API || 'http://127.0.0.1:8000',
      '/media': process.env.E2E_API || 'http://127.0.0.1:8000',
    },
  },
}))
