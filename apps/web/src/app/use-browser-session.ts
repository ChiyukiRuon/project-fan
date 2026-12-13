import { useCallback, useState } from 'react'

export const DEMO_TOKEN = import.meta.env.DEV ? 'demo0' : ''

export function isDemoToken(token: string) {
    return Boolean(DEMO_TOKEN) && /^demo[0-6]$/.test(token)
}

export function readInvitationToken() {
    return location.pathname === '/invite' ? location.hash.slice(1) : ''
}

export function clearInvitationUrl() {
    if (location.pathname === '/invite') {
        history.replaceState(null, '', '/')
    }
}

export interface BrowserSession {
    token: string
    changeAccount: (nextToken: string) => void
}

export function useBrowserSession(): BrowserSession {
    const [token, setToken] = useState(() => sessionStorage.getItem('fan-token') ?? DEMO_TOKEN)

    const changeAccount = useCallback((nextToken: string) => {
        sessionStorage.setItem('fan-token', nextToken)
        setToken(nextToken)
    }, [])

    return { token, changeAccount }
}
