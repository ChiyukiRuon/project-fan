import type { LoginProviderInfo } from '@fan/contracts'
import type { Identity } from '../users/service.ts'

export interface LoginChallenge {
    state: string
    verifier: string
    nonce: string
}

export interface LoginProvider extends LoginProviderInfo {
    start(callback: URL): Promise<LoginChallenge & { url: string }>
    exchange(url: URL, challenge: LoginChallenge): Promise<Identity>
}

export function trustedUrl(value: string) {
    const url = new URL(value)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (
        (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
    )
        throw new Error('Expected HTTPS or a loopback URL without credentials, query or fragment')
    return url
}
