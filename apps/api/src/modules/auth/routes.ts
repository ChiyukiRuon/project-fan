import type { FastifyInstance } from 'fastify'
import type { Database } from '../../db.ts'
import { authController } from './controller.ts'
import { trustedUrl } from './rauthy.ts'
import type { RauthyDiscovery } from './rauthy.ts'
import { authService } from './service.ts'
import { createSession } from './session.ts'

const callbackPath = '/v1/auth/rauthy/callback'

export function registerAuthRoutes(
    app: FastifyInstance,
    db: Database,
    publicUrl: string,
    discover?: RauthyDiscovery,
) {
    if (!discover) {
        app.get('/v1/auth/session', async (_, reply) =>
            reply.header('Cache-Control', 'no-store').send({ rauthy: false, userId: null }),
        )
        return createSession(db)
    }

    const web = trustedUrl(publicUrl)
    if (web.pathname !== '/') throw new Error('PUBLIC_URL must be the Web origin')
    const callback = new URL(callbackPath, web)
    app.addHook('onRequest', async (req, reply) => {
        if (req.headers['x-fan-user'] || req.url.startsWith('/v1/auth/'))
            reply.header('Cache-Control', 'no-store')
    })
    const controller = authController(authService(db, discover), web, callback)
    app.get('/v1/auth/session', controller.session)
    app.post('/v1/auth/rauthy/login', controller.login)
    app.get(callbackPath, controller.callback)
    app.post('/v1/auth/logout', controller.logout)
    return createSession(db, controller.browserToken)
}
