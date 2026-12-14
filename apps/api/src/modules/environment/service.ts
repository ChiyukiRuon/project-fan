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
    return {
        convertGps: (input: Coordinates) => run(providers.convertGps, input),
        city: (input: Coordinates) => run(providers.city, input),
        cities: () => run(providers.cities, undefined),
        places: (input: PlaceSearch) => run(providers.places, input),
        map: (input: MapQuery) => run(providers.map, input),
        routes: (input: RouteQuery) => run(providers.routes, input),
        weather: (input: WeatherQuery) => run(providers.weather, input),
    }
}
export type EnvironmentService = ReturnType<typeof createEnvironment>
