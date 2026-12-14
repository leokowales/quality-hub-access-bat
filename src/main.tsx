import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installPageZoomGuard } from './services/pageZoom'

const removePageZoomGuard = installPageZoomGuard()
if (import.meta.hot) import.meta.hot.dispose(removePageZoomGuard)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
