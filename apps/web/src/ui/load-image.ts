import type { AvatarImage } from '@fan/core'
import { planPhotoPreviewSide, planPhotoThumbnailSide } from '@fan/contracts'

function scaledCanvas(image: HTMLImageElement | ImageBitmap | HTMLCanvasElement, side: number) {
    const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width
    const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height
    const scale = Math.min(1, side / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')!
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
}

async function loadCanvas(file: File, side: number) {
    const image = new Image()
    const url = URL.createObjectURL(file)
    try {
        image.src = url
        try {
            await image.decode()
        } catch (error) {
            if (!/^image\/hei[cf]$/i.test(file.type) && !/\.hei[cf]$/i.test(file.name)) throw error
            // 仅在浏览器不能直接显示 HEIC 时加载本地解码器。
            const { heicTo } = await import('heic-to/csp')
            const bitmap = await heicTo({ blob: file, type: 'bitmap' })
            try {
                return scaledCanvas(bitmap, side)
            } finally {
                bitmap.close()
            }
        }
        return scaledCanvas(image, side)
    } finally {
        URL.revokeObjectURL(url)
    }
}

export async function loadImage(file: File): Promise<AvatarImage> {
    const canvas = await loadCanvas(file, 1536)
    return {
        uri: canvas.toDataURL('image/jpeg', 0.95),
        width: canvas.width,
        height: canvas.height,
    }
}

function jpeg(canvas: HTMLCanvasElement) {
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('image_failed'))),
            'image/jpeg',
            0.9,
        )
    })
}

export async function photoPreviews(file: File) {
    const canvas = await loadCanvas(file, planPhotoPreviewSide)
    return {
        preview: await jpeg(canvas),
        thumbnail: await jpeg(scaledCanvas(canvas, planPhotoThumbnailSide)),
    }
}
