import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  server: { proxy: { '/api': 'http://127.0.0.1:4000' } },
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Ziyora Educational Institute',
        short_name: 'Ziyora',
        description: 'Smart Tuition Student Management System for Ziyora Educational Institute students, teachers, and administrators.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#010180',
        background_color: '#ffffff',
        icons: [
          ...[72, 96, 128, 144, 152, 192, 384, 512].map(size => ({
            src: `/icons/ziyora-${size}.png`,
            sizes: `${size}x${size}`,
            type: 'image/png',
            purpose: 'any',
          })),
          ...[192, 512].map(size => ({
            src: `/icons/ziyora-maskable-${size}.png`,
            sizes: `${size}x${size}`,
            type: 'image/png',
            purpose: 'maskable',
          })),
        ],
      },
      workbox: {
        cacheId: 'stsms',
        globPatterns: [
          'assets/*.{js,css}',
          'offline.html',
          'theme-init.js',
          'icons.svg',
          'favicon.ico',
          'icons/apple-touch-icon.png',
          'images/avatars/*.webp',
          'images/branding/*.{svg,png,webp}',
        ],
        navigateFallback: null,
        skipWaiting: false,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        runtimeCaching: [{
          urlPattern: ({ request, url, sameOrigin }) =>
            sameOrigin && request.mode === 'navigate' && !/^\/api(?:\/|$)/.test(url.pathname),
          handler: 'NetworkOnly',
          options: { precacheFallback: { fallbackURL: '/offline.html' } },
        }],
      },
    }),
  ],
})
