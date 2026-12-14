import type { FastifyReply, FastifyRequest } from 'fastify'
import { idParams } from '../../shared/schema.ts'
import type { Session } from '../auth/session.ts'
import { actionSchema, createPlan } from './schema.ts'
import * as plans from './service.ts'

export function plansController({ authenticated }: Session) {
    return {
        async create(req: FastifyRequest, reply: FastifyReply) {
            const plan = await authenticated(req, (sql, user) =>
                plans.create(sql, user, createPlan.parse(req.body)),
            )
            return reply.code(201).send(plan)
        },
        list(req: FastifyRequest) {
            const includeParticipants =
                (req.query as { participants?: string }).participants === '1'
            return authenticated(req, (sql, user) => plans.list(sql, user, includeParticipants))
        },
        detail(req: FastifyRequest) {
            return authenticated(req, (sql, user) =>
                plans.detail(sql, user, idParams.parse(req.params).id),
            )
        },
        act(req: FastifyRequest) {
            return authenticated(req, (sql, user) => {
                const action = actionSchema.parse(req.body)
                return plans.act(sql, user, idParams.parse(req.params).id, action)
            })
        },
    }
}
