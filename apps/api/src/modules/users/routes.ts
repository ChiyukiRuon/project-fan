import { avatarMaxBytes } from '@fan/contracts'
import type { FastifyInstance } from 'fastify'
import type { Session } from '../auth/session.ts'
import type { AvatarStorage } from './avatar.ts'
import { usersController } from './controller.ts'

export function registerUserRoutes(
    app: FastifyInstance,
    session: Session,
    avatars?: AvatarStorage,
) {
    const controller = usersController(session, avatars)
    app.get('/v1/me', controller.me)
    app.put(
        '/v1/me/profile',
        { bodyLimit: Math.ceil(avatarMaxBytes / 3) * 4 + 4096 },
        controller.updateProfile,
    )
    app.get('/v1/me/notification-settings', controller.notificationSettings)
    app.put('/v1/me/notification-settings/:key', controller.setNotification)
    app.post('/v1/me/preferred-route-mode', controller.setPreferredRouteMode)
    app.get('/v1/me/mcp', controller.mcpSettings)
    app.post('/v1/me/mcp', controller.setMcpEnabled)
    app.get('/v1/friends', controller.friends)
    app.post('/v1/friends', controller.addFriend)
    app.delete('/v1/friends/:userId', controller.removeFriend)
}
