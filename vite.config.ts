import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Libraries loaded at startup get their own chunks
// That way, after a deploy, players only download the app's own code again
// Lazy-loaded ones like firebase/analytics and jszip stay out, since a manual chunk loads for
// everything that imports it
const VENDOR_CHUNKS = {
  react: ['react', 'react-dom', 'scheduler'],
  firebase: [
    'firebase', '@firebase/app', '@firebase/auth', '@firebase/database',
    '@firebase/util', '@firebase/component', '@firebase/logger',
  ],
}

function vendorChunk(id: string): string | undefined {
  const pkg = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]
  if (!pkg) return undefined
  // firebase/analytics is the lazy-loaded part inside the `firebase` package itself
  if (pkg === 'firebase' && id.includes('/firebase/analytics/')) return undefined
  for (const [chunk, pkgs] of Object.entries(VENDOR_CHUNKS)) {
    if (pkgs.includes(pkg)) return chunk
  }
  return undefined
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Frontend tests only, since functions/ has its own jest suite
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
  define: {
    __DEV__: mode === 'development',
    // Use the env var if it's set, as in CI, otherwise Date.now() for local development
    __BUILD_TIMESTAMP__: process.env.VITE_BUILD_TIMESTAMP || Date.now(),
  },
  build: {
    // Never inline assets, or the flag SVGs, each declared three times, bloat the first stylesheet
    // As separate files, browsers only fetch the flags that are shown
    assetsInlineLimit: 0,
    // The main chunk is ~780KB, so keep a limit that still catches a real size jump
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: { manualChunks: vendorChunk },
    },
    minify: 'terser',
    terserOptions: {
      compress: {
        // Strip console.log, console.warn and console.debug, but keep console.error
        drop_console: ['log', 'warn', 'debug'],
        // Strip debugger statements
        drop_debugger: true,
      },
      format: {
        // Strip all comments from the production build
        comments: false,
      }
    }
  }
}))
