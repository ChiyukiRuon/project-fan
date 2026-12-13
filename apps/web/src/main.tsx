import { createRoot } from 'react-dom/client'
import './styles/global.css'
import { applyTheme } from './styles/apply-theme'
import { App } from './app/app'

applyTheme()
createRoot(document.getElementById('root')!).render(<App />)
