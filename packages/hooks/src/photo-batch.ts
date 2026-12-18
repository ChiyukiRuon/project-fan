import { getErrorText } from '@fan/core'

const terminal = new Set([
    'unauthorized',
    'plan_not_found',
    'accept_first',
    'plan_not_started',
    'plan_ended',
    'plan_archived',
    'plan_cancelled',
    'photo_unavailable',
])

// 原图可能很大，准备、上传、释放完成后再处理下一张。
export async function uploadPhotoBatch<T>(
    items: readonly T[],
    prepare: (item: T) => Promise<FormData>,
    upload: (data: FormData) => Promise<void>,
    release?: (item: T) => Promise<void>,
) {
    let uploaded = 0
    let message = ''
    let stopped = false
    for (const item of items) {
        try {
            if (stopped) continue
            let data
            try {
                data = await prepare(item)
            } catch (error) {
                message ||=
                    error instanceof Error && error.message === 'photo_too_large'
                        ? getErrorText(error)
                        : '无法读取照片，请重新选择'
                continue
            }
            await upload(data)
            uploaded++
        } catch (error) {
            stopped = error instanceof Error && terminal.has(error.message)
            if (stopped || !message) message = getErrorText(error)
        } finally {
            await release?.(item).catch(() => undefined)
        }
    }
    if (message && items.length > 1) {
        message = `已上传 ${uploaded} 张，${items.length - uploaded} 张未上传。${message}`
    }
    return { uploaded, message }
}
