import '@fontsource-variable/onest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './styles.css'
import { startSkeletonWave } from './skwave'

// a shop image that fails to load is hidden instead of showing a broken icon
window.addEventListener(
  'error',
  (e) => {
    const t = e.target as HTMLElement
    if (t && t.tagName === 'IMG') t.classList.add('broken')
  },
  true,
)

startSkeletonWave()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
