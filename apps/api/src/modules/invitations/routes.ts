import type { FastifyInstance } from 'fastify'
import type { Database } from '../../db.ts'
import type { Session } from '../auth/session.ts'
import { invitationsController } from './controller.ts'

export function registerInvitationRoutes(
    app: FastifyInstance,
    db: Database,
    session: Session,
    origin: string,
) {
    const controller = invitationsController(db, session, origin)
    app.get('/v1/plans/:id/invite-link', controller.link)
    app.delete('/v1/plans/:id/invite-link', controller.reset)
    app.post('/v1/invitations/preview', controller.preview)
    app.post('/v1/invitations/join', controller.join)
}
