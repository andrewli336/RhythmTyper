import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './lib/utils/movedStorageKeys' // Before any module reads its key
import './index.css'
import './core/rendering/applyTheme' // Set up the theme right away
import './core/managers/settingsEffects' // What a setting change does, no matter who makes it
import App from './App'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './core/query/queryClient'

// The app restores scroll itself, and 'auto' would make the browser fight it on popstate
if ('scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual'
}

// The desktop app's Google sign-in page, opened in the player's own browser
const DesktopSignInScreen = lazy(() => import('./ui/screens/DesktopSignInScreen'))
const page = window.location.pathname === '/desktop-sign-in'
  ? <Suspense fallback={null}><DesktopSignInScreen /></Suspense>
  : <App />

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    {page}
  </QueryClientProvider>
)
