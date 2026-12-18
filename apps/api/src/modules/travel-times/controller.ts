import type { FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { routeModes } from '@fan/contracts'
import { coordinates, idParams } from '../../shared/schema.ts'
import type { Session } from '../auth/session.ts'
import type { EnvironmentService } from '../environment/service.ts'
import * as travel from './service.ts'

const destination = idParams.extend({ optionId: z.uuid() })
const request = z.strictObject({
    mode: z.enum(routeModes),
    origin: coordinates,
    routeId: z
        .string()
        .regex(/^[\w-]{43}$/)
        .optional(),
    destination: coordinates.optional(),
})

export function travelController({ authenticated }: Session, environment: EnvironmentService) {
    return {
        list(req: FastifyRequest, reply: FastifyReply) {
            reply.header('Cache-Control', 'no-store')
            return authenticated(req, (sql, user) =>
                travel.list(sql, user, destination.parse(req.params)),
            )
        },
        publish(req: FastifyRequest) {
            const input = request.parse(req.body)
            return travel.publish(
                (work) =>
                    authenticated(req, (sql, user) =>
                        work(sql, user, destination.parse(req.params)),
                    ),
                environment,
                input,
            )
        },
        remove(req: FastifyRequest) {
            return authenticated(req, (sql, user) =>
                travel.remove(sql, user, destination.parse(req.params)),
            )
        },
    }
}
