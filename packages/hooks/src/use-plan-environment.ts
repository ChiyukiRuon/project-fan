import { useCallback, useEffect, useState } from 'react'
import type { Client } from '@fan/client'
import type { PlanDetail, PlanSummary, WeatherForecast } from '@fan/contracts'
import { createWeatherCache, formatWalkingRoute, formatWeatherDate, weatherTtlMs } from '@fan/core'

const caches = new WeakMap<Client['weather'], ReturnType<typeof createWeatherCache>>()

type WeatherState = { forecast: WeatherForecast } | { message: string }

export function usePlanWeather(
    plan: PlanSummary | undefined,
    api: Pick<Client, 'weather'>,
): WeatherState | null {
    const { mealAt, status } = plan ?? {}
    const { latitude, longitude } = plan?.mealPlace?.coordinates ?? {}
    const active = status === 'confirmed' || status === 'discussing' || status === 'draft'
    const [result, setResult] = useState<{ key: string; state: WeatherState }>()
    const key = JSON.stringify([mealAt, latitude, longitude])
    const inRange =
        active &&
        mealAt &&
        Math.floor(Date.parse(mealAt) / 3600000) >= Math.floor(Date.now() / 3600000)
    const enabled = inRange && latitude !== undefined && longitude !== undefined

    useEffect(() => {
        if (!enabled) return
        let cancelled = false
        let timer: ReturnType<typeof setTimeout>
        const weather = caches.get(api.weather) ?? createWeatherCache(api.weather, 32)
        caches.set(api.weather, weather)
        const query = {
            mealAt,
            coordinates: { latitude, longitude },
            date: formatWeatherDate(mealAt),
        }

        async function refresh() {
            let delay = weatherTtlMs
            let state: WeatherState
            try {
                const entry = await weather(query)
                if (!entry) throw new Error('forecast_unavailable')
                delay = Math.max(1000, entry.expiresAt - Date.now())
                state = { forecast: entry.forecast }
            } catch (error) {
                state = {
                    message:
                        error instanceof Error && error.message === 'forecast_unavailable'
                            ? '暂无用餐时段的预报'
                            : '天气暂时不可用',
                }
            }
            if (cancelled) return
            setResult({ key, state })
            timer = setTimeout(refresh, delay)
        }
        void refresh()
        return () => {
            cancelled = true
            clearTimeout(timer)
        }
    }, [api, enabled, key, latitude, longitude, mealAt])

    if (inRange && plan?.mealPlace && !plan.mealPlace.coordinates) {
        return { message: '在地图上选定用餐地点后可查看天气' }
    }
    if (!enabled) return null
    return result?.key === key ? result.state : { message: '正在获取用餐时段天气…' }
}

export function usePlanEnvironment(
    plan: PlanDetail,
    api: Pick<Client, 'routes'>,
    run: (task: () => Promise<void>) => void,
) {
    const [routeInfo, setRouteInfo] = useState('')

    const destination = plan.mealPlace?.coordinates
    const origin = plan.meetingPlace?.coordinates
    const canQueryRoute = Boolean(destination && origin)

    const queryWalkingRoute = useCallback(() => {
        if (!destination || !origin) return
        run(async () => {
            const [route] = await api.routes({
                origin,
                destination,
                mode: 'walking',
            })
            setRouteInfo(formatWalkingRoute(route))
        })
    }, [api, destination, origin, run])

    return {
        canQueryRoute,
        routeInfo,
        queryWalkingRoute,
    }
}
