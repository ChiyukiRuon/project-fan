import * as oidc from 'openid-client'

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
        throw new Error(
            'Rauthy requires HTTPS or a loopback URL without credentials, query or fragment',
        )
    return url
}

export type RauthyDiscovery = () => Promise<oidc.Configuration>

export function configureRauthy(env: NodeJS.ProcessEnv): RauthyDiscovery | undefined {
    const issuer = env.RAUTHY_ISSUER?.trim()
    const clientId = env.RAUTHY_CLIENT_ID?.trim()
    const secret = env.RAUTHY_CLIENT_SECRET?.trim()
    if (!issuer && !clientId && !secret) return
    if (!issuer || !clientId) throw new Error('Set both RAUTHY_ISSUER and RAUTHY_CLIENT_ID')
    const server = trustedUrl(issuer)
    if (server.pathname.includes('/.well-known/'))
        throw new Error('RAUTHY_ISSUER must be the issuer, not the discovery URL')
    // The issuer is an exact identifier. A trailing slash can be part of its value.
    const execute = [oidc.enableNonRepudiationChecks]
    if (server.protocol === 'http:') execute.push(oidc.allowInsecureRequests)

    let discovery: Promise<oidc.Configuration> | undefined
    return () => {
        discovery ??= oidc
            .discovery(server, clientId, secret || undefined, undefined, {
                execute,
                timeout: 10,
            })
            .catch((error) => {
                discovery = undefined
                throw error
            })
        return discovery
    }
}

function displayName(claims: oidc.IDToken) {
    // Rauthy can use the email address as preferred_username. Friend names are public.
    for (const field of ['name', 'nickname', 'given_name', 'preferred_username']) {
        const value = claims[field]
        if (typeof value === 'string' && value.trim() && !value.includes('@'))
            return Array.from(value.trim()).slice(0, 64).join('')
    }
    return '饭友'
}

async function resolveAvatarUrl(
    config: oidc.Configuration,
    claims: oidc.IDToken,
    accessToken: string,
) {
    let picture = claims.picture
    if (!picture && config.serverMetadata().userinfo_endpoint) {
        const info = await oidc.fetchUserInfo(config, accessToken, claims.sub)
        picture = info.picture
    }
    if (typeof picture !== 'string') return null
    const url = URL.parse(picture, picture.startsWith('/') ? claims.iss : undefined)
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        return null
    return url.href
}

export async function startAuthorization(config: oidc.Configuration, callback: URL) {
    const verifier = oidc.randomPKCECodeVerifier()
    const state = oidc.randomState()
    const nonce = oidc.randomNonce()
    const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: callback.href,
        scope: 'openid profile',
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        nonce,
    })
    return { url: url.href, verifier, state, nonce }
}

export async function exchangeCode(
    config: oidc.Configuration,
    url: URL,
    state: string,
    nonce: string,
    verifier: string,
) {
    const tokens = await oidc.authorizationCodeGrant(config, url, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: verifier,
        idTokenExpected: true,
    })
    const claims = tokens.claims()
    if (!claims || typeof claims.sub !== 'string' || !claims.sub.trim())
        throw new Error('Missing OIDC subject')
    const avatarUrl = await resolveAvatarUrl(config, claims, tokens.access_token).catch(
        () => undefined,
    )
    return { issuer: claims.iss, subject: claims.sub, name: displayName(claims), avatarUrl }
}
