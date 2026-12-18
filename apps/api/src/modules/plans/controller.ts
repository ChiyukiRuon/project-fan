import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PhotoStorage } from '../../shared/images.ts'
import { idParams } from '../../shared/schema.ts'
import type { Session } from '../auth/session.ts'
import { actionSchema, createPlan, planPhoto } from './schema.ts'
import * as plans from './service.ts'

export function plansController({ authenticated }: Session, photos?: PhotoStorage) {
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
        detail(req: FastifyRequest, reply: FastifyReply) {
            reply.header('Cache-Control', 'no-store')
            return authenticated(req, (sql, user) =>
                plans.detail(sql, user, idParams.parse(req.params).id, photos),
            )
        },
        async uploadPhoto(req: FastifyRequest, reply: FastifyReply) {
            const { id } = idParams.parse(req.params)
            const photo = planPhoto.parse(req.body)
            const saved = await plans.uploadPhoto(
                (work) => authenticated(req, work),
                id,
                photo,
                photos,
            )
            return reply.code(201).send(saved)
        },
        act(req: FastifyRequest) {
            return authenticated(req, (sql, user) => {
                const action = actionSchema.parse(req.body)
                return plans.act(sql, user, idParams.parse(req.params).id, action)
            })
        },
    }
}
