import type { FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import type { Session } from '../auth/session.ts'
import * as users from './service.ts'

const friend = z.strictObject({ userId: z.uuid() })

export function usersController({ authenticated }: Session) {
    return {
        me: (req: FastifyRequest) => authenticated(req, users.profile),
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
