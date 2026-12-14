import { parseCookie, stringifySetCookie } from 'cookie'
import type { FastifyRequest, FastifyReply } from 'fastify'
import type { BrowserSessionStatus } from '@fan/contracts'
import { Failure } from '../../shared/failure.ts'
import type { authService } from './service.ts'
import type { LoginProvider } from './provider.ts'
import { browserSessionSeconds, parseBearer } from './tokens.ts'

function readCookie(req: FastifyRequest, name: string) {
    return parseCookie(req.headers.cookie ?? '')[name]
}

export function authController(
    service: ReturnType<typeof authService>,
    web: URL,
    providers: readonly LoginProvider[],
) {
    const secure = web.protocol === 'https:'
    const sessionCookie = secure ? '__Host-fan-session' : 'fan-session'
    const verifierCookie = secure ? '__Host-fan-pkce' : 'fan-pkce'
    const available = providers.map(({ id, name }) => ({ id, name }))

    function cookie(name: string, value: string, maxAge: number) {
        return stringifySetCookie({
            name,
            value,
            httpOnly: true,
            secure,
            sameSite: 'lax',
            path: secure ? '/' : '/v1/auth',
            maxAge,
        })
    }

    function requireOrigin(req: FastifyRequest) {
        if (req.headers.origin !== web.origin) throw new Failure(403, 'invalid_origin')
    }

    function browserCredentials(req: FastifyRequest) {
        requireOrigin(req)
        const session = readCookie(req, sessionCookie)
        const userId = req.headers['x-fan-user']
        if (!session || typeof userId !== 'string') throw new Failure(401, 'unauthorized')
        return { session, userId }
    }

    return {
        async session(req: FastifyRequest): Promise<BrowserSessionStatus> {
            if (!available.length) return { providers: [], userId: null }
            const userId = await service.session(readCookie(req, sessionCookie))
            return { providers: available, webOrigin: web.origin, userId }
        },
        async login(
            req: FastifyRequest,
            reply: FastifyReply,
            provider: LoginProvider,
            callback: URL,
        ) {
            requireOrigin(req)
            const { url, verifier } = await service.login(provider, callback)
            reply.header('Set-Cookie', cookie(verifierCookie, verifier, 600))
            return { url }
        },
        async callback(
            req: FastifyRequest,
            reply: FastifyReply,
            provider: LoginProvider,
            callback: URL,
        ) {
            reply.header('Referrer-Policy', 'no-referrer')
            const failed = '/?login=failed'
            const verifier = readCookie(req, verifierCookie)
            const url = new URL(callback)
            url.search = new URL(req.url, web).search
            const state = url.searchParams.get('state')
            if (!state || !verifier) return reply.redirect(failed)
            const nonce = await service.consumeLogin(provider, state, verifier)
            if (!nonce) return reply.redirect(failed)
            reply.header('Set-Cookie', cookie(verifierCookie, '', 0))
            try {
                const session = await service.completeLogin(
                    provider,
                    url,
                    { state, nonce, verifier },
                    readCookie(req, sessionCookie),
                )
                reply.header('Set-Cookie', cookie(sessionCookie, session, browserSessionSeconds))
                return reply.redirect('/?login=success')
            } catch {
                return reply.redirect(failed)
            }
        },
        async token(req: FastifyRequest, reply: FastifyReply) {
            const { session, userId } = browserCredentials(req)
            const token = await service.token(session, userId)
            reply.header('Set-Cookie', cookie(sessionCookie, session, browserSessionSeconds))
            return token
        },
        async logout(req: FastifyRequest, reply: FastifyReply) {
            if (req.headers.authorization !== undefined) {
                await service.revoke(parseBearer(req.headers.authorization))
            } else {
                const { session, userId } = browserCredentials(req)
                await service.logout(session, userId)
                reply.header('Set-Cookie', cookie(sessionCookie, '', 0))
            }
            return reply.code(204).send()
        },
    }
}
