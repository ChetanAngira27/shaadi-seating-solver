import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// The solver folder is shared with the backend; the website only uses its sample wedding.
// In development, /api/* goes to the local workflow runner (node backend/local.mjs)
// unless public/config.json points at the deployed AWS API.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@solver': path.resolve(import.meta.dirname, '../solver') } },
  server: {
    fs: { allow: ['..'] },
    proxy: { '/api': { target: 'http://localhost:5050', rewrite: (p) => p.replace(/^\/api/, '') } },
  },
})
