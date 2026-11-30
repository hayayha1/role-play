import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/functions/v1/app': {
        target: 'http://127.0.0.1:8787',
        rewrite: (path) => path.replace(/^\/functions\/v1\/app/, ''),
      },
    },
  },
})
