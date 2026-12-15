import { timingSafeEqual } from 'node:crypto'
import type { Database } from '../../db.ts'
import type { FastifyRequest, FastifyReply } from 'fastify'
import { Failure } from '../../shared/failure.ts'
import { idParams } from '../../shared/schema.ts'
import type { Session } from '../auth/session.ts'
import type { PushKeys } from './keys.ts'
import { activity, registration, target, callback } from './schema.ts'
import * as push from './service.ts'
import { deleteDevice, deleteActivity, updateActivityToken } from './repository.ts'

export function pushController(db: Database, { authenticated }: Session, keys?: PushKeys) {
    return {
        // ActivityKit can wake the app while its login keychain item is locked.
        async callback(req: FastifyRequest, reply: FastifyReply) {
            if (!keys) throw new Failure(503, 'push_unavailable')
            const { id } = idParams.parse(req.params)
            const expected = Buffer.from('Bearer ' + keys.activityProof(id))
            const supplied = Buffer.from(req.headers.authorization ?? '')
            if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied))
                throw new Failure(401, 'unauthorized')
            const { token } = callback.parse(req.body)
            await db.transaction((sql) => updateActivityToken(sql, keys, id, token))
            return reply.code(204).send()
        },
        register(req: FastifyRequest) {
            return authenticated(req, (sql, user, session) => {
                if (!keys) throw new Failure(503, 'push_unavailable')
                return push.registerDevice(sql, keys, user, session, registration.parse(req.body))
            })
        },
        async unregister(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) =>
                deleteDevice(sql, user, idParams.parse(req.params).id),
            )
            return reply.code(204).send()
        },
        async subscribe(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) => {
                if (!keys) throw new Failure(503, 'push_unavailable')
                const { id, planId } = target.parse(req.params)
                return push.subscribe(sql, keys, user, id, planId, activity.parse(req.body))
            })
            return reply.code(204).send()
        },
        async unsubscribe(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) => {
                const { id, planId } = target.parse(req.params)
                return deleteActivity(sql, user, id, planId)
            })
            return reply.code(204).send()
        },
    }
}
