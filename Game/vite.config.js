import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' so the build works from any folder (needed for Poki and other game portals)
export default defineConfig({
  plugins: [react()],
  base: './',
  // dev server: reachable from your phone on the same Wi-Fi (http://<laptop-ip>:3000).
  // Vite still blocks other website addresses from talking to it (allowedHosts default).
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
})
