import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Avoid parent-directory package.json probing that fails under restricted directory permissions on Windows.
process.env.VITEST_SKIP_INSTALL_CHECKS = '1'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
  },
})
