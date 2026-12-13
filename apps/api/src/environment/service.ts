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
import { formatWeatherDate } from '@fan/core'
import { routeModes } from '@fan/contracts'
import { z } from 'zod'

export const coordinates = z.strictObject({
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
})

const keyword = z.string().trim().min(1).max(100)

export const queries = {
    map: z.strictObject({ center: coordinates, zoom: z.int().min(3).max(17) }),
    places: z.union([
        z.strictObject({
            keyword,
            city: z.string().trim().min(1).max(80).optional(),
            origin: coordinates.optional(),
        }),
        z.strictObject({ center: coordinates, keyword: keyword.max(80).optional() }),
        z.strictObject({ point: coordinates }),
    ]),
    routes: z.strictObject({
        origin: coordinates,
        destination: coordinates,
        mode: z.enum(routeModes),
    }),
    weather: z
        .strictObject({
            coordinates,
            date: z.iso.date(),
            mealAt: z.iso.datetime({ offset: true }).optional(),
        })
        .refine(({ date, mealAt }) => !mealAt || formatWeatherDate(mealAt) === date),
}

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

export class EnvironmentUnavailable extends Error {}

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
