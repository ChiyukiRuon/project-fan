import type { FastifyInstance } from 'fastify'
import type { Session } from '../auth/session.ts'
import { usersController } from './controller.ts'

export function registerUserRoutes(app: FastifyInstance, session: Session) {
    const controller = usersController(session)
    app.get('/v1/me', controller.me)
    app.get('/v1/me/notification-settings', controller.notificationSettings)
    app.put('/v1/me/notification-settings/:key', controller.setNotification)
    app.post('/v1/me/preferred-route-mode', controller.setPreferredRouteMode)
    app.get('/v1/me/mcp', controller.mcpSettings)
    app.post('/v1/me/mcp', controller.setMcpEnabled)
    app.get('/v1/friends', controller.friends)
    app.post('/v1/friends', controller.addFriend)
    app.delete('/v1/friends/:userId', controller.removeFriend)
}
