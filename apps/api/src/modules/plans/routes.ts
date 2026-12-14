import type { FastifyInstance } from 'fastify'
import type { Session } from '../auth/session.ts'
import { plansController } from './controller.ts'

export function registerPlanRoutes(app: FastifyInstance, session: Session) {
    const controller = plansController(session)
    app.post('/v1/plans', controller.create)
    app.get('/v1/me/plans', controller.list)
    app.get('/v1/plans/:id', controller.detail)
    app.post('/v1/plans/:id/actions', controller.act)
}
