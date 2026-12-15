import { mobileCallback } from '@fan/contracts'

function query(url: string) {
    return new URLSearchParams(url.slice(url.indexOf('?') + 1).split('#')[0])
}

export function authorizationState(url: string) {
    const params = query(url)
    const state = params.get('state')
    if (
        !state ||
        params.getAll('state').length !== 1 ||
        params.get('redirect_uri') !== mobileCallback
    )
        throw new Error('login_unavailable')
    return state
}

export function callbackStatus(url: string, state: string) {
    if (!url.startsWith(mobileCallback + '?')) return 'invalid'
    const params = query(url)
    if (!state || params.get('state') !== state || params.getAll('state').length !== 1)
        return 'invalid'
    if (params.has('error')) {
        return params.get('error') === 'access_denied' && !params.has('code')
            ? 'cancelled'
            : 'invalid'
    }
    return params.get('code') && params.getAll('code').length === 1 ? 'success' : 'invalid'
}
