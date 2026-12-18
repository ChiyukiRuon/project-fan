import { useEffect, useState } from 'react'
import type { PlanSummary } from '@fan/contracts'
import { isPlanInProgress } from '@fan/core'

// 在用餐时间唤醒保持打开的首页或详情，远期饭局分段计时。
export function usePlanProgress(plan?: PlanSummary) {
    const [, wake] = useState(0)
    const active = !!plan && isPlanInProgress(plan)
    const start = !active && plan?.status === 'confirmed' && plan.mealAt
    useEffect(() => {
        if (!start) return
        const at = Date.parse(start)
        if (!Number.isFinite(at)) return
        let timer: ReturnType<typeof setTimeout>
        function schedule() {
            const delay = at - Date.now()
            if (delay <= 0) wake((value) => value + 1)
            else timer = setTimeout(schedule, Math.min(delay, 86400000))
        }
        schedule()
        return () => clearTimeout(timer)
    }, [start])
    return active
}

// 等上次请求完成再安排下一次，切换饭局时忽略旧响应。
export function pollPlan<T>(
    load: () => Promise<T>,
    apply: (latest: T) => void,
    onSessionExpired?: () => void,
    delay = 15000,
) {
    let cancelled = false
    let timer = setTimeout(sync, delay)
    async function sync() {
        try {
            const latest = await load()
            if (!cancelled) apply(latest)
        } catch (error) {
            if (cancelled) return
            if (error instanceof Error && error.message === 'unauthorized') {
                onSessionExpired?.()
                return
            }
            // 网络中断时保留现有内容，下一轮重试。
        }
        if (!cancelled) timer = setTimeout(sync, delay)
    }
    return () => {
        cancelled = true
        clearTimeout(timer)
    }
}
