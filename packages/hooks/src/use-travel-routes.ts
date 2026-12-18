import { useEffect, useMemo, useRef, useState } from 'react'
import type { Client } from '@fan/client'
import type {
    Coordinates,
    Place,
    RouteEstimate,
    RouteMode,
    RouteQuery,
    TravelRequest,
} from '@fan/contracts'
import { ERROR_MESSAGES, getErrorText, travelMap } from '@fan/core'

type Api = Pick<Client, 'routes'>
type Result = { query: RouteQuery; routes: RouteEstimate[]; error?: string }

function routeError(error: unknown) {
    return error instanceof Error && error.message === 'environment_unavailable'
        ? '路线服务暂不可用，请稍后重试'
        : getErrorText(error)
}

export function useTravelRoutes(api: Api, destination: Place, initialMode: RouteMode) {
    const [mode, setMode] = useState(initialMode)
    const [origin, setOrigin] = useState<Place>()
    const [target, setTarget] = useState<Place | undefined>(destination)
    const [actionError, setActionError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const [result, setResult] = useState<Result>()
    const [index, setIndex] = useState(0)
    const [locating, setLocating] = useState(false)
    const pending = useRef<AbortController | null>(null)
    useEffect(() => () => pending.current?.abort(), [])

    const start = origin?.coordinates
    const end = destination.coordinates ?? target?.coordinates
    const query = useMemo(
        () => start && end && { origin: start, destination: end, mode },
        [start, end, mode, attempt],
    )
    useEffect(() => {
        if (!query) return
        let active = true
        api.routes(query).then(
            (items) => {
                if (!active) return
                // 旧服务没有路线标识，只能保存第一条路线。
                const routes = items.slice(0, items[0]?.routeId ? 3 : 1)
                setIndex(0)
                setResult({
                    query,
                    routes,
                    error: routes.length ? undefined : ERROR_MESSAGES.route_unavailable,
                })
            },
            (error) => {
                if (active) setResult({ query, routes: [], error: routeError(error) })
            },
        )
        return () => {
            active = false
        }
    }, [api, query])

    const current = query && query === result?.query ? result : undefined
    // 切换方式时保留上一帧，只有与当前请求匹配的结果可以提交。
    const samePoints = result && result.query.origin === start && result.query.destination === end
    const routes = samePoints ? result.routes : undefined
    const selected = routes?.[index]
    const map = useMemo(() => travelMap(start, end, routes), [start, end, routes])
    function requestFor(i: number): TravelRequest | undefined {
        const route = current?.routes[i]
        if (!query || !route || locating) return
        return {
            mode,
            origin: query.origin,
            routeId: route.routeId,
            destination: destination.coordinates ? undefined : query.destination,
        }
    }

    function changeOrigin(place?: Place) {
        pending.current?.abort()
        setLocating(false)
        setActionError('')
        setOrigin(place)
    }

    async function locate(read: (signal: AbortSignal) => Promise<Coordinates>, message: string) {
        pending.current?.abort()
        const request = new AbortController()
        pending.current = request
        setActionError('')
        setLocating(true)
        try {
            const coordinates = await read(request.signal)
            if (!request.signal.aborted) setOrigin({ placeName: '当前位置', coordinates })
        } catch {
            if (!request.signal.aborted) setActionError(message)
        } finally {
            if (!request.signal.aborted) setLocating(false)
        }
    }

    return {
        mode,
        origin,
        target,
        searching: [origin, target].some(
            (place) => !!place?.placeName.trim() && !place.coordinates,
        ),
        changeTarget(place?: Place) {
            setActionError('')
            setTarget(place)
        },
        map,
        index,
        selected,
        routes: routes ?? [],
        locating,
        locate,
        changeOrigin,
        requestFor,
        loading: !!query && !current,
        error: actionError || current?.error,
        retry() {
            setActionError('')
            setAttempt((n) => n + 1)
        },
        failed(error: unknown) {
            setActionError(routeError(error))
        },
        changeMode(value: RouteMode) {
            setActionError('')
            setMode(value)
        },
        select(value: number) {
            if (!current?.routes[value]) return
            setActionError('')
            setIndex(value)
        },
    }
}
