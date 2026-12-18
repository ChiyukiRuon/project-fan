import { useCallback, useEffect, useRef, useState } from 'react'
import { canUploadPlanPhoto } from '@fan/core'
import type { Client } from '@fan/client'
import type { PlanAction, PlanDetail } from '@fan/contracts'
import { pollPlan, usePlanProgress } from './use-plan-progress.ts'

const photoRenewalMs = 12 * 60_000

export function usePlanDetail(
    api: Client,
    refresh: () => Promise<void>,
    onSessionExpired?: () => void,
) {
    const [detail, setDetail] = useState<PlanDetail>()
    const renewAt = useRef(0)
    usePlanProgress(detail)
    const canUpload = !!detail && canUploadPlanPhoto(detail)
    useEffect(() => {
        if (!detail || detail.response !== 'accepted' || (!canUpload && !detail.photos?.length))
            return
        return pollPlan(
            () => api.detail(detail.id),
            (latest) => {
                // 仅添加照片时沿用已有签名链接，避免反复加载整本相册。
                if (latest.version !== detail.version || Date.now() >= renewAt.current) {
                    renewAt.current = Date.now() + photoRenewalMs
                } else {
                    if (latest.photos?.length === detail.photos?.length) return
                    const previous = new Map(detail.photos?.map((photo) => [photo.id, photo]))
                    latest.photos = latest.photos?.map((photo) => previous.get(photo.id) ?? photo)
                }
                setDetail((current) => (current === detail ? latest : current))
            },
            onSessionExpired,
            canUpload ? 15000 : photoRenewalMs,
        )
    }, [canUpload, api, detail, onSessionExpired])

    const uploadPlanPhoto = useCallback(
        async (id: string, data: FormData) => {
            try {
                const photo = await api.uploadPlanPhoto(id, data)
                setDetail((current) => {
                    if (current?.id !== id || current.photos?.some((item) => item.id === photo.id))
                        return current
                    return { ...current, photos: [photo, ...(current.photos ?? [])] }
                })
            } catch (error) {
                if (error instanceof Error && error.message === 'unauthorized') onSessionExpired?.()
                throw error
            }
        },
        [api, onSessionExpired],
    )

    const load = useCallback(
        async (id: string) => {
            const plan = await api.detail(id)
            renewAt.current = Date.now() + photoRenewalMs
            setDetail(plan)
        },
        [api],
    )
    const clear = useCallback(() => {
        setDetail(undefined)
    }, [])
    const act = useCallback(
        async (action: PlanAction) => {
            if (!detail) return
            try {
                await api.act(detail, action)
            } catch (error) {
                if (error instanceof Error && error.message === 'stale_version') {
                    await Promise.all([load(detail.id), refresh()])
                }
                throw error
            }
            if (action.kind === 'respond' && action.response === 'declined') clear()
            else await load(detail.id)
            await refresh()
        },
        [api, clear, detail, load, refresh],
    )
    return { detail, load, act, clear, uploadPlanPhoto }
}
