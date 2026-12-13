import { amap } from './amap.ts'
import { qweather } from './qweather.ts'
import { createEnvironment } from './service.ts'
import type { Providers } from './service.ts'

export function configureEnvironment(env: NodeJS.ProcessEnv, request = fetch) {
    const registry: Record<string, Partial<{ [K in keyof Providers]: Providers[K][number] }>> = {}
    if (env.AMAP_KEY) registry.amap = amap(env.AMAP_KEY, request)
    if (env.QWEATHER_HOST && env.QWEATHER_KEY)
        registry.qweather = { weather: qweather(env.QWEATHER_HOST, env.QWEATHER_KEY, request) }

    function select<K extends keyof Providers>(
        capability: K,
        order?: string,
    ): Providers[K][number][] {
        const names =
            order === undefined
                ? Object.keys(registry).filter((name) => registry[name]?.[capability])
                : order
                      .split(',')
                      .map((name) => name.trim())
                      .filter(Boolean)
        return [...new Set(names)].map((name) => {
            const provider = registry[name]?.[capability]
            if (!provider) throw new Error('Unavailable provider for ' + capability + ': ' + name)
            return provider
        })
    }
    return createEnvironment({
        places: select('places', env.PLACE_PROVIDERS),
        routes: select('routes', env.ROUTE_PROVIDERS),
        weather: select('weather', env.WEATHER_PROVIDERS),
    })
}
