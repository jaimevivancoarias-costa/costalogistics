import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Evita que la rueda del mouse cambie los números sin querer:
// si haces scroll sobre un campo numérico enfocado, le quita el foco
// (la página scrollea normal, pero el valor ya no se altera).
document.addEventListener('wheel', (e) => {
  if (e.target?.type === 'number' && e.target === document.activeElement) {
    e.target.blur()
  }
}, { passive: true })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
