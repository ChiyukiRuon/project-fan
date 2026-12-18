import { createHash } from 'node:crypto'
import type {
    Coordinates,
    Place,
    PlaceSearch,
    SearchCity,
    CityOption,
    MapQuery,
    RouteEstimate,
    RouteQuery,
    WeatherQuery,
    WeatherForecast,
} from '@fan/contracts'
import { createWeatherCache } from '@fan/core'
import { Failure } from '../../shared/failure.ts'

export type Provider<Input, Output> = (input: Input, signal: AbortSignal) => Promise<Output>
export interface Providers {
    convertGps: Provider<Coordinates, Coordinates>[]
    city: Provider<Coordinates, SearchCity>[]
    cities: Provider<void, CityOption[]>[]
    map: Provider<MapQuery, string>[]
    places: Provider<PlaceSearch, Place[]>[]
    routes: Provider<RouteQuery, RouteEstimate[]>[]
    weather: Provider<WeatherQuery, WeatherForecast | null>[]
}

export class EnvironmentUnavailable extends Failure {
    constructor() {
        super(503, 'environment_unavailable')
    }
}

// 路况可能改变时长和排序，按路径识别同一方案，避免重新算路时选错。
function routeOptions(routes: RouteEstimate[]) {
    const options = new Map<string, RouteEstimate>()
    for (const route of routes) {
        const { distanceMeters, durationSeconds, lines, summary } = route
        if (![distanceMeters, durationSeconds].every((n) => Number.isFinite(n) && n >= 0)) continue
        const identity = [distanceMeters, summary, lines ?? durationSeconds]
        const routeId = createHash('sha256').update(JSON.stringify(identity)).digest('base64url')
        if (!options.has(routeId)) options.set(routeId, { ...route, routeId })
        if (options.size === 3) break
    }
    return [...options.values()]
}

export function createEnvironment(providers: Partial<Providers> = {}, timeoutMs = 3000) {
    async function run<I, O>(chain: Provider<I, O>[] | undefined, input: I) {
        let missing = false
        for (const provider of chain ?? []) {
            const controller = new AbortController()
            const timer = setTimeout(() => controller.abort(), timeoutMs)
            const { signal } = controller
            try {
                const value = await Promise.race([
                    provider(input, signal),
                    new Promise<never>((_, reject) =>
                        signal.addEventListener('abort', () => reject(signal.reason), {
                            once: true,
                        }),
                    ),
                ])
                if (value !== null) return value
                missing = true
            } catch {
                // Provider errors may contain private coordinates or API credentials.
            } finally {
                clearTimeout(timer)
            }
        }
        if (missing) return null
        throw new EnvironmentUnavailable()
    }
    const weather = (input: WeatherQuery) => run(providers.weather, input)
    const cachedWeather = createWeatherCache(weather)
    return {
        convertGps: (input: Coordinates) => run(providers.convertGps, input),
        city: (input: Coordinates) => run(providers.city, input),
        cities: () => run(providers.cities, undefined),
        places: (input: PlaceSearch) => run(providers.places, input),
        map: (input: MapQuery) => run(providers.map, input),
        routes: async (input: RouteQuery) =>
            routeOptions((await run(providers.routes, input)) ?? []),
        weather,
        async forecast(input: WeatherQuery) {
            const result = await cachedWeather(input)
            if (!result) throw new Failure(404, 'forecast_unavailable')
            return { ...result.forecast, validForMs: Math.max(0, result.expiresAt - Date.now()) }
        },
    }
}
export type EnvironmentService = ReturnType<typeof createEnvironment>
