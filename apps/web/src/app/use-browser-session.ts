import { useCallback, useEffect, useState } from 'react'
import { PRIVACY_VERSION } from '@fan/core'
import type { BrowserSessionStatus } from '@fan/contracts'

export function readInvitationToken() {
    return location.pathname === '/invite' ? location.hash.slice(1) : ''
}

export function clearInvitationUrl() {
    if (location.pathname === '/invite') {
        history.replaceState(null, '', '/')
    }
}

const pendingInvite = 'fan-login-invite'
const pendingPrivacy = 'fan-login-privacy'
const savedPrivacy = 'fan-privacy'

function rememberPrivacy(userId: string | null) {
    try {
        if (userId) localStorage.setItem(savedPrivacy, userId + ':' + PRIVACY_VERSION)
        else localStorage.removeItem(savedPrivacy)
    } catch {
        // 浏览器禁用持久存储时，仅在当前页面保留确认状态。
    }
}

function hasConsent(userId: string) {
    try {
        return localStorage.getItem(savedPrivacy) === userId + ':' + PRIVACY_VERSION
    } catch {
        return false
    }
}

function restoreLogin() {
    const result = new URLSearchParams(location.search).get('login')
    if (location.pathname !== '/' || (result !== 'success' && result !== 'failed'))
        return { error: '', accepted: false }
    const invitation = sessionStorage.getItem(pendingInvite)
    const accepted =
        result === 'success' && sessionStorage.getItem(pendingPrivacy) === PRIVACY_VERSION
    sessionStorage.removeItem(pendingPrivacy)
    sessionStorage.removeItem(pendingInvite)
    history.replaceState(null, '', invitation ? '/invite#' + invitation : '/')
    return { error: result === 'failed' ? '登录未完成，请重试' : '', accepted }
}

async function login(provider: string) {
    const response = await fetch('/v1/auth/' + encodeURIComponent(provider) + '/login', {
        method: 'POST',
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error)
    // Keep the invitation fragment in this tab, away from both OIDC endpoints.
    sessionStorage.setItem(pendingInvite, readInvitationToken())
    sessionStorage.setItem(pendingPrivacy, PRIVACY_VERSION)
    location.assign(data.url)
}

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
    const [status, setStatus] = useState<BrowserSessionStatus>()
    const [callback] = useState(restoreLogin)
    const [error, setError] = useState(callback.error)
    const [needsConsent, setNeedsConsent] = useState(false)
    const [unavailable, setUnavailable] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        fetch('/v1/auth/session', {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
            cache: 'no-store',
        })
            .then(async (response) => {
                if (!response.ok) throw new Error('session_unavailable')
                const session: BrowserSessionStatus = await response.json()
                const target = configuredWebUrl(session.webOrigin)
                if (target && isLoopbackAlias(target)) {
                    location.replace(target.href)
                    return
                }
                if (session.userId && !target) {
                    if (callback.accepted) rememberPrivacy(session.userId)
                    else setNeedsConsent(!hasConsent(session.userId))
                }
                setStatus(session)
            })
            .catch(() => {
                if (!controller.signal.aborted) setUnavailable(true)
            })
        return () => controller.abort()
    }, [callback])

    function acceptPrivacy() {
        if (!status?.userId) return
        rememberPrivacy(status.userId)
        setNeedsConsent(false)
    }

    const clearSession = useCallback(() => {
        rememberPrivacy(null)
        setNeedsConsent(false)
        setStatus((current) => current && { ...current, userId: null })
    }, [])

    const onSessionExpired = useCallback(() => {
        clearSession()
        setError('登录已失效，请重新登录')
    }, [clearSession])

    async function logout() {
        if (!status?.userId) return
        const response = await fetch('/v1/auth/logout', {
            method: 'POST',
            headers: { 'x-fan-user': status.userId },
        })
        if (!response.ok && response.status !== 401) throw new Error('logout_failed')
        setError('')
        clearSession()
    }

    return {
        providers: status?.providers ?? [],
        pending: !status,
        needsConsent,
        acceptPrivacy,
        unavailable,
        configuredUrl: configuredWebUrl(status?.webOrigin),
        browserUserId: status?.userId ?? undefined,
        onSessionExpired,
        login,
        logout,
        loginError: status && !status.providers.length ? '服务端尚未配置登录方式' : error,
    }
}

export type BrowserSession = ReturnType<typeof useBrowserSession>
