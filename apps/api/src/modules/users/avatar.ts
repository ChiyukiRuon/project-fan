import { randomUUID } from 'node:crypto'
import { Failure } from '../../shared/failure.ts'
import { decodeAvatar } from '../../shared/images.ts'

export type AvatarStorage = (key: string, jpeg: Buffer) => Promise<void>

export async function uploadAvatar(storage: AvatarStorage | undefined, data: string) {
    if (!storage) throw new Failure(503, 'avatar_unavailable')
    const jpeg = await decodeAvatar(data)
    const path = 'avatars/' + randomUUID() + '.jpg'
    try {
        await storage('fan/' + path, jpeg)
    } catch {
        throw new Failure(502, 'avatar_upload_failed')
    }
    return path
}
