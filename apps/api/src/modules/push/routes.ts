import type { FastifyInstance } from 'fastify'
import type { Database } from '../../db.ts'
import type { Session } from '../auth/session.ts'
import type { PushKeys } from './keys.ts'
import { pushController } from './controller.ts'

export function registerPushRoutes(
    app: FastifyInstance,
    db: Database,
    session: Session,
    keys?: PushKeys,
) {
    const controller = pushController(db, session, keys)
    const devices = '/v1/me/devices'
    const activities = devices + '/:id/activities/:planId'
    app.put('/v1/push/activities/:id/token', controller.callback)
    app.put(devices, controller.register)
    app.delete(devices + '/:id', controller.unregister)
    app.put(activities, controller.subscribe)
    app.delete(activities, controller.unsubscribe)
}
