import { z } from 'zod'
import { idParams } from '../../shared/schema.ts'

const appleToken = z
    .string()
    .min(32)
    .max(2048)
    .regex(/^(?:[a-f\d]{2})+$/i)
    .toLowerCase()
const installationId = z.uuid()
export const registration = z.discriminatedUnion('provider', [
    z.strictObject({
        installationId,
        provider: z.enum(['apns', 'apns-sandbox']),
        endpoint: appleToken,
        startToken: appleToken.optional(),
    }),
    z.strictObject({
        installationId,
        provider: z.literal('fcm'),
        endpoint: z.string().regex(/^[\w-]{22}$/),
    }),
    z.strictObject({
        installationId,
        provider: z.literal('huawei'),
        endpoint: z
            .string()
            .min(16)
            .max(4096)
            .regex(/^[!-~]+$/),
    }),
])
export const activity = z.discriminatedUnion('mode', [
    z.strictObject({ mode: z.literal('scheduled') }),
    z.strictObject({ mode: z.literal('active'), token: appleToken.optional() }),
])
export const target = idParams.extend({
    id: z.uuid().toLowerCase(),
    planId: z.uuid().toLowerCase(),
})

export const callback = z.strictObject({ token: appleToken.nullable() })
