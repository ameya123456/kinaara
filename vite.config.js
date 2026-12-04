import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  preview: {
    allowedHosts: [
      'localhost',
      'kinaara-production.up.railway.app',
      'kinaarasafespace.in',
      'www.kinaarasafespace.in',
    ],
  },
})
