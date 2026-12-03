import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({ base: './', plugins: [react(), VitePWA({ registerType: 'autoUpdate', manifest: false, workbox: { globPatterns: ['**/*.{js,mjs,css,html,png,jpg,webmanifest}'], maximumFileSizeToCacheInBytes: 6e6, skipWaiting: true, clientsClaim: true } })], build: { target: 'es2020', chunkSizeWarningLimit: 3000 } })
