import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { mobileCallback } from '@fan/contracts'
import type { Database } from '../../db.ts'
import { authController } from './controller.ts'
import { trustedUrl } from './provider.ts'
import type { LoginProvider } from './provider.ts'
import { authService } from './service.ts'
import { createSession } from './session.ts'

export function registerAuthRoutes(
    app: FastifyInstance,
    db: Database,
    publicUrl: string,
    providers: readonly LoginProvider[],
) {
    const web = providers.length ? trustedUrl(publicUrl) : new URL(publicUrl)
    if (providers.length && web.pathname !== '/')
        throw new Error('PUBLIC_URL must be the Web origin')
    app.addHook('onRequest', async (req, reply) => {
        if (req.headers.authorization || req.url.startsWith('/v1/auth/'))
            reply.header('Cache-Control', 'no-store')
    })
    const service = authService(db)
    const controller = authController(service, web, providers)
    app.get('/v1/auth/session', controller.session)
    app.post('/v1/auth/logout', controller.logout)
    if (providers.length) app.post('/v1/auth/token', controller.token)
    for (const provider of providers) {
        if (!/^[a-z][a-z0-9-]*$/.test(provider.id)) throw new Error('Invalid login provider ID')
        const base = '/v1/auth/' + provider.id
        const callback = new URL(base + '/callback', web)
        if (provider.id === 'rauthy') {
            const mobile = '/v1/auth/mobile'
            const credentials = z.object({
                userId: z.uuid(),
                mobileSession: z.string().regex(/^[\w-]{43}$/),
            })
            app.post(mobile + '/login', () =>
                service.login(provider, new URL(mobileCallback), 'mobile:' + provider.id),
            )
            app.post(mobile + '/callback', (req) => {
                const { url, verifier } = z
                    .object({
                        url: z
                            .string()
                            .startsWith(mobileCallback + '?')
                            .max(8192),
                        verifier: z.string().min(43).max(128),
                    })
                    .parse(req.body)
                return service.completeMobileLogin(provider, new URL(url), verifier)
            })
            app.post(mobile + '/token', (req) => {
                const { userId, mobileSession } = credentials.parse(req.body)
                return service.token('mobile:' + mobileSession, userId)
            })
            app.post(mobile + '/logout', async (req, reply) => {
                const { userId, mobileSession } = credentials.parse(req.body)
                await service.logout('mobile:' + mobileSession, userId)
                return reply.code(204).send()
            })
        }
        app.post(base + '/login', (req, reply) => controller.login(req, reply, provider, callback))
        app.get(callback.pathname, (req, reply) =>
            controller.callback(req, reply, provider, callback),
        )
    }
    return createSession(db)
}
