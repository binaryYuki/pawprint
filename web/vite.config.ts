import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Everything the pages call on the Go server, proxied in development.
const backend = ['/api', '/auth', '/projects', '/analytics', '/report', '/reporting']

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    // The Go server embeds dist and reads the manifest to find the
    // stylesheet for its sign-in page.
    outDir: 'dist',
    emptyOutDir: true,
    manifest: true,
    // One bundle of about 175 kB gzipped: React, Radix and the TanStack
    // libraries. Two pages do not justify splitting it.
    chunkSizeWarningLimit: 600,
  },
  server: {
    proxy: Object.fromEntries(backend.map((path) => [path, 'http://localhost:8080'])),
  },
})
