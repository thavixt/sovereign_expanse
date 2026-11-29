import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App.tsx'
import { initDebugLogging } from './debug'
import { useGameStore } from './store/gameStore'

initDebugLogging()

// Dev builds: the store on `window.__sovereignStore`, for poking at the game from the console
// (e.g. `__sovereignStore.getState().game`) and for scripted UI checks.
if (import.meta.env.DEV) Object.assign(window, { __sovereignStore: useGameStore })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
