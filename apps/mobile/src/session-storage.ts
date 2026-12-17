import type { MobileSession } from '@fan/contracts'
import { PRIVACY_VERSION } from '@fan/core'

export function sessionUsername(userId: string) {
    return JSON.stringify({ userId, privacyVersion: PRIVACY_VERSION })
}

export function readStoredSession(username: string, mobileSession: string) {
    // 旧版只在用户名中保存账号 ID，升级后需先确认政策。
    const { userId, privacyVersion } = username.startsWith('{')
        ? (JSON.parse(username) as { userId: string; privacyVersion: string })
        : { userId: username, privacyVersion: undefined }
    const session: MobileSession = { userId, mobileSession }
    return { session, needsConsent: privacyVersion !== PRIVACY_VERSION }
}
