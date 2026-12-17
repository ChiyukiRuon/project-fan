import { useCallback, useEffect, useRef, useState } from 'react'
import { Linking, NativeModules, Platform } from 'react-native'
import * as Keychain from './credentials'
import { mobileCallback, type MobileLogin, type MobileSession } from '@fan/contracts'
import { getErrorText } from '@fan/core'
import { device, harmony } from './device'
import { clearPush } from './push'
import { invitationToken } from './invite-link'
import { authorizationState, callbackStatus } from './auth-callback'

const browser: { open(url: string, scheme: string): Promise<string | null> } =
    NativeModules.FanAuthBrowser

export const apiBaseUrl =
    Platform.OS === 'android' && device.localApiPort
        ? `http://127.0.0.1:${device.localApiPort}`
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

export function useMobileSession() {
    const [session, setSession] = useState<MobileSession>()
    const [ready, setReady] = useState(false)
    const [error, setError] = useState('')
    const [invitation, setInvitation] = useState('')
    const exchanging = useRef(false)

    const clear = useCallback(async () => {
        await clearPush(apiBaseUrl)
        setSession(undefined)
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
            const { state, invite } = JSON.parse(saved.username) as {
                state: string
                invite: string
            }
            const status = callbackStatus(url, state)
            if (status === 'invalid') throw new Error('invalid_callback')
            if (status === 'cancelled') return
            const result = await request<MobileSession>('callback', {
                url,
                verifier: saved.password,
            })
            if (
                !(await Keychain.setGenericPassword(
                    result.userId,
                    result.mobileSession,
                    credentials,
                ))
            )
                throw new Error('storage')
            setError('')
            if (invite) setInvitation(invite)
            setSession(result)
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
            if (saved) setSession({ userId: saved.username, mobileSession: saved.password })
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

    async function login() {
        setError('')
        try {
            const { url, verifier } = await request<MobileLogin>('login')
            const state = authorizationState(url)
            if (
                !(await Keychain.setGenericPassword(
                    JSON.stringify({ state, invite: invitation }),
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
        if (!session) return
        try {
            await request<void>('logout', session)
        } catch (err) {
            if (!(err instanceof Error && err.message === 'unauthorized')) throw err
        }
        await clear()
    }

    return { ready, session, error, expired, login, logout, invitation, setInvitation }
}
