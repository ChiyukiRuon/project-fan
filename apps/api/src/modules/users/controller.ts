import type { FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { routeModes } from '@fan/contracts'
import { mcpSettings, setMcpEnabled } from '../auth/mcp.ts'
import type { Session } from '../auth/session.ts'
import * as users from './service.ts'

const friend = z.strictObject({ userId: z.uuid() })
const routePreference = z.strictObject({ mode: z.enum(routeModes) })
const mcp = z.strictObject({ enabled: z.boolean() })

export function usersController({ authenticated }: Session) {
    return {
        me: (req: FastifyRequest) =>
            authenticated(req, (sql, user) => users.profile(sql, user, 'self')),
        async setPreferredRouteMode(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) =>
                users.setPreferredRouteMode(sql, user, routePreference.parse(req.body).mode),
            )
            return reply.code(204).send()
        },
        mcpSettings: (req: FastifyRequest) => authenticated(req, mcpSettings),
        setMcpEnabled: (req: FastifyRequest) =>
            authenticated(req, (sql, user) =>
                setMcpEnabled(sql, user, mcp.parse(req.body).enabled),
            ),
        friends: (req: FastifyRequest) => authenticated(req, users.listFriends),
        addFriend: (req: FastifyRequest) =>
            authenticated(req, (sql, user) =>
                users.addFriend(sql, user, friend.parse(req.body).userId),
            ),
        async removeFriend(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) =>
                users.removeFriend(sql, user, friend.parse(req.params).userId),
            )
            return reply.code(204).send()
        },
    }
}
