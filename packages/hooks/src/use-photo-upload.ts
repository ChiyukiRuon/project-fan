import { useEffect, useRef, useState } from 'react'
import { uploadPhotoBatch } from './photo-batch.ts'

export type UploadPlanPhoto = (id: string, photo: FormData) => Promise<void>

export function usePhotoUpload(
    id: string,
    upload: UploadPlanPhoto,
    onError: (message: string) => void,
) {
    const lock = useRef(false)
    const [saving, setSaving] = useState(false)
    const [uploaded, setUploaded] = useState(false)

    useEffect(() => {
        if (!uploaded) return
        const timer = setTimeout(() => setUploaded(false), 2500)
        return () => clearTimeout(timer)
    }, [uploaded])

    async function select<T>(
        pick: () => Promise<readonly T[]>,
        prepare: (item: T) => Promise<FormData>,
        release?: (item: T) => Promise<void>,
    ) {
        if (lock.current) return
        lock.current = true
        setSaving(true)
        setUploaded(false)
        try {
            const items = await pick()
            const result = await uploadPhotoBatch(
                items,
                prepare,
                (data) => upload(id, data),
                release,
            )
            if (result.message) onError(result.message)
            else if (result.uploaded) setUploaded(true)
        } catch {
            onError('无法选择照片，请重试')
        } finally {
            lock.current = false
            setSaving(false)
        }
    }
    return { select, saving, uploaded }
}
