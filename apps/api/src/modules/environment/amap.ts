import { z } from 'zod'
import { coordinates } from '../../shared/schema.ts'
import type { Providers } from './service.ts'
import type { CityOption, Coordinates } from '@fan/contracts'

const point = (p: Coordinates) => p.longitude.toFixed(6) + ',' + p.latitude.toFixed(6)
const numeric = z.union([z.number(), z.string().trim().min(1)]).pipe(z.coerce.number())
const poi = z.object({
    id: z.string().min(1).max(100),
    name: z.string().trim().min(1).max(160),
    location: z.string(),
    address: z.string().max(300).catch(''),
    cityname: z.string().catch(''),
    pcode: z.string().catch(''),
    adcode: z.string().catch(''),
})

function parsePlaces(value: unknown, region?: string) {
    return z
        .array(z.unknown())
        .parse(value)
        .flatMap((raw) => {
            const parsed = poi.safeParse(raw)
            if (!parsed.success) return []
            const item = parsed.data
            if (
                region &&
                item.cityname !== region &&
                item.adcode !== region &&
                !(item.pcode === region && /^(11|12|31|50)0000$/.test(region))
            )
                return []
            const pair = z.tuple([numeric, numeric]).safeParse(item.location.split(','))
            if (!pair.success) return []
            const [longitude, latitude] = pair.data
            const position = coordinates.safeParse({ longitude, latitude })
            if (!position.success) return []
            return [
                {
                    placeName: item.name,
                    ...(item.address ? { address: item.address } : {}),
                    reference: { provider: 'amap', id: item.id },
                    coordinates: position.data,
                },
            ]
        })
}

const district = z.object({
    name: z.string().trim().min(1).max(80),
    adcode: z.string().regex(/^\d{6}$/),
    center: z.string(),
    level: z.string(),
})

function parseCities(data: unknown): CityOption[] {
    const province = district.extend({ districts: z.array(district) })
    const provinces = z.array(z.object({ districts: z.array(province) })).parse(data)[0]?.districts
    const cities: CityOption[] = []
    for (const area of provinces ?? []) {
        const standalone = /^(11|12|31|50|81|82)0000$/.test(area.adcode)
        for (const item of standalone ? [area] : area.districts) {
            if (!standalone && item.level !== 'city') continue
            const pair = z.tuple([numeric, numeric]).safeParse(item.center.split(','))
            if (!pair.success) continue
            const [longitude, latitude] = pair.data
            const center = coordinates.safeParse({ longitude, latitude })
            if (center.success)
                cities.push({
                    name: item.name,
                    province: area.name,
                    region: item.adcode,
                    center: center.data,
                })
        }
    }
    if (!cities.length) throw new Error('cities unavailable')
    return cities.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

const path = z.object({ distance: numeric, duration: numeric })
// Some cycling responses put duration directly on the path despite show_fields=cost.
const timedPath = z.union([
    path,
    z
        .object({ distance: numeric, cost: z.object({ duration: numeric }) })
        .transform(({ distance, cost }) => ({ distance, duration: cost.duration })),
])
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
    let cityCache: { value: CityOption[]; expires: number } | undefined

    async function fetchMap(path: string, params: Record<string, string>, signal: AbortSignal) {
        const url = new URL(path, 'https://restapi.amap.com')
        url.search = new URLSearchParams({ ...params, key }).toString()
        const response = await request(url, { signal, redirect: 'error' })
        if (!response.ok) throw new Error('upstream')
        return response
    }
    async function get(path: string, params: Record<string, string>, signal: AbortSignal) {
        const response = await fetchMap(path, params, signal)
        return z.looseObject({ status: z.literal('1') }).parse(await response.json())
    }
    return {
        async map({ center, zoom }, signal) {
            const response = await fetchMap(
                '/v3/staticmap',
                { location: point(center), zoom: String(zoom), size: '512*288' },
                signal,
            )
            const type = response.headers.get('content-type')?.split(';')[0]
            if (type !== 'image/png' && type !== 'image/jpeg') throw new Error('invalid map')
            return (
                'data:' +
                type +
                ';base64,' +
                Buffer.from(await response.arrayBuffer()).toString('base64')
            )
        },
        async convertGps(input, signal) {
            const data = await get(
                '/v3/assistant/coordinate/convert',
                { locations: point(input), coordsys: 'gps' },
                signal,
            )
            const [longitude, latitude] = z
                .tuple([numeric, numeric])
                .parse(z.string().parse(data.locations).split(','))
            return coordinates.parse({ longitude, latitude })
        },
        async cities(_, signal) {
            if (cityCache && cityCache.expires > Date.now()) return cityCache.value
            const data = await get(
                '/v3/config/district',
                {
                    keywords: '中国',
                    subdistrict: '2',
                    extensions: 'base',
                },
                signal,
            )
            const value = parseCities(data.districts)
            cityCache = { value, expires: Date.now() + 24 * 60 * 60 * 1000 }
            return value
        },
        async city(input, signal) {
            const data = await get('/v3/geocode/regeo', { location: point(input) }, signal)
            const names = z.string().trim().max(80).catch('')
            const { city, province, district, adcode } = z
                .object({
                    addressComponent: z.object({
                        city: names,
                        province: names,
                        district: names,
                        adcode: z.string().regex(/^\d{6}$/),
                    }),
                })
                .parse(data.regeocode).addressComponent
            // AMap can omit city for municipalities and directly administered counties.
            if (/^(11|12|31|50)/.test(adcode) && province)
                return { name: province, region: adcode.slice(0, 2) + '0000' }
            if (city) return { name: city, region: city }
            if (district) return { name: district, region: adcode }
            throw new Error('city unavailable')
        },
        async places(query, signal) {
            if ('point' in query) {
                const data = await get(
                    '/v3/geocode/regeo',
                    { location: point(query.point), extensions: 'all', radius: '300' },
                    signal,
                )
                const geo = z
                    .object({
                        formatted_address: z.string().trim().min(1).max(300),
                        pois: z.array(z.unknown()).optional(),
                    })
                    .parse(data.regeocode)
                return [
                    { placeName: geo.formatted_address.slice(0, 160), coordinates: query.point },
                    ...parsePlaces(geo.pois ?? []).slice(0, 8),
                ]
            }
            if ('center' in query) {
                const data = await get(
                    '/v5/place/around',
                    {
                        location: point(query.center),
                        radius: '1500',
                        sortrule: 'distance',
                        ...(query.keyword ? { keywords: query.keyword } : {}),
                    },
                    signal,
                )
                return parsePlaces(data.pois)
            }
            // Text search is relevance-ranked. Supplement it with local matches, even
            // when a popular chain's nearest branches are missing from the first page.
            const local =
                query.origin && query.city
                    ? get(
                          '/v5/place/around',
                          {
                              keywords: query.keyword,
                              location: point(query.origin),
                              radius: '5000',
                              sortrule: 'distance',
                          },
                          AbortSignal.any([signal, AbortSignal.timeout(2000)]),
                      )
                          .then((data) => parsePlaces(data.pois, query.city))
                          .catch(() => [])
                    : []
            const data = await get(
                '/v5/place/text',
                {
                    keywords: query.keyword,
                    ...(query.city
                        ? { region: query.city, city_limit: 'true', page_size: '25' }
                        : {}),
                },
                signal,
            )
            const places = [...parsePlaces(data.pois), ...(await local)]
            return [...new Map(places.map((place) => [place.reference.id, place])).values()]
        },
        async routes({ origin, destination, mode }, signal) {
            const points = { origin: point(origin), destination: point(destination) }
            if (mode === 'transit' || mode === 'bicycling') {
                const params: Record<string, string> = { ...points, show_fields: 'cost' }
                if (mode === 'transit') {
                    const cityCode = async (location: string) => {
                        const geo = await get('/v3/geocode/regeo', { location }, signal)
                        return z
                            .object({
                                addressComponent: z.object({ citycode: z.string().min(1) }),
                            })
                            .parse(geo.regeocode).addressComponent.citycode
                    }
                    const [from, to] = await Promise.all([
                        cityCode(points.origin),
                        cityCode(points.destination),
                    ])
                    params.city1 = from
                    params.city2 = to
                }
                const endpoint = mode === 'transit' ? 'transit/integrated' : 'bicycling'
                const data = await get('/v5/direction/' + endpoint, params, signal)
                const key = mode === 'transit' ? 'transits' : 'paths'
                const routes = z.object({ [key]: z.array(timedPath) }).parse(data.route)
                return routes[key]!.map((p) => ({
                    distanceMeters: p.distance,
                    durationSeconds: p.duration,
                }))
            }
            const data = await get('/v3/direction/' + mode, points, signal)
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
