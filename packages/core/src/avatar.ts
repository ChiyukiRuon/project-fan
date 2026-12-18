import { avatarMaxBytes, avatarMaxSide } from '@fan/contracts'

export interface AvatarImage {
    uri: string
    width: number
    height: number
}

export interface AvatarCrop {
    x: number
    y: number
    size: number
}

export const avatarFrame = 176

// 以原图像素保存裁剪区域，预览和导出共用同一组坐标。
export function avatarCrop(
    image: AvatarImage,
    zoom: number,
    previous?: AvatarCrop,
    dx = 0,
    dy = 0,
): AvatarCrop {
    const size = Math.max(1, Math.round(Math.min(image.width, image.height) / zoom))
    function origin(length: number, start: number, delta: number) {
        const center = previous ? start + previous.size / 2 : length / 2
        return Math.max(
            0,
            Math.min(length - size, center - size / 2 - (delta * size) / avatarFrame),
        )
    }
    return {
        x: origin(image.width, previous?.x ?? 0, dx),
        y: origin(image.height, previous?.y ?? 0, dy),
        size,
    }
}

export type CropAvatar = (image: AvatarImage, crop: AvatarCrop, maxSide: number) => Promise<string>

export async function prepareAvatar(image: AvatarImage, crop: AvatarCrop, encode: CropAvatar) {
    // 每次从同一裁剪区域导出，避免反复压缩上一次的结果。
    const prefix = 'data:image/jpeg;base64,'
    for (let side = Math.min(avatarMaxSide, crop.size); side > 0; side = Math.floor(side * 0.75)) {
        const result = await encode(image, crop, side)
        if (!result.startsWith(prefix)) throw new Error('invalid_avatar')
        const padding = result.endsWith('==') ? 2 : result.endsWith('=') ? 1 : 0
        const bytes = ((result.length - prefix.length) / 4) * 3 - padding
        if (bytes > 0 && bytes <= avatarMaxBytes) return result
    }
    throw new Error('invalid_avatar')
}
