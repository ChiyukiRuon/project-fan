import { generateKeyPairSync, verify } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createEnvironment, EnvironmentUnavailable } from '../src/environment/service.ts'
import { configureEnvironment } from '../src/environment/config.ts'

const coordinates = { longitude: 116.41, latitude: 39.92 }
const weather = { coordinates, date: '2030-01-02' }
const credentials = { AMAP_KEY: 'map' }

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

test('map adapter normalizes places, route units and administrative weather lookups', async () => {
    const calls: URL[] = []
    const service = configureEnvironment(credentials, async (input) => {
        const url = new URL(String(input))
        calls.push(url)
        const ok = (data: object) => Response.json({ status: '1', ...data })
        switch (url.pathname) {
            case '/v5/place/text':
                return ok({ pois: [{ id: '123', name: '餐厅', location: '116.41,39.92' }] })
            case '/v3/direction/driving':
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
    assert.deepEqual(
        await service.routes({ mode: 'driving', origin: coordinates, destination: coordinates }),
        [{ distanceMeters: 820, durationSeconds: 260 }],
    )
    assert.equal((await service.weather(weather))?.nightTemperatureC, 12)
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
