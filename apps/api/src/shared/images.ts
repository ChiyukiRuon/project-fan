import {
    avatarMaxBytes,
    avatarMaxSide,
    planPhotoMaxBytes,
    planPhotoOriginalLifetimeMs,
    planPhotoPreviewSide,
    planPhotoThumbnailSide,
} from '@fan/contracts'
import COS from 'cos-nodejs-sdk-v5'
import sharp from 'sharp'
import { Failure } from './failure.ts'
import { imageBaseUrl } from './optional-avatar.ts'

const signatureSeconds = 900
const previewMaxBytes = 4 * 1024 * 1024
const thumbnailMaxBytes = 256 * 1024
export const photoBodyLimit = planPhotoMaxBytes + previewMaxBytes + thumbnailMaxBytes + 64 * 1024

function photoKeys(id: string, extension: string) {
    return {
        original: 'fan/photos/originals/' + id + '.' + extension,
        preview: 'fan/photos/previews/' + id + '.jpg',
        thumbnail: 'fan/photos/thumbnails/' + id + '.jpg',
    }
}

type PhotoFiles = Awaited<ReturnType<typeof readPlanPhoto>>

export function configureCos(env: NodeJS.ProcessEnv) {
    const base = imageBaseUrl(env)
    const Bucket = env.COS_BUCKET?.trim()
    const Region = env.COS_REGION?.trim()
    const SecretId = env.COS_SECRET_ID?.trim()
    const SecretKey = env.COS_SECRET_KEY?.trim()
    const SecurityToken = env.COS_SESSION_TOKEN?.trim()
    if (!Bucket && !Region && !SecretId && !SecretKey && !SecurityToken) return
    if (!base || !Bucket || !Region || !SecretId || !SecretKey)
        throw new Error(
            'Set IMAGE_BASE_URL, COS_BUCKET, COS_REGION, COS_SECRET_ID and COS_SECRET_KEY',
        )
    if (!/^[a-z0-9-]+-[0-9]+$/.test(Bucket) || !/^[a-z]+-[a-z0-9-]+$/.test(Region))
        throw new Error('Invalid COS_BUCKET or COS_REGION')
    const cos = new COS({ SecretId, SecretKey, SecurityToken, Protocol: 'https:', Timeout: 15000 })
    const put = async (
        Key: string,
        Body: Buffer,
        privatePhoto = false,
        contentType = 'image/jpeg',
    ) => {
        await cos.putObject({
            Bucket,
            Region,
            Key,
            Body,
            ContentType: contentType,
            ContentDisposition: privatePhoto
                ? 'inline; filename="photo.' + contentType.slice(6) + '"'
                : 'inline',
            CacheControl: !privatePhoto
                ? 'max-age=86400'
                : Key.startsWith('fan/photos/originals/')
                  ? 'private, no-store'
                  : 'private, max-age=900',
            ...(privatePhoto && { ACL: 'private' as const }),
        })
    }
    const signedImage = (Key: string, downloadName?: string, expires = signatureSeconds) =>
        cos.getObjectUrl({
            Bucket,
            Region,
            Key,
            Sign: true,
            Expires: expires,
            ...(downloadName && {
                Query: {
                    'response-content-disposition': 'attachment; filename="' + downloadName + '"',
                },
            }),
        })
    const remove = async (id: string, keys: string[]) => {
        const results = await Promise.allSettled(
            keys.map(async (Key) => cos.deleteObject({ Bucket, Region, Key })),
        )
        if (results.some((result) => result.status === 'rejected'))
            console.warn('清理未关联的饭局照片失败', id)
    }
    return {
        avatar: (key: string, jpeg: Buffer) => put(key, jpeg),
        photos: {
            async save(id: string, files: PhotoFiles) {
                const keys = photoKeys(id, files.extension)
                // 等全部写入结束再回滚，避免迟到的写入留下孤立文件。
                const results = await Promise.allSettled([
                    put(keys.original, files.original, true, files.mediaType),
                    put(keys.preview, files.preview, true),
                    put(keys.thumbnail, files.thumbnail, true),
                ])
                const failure = results.find((result) => result.status === 'rejected')
                if (failure) {
                    await remove(id, Object.values(keys))
                    throw failure.reason
                }
            },
            urls(id: string, extension: string, createdAt: string) {
                const keys = photoKeys(id, extension)
                const preview = {
                    thumbnailUrl: signedImage(keys.thumbnail),
                    url: signedImage(keys.preview),
                    previewDownloadUrl: signedImage(keys.preview, 'fan-' + id + '.jpg'),
                }
                // COS 按天异步清理。原图的两种签名都不能超过上传后的 72 小时。
                const deadline = new Date(createdAt).getTime() + planPhotoOriginalLifetimeMs
                const seconds = Math.floor((deadline - Date.now()) / 1000)
                if (!(seconds > 0)) return preview
                const expires = Math.min(signatureSeconds, seconds)
                return {
                    ...preview,
                    originalUrl: signedImage(keys.original, undefined, expires),
                    downloadUrl: signedImage(keys.original, 'fan-' + id + '.' + extension, expires),
                }
            },
            remove: (id: string, extension: string) =>
                remove(id, Object.values(photoKeys(id, extension))),
        },
    }
}

export type PhotoStorage = NonNullable<ReturnType<typeof configureCos>>['photos']

const prefix = 'data:image/jpeg;base64,'

export async function decodeAvatar(data: string) {
    const maxBytes = avatarMaxBytes
    const side = avatarMaxSide
    const invalid = 'invalid_avatar'
    if (!data.startsWith(prefix) || data.length > prefix.length + Math.ceil(maxBytes / 3) * 4)
        throw new Failure(400, invalid)
    const encoded = data.slice(prefix.length)
    const bytes = Buffer.from(encoded, 'base64')
    if (
        bytes.length > maxBytes ||
        bytes.toString('base64') !== encoded ||
        bytes[0] !== 0xff ||
        bytes[1] !== 0xd8
    )
        throw new Failure(400, invalid)
    try {
        // 头像重新编码，去除元数据及尾随内容。
        const input = sharp(bytes, { limitInputPixels: side * side, failOn: 'warning' })
        const { format, width, height } = await input.metadata()
        if (format !== 'jpeg' || width !== height || width > side) throw new Error('invalid image')
        const result = await input.autoOrient().jpeg({ quality: 90 }).toBuffer()
        if (result.length <= maxBytes) return result
        return await input.resize(768, 768).jpeg({ quality: 85 }).toBuffer()
    } catch {
        throw new Failure(400, invalid)
    }
}

async function readPreview(file: File, side: number) {
    const bytes = Buffer.from(await file.arrayBuffer())
    const image = sharp(bytes, { limitInputPixels: side * side, failOn: 'warning' })
    const { format, width, height } = await image.metadata()
    if (format !== 'jpeg' || width > side || height > side) throw new Error('invalid preview')
    // 校验 JPEG 可以完整解码，保存客户端上传的字节。
    await image.raw().toBuffer()
    return bytes
}

export async function readPlanPhoto(form: FormData) {
    const file = form.get('photo')
    const preview = form.get('preview')
    const thumbnail = form.get('thumbnail')
    if (
        !(file instanceof File) ||
        !(preview instanceof File) ||
        !(thumbnail instanceof File) ||
        Array.from(form.keys()).length !== 3
    )
        throw new Failure(400, 'invalid_photo')
    if (
        file.size > planPhotoMaxBytes ||
        preview.size > previewMaxBytes ||
        thumbnail.size > thumbnailMaxBytes
    )
        throw new Failure(413, 'photo_too_large')
    const original = Buffer.from(await file.arrayBuffer())
    try {
        // 原件只读取文件头，避免依赖服务端 HEIC 解码器。
        const {
            mediaType,
            width,
            height,
            pages = 1,
        } = await sharp(original, { limitInputPixels: 250_000_000 }).metadata()
        if (
            !mediaType ||
            ![
                'image/jpeg',
                'image/png',
                'image/webp',
                'image/gif',
                'image/avif',
                'image/heic',
                'image/heif',
            ].includes(mediaType) ||
            width > 50000 ||
            height > 50000 ||
            width * height * pages > 250_000_000 ||
            (mediaType === 'image/gif' && pages > 300)
        )
            throw new Error('invalid image')
        const extension = mediaType === 'image/jpeg' ? 'jpg' : mediaType.slice(6)
        return {
            original,
            mediaType,
            extension,
            preview: await readPreview(preview, planPhotoPreviewSide),
            thumbnail: await readPreview(thumbnail, planPhotoThumbnailSide),
        }
    } catch {
        throw new Failure(400, 'invalid_photo')
    }
}
