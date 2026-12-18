import Fastify from 'fastify'
import { z } from 'zod'
import type { Database } from './db.ts'
import type { LoginProvider } from './modules/auth/provider.ts'
import { registerAuthRoutes } from './modules/auth/routes.ts'
import { registerEnvironmentRoutes } from './modules/environment/routes.ts'
import { createEnvironment } from './modules/environment/service.ts'
import { registerInvitationRoutes } from './modules/invitations/routes.ts'
import { registerMcpRoutes } from './modules/mcp/routes.ts'
import { registerPlanRoutes } from './modules/plans/routes.ts'
import { registerPushRoutes } from './modules/push/routes.ts'
import { pushKeys } from './modules/push/keys.ts'
import { registerTravelRoutes } from './modules/travel-times/routes.ts'
import { registerUserRoutes } from './modules/users/routes.ts'
import { registerErrorHandler } from './shared/error-handler.ts'
import { configureCos } from './shared/images.ts'

export function buildApp(
    db: Database,
    publicUrl = process.env.PUBLIC_URL ?? 'http://127.0.0.1:5173',
    environment = createEnvironment(),
    providers: readonly LoginProvider[] = [],
    keys = pushKeys(process.env.PUSH_SECRET),
    images = configureCos(process.env),
) {
    const origin = z.url({ protocol: /^https?$/ }).parse(publicUrl)
    const app = Fastify()
    registerErrorHandler(app)
    const session = registerAuthRoutes(app, db, origin, providers)
    registerMcpRoutes(app, db, origin, environment)
    registerEnvironmentRoutes(app, session, environment)
    registerUserRoutes(app, session, images?.avatar)
    registerPushRoutes(app, db, session, keys)
    registerPlanRoutes(app, session, images?.photos)
    registerInvitationRoutes(app, db, session, origin)
    registerTravelRoutes(app, session, environment)
    app.get('/health', async () => ({ ok: true }))
    return app
}
