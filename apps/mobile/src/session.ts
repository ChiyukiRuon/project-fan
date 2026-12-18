import { useCallback, useEffect, useRef, useState } from 'react'
import { Linking, NativeModules, Platform } from 'react-native'
import * as Keychain from './credentials'
import { mobileCallback, type MobileLogin, type MobileSession } from '@fan/contracts'
import { getErrorText, PRIVACY_VERSION } from '@fan/core'
import { device, harmony } from './device'
import { clearPush } from './push'
import { invitationToken } from './invite-link'
import { readStoredSession, sessionUsername } from './session-storage'
import { authorizationState, callbackStatus } from './auth-callback'

const browser: { open(url: string, scheme: string): Promise<string | null> } =
    NativeModules.FanAuthBrowser

const localApiHost = !harmony && device.localApiHost
export const apiBaseUrl = localApiHost
    ? 'http://' + localApiHost
    : 'https://fan-test.chiyukiruon.top'
const credentials = {
    service: 'top.chiyukiruon.fan.session.' + apiBaseUrl,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
}
const challenge = { ...credentials, service: credentials.service + '.pkce' }

// 鸿蒙的网络层会为无正文的 POST 添加内容类型，登录时也发送有效的 JSON。
async function request<T>(path: string, data: object = {}): Promise<T> {
    const response = await fetch(apiBaseUrl + '/v1/auth/mobile/' + path, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    })
    if (response.status === 204) return undefined as T
    if (!response.ok)
        throw new Error(response.status === 401 ? 'unauthorized' : 'login_unavailable')
    return response.json()
}

async function saveSession(session: MobileSession) {
    if (
        !(await Keychain.setGenericPassword(
            sessionUsername(session.userId),
            session.mobileSession,
            credentials,
        ))
    )
        throw new Error('storage')
}

export function useMobileSession() {
    const [stored, setStored] = useState<ReturnType<typeof readStoredSession>>()
    const [ready, setReady] = useState(false)
    const [error, setError] = useState('')
    const [invitation, setInvitation] = useState('')
    const exchanging = useRef(false)

    const clear = useCallback(async () => {
        await clearPush(apiBaseUrl)
        setStored(undefined)
        await Keychain.resetGenericPassword(credentials)
    }, [])

    const expired = useCallback(() => {
        setError('登录已失效，请重新登录')
        void clear().catch(() => setError('请检查设备的安全存储'))
    }, [clear])

    const receive = useCallback(async (url: string | null) => {
        if (!url || exchanging.current) return
        exchanging.current = true
        try {
            const saved = await Keychain.getGenericPassword(challenge)
            if (!saved) return
            await Keychain.resetGenericPassword(challenge)
            const { state, invite, privacyVersion } = JSON.parse(saved.username) as {
                state: string
                invite: string
                privacyVersion?: string
            }
            if (privacyVersion !== PRIVACY_VERSION) throw new Error('invalid_callback')
            const status = callbackStatus(url, state)
            if (status === 'invalid') throw new Error('invalid_callback')
            if (status === 'cancelled') return
            const result = await request<MobileSession>('callback', {
                url,
                verifier: saved.password,
            })
            await saveSession(result)
            setError('')
            if (invite) setInvitation(invite)
            setStored({ session: result, needsConsent: false })
        } catch {
            setError('登录未完成，请重新登录')
        } finally {
            exchanging.current = false
        }
    }, [])

    useEffect(() => {
        let active = true
        // 授权期间进程可能被系统回收，冷启动时也要处理回调。
        function restoreCallback(url: string | null) {
            if (!url) return
            const invite = invitationToken(url)
            if (invite) setInvitation(invite)
            else if ((harmony || Platform.OS === 'android') && url.startsWith(mobileCallback + '?'))
                return receive(url)
        }
        const listener = Linking.addEventListener('url', ({ url }) => void restoreCallback(url))
        async function restore() {
            const saved = await Keychain.getGenericPassword(credentials)
            if (!active) return
            if (saved) setStored(readStoredSession(saved.username, saved.password))
            // 仅在本地联调包首次登录前检查连通性，避免把局域网故障误报为授权失败。
            if (localApiHost && !saved) {
                void fetch(apiBaseUrl + '/health', { credentials: 'omit' })
                    .then((response) => {
                        if (!response.ok) throw new Error('local_api_unavailable')
                    })
                    .catch(() => {
                        if (active) setError('无法连接本地服务器，请检查网络和本地网络权限')
                    })
            }
            const initial = await Linking.getInitialURL()
            if (active && (!saved || invitationToken(initial ?? ''))) await restoreCallback(initial)
        }
        void restore()
            .catch(() => setError('无法读取设备的安全存储'))
            .finally(() => {
                if (active) setReady(true)
            })
        return () => {
            active = false
            listener?.remove()
        }
    }, [receive])

    async function login(accepted: boolean) {
        if (!accepted) return
        if (stored) {
            try {
                await saveSession(stored.session)
                setError('')
                setStored({ ...stored, needsConsent: false })
            } catch {
                setError('无法保存隐私政策确认记录，请检查设备的安全存储')
            }
            return
        }
        setError('')
        try {
            const { url, verifier } = await request<MobileLogin>('login')
            const state = authorizationState(url)
            if (
                !(await Keychain.setGenericPassword(
                    JSON.stringify({ state, invite: invitation, privacyVersion: PRIVACY_VERSION }),
                    verifier,
                    challenge,
                ))
            )
                throw new Error('storage')
            if (harmony) {
                await Linking.openURL(url)
                return
            }
            const callback = await browser.open(url, mobileCallback.split(':')[0]!)
            if (callback) await receive(callback)
            else await Keychain.resetGenericPassword(challenge)
        } catch (error) {
            await Keychain.resetGenericPassword(challenge).catch(() => undefined)
            if (error instanceof Error && 'code' in error && error.code === 'auth_unavailable')
                setError('无法打开系统授权窗口，请检查浏览器后重试')
            else setError(getErrorText(error))
        }
    }

    async function logout() {
        if (!stored) return
        try {
            await request<void>('logout', stored.session)
        } catch (err) {
            if (!(err instanceof Error && err.message === 'unauthorized')) throw err
        }
        await clear()
    }

    return {
        ready,
        session: stored?.needsConsent ? undefined : stored?.session,
        needsConsent: stored?.needsConsent,
        error,
        expired,
        login,
        logout,
        invitation,
        setInvitation,
    }
}
