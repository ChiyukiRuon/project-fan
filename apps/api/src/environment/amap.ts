import { z } from 'zod'
import { coordinates } from './service.ts'
import type { Providers } from './service.ts'
import type { Coordinates } from '@fan/contracts'

const point = (p: Coordinates) => p.longitude.toFixed(6) + ',' + p.latitude.toFixed(6)
const numeric = z.union([z.number(), z.string().trim().min(1)]).pipe(z.coerce.number())
const poi = z.object({
    id: z.string().min(1).max(100),
    name: z.string().trim().min(1).max(160),
    location: z.string(),
    address: z.string().max(300).catch(''),
})
const path = z.object({ distance: numeric, duration: numeric })
const cast = z.object({
    date: z.iso.date(),
    dayweather: z.string().min(1),
    nightweather: z.string().min(1),
    daytemp: numeric,
    nighttemp: numeric,
})

export function amap(
    key: string,
    request = fetch,
): { [K in keyof Providers]: Providers[K][number] } {
    async function get(path: string, params: Record<string, string>, signal: AbortSignal) {
        const url = new URL(path, 'https://restapi.amap.com')
        url.search = new URLSearchParams({ ...params, key }).toString()
        const response = await request(url, { signal, redirect: 'error' })
        if (!response.ok) throw new Error('upstream')
        return z.looseObject({ status: z.literal('1') }).parse(await response.json())
    }
    return {
        async places({ keyword, city }, signal) {
            const data = await get(
                '/v5/place/text',
                { keywords: keyword, ...(city ? { region: city } : {}) },
                signal,
            )
            return z
                .array(poi)
                .parse(data.pois)
                .map((item) => {
                    const [longitude, latitude] = z
                        .tuple([numeric, numeric])
                        .parse(item.location.split(','))
                    return {
                        placeName: item.name,
                        ...(item.address ? { address: item.address } : {}),
                        reference: { provider: 'amap', id: item.id },
                        coordinates: coordinates.parse({ longitude, latitude }),
                    }
                })
        },
        async routes({ origin, destination, mode }, signal) {
            const data = await get(
                '/v3/direction/' + mode,
                { origin: point(origin), destination: point(destination) },
                signal,
            )
            return z
                .object({ paths: z.array(path) })
                .parse(data.route)
                .paths.map((p) => ({ distanceMeters: p.distance, durationSeconds: p.duration }))
        },
        async weather({ coordinates, date }, signal) {
            const geo = await get('/v3/geocode/regeo', { location: point(coordinates) }, signal)
            const city = z
                .object({ addressComponent: z.object({ adcode: z.string().min(1) }) })
                .parse(geo.regeocode).addressComponent.adcode
            const data = await get('/v3/weather/weatherInfo', { city, extensions: 'all' }, signal)
            const days = z.array(z.object({ casts: z.array(cast) })).parse(data.forecasts)
            const day = days[0]?.casts.find((item) => item.date === date)
            return day
                ? {
                      date,
                      day: day.dayweather,
                      night: day.nightweather,
                      dayTemperatureC: day.daytemp,
                      nightTemperatureC: day.nighttemp,
                      attributions: ['高德开放平台'],
                  }
                : null
        },
    }
}
