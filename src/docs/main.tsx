import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/jetbrains-mono'
import '../styles.css'
import './docs.css'
import '../themes'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Docs } from './Docs'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Docs />
  </StrictMode>,
)
