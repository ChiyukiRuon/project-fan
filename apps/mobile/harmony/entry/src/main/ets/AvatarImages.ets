import { util } from '@kit.ArkTS'
import { common } from '@kit.AbilityKit'
import { fileIo, fileUri } from '@kit.CoreFileKit'
import { http } from '@kit.NetworkKit'
import { image } from '@kit.ImageKit'
import { photoAccessHelper } from '@kit.MediaLibraryKit'

export interface AvatarImage {
    uri: string
    width: number
    height: number
}

const prefix = 'data:image/jpeg;base64,'

async function jpeg(pixels: image.PixelMap): Promise<string> {
    const packer = image.createImagePacker()
    try {
        const bytes = await packer.packToData(pixels, { format: 'image/jpeg', quality: 92 })
        return prefix + await new util.Base64Helper().encodeToString(new Uint8Array(bytes))
    } finally {
        await packer.release()
    }
}

async function thumbnail(source: image.ImageSource): Promise<image.PixelMap> {
    const info = await source.getImageInfo()
    const scale = Math.min(1, 1536 / Math.max(info.size.width, info.size.height))
    const orientation = await source.getImageProperty(image.PropertyKey.ORIENTATION).catch(() => '')
    const pixels = await source.createPixelMap({
        desiredSize: {
            width: Math.max(1, Math.round(info.size.width * scale)),
            height: Math.max(1, Math.round(info.size.height * scale)),
        },
        editable: true,
    })
    try {
        switch (orientation) {
            case 'Right-top': case 'Left-top': await pixels.rotate(90); break
            case 'Bottom-right': case 'Bottom-left': await pixels.rotate(180); break
            case 'Left-bottom': case 'Right-bottom': await pixels.rotate(270); break
        }
        if (['Top-right', 'Bottom-left', 'Left-top', 'Right-bottom'].includes(orientation)) {
            await pixels.flip(true, false)
        }
        return pixels
    } catch (error) {
        await pixels.release()
        throw error as Error
    }
}

async function saveJpeg(pixels: image.PixelMap, path: string): Promise<void> {
    const file = await fileIo.open(path, fileIo.OpenMode.CREATE | fileIo.OpenMode.WRITE_ONLY)
    const packer = image.createImagePacker()
    try {
        await packer.packToFile(pixels, file.fd, { format: 'image/jpeg', quality: 90 })
    } finally {
        await fileIo.close(file)
        await packer.release()
    }
}

async function selectPhotos(limit: number): Promise<string[]> {
    const picker = new photoAccessHelper.PhotoViewPicker()
    const result = await picker.select({
        MIMEType: photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE,
        maxSelectNumber: limit,
    })
    return result.photoUris
}

export interface PlanPhotoFile {
    uri: string
    preview: string
    thumbnail: string
}

const selections = new Map<string, string>()

export async function pickPlanPhotos(): Promise<string[]> {
    const ids: string[] = []
    for (const uri of await selectPhotos(500)) {
        const id = util.generateRandomUUID()
        selections.set(id, uri)
        ids.push(id)
    }
    return ids
}

const temporaryPhotos = new Map<string, string>()

export async function releasePlanPhoto(id: string): Promise<void> {
    selections.delete(id)
    const dir = temporaryPhotos.get(id)
    if (dir && temporaryPhotos.delete(id)) await fileIo.rmdir(dir)
}

export async function preparePlanPhoto(cacheDir: string, id: string): Promise<PlanPhotoFile> {
    const uri = selections.get(id)
    selections.delete(id)
    if (!uri) throw new Error('image_failed')
    // RNOH 表单上传需要本地文件路径，三份文件在上传结束后一起清理。
    const dir = cacheDir + '/plan-' + util.generateRandomUUID()
    const files: PlanPhotoFile = {
        uri: dir + '/original',
        preview: dir + '/preview.jpg',
        thumbnail: dir + '/thumbnail.jpg',
    }
    await fileIo.mkdir(dir)
    try {
        const file = await fileIo.open(uri, fileIo.OpenMode.READ_ONLY)
        try {
            await fileIo.copyFile(file.fd, files.uri)
        } finally {
            await fileIo.close(file)
        }
        const pixels = await readThumbnail(files.uri)
        try {
            await saveJpeg(pixels, files.preview)
            const size = (await pixels.getImageInfo()).size
            const scale = 256 / Math.max(size.width, size.height)
            if (scale < 1) await pixels.scale(scale, scale)
            await saveJpeg(pixels, files.thumbnail)
        } finally {
            await pixels.release()
        }
        temporaryPhotos.set(id, dir)
        return files
    } catch (error) {
        await fileIo.rmdir(dir)
        throw error as Error
    }
}

export async function savePlanPhoto(context: common.UIAbilityContext, url: string): Promise<boolean> {
    const path = url.split('?')[0]
    const extension = path.slice(path.lastIndexOf('.') + 1)
    if (!url.startsWith('https://') || !['jpg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif'].includes(extension)) {
        throw new Error('invalid_photo')
    }
    const temp = context.cacheDir + '/fan-' + util.generateRandomUUID() + '.' + extension
    const request = http.createHttp()
    try {
        const response = await request.request(url, {
            expectDataType: http.HttpDataType.ARRAY_BUFFER,
            maxLimit: 32 * 1024 * 1024,
            usingCache: false,
        })
        if (response.responseCode !== 200 || !(response.result instanceof ArrayBuffer)) {
            throw new Error('download_failed')
        }
        const file = await fileIo.open(temp, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE)
        try {
            const written = await fileIo.write(file.fd, response.result)
            if (written !== response.result.byteLength) throw new Error('write_failed')
            const helper = photoAccessHelper.getPhotoAccessHelper(context)
            try {
                const targets = await helper.showAssetsCreationDialog([fileUri.getUriFromPath(temp)], [{
                    photoType: photoAccessHelper.PhotoType.IMAGE,
                    fileNameExtension: extension,
                }])
                if (!targets.length) return false
                const target = await fileIo.open(targets[0], fileIo.OpenMode.WRITE_ONLY)
                try {
                    await fileIo.copyFile(temp, target.fd)
                } finally {
                    await fileIo.close(target)
                }
                return true
            } finally {
                await helper.release()
            }
        } finally {
            await fileIo.close(file)
            await fileIo.unlink(temp)
        }
    } finally {
        request.destroy()
    }
}

export async function pickAvatar(): Promise<AvatarImage | null> {
    const uri = (await selectPhotos(1))[0]
    if (!uri) return null
    const pixels = await readThumbnail(uri)
    try {
        const size = (await pixels.getImageInfo()).size
        return { uri: await jpeg(pixels), width: size.width, height: size.height }
    } finally {
        await pixels.release()
    }
}

async function readThumbnail(uri: string): Promise<image.PixelMap> {
    const file = await fileIo.open(uri, fileIo.OpenMode.READ_ONLY)
    try {
        const source = image.createImageSource(file.fd)
        try {
            return await thumbnail(source)
        } finally {
            await source.release()
        }
    } finally {
        await fileIo.close(file)
    }
}

export async function cropAvatar(uri: string, x: number, y: number, size: number, side: number): Promise<string> {
    const bytes = await new util.Base64Helper().decode(uri.slice(prefix.length))
    const source = image.createImageSource(bytes.buffer)
    try {
        const pixels = await source.createPixelMap({ editable: true })
        try {
            await pixels.crop({ x, y, size: { width: size, height: size } })
            if (size > side) await pixels.scale(side / size, side / size)
            return await jpeg(pixels)
        } finally {
            await pixels.release()
        }
    } finally {
        await source.release()
    }
}
