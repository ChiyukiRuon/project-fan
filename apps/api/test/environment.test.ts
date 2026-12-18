import { generateKeyPairSync, verify } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createEnvironment, EnvironmentUnavailable } from '../src/modules/environment/service.ts'
import { queries } from '../src/modules/environment/schema.ts'
import { registerMapSdk } from '../src/modules/environment/amap-js.ts'
import Fastify from 'fastify'
import { distanceMeters, orderByDistance } from '@fan/core'
import { configureEnvironment } from '../src/modules/environment/config.ts'

const coordinates = { longitude: 116.41, latitude: 39.92 }
const weather = { coordinates, date: '2030-01-02' }
const credentials = { AMAP_KEY: 'map' }

test('map previews use the requested center and reject provider error payloads', async () => {
    let target: URL | undefined
    const service = configureEnvironment(credentials, async (input) => {
        target = new URL(String(input))
        return new Response('png', { headers: { 'Content-Type': 'image/png' } })
    })
    const query = { center: coordinates, zoom: 15 }
    assert.equal(await service.map(query), 'data:image/png;base64,cG5n')
    assert.equal(target?.pathname, '/v3/staticmap')
    assert.equal(target?.searchParams.get('location'), '116.410000,39.920000')
    assert.equal(target?.searchParams.get('zoom'), '15')
    const invalid = configureEnvironment(credentials, async () => Response.json({ status: '0' }))
    await assert.rejects(invalid.map(query), EnvironmentUnavailable)
})

test('browser GPS coordinates are converted before use on the map', async () => {
    let target: URL | undefined
    const service = configureEnvironment(credentials, async (input) => {
        target = new URL(String(input))
        return Response.json({ status: '1', locations: '116.416,39.921' })
    })
    assert.deepEqual(await service.convertGps(coordinates), {
        longitude: 116.416,
        latitude: 39.921,
    })
    assert.equal(target?.pathname, '/v3/assistant/coordinate/convert')
    assert.equal(target?.searchParams.get('locations'), '116.410000,39.920000')
    assert.equal(target?.searchParams.get('coordsys'), 'gps')
})

test('manual city options use city-level codes, retain municipalities and cache the list', async () => {
    const shanghai = { name: '上海市', adcode: '310000', level: 'province', center: '121.47,31.23' }
    const guangdong = {
        name: '广东省',
        adcode: '440000',
        level: 'province',
        center: '113.26,23.13',
    }
    const shenzhen = { name: '深圳市', adcode: '440300', level: 'city', center: '114.06,22.54' }
    const districts = [
        { ...shanghai, districts: [{ ...shanghai, name: '上海城区', level: 'city' }] },
        { ...guangdong, districts: [shenzhen, { ...shenzhen, level: 'district', name: '南山区' }] },
    ]
    const calls: URL[] = []
    const service = configureEnvironment(credentials, async (input) => {
        calls.push(new URL(String(input)))
        return Response.json({ status: '1', districts: [{ districts }] })
    })
    const cities = await service.cities()
    assert.deepEqual(cities, [
        {
            name: '上海市',
            province: '上海市',
            region: '310000',
            center: { longitude: 121.47, latitude: 31.23 },
        },
        {
            name: '深圳市',
            province: '广东省',
            region: '440300',
            center: { longitude: 114.06, latitude: 22.54 },
        },
    ])
    assert.deepEqual(await service.cities(), cities)
    assert.equal(calls.length, 1)
    assert.equal(calls[0]?.pathname, '/v3/config/district')
    assert.equal(calls[0]?.searchParams.get('subdistrict'), '2')
})

test('city search covers the municipality or prefecture and leaves national queries unrestricted', async () => {
    let address = {
        province: '上海市',
        city: [] as string | string[],
        district: '静安区',
        adcode: '310106',
    }
    const calls: URL[] = []
    const service = configureEnvironment(credentials, async (input) => {
        const url = new URL(String(input))
        calls.push(url)
        return Response.json({ status: '1', regeocode: { addressComponent: address }, pois: [] })
    })
    const shanghai = await service.city(coordinates)
    assert.deepEqual(shanghai, { name: '上海市', region: '310000' })
    await service.places({ keyword: '机场', city: shanghai.region })
    assert.equal(calls[1]?.pathname, '/v5/place/text')
    assert.equal(calls[1]?.searchParams.get('region'), '310000')
    assert.equal(calls[1]?.searchParams.get('city_limit'), 'true')
    assert.equal(calls[1]?.searchParams.has('radius'), false)
    address = { province: '广东省', city: '广州市', district: '天河区', adcode: '440106' }
    assert.deepEqual(await service.city(coordinates), { name: '广州市', region: '广州市' })
    address = { province: '湖北省', city: [], district: '仙桃市', adcode: '429004' }
    assert.deepEqual(await service.city(coordinates), { name: '仙桃市', region: '429004' })
    await service.places({ keyword: '机场' })
    assert.equal(calls.at(-1)?.searchParams.has('region'), false)
    assert.equal(calls.at(-1)?.searchParams.has('city_limit'), false)
})

test('city search merges nearby branches once, excludes other cities and sorts from the viewer', async () => {
    const branch = { name: '餐厅', id: '1', location: '116.52,39.93', pcode: '110000' }
    const service = configureEnvironment(credentials, async (input) => {
        const url = new URL(String(input))
        const pois = url.pathname.endsWith('/around')
            ? [
                  branch,
                  { ...branch, id: '2', location: '116.41,39.921' },
                  { ...branch, id: '3', pcode: '130000' },
              ]
            : [branch]
        return Response.json({ status: '1', pois })
    })
    const results = await service.places({ keyword: '餐厅', city: '110000', origin: coordinates })
    assert.ok(results)
    const missing = { placeName: '未定位' }
    const ordered = orderByDistance([missing, ...results], coordinates)
    assert.deepEqual(
        ordered.map((place) => place.reference?.id),
        ['2', '1', undefined],
    )
    assert.equal(Math.round(distanceMeters(coordinates, ordered[0]!.coordinates!)), 111)
    assert.equal(distanceMeters(coordinates, coordinates), 0)
})

test('map clicks preserve the exact position and nearby searches use a bounded radius', async () => {
    const calls: URL[] = []
    const service = configureEnvironment(credentials, async (input) => {
        const url = new URL(String(input))
        calls.push(url)
        const pois = [
            { id: '1', name: '餐厅', location: '116.411,39.921' },
            { id: '2', name: '无坐标', location: '' },
        ]
        return Response.json({
            status: '1',
            regeocode: { formatted_address: '路口', pois },
            pois,
        })
    })
    const nearby = {
        placeName: '餐厅',
        reference: { provider: 'amap', id: '1' },
        coordinates: { longitude: 116.411, latitude: 39.921 },
    }
    assert.deepEqual(await service.places({ point: coordinates }), [
        { placeName: '路口', coordinates },
        nearby,
    ])
    assert.equal(calls[0]?.pathname, '/v3/geocode/regeo')
    assert.equal(calls[0]?.searchParams.get('extensions'), 'all')
    assert.deepEqual(await service.places({ center: coordinates, keyword: '火锅' }), [nearby])
    assert.equal(calls[1]?.pathname, '/v5/place/around')
    assert.equal(calls[1]?.searchParams.get('location'), '116.410000,39.920000')
    assert.equal(calls[1]?.searchParams.get('keywords'), '火锅')
    assert.equal(calls[1]?.searchParams.get('radius'), '1500')
    assert.equal(calls[1]?.searchParams.get('sortrule'), 'distance')
    assert.deepEqual(await service.places({ center: coordinates }), [nearby])
    assert.equal(calls[2]?.searchParams.has('keywords'), false)
    assert.throws(() => queries.places.parse({ point: coordinates, center: coordinates }))
    assert.throws(() => queries.places.parse({ point: { ...coordinates, latitude: 123 } }))
})

test('JS map proxy keeps signing credentials on the server and limits upstream paths', async (t) => {
    const app = Fastify()
    t.after(() => app.close())
    let target: URL | undefined
    registerMapSdk(
        app,
        { AMAP_JS_KEY: 'public', AMAP_JS_SECURITY_CODE: 'private' },
        async (input) => {
            target = new URL(String(input))
            return Response.json({ status: '1' })
        },
    )
    const base = '/_AMapService/'
    assert.deepEqual((await app.inject(base + 'config')).json(), { key: 'public' })
    assert.equal((await app.inject(base + 'v5/place/text')).statusCode, 404)
    const response = await app.inject(base + 'v3/iasdkauth?key=other&jscode=other')
    assert.equal(response.statusCode, 200)
    assert.equal(target?.hostname, 'restapi.amap.com')
    assert.equal(target?.searchParams.get('key'), 'public')
    assert.equal(target?.searchParams.get('jscode'), 'private')
    assert.ok(!response.body.includes('private'))
})

test('QWeather requires a developer ID before signing', () => {
    for (const developerId of [undefined, 'ABCDEFGHIJ']) {
        assert.throws(
            () =>
                configureEnvironment({
                    QWEATHER_HOST: 'weather.example',
                    QWEATHER_PROJECT_ID: 'project',
                    QWEATHER_KEY_ID: 'credential',
                    QWEATHER_PRIVATE_KEY_FILE: 'unused.pem',
                    QWEATHER_DEVELOPER_ID: developerId,
                }),
            /QWEATHER_DEVELOPER_ID/,
        )
    }
})

test('QWeather resolves relative key paths from the repository root', () => {
    const file = 'missing-test-key.pem'
    assert.throws(
        () =>
            configureEnvironment({
                QWEATHER_HOST: 'weather.example',
                QWEATHER_KEY_ID: 'credential',
                QWEATHER_PROJECT_ID: 'project',
                QWEATHER_DEVELOPER_ID: 'Q123456789',
                QWEATHER_PRIVATE_KEY_FILE: file,
            }),
        { code: 'ENOENT', path: join(import.meta.dirname, '../../..', file) },
    )
})

test('QWeather rejects legacy API key configuration', () => {
    assert.throws(
        () => configureEnvironment({ QWEATHER_HOST: 'weather.example', QWEATHER_KEY: 'old' }),
        /QWeather/,
    )
})

test('capabilities have independent fallback chains and timeouts', async () => {
    let aborted = false
    const service = createEnvironment(
        {
            places: [
                async (_, signal) =>
                    new Promise<never>(() =>
                        signal.addEventListener('abort', () => {
                            aborted = true
                        }),
                    ),
                async () => [{ placeName: '备用' }],
            ],
            routes: [async () => [], async () => [{ distanceMeters: 10, durationSeconds: 20 }]],
            weather: [
                async () => {
                    throw new Error('secret')
                },
            ],
        },
        10,
    )
    assert.deepEqual(await service.places({ keyword: '餐厅' }), [{ placeName: '备用' }])
    assert.equal(aborted, true)
    assert.deepEqual(
        await service.routes({ mode: 'walking', origin: coordinates, destination: coordinates }),
        [],
    )
    await assert.rejects(service.weather(weather), EnvironmentUnavailable)
    assert.throws(() => configureEnvironment({ ...credentials, ROUTE_PROVIDERS: 'qweather' }))
})

test('cycling and public transit include total duration and transit city codes', async () => {
    const calls: URL[] = []
    const service = configureEnvironment(credentials, async (input) => {
        const url = new URL(String(input))
        calls.push(url)
        if (url.pathname === '/v3/geocode/regeo') {
            const citycode = url.searchParams.get('location')?.startsWith('116.') ? '010' : '022'
            return Response.json({ status: '1', regeocode: { addressComponent: { citycode } } })
        }
        const route =
            url.pathname === '/v5/direction/bicycling'
                ? { paths: [{ distance: '9000', duration: '1200' }] }
                : { transits: [{ distance: '9000', cost: { duration: '1200' } }] }
        return Response.json({ status: '1', route })
    })
    for (const mode of ['bicycling', 'transit'] as const) {
        const result = await service.routes({
            mode,
            origin: coordinates,
            destination: { longitude: 117, latitude: 39 },
        })
        assert.equal(result.length, 1)
        assert.equal(result[0]?.distanceMeters, 9000)
        assert.equal(result[0]?.durationSeconds, 1200)
        assert.match(result[0]!.routeId!, /^[\w-]{43}$/)
        assert.equal(
            calls
                .at(-1)
                ?.searchParams.get(mode === 'transit' ? 'AlternativeRoute' : 'alternative_route'),
            '3',
        )
        assert.equal(calls.at(-1)?.searchParams.get('show_fields'), 'cost,polyline')
    }
    const transit = calls.at(-1)!
    assert.equal(transit.pathname, '/v5/direction/transit/integrated')
    assert.equal(transit.searchParams.get('city1'), '010')
    assert.equal(transit.searchParams.get('city2'), '022')
})

test('map adapter normalizes places, route units and administrative weather lookups', async () => {
    const calls: URL[] = []
    const service = configureEnvironment(credentials, async (input) => {
        const url = new URL(String(input))
        calls.push(url)
        const ok = (data: object) => Response.json({ status: '1', ...data })
        switch (url.pathname) {
            case '/v5/place/text':
                return ok({ pois: [{ id: '123', name: '餐厅', location: '116.41,39.92' }] })
            case '/v5/direction/driving':
                assert.equal(url.searchParams.get('strategy'), '32')
                return ok({ route: { paths: [{ distance: '820', duration: '260' }] } })
            case '/v3/geocode/regeo':
                return ok({ regeocode: { addressComponent: { adcode: '110101' } } })
            case '/v3/weather/weatherInfo':
                return ok({
                    forecasts: [
                        {
                            casts: [
                                {
                                    date: weather.date,
                                    daytemp: '28',
                                    nighttemp: '12',
                                    dayweather: '晴',
                                    nightweather: '阴',
                                },
                            ],
                        },
                    ],
                })
            default:
                throw new Error()
        }
    })
    assert.deepEqual(await service.places({ keyword: '餐厅' }), [
        { placeName: '餐厅', coordinates, reference: { provider: 'amap', id: '123' } },
    ])
    const [drive] = await service.routes({
        mode: 'driving',
        origin: coordinates,
        destination: coordinates,
    })
    assert.equal(drive?.distanceMeters, 820)
    assert.equal(drive?.durationSeconds, 260)
    const forecast = await service.weather(weather)
    assert.ok(forecast && 'nightTemperatureC' in forecast)
    assert.equal(forecast.nightTemperatureC, 12)
    assert.equal(calls[3]?.searchParams.get('city'), '110101')
    assert.equal(calls.length, 4)
})

test('weather fallback signs QWeather requests and handles missing dates', async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'fan-weather-'))
    t.after(() => rmSync(directory, { recursive: true }))
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const file = join(directory, 'private.pem')
    writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }))
    const calls: string[] = []
    const service = configureEnvironment(
        {
            ...credentials,
            WEATHER_PROVIDERS: 'amap,qweather',
            QWEATHER_HOST: 'weather.example',
            QWEATHER_KEY_ID: 'credential',
            QWEATHER_PROJECT_ID: 'project',
            QWEATHER_DEVELOPER_ID: 'Q123456789',
            QWEATHER_PRIVATE_KEY_FILE: file,
        },
        async (input, init) => {
            const url = new URL(String(input))
            calls.push(url.pathname)
            if (url.hostname === 'restapi.amap.com') return Response.json({ status: '0' })
            const headers = new Headers(init?.headers)
            assert.equal(headers.has('X-QW-Api-Key'), false)
            const authorization = headers.get('Authorization') ?? ''
            assert.match(authorization, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/)
            const [header = '', payload = '', signature = ''] = authorization.slice(7).split('.')
            assert.ok(
                verify(
                    null,
                    Buffer.from(header + '.' + payload),
                    publicKey,
                    Buffer.from(signature, 'base64url'),
                ),
            )
            const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString())
            assert.deepEqual(decode(header), { alg: 'EdDSA', kid: 'credential' })
            const { iss, sub, iat, exp } = decode(payload)
            assert.equal(iss, 'Q123456789')
            const now = Math.floor(Date.now() / 1000)
            assert.equal(sub, 'project')
            assert.ok(iat <= now && exp > now && exp - iat === 330)
            return Response.json({
                metadata: { attributions: ['source'] },
                days: [
                    {
                        forecastStartTime: '2030-01-01T16:00Z',
                        daytime: {
                            condition: { text: '晴' },
                            temperatureMax: { value: 24, unit: '°C' },
                        },
                        nighttime: {
                            condition: { text: '阴' },
                            temperatureMin: { value: 17, unit: '°C' },
                        },
                    },
                ],
            })
        },
    )
    assert.deepEqual(await service.weather(weather), {
        date: weather.date,
        day: '晴',
        night: '阴',
        dayTemperatureC: 24,
        nightTemperatureC: 17,
        attributions: ['source'],
    })
    assert.deepEqual(calls, ['/v3/geocode/regeo', '/weather/v1/daily/39.92/116.41'])
    assert.equal(await service.weather({ ...weather, date: '2030-02-01' }), null)
})

test('walking retains three distinct valid paths and ignores malformed alternatives', async () => {
    let request: URL | undefined
    const service = configureEnvironment(credentials, async (input) => {
        request = new URL(String(input))
        const paths = [1, 1, 2, 3, 4].map((i) => ({
            distance: '800',
            cost: { duration: '600' },
            steps: [{ road_name: '中山路', polyline: '116.41,39.92;116.4' + i + ',39.93' }],
        }))
        return Response.json({
            status: '1',
            route: { paths: [{}, { distance: 100, duration: -1 }, ...paths] },
        })
    })
    const routes = await service.routes({
        mode: 'walking',
        origin: coordinates,
        destination: coordinates,
    })
    assert.equal(request?.pathname, '/v5/direction/walking')
    assert.equal(request?.searchParams.get('alternative_route'), '3')
    assert.equal(routes.length, 3)
    assert.equal(new Set(routes.map((r) => r.routeId)).size, 3)
    assert.equal(routes[0]?.summary, '途经中山路')
    assert.deepEqual(routes[2]?.lines, [
        [
            [116.41, 39.92],
            [116.43, 39.93],
        ],
    ])
})

test('transit includes walking and each transfer without connecting gaps', async () => {
    const service = configureEnvironment(credentials, async (input) => {
        if (String(input).includes('regeo'))
            return Response.json({
                status: '1',
                regeocode: { addressComponent: { citycode: '010' } },
            })
        const segments = [
            {
                walking: { steps: [{ polyline: { polyline: '116,39;116.1,39' } }] },
                bus: {
                    buslines: [
                        { name: '地铁1号线(往东)', polyline: { polyline: '116.1,39;116.2,39' } },
                    ],
                },
            },
            { walking: [], bus: { buslines: [{ name: '58路', polyline: '116.21,39;116.3,39' }] } },
        ]
        return Response.json({
            status: '1',
            route: { transits: [{ distance: '9000', cost: { duration: '1260' }, segments }] },
        })
    })
    const [route] = await service.routes({
        mode: 'transit',
        origin: coordinates,
        destination: coordinates,
    })
    assert.deepEqual(route?.lines, [
        [
            [116, 39],
            [116.1, 39],
        ],
        [
            [116.1, 39],
            [116.2, 39],
        ],
        [
            [116.21, 39],
            [116.3, 39],
        ],
    ])
    assert.equal(route?.summary, '地铁1号线 → 58路')
})

test('route identity follows geometry through traffic and ranking changes', async () => {
    let durationSeconds = 600
    const service = createEnvironment({
        routes: [
            async () => [
                {
                    distanceMeters: 2700,
                    durationSeconds,
                    lines: [
                        [
                            [116, 39],
                            [116.1, 39],
                        ],
                    ],
                },
                {
                    distanceMeters: 2700,
                    durationSeconds: durationSeconds + 10,
                    lines: [
                        [
                            [116, 39],
                            [116.1, 39],
                        ],
                    ],
                },
            ],
        ],
    })
    const query = { mode: 'driving' as const, origin: coordinates, destination: coordinates }
    const initial = await service.routes(query)
    durationSeconds += 60
    const updated = await service.routes(query)
    assert.equal(initial.length, 1)
    assert.equal(initial[0]?.routeId, updated[0]?.routeId)
    assert.equal(updated[0]?.durationSeconds, 660)
})
