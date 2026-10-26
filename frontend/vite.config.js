import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1200,
  },
  test: {
    // Vitest configuration
    environment: 'node',
    include: ['src/test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['src/domain/**/*.js'],
      reporter: ['text', 'html'],
    },
  },
})
