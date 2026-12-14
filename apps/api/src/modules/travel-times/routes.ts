import type { FastifyInstance } from 'fastify'
import type { Session } from '../auth/session.ts'
import type { EnvironmentService } from '../environment/service.ts'
import { travelController } from './controller.ts'

export function registerTravelRoutes(
    app: FastifyInstance,
    session: Session,
    environment: EnvironmentService,
) {
    const controller = travelController(session, environment)
    const travelPath = '/v1/plans/:id/travel-times/:optionId'
    app.get(travelPath, controller.list)
    app.post(travelPath, controller.publish)
    app.delete(travelPath, controller.remove)
}
