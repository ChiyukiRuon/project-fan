import { Toast } from '@heroui/react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import { applyTheme } from './styles/apply-theme'
import { PrivacyPage } from './features/account'
import { App } from './app/app'

applyTheme()
createRoot(document.getElementById('root')!).render(
    <>
        {location.pathname === '/privacy' ? <PrivacyPage /> : <App />}
        <Toast.Provider placement="top" maxVisibleToasts={2} />
    </>,
)
