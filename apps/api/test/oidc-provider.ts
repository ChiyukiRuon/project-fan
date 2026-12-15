import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import Fastify from 'fastify'
import { digest } from '../src/db.ts'

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

export async function startProvider(
    origin: string,
    secret?: string,
    trailingSlash = false,
    redirect = origin + '/v1/auth/rauthy/callback',
) {
    const app = Fastify()
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const codes = new Map<string, URLSearchParams>()
    const profile = {
        sub: 'fan-user',
        name: '小满',
        invalid: '',
        tokenPicture: '',
        userInfoPicture: '/auth/v1/users/fan-user/picture/example',
        userInfoUnavailable: false,
    }
    let pictureRequests = 0
    app.get('/auth/v1/.well-known/openid-configuration', async () => ({
        issuer,
        authorization_endpoint: base + '/oidc/authorize',
        token_endpoint: base + '/oidc/token',
        userinfo_endpoint: base + '/oidc/userinfo',
        jwks_uri: base + '/oidc/certs',
        id_token_signing_alg_values_supported: ['EdDSA'],
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
    }))
    app.get('/auth/v1/oidc/userinfo', async (req, reply) => {
        if (req.headers.authorization !== 'Bearer test-access') return reply.code(401).send()
        if (profile.userInfoUnavailable) return reply.code(503).send()
        return { sub: profile.sub, picture: profile.userInfoPicture || undefined }
    })
    app.get('/auth/v1/users/:user/picture/example', async (_, reply) => {
        pictureRequests++
        return reply.code(204).send()
    })
    app.get('/auth/v1/oidc/certs', async () => ({
        keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'EdDSA', use: 'sig' }],
    }))
    app.get('/auth/v1/oidc/authorize', async (req, reply) => {
        const params = new URL(req.url, issuer).searchParams
        if (
            params.get('redirect_uri') !== redirect ||
            params.get('client_id') !== 'fan' ||
            params.get('response_type') !== 'code' ||
            params.get('code_challenge_method') !== 'S256' ||
            !params.get('nonce') ||
            !params.get('state')
        )
            return reply.code(400).send()
        const code = randomUUID()
        codes.set(code, params)
        const callback = new URL(redirect)
        callback.searchParams.set('state', params.get('state')!)
        callback.searchParams.set('code', code)
        return reply.redirect(callback.href)
    })
    app.addContentTypeParser(
        'application/x-www-form-urlencoded',
        { parseAs: 'string' },
        (_, body, done) => done(null, new URLSearchParams(String(body))),
    )
    app.post('/auth/v1/oidc/token', async (req, reply) => {
        const params = req.body as URLSearchParams
        const code = params.get('code')!
        const request = codes.get(code)
        codes.delete(code)
        if (
            !request ||
            params.get('redirect_uri') !== redirect ||
            params.get('client_id') !== 'fan' ||
            params.get('client_secret') !== (secret ?? null) ||
            params.get('grant_type') !== 'authorization_code' ||
            digest(params.get('code_verifier') ?? '').toString('base64url') !==
                request.get('code_challenge')
        )
            return reply.code(400).send({ error: 'invalid_grant' })
        const now = Math.floor(Date.now() / 1000)
        const claims = {
            iss: issuer,
            aud: 'fan',
            sub: profile.sub,
            name: profile.name,
            picture: profile.tokenPicture || undefined,
            nonce: request.get('nonce'),
            iat: now,
            exp: now + 300,
            ...(profile.invalid
                ? { [profile.invalid]: profile.invalid === 'exp' ? now - 3600 : 'wrong' }
                : {}),
        }
        const data = encode({ alg: 'EdDSA', kid: 'test' }) + '.' + encode(claims)
        const signature = sign(null, Buffer.from(data), privateKey)
        if (profile.invalid === 'signature') signature.fill(0)
        return {
            token_type: 'Bearer',
            access_token: 'test-access',
            id_token: data + '.' + signature.toString('base64url'),
        }
    })
    const base = (await app.listen({ host: '127.0.0.1', port: 0 })) + '/auth/v1'
    const issuer = trailingSlash ? base + '/' : base
    return { issuer, profile, pictureRequests: () => pictureRequests, close: () => app.close() }
}
