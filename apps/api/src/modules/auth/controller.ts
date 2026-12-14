import { parseCookie, stringifySetCookie } from 'cookie'
import type { FastifyRequest, FastifyReply } from 'fastify'
import type { authService } from './service.ts'

function readCookie(req: FastifyRequest, name: string) {
    return parseCookie(req.headers.cookie ?? '')[name]
}

export function authController(service: ReturnType<typeof authService>, web: URL, callback: URL) {
    const secure = web.protocol === 'https:'
    const sessionCookie = secure ? '__Host-fan-session' : 'fan-session'
    const verifierCookie = secure ? '__Host-fan-pkce' : 'fan-pkce'
    function cookie(name: string, value: string, maxAge: number) {
        return stringifySetCookie({
            name,
            value,
            httpOnly: true,
            secure,
            sameSite: 'lax',
            path: secure ? '/' : '/v1',
            maxAge,
        })
    }

    return {
        browserToken(req: FastifyRequest) {
            if (req.headers.origin && req.headers.origin !== web.origin) return
            return readCookie(req, sessionCookie)
        },
        async session(req: FastifyRequest) {
            const userId = await service.session(readCookie(req, sessionCookie))
            return { rauthy: true, webOrigin: web.origin, userId }
        },
        async login(req: FastifyRequest, reply: FastifyReply) {
            if (req.headers.origin !== web.origin)
                return reply.code(403).send({ error: 'invalid_origin' })
            const { url, verifier } = await service.login(callback)
            reply.header('Set-Cookie', cookie(verifierCookie, verifier, 600))
            return { url }
        },
        async callback(req: FastifyRequest, reply: FastifyReply) {
            reply.header('Referrer-Policy', 'no-referrer')
            const failed = '/?login=failed'
            const verifier = readCookie(req, verifierCookie)
            const url = new URL(callback)
            url.search = new URL(req.url, web).search
            const state = url.searchParams.get('state')
            if (!state || !verifier) return reply.redirect(failed)
            const nonce = await service.consumeLogin(state, verifier)
            if (!nonce) return reply.redirect(failed)
            reply.header('Set-Cookie', cookie(verifierCookie, '', 0))
            try {
                const token = await service.completeLogin(
                    url,
                    state,
                    nonce,
                    verifier,
                    readCookie(req, sessionCookie),
                )
                reply.header('Set-Cookie', cookie(sessionCookie, token, 86400))
                return reply.redirect('/?login=success')
            } catch {
                return reply.redirect(failed)
            }
        },
        async logout(req: FastifyRequest, reply: FastifyReply) {
            if (req.headers.origin !== web.origin)
                return reply.code(403).send({ error: 'invalid_origin' })
            const token = readCookie(req, sessionCookie)
            if (token) await service.logout(token)
            return reply
                .header('Set-Cookie', cookie(sessionCookie, '', 0))
                .code(204)
                .send()
        },
    }
}
