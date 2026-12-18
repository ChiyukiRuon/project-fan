import type { FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { isValidDisplayName, notificationKeys, routeModes } from '@fan/contracts'
import { mcpSettings, setMcpEnabled } from '../auth/mcp.ts'
import type { Session } from '../auth/session.ts'
import { uploadAvatar, type AvatarStorage } from './avatar.ts'
import * as users from './service.ts'

const friend = z.strictObject({ userId: z.uuid() })
const profileUpdate = z
    .strictObject({
        displayName: z.string().trim().refine(isValidDisplayName).optional(),
        avatar: z.string().min(1).optional(),
    })
    .refine(({ displayName, avatar }) => displayName !== undefined || avatar !== undefined)
const routePreference = z.strictObject({ mode: z.enum(routeModes) })
const toggle = z.strictObject({ enabled: z.boolean() })
const notification = z.strictObject({ key: z.enum(notificationKeys) })

export function usersController({ authenticated, checkSession }: Session, avatars?: AvatarStorage) {
    return {
        me: (req: FastifyRequest) =>
            authenticated(req, (sql, user) => users.profile(sql, user, 'self')),
        async updateProfile(req: FastifyRequest) {
            const { displayName, avatar } = profileUpdate.parse(req.body)
            // 不在数据库事务内等待 COS。上传后再次验证会话，昵称与路径一起写入。
            let path: string | undefined
            if (avatar) {
                await checkSession(req)
                path = await uploadAvatar(avatars, avatar)
            }
            return authenticated(req, async (sql, user) => {
                await users.updateProfile(sql, user, displayName, path)
                return users.profile(sql, user, 'self')
            })
        },
        async setPreferredRouteMode(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) =>
                users.setPreferredRouteMode(sql, user, routePreference.parse(req.body).mode),
            )
            return reply.code(204).send()
        },
        notificationSettings: (req: FastifyRequest) =>
            authenticated(req, users.notificationSettings),
        async setNotification(req: FastifyRequest, reply: FastifyReply) {
            await authenticated(req, (sql, user) =>
                users.setNotification(
                    sql,
                    user,
                    notification.parse(req.params).key,
                    toggle.parse(req.body).enabled,
                ),
            )
            return reply.code(204).send()
        },
        mcpSettings: (req: FastifyRequest) => authenticated(req, mcpSettings),
        setMcpEnabled: (req: FastifyRequest) =>
            authenticated(req, (sql, user) =>
                setMcpEnabled(sql, user, toggle.parse(req.body).enabled),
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
