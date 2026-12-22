/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves this repository from /FrontendProject-DIFFLENS/.
// The same base is used by dev, preview and builds so absolute asset URLs
// (/favicon.svg, /assets/*) and the router basename match in every mode.
// Override with BASE_PATH=/ when deploying behind a custom domain.
const BASE_PATH = process.env.BASE_PATH || '/FrontendProject-DIFFLENS/'

export default defineConfig({
  base: BASE_PATH,
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
