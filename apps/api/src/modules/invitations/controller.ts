import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Database } from '../../db.ts'
import { idParams } from '../../shared/schema.ts'
import type { Session } from '../auth/session.ts'
import * as invitations from './service.ts'

const invitation = z.strictObject({
    token: z
        .string()
        .transform((value) => value.split('.'))
        .pipe(z.tuple([z.uuid(), z.uuid()])),
})

export function invitationsController(db: Database, { authenticated }: Session, origin: string) {
    return {
        async link(req: FastifyRequest, reply: FastifyReply) {
            reply.header('Cache-Control', 'no-store')
            const share = await authenticated(req, (sql, user) =>
                invitations.shareTags(sql, user, idParams.parse(req.params).id),
            )
            return invitations.createLink(origin, share)
        },
        async reset(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) =>
                invitations.reset(sql, user, idParams.parse(req.params).id),
            )
            return reply.code(204).send()
        },
        preview(req: FastifyRequest, reply: FastifyReply) {
            reply.header('Cache-Control', 'no-store')
            const { token } = invitation.parse(req.body)
            return db.transaction((sql) => invitations.preview(sql, token))
        },
        join(req: FastifyRequest, reply: FastifyReply) {
            return authenticated(req, (sql, user) => {
                reply.header('Cache-Control', 'no-store')
                return invitations.join(sql, user, invitation.parse(req.body).token)
            })
        },
    }
}
