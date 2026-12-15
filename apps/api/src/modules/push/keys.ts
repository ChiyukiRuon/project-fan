import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'

export function pushKeys(secret?: string) {
    if (!secret) return
    if (!/^[0-9a-f]{64}$/i.test(secret)) throw new Error('PUSH_SECRET must be 32 hex-encoded bytes')
    const derive = (label: string) =>
        createHmac('sha256', Buffer.from(secret, 'hex')).update(label).digest()
    const key = derive('push-encryption')
    const index = derive('push-lookup')
    const callback = derive('activity-callback')
    return {
        activityProof(id: string) {
            return createHmac('sha256', callback).update(id).digest('base64url')
        },
        hash(endpoint: string) {
            return createHmac('sha256', index).update(endpoint).digest()
        },
        encrypt(value: string, context: string) {
            const nonce = randomBytes(12)
            const cipher = createCipheriv('aes-256-gcm', key, nonce)
            cipher.setAAD(Buffer.from(context))
            return Buffer.concat([
                nonce,
                cipher.update(value, 'utf8'),
                cipher.final(),
                cipher.getAuthTag(),
            ])
        },
        decrypt(bytes: Uint8Array, context: string) {
            const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
            cipher.setAAD(Buffer.from(context))
            cipher.setAuthTag(bytes.subarray(-16))
            return Buffer.concat([
                cipher.update(bytes.subarray(12, -16)),
                cipher.final(),
            ]).toString()
        },
    }
}

export type PushKeys = NonNullable<ReturnType<typeof pushKeys>>
