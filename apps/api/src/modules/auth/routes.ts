import type { FastifyInstance } from 'fastify'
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
    const controller = authController(authService(db), web, providers)
    app.get('/v1/auth/session', controller.session)
    app.post('/v1/auth/logout', controller.logout)
    if (providers.length) app.post('/v1/auth/token', controller.token)
    for (const provider of providers) {
        if (!/^[a-z][a-z0-9-]*$/.test(provider.id)) throw new Error('Invalid login provider ID')
        const base = '/v1/auth/' + provider.id
        const callback = new URL(base + '/callback', web)
        app.post(base + '/login', (req, reply) => controller.login(req, reply, provider, callback))
        app.get(callback.pathname, (req, reply) =>
            controller.callback(req, reply, provider, callback),
        )
    }
    return createSession(db)
}
