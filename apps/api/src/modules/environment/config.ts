import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { amap } from './amap.ts'
import { qweather } from './qweather.ts'
import { createEnvironment } from './service.ts'
import type { Providers } from './service.ts'

export function configureEnvironment(env: NodeJS.ProcessEnv, request = fetch) {
    const registry: Record<string, Partial<{ [K in keyof Providers]: Providers[K][number] }>> = {}
    const { QWEATHER_HOST: host, QWEATHER_PROJECT_ID: projectId, QWEATHER_KEY_ID: keyId } = env
    const developerId = env.QWEATHER_DEVELOPER_ID
    if (host || developerId || projectId || keyId || env.QWEATHER_KEY) {
        if (!host || !projectId || !keyId || !env.QWEATHER_PRIVATE_KEY_FILE)
            throw new Error('QWeather requires host, project ID, key ID and private key file')
        if (!developerId || !/^Q[A-Za-z0-9]{9}$/.test(developerId))
            throw new Error(
                'QWEATHER_DEVELOPER_ID must be 10 alphanumeric characters starting with Q',
            )
        const repositoryRoot = resolve(import.meta.dirname, '../../../../..')
        const path = resolve(repositoryRoot, env.QWEATHER_PRIVATE_KEY_FILE)
        registry.qweather = {
            weather: qweather(
                host,
                { developerId, projectId, keyId, privateKey: readFileSync(path) },
                request,
            ),
        }
    }

    if (env.AMAP_KEY) registry.amap = amap(env.AMAP_KEY, request)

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
        map: select('map'),
        convertGps: select('convertGps'),
        city: select('city'),
        cities: select('cities'),
        places: select('places', env.PLACE_PROVIDERS),
        routes: select('routes', env.ROUTE_PROVIDERS),
        weather: select('weather', env.WEATHER_PROVIDERS),
    })
}
