// Builds the UFQ Meet (LiveKit) bundle used by public/dc/Meet.dc.html into public/dc/meet.js and meet.css.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'public/dc',
    emptyOutDir: false,
    lib: { entry: 'src/dc-meet.jsx', formats: ['iife'], name: 'UfqMeetBundle', fileName: () => 'meet.js', cssFileName: 'meet' },
  },
})
