import type { InviteLink } from '@fan/contracts'
import QRCode from 'qrcode'
import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import { requireActiveMember, requireActiveOwner, joinByInvitation } from '../plans/service.ts'
import * as repository from './repository.ts'

export async function shareTags(sql: Sql, user: string, id: string) {
    const plan = await requireActiveMember(sql, user, id)
    return repository.shareTags(sql, plan.id, user)
}

export function inviteUrl(origin: string, id: string, tag: string) {
    return new URL('/invite#' + id + '.' + tag, origin).href
}

export async function createLink(
    origin: string,
    share: Awaited<ReturnType<typeof shareTags>>,
): Promise<InviteLink> {
    const { id, linkTag, qrTag } = share
    return {
        id,
        url: inviteUrl(origin, id, linkTag),
        qrCode: await QRCode.toDataURL(inviteUrl(origin, id, qrTag), { width: 384 }),
    }
}

export async function reset(sql: Sql, user: string, id: string) {
    const plan = await requireActiveOwner(sql, user, id)
    await repository.resetLink(sql, plan.id)
}

export async function preview(sql: Sql, token: [string, string]) {
    const result = await repository.preview(sql, token)
    if (!result) throw new Failure(404, 'invite_unavailable')
    return result
}

export async function join(sql: Sql, user: string, token: [string, string]) {
    const plan = await repository.lockInvitation(sql, token)
    if (!plan) throw new Failure(404, 'invite_unavailable')
    return joinByInvitation(sql, user, plan)
}
