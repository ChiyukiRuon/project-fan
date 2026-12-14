import { useCallback, useEffect, useState } from 'react'

export const DEMO_TOKEN = import.meta.env.DEV && !import.meta.env.FAN_RAUTHY ? 'demo0' : ''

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

const pendingInvite = 'fan-login-invite'

function restoreInvitation() {
    const result = new URLSearchParams(location.search).get('login')
    if (location.pathname !== '/' || (result !== 'success' && result !== 'failed')) return ''
    const invitation = sessionStorage.getItem(pendingInvite)
    sessionStorage.removeItem(pendingInvite)
    history.replaceState(null, '', invitation ? '/invite#' + invitation : '/')
    return result === 'failed' ? '登录未完成，请重试' : ''
}

async function login() {
    const response = await fetch('/v1/auth/rauthy/login', { method: 'POST' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error)
    // Keep the invitation fragment in this tab, away from both OIDC endpoints.
    sessionStorage.setItem(pendingInvite, readInvitationToken())
    location.assign(data.url)
}

type SessionStatus = { rauthy: boolean; userId: string | null; webOrigin?: string }

// Switch origins before starting PKCE so the verifier cookie and callback share a host.
function configuredWebUrl(webOrigin?: string) {
    if (!webOrigin || webOrigin === location.origin) return
    const target = new URL(webOrigin)
    target.pathname = location.pathname
    target.search = location.search
    target.hash = location.hash
    return target
}

function isLoopbackAlias(target: URL) {
    const loopback = ['127.0.0.1', 'localhost', '[::1]']
    return (
        loopback.includes(location.hostname) &&
        loopback.includes(target.hostname) &&
        location.protocol === target.protocol &&
        location.port === target.port
    )
}

export function useBrowserSession() {
    const [token, setToken] = useState(() =>
        DEMO_TOKEN ? (sessionStorage.getItem('fan-token') ?? DEMO_TOKEN) : '',
    )
    const [status, setStatus] = useState<SessionStatus>()
    const [error, setError] = useState(restoreInvitation)
    const [unavailable, setUnavailable] = useState(false)

    useEffect(() => {
        if (DEMO_TOKEN) return
        const controller = new AbortController()
        fetch('/v1/auth/session', {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
            cache: 'no-store',
        })
            .then(async (response) => {
                if (!response.ok) throw new Error('session_unavailable')
                const session: SessionStatus = await response.json()
                const target = configuredWebUrl(session.webOrigin)
                if (target && isLoopbackAlias(target)) {
                    location.replace(target.href)
                    return
                }
                setStatus(session)
            })
            .catch(() => {
                if (!controller.signal.aborted) setUnavailable(true)
            })
        return () => controller.abort()
    }, [])

    const changeAccount = useCallback((nextToken: string) => {
        sessionStorage.setItem('fan-token', nextToken)
        setError('')
        setToken(nextToken)
    }, [])

    const onSessionExpired = useCallback(() => {
        if (DEMO_TOKEN) changeAccount('')
        else setStatus({ rauthy: true, userId: null })
        setError('登录已失效，请重新登录')
    }, [changeAccount])

    async function logout() {
        const response = await fetch('/v1/auth/logout', { method: 'POST' })
        if (!response.ok) throw new Error('logout_failed')
        setError('')
        setStatus({ rauthy: true, userId: null })
    }

    return {
        token,
        changeAccount,
        pending: !DEMO_TOKEN && !status,
        unavailable,
        configuredUrl: configuredWebUrl(status?.webOrigin),
        browserUserId: status?.userId ?? undefined,
        onSessionExpired: status?.userId || token ? onSessionExpired : undefined,
        login: status?.rauthy ? login : undefined,
        logout: status?.userId ? logout : undefined,
        loginError: status && !status.rauthy ? '服务端尚未配置 Rauthy 登录' : error,
    }
}

export type BrowserSession = ReturnType<typeof useBrowserSession>
