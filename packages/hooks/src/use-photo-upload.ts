import { useEffect, useRef, useState } from 'react'
import { getErrorText } from '@fan/core'

export type UploadPlanPhoto = (id: string, photo: FormData) => Promise<void>

export function usePhotoUpload(id: string, upload: UploadPlanPhoto) {
    const lock = useRef(false)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [uploaded, setUploaded] = useState(false)

    useEffect(() => {
        if (!uploaded) return
        const timer = setTimeout(() => setUploaded(false), 2500)
        return () => clearTimeout(timer)
    }, [uploaded])

    async function select(
        pick: () => Promise<{ data: FormData; release?: () => Promise<void> } | null>,
    ) {
        if (lock.current) return
        lock.current = true
        setSaving(true)
        setError('')
        setUploaded(false)
        try {
            let image
            try {
                image = await pick()
            } catch (error) {
                setError(
                    error instanceof Error && error.message === 'photo_too_large'
                        ? getErrorText(error)
                        : '无法读取照片，请重新选择',
                )
                return
            }
            if (!image) return
            try {
                await upload(id, image.data)
                setUploaded(true)
            } finally {
                await image.release?.().catch(() => undefined)
            }
        } catch (error) {
            setError(getErrorText(error))
        } finally {
            lock.current = false
            setSaving(false)
        }
    }
    return { select, saving, error, uploaded }
}
