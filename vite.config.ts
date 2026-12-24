import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
const version = process.env.APP_VERSION ?? '1.0.0'
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
  plugins: [preact(), { name: 'version', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) }) } }, VitePWA({
    registerType: 'prompt', injectRegister: false, includeAssets: ['icon.svg', 'apple-touch-icon.png'],
    workbox: { globPatterns: ['**/*.{js,mjs,css,html,svg,png,webp,woff2}'], globIgnores: ['og.png'], maximumFileSizeToCacheInBytes: 6e6, cleanupOutdatedCaches: true, navigateFallback: 'index.html' },
    manifest: { id: './', name: 'Forma - Đảo đề và chấm trắc nghiệm', short_name: 'Forma', lang: 'vi', start_url: './', scope: './', display: 'standalone', display_override: ['fullscreen', 'standalone'], background_color: '#1f4d3f', theme_color: '#1f4d3f', launch_handler: { client_mode: 'navigate-existing' }, file_handlers: [{ action: './', accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'], 'application/x-forma': ['.forma'] } }], categories: ['education', 'productivity'], icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] },
  })],
})
