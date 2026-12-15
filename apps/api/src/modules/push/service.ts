import type { z } from 'zod'
import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import { requireActiveMember } from '../plans/service.ts'
import type { PushKeys } from './keys.ts'
import type { activity, registration } from './schema.ts'
import * as store from './repository.ts'

export async function registerDevice(
    sql: Sql,
    keys: PushKeys,
    user: string,
    session: Uint8Array | null,
    input: z.infer<typeof registration>,
) {
    const { provider, endpoint, installationId } = input
    const hash = keys.hash(endpoint)
    const context = user + ':' + provider
    const start =
        'startToken' in input && input.startToken
            ? keys.encrypt(input.startToken, context + ':start')
            : null
    return store.saveDevice(
        sql,
        user,
        session,
        provider,
        installationId,
        hash,
        keys.encrypt(endpoint, context),
        start,
    )
}

export async function subscribe(
    sql: Sql,
    keys: PushKeys,
    user: string,
    device: string,
    planId: string,
    input: z.infer<typeof activity>,
) {
    const plan = await requireActiveMember(sql, user, planId)
    if (
        plan.status !== 'confirmed' ||
        !plan.mealAt ||
        new Date(plan.mealAt).getTime() <= Date.now()
    )
        throw new Failure(409, 'activity_unavailable')
    const deviceInfo = await store.findDevice(sql, user, device)
    if (!deviceInfo) throw new Failure(404, 'device_not_found')
    const { provider, can_start } = deviceInfo
    if (provider === 'huawei') throw new Failure(400, 'unsupported_activity')
    if (input.mode === 'scheduled') {
        if (!can_start) throw new Failure(400, 'unsupported_activity')
        return store.saveActivity(sql, device, plan.id, 'scheduled', null)
    }
    if (provider === 'fcm' ? input.token : !input.token)
        throw new Failure(400, 'unsupported_activity')
    const token = input.token ? keys.encrypt(input.token, device + ':' + plan.id) : null
    return store.saveActivity(sql, device, plan.id, 'active', token)
}
