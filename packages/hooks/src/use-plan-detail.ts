import { useCallback, useState } from 'react'
import type { Client } from '@fan/client'
import type { PlanAction, PlanDetail } from '@fan/contracts'

export function usePlanDetail(api: Client, refresh: () => Promise<void>) {
    const [detail, setDetail] = useState<PlanDetail>()
    const load = useCallback(
        async (id: string) => {
            setDetail(await api.detail(id))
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
    return { detail, load, act, clear }
}
