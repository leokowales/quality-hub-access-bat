import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  define: {
    'import.meta.env.VITE_QUALITYHUB_UPDATE_URL': "\"https://raw.githubusercontent.com/leokowales/quality-hub-access-bat/main/latest.json\"",
    'import.meta.env.VITE_QUALITYHUB_TEST_CHANNEL': '"1"',
  },
  plugins: [react()],
  // Only the application is an entry point. Packaging outputs and disposable
  // browser profiles must not be scanned as additional HTML applications.
  optimizeDeps: { entries: ['index.html'] },
  server: {
    watch: {
      ignored: ['**/build/**', '**/backend/**', '**/logs/**', '**/modelos/**', '**/.venv/**', '**/desktop/**'],
    },
  },
})
