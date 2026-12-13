import type { WeatherForecast, WeatherQuery } from '@fan/contracts'

export const weatherTtlMs = 10 * 60 * 1000

type Forecast = WeatherForecast & { validForMs?: number }
type Cached = { forecast: Forecast; expiresAt: number }

export function createWeatherCache(
    load: (query: WeatherQuery) => Promise<Forecast | null>,
    capacity = 256,
) {
    const entries = new Map<string, Cached>()
    const pending = new Map<string, Promise<Cached | null>>()

    return async (query: WeatherQuery) => {
        const { coordinates, date, mealAt } = query
        const hour = mealAt ? Math.floor(Date.parse(mealAt) / 3600000) : null
        const key = JSON.stringify([coordinates.latitude, coordinates.longitude, date, hour])
        const cached = entries.get(key)
        if (cached && cached.expiresAt > Date.now()) return cached
        entries.delete(key)

        const ongoing = pending.get(key)
        if (ongoing) return ongoing
        const request = load(query)
            .then((forecast) => {
                if (!forecast) return null
                // Respect the remaining lifetime of an upstream cache hit.
                const ttl = Math.min(weatherTtlMs, forecast.validForMs ?? weatherTtlMs)
                const entry = { forecast, expiresAt: Date.now() + ttl }
                if (entries.size >= capacity) entries.delete(entries.keys().next().value!)
                entries.set(key, entry)
                return entry
            })
            .finally(() => pending.delete(key))
        pending.set(key, request)
        return request
    }
}
