import { useState, useSyncExternalStore } from 'react'
import type { Client } from '@fan/client'
import type { TravelRequest, TravelTime } from '@fan/contracts'
import { getErrorText } from '@fan/core'

type TravelReader = Pick<Client, 'travelTimes'>
type Snapshot = { times: TravelTime[]; syncError: string; loading: boolean }

// Share one request and refresh timer between the upcoming banner and the open detail.
const stores = new WeakMap<TravelReader, Map<string, ReturnType<typeof createStore>>>()

function createStore(load: () => Promise<TravelTime[]>, dispose: () => void) {
    const listeners = new Set<() => void>()
    let snapshot: Snapshot = { times: [], syncError: '', loading: true }
    let timer: ReturnType<typeof setTimeout>
    let revision = 0
    let active = false

    function publish(times: TravelTime[], syncError = '') {
        revision++
        snapshot = { times, syncError, loading: false }
        listeners.forEach((listener) => listener())
    }

    async function refresh() {
        const current = revision
        try {
            const items = await load()
            if (current === revision) publish(items)
        } catch (error) {
            if (current !== revision) return
            const message = error instanceof Error ? error.message : ''
            if (
                [
                    'destination_changed',
                    'plan_ended',
                    'plan_not_found',
                    'accept_first',
                    'unauthorized',
                ].includes(message)
            ) {
                publish([], getErrorText(error))
                active = false
                return
            }
            publish(snapshot.times, '行程时间同步失败，正在重试')
        } finally {
            if (active) timer = setTimeout(refresh, 8000)
        }
    }

    function subscribe(listener: () => void) {
        listeners.add(listener)
        if (listeners.size === 1 && !active) {
            active = true
            void refresh()
        }
        return () => {
            listeners.delete(listener)
            if (listeners.size) return
            // React can unsubscribe and resubscribe within the same commit.
            queueMicrotask(() => {
                if (listeners.size) return
                active = false
                revision++
                clearTimeout(timer)
                dispose()
            })
        }
    }
    return { subscribe, snapshot: () => snapshot, publish }
}

function useTravelStore(api: TravelReader, planId: string, optionId: string) {
    let session = stores.get(api)
    if (!session) {
        session = new Map()
        stores.set(api, session)
    }
    const key = planId + '/' + optionId
    let store = session.get(key)
    if (!store) {
        store = createStore(
            () => api.travelTimes(planId, optionId),
            () => session.delete(key),
        )
        session.set(key, store)
    }
    const snapshot = useSyncExternalStore(store.subscribe, store.snapshot)
    return { ...snapshot, publish: store.publish }
}

export function useMyTravelTime(
    api: TravelReader,
    planId: string,
    optionId: string,
    userId: string,
) {
    const { times, loading } = useTravelStore(api, planId, optionId)
    // 首次同步前保留行程区域，避免导航按钮先出现在左侧再跳到右侧。
    return loading ? null : times.find((item) => item.userId === userId)
}

export function useTravelTimes(
    api: Pick<Client, 'travelTimes' | 'shareTravelTime' | 'removeTravelTime'>,
    planId: string,
    optionId: string,
) {
    const { times, syncError, publish } = useTravelStore(api, planId, optionId)
    const [saving, setSaving] = useState(false)

    async function update(input: TravelRequest | null) {
        setSaving(true)
        try {
            const items = input
                ? await api.shareTravelTime(planId, optionId, input)
                : await api.removeTravelTime(planId, optionId)
            publish(items)
        } finally {
            setSaving(false)
        }
    }
    return { times, saving, syncError, update }
}
