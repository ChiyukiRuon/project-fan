import type {
    Place,
    PlaceSearch,
    RouteEstimate,
    RouteQuery,
    WeatherQuery,
    DailyForecast,
} from '@fan/contracts'
import { z } from 'zod'

export const coordinates = z.strictObject({
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
})

export const queries = {
    places: z.strictObject({
        keyword: z.string().trim().min(1).max(100),
        city: z.string().trim().min(1).max(80).optional(),
    }),
    routes: z.strictObject({
        origin: coordinates,
        destination: coordinates,
        mode: z.enum(['walking', 'driving']),
    }),
    weather: z.strictObject({ coordinates, date: z.iso.date() }),
}

export type Provider<Input, Output> = (input: Input, signal: AbortSignal) => Promise<Output>
export interface Providers {
    places: Provider<PlaceSearch, Place[]>[]
    routes: Provider<RouteQuery, RouteEstimate[]>[]
    weather: Provider<WeatherQuery, DailyForecast | null>[]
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
        places: (input: PlaceSearch) => run(providers.places, input),
        routes: (input: RouteQuery) => run(providers.routes, input),
        weather: (input: WeatherQuery) => run(providers.weather, input),
    }
}
export type EnvironmentService = ReturnType<typeof createEnvironment>
