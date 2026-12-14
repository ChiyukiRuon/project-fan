import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { test } from 'node:test'
import { createWeatherCache, formatWeatherSummary, weatherAdvice } from '@fan/core'
import { qweather } from '../src/modules/environment/qweather.ts'
import { queries } from '../src/modules/environment/schema.ts'

const query = {
    date: '2030-01-02',
    mealAt: '2030-01-02T00:30:00+08:00',
    coordinates: { latitude: 30.654001, longitude: 104.076018 },
}
const forecast = {
    date: query.date,
    forecastTime: '2030-01-01T16:00Z',
    condition: '阴',
    temperatureC: 7.8,
    feelsLikeC: 4.2,
    precipitationProbability: 0.61,
    windScale: 2,
    attributions: ['https://developer.qweather.com/attribution.html'],
}

test('QWeather matches the meal hour across midnight, with timezone offsets and partial hours', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2030-01-01T15:50Z') })
    assert.deepEqual(queries.weather.parse(query), query)
    assert.equal(queries.weather.safeParse({ ...query, date: '2030-01-01' }).success, false)
    const privateKey = generateKeyPairSync('ed25519').privateKey.export({
        type: 'pkcs8',
        format: 'pem',
    })
    let calls = 0
    const provider = qweather(
        'weather.example',
        {
            developerId: 'Q123456789',
            projectId: 'project',
            keyId: 'credential',
            privateKey: Buffer.from(privateKey),
        },
        async (input) => {
            calls++
            const url = new URL(String(input))
            assert.equal(url.pathname, '/weather/v1/hourly/30.65/104.08')
            assert.equal(url.searchParams.get('hours'), '2')
            const hour = {
                forecastTime: forecast.forecastTime,
                condition: { text: '阴' },
                temperature: { value: 7.8, unit: '°C' },
                feelsLike: { value: 4.2, unit: '°C' },
                precipitation: { probability: 0.61 },
                wind: { scale: 2 },
            }
            return Response.json({
                metadata: { attributions: forecast.attributions },
                hours: [
                    { ...hour, forecastTime: '2030-01-01T15:00Z', condition: { text: '晴' } },
                    hour,
                ],
            })
        },
    )
    const signal = new AbortController().signal
    assert.deepEqual(await provider(query, signal), forecast)
    assert.equal(
        await provider({ ...query, date: '2030-01-20', mealAt: '2030-01-20T11:00:00Z' }, signal),
        null,
    )
    assert.equal(calls, 1)
})

test('weather cache shares pending lookups and expires ten minutes after the first response', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1 })
    let calls = 0
    const weather = createWeatherCache(async () => {
        calls++
        return forecast
    })
    await Promise.all([weather(query), weather(query)])
    t.mock.timers.tick(599999)
    await weather({ ...query, mealAt: '2030-01-01T16:55:00Z' })
    assert.equal(calls, 1)
    t.mock.timers.tick(1)
    await weather(query)
    assert.equal(calls, 2)
    await weather({ ...query, mealAt: '2030-01-01T17:00:00Z' })
    await weather({ ...query, coordinates: { ...query.coordinates, latitude: 30.5 } })
    await weather({ date: query.date, coordinates: query.coordinates })
    assert.equal(calls, 5)
})

test('client cache respects upstream lifetime and retries failed or missing forecasts', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1 })
    let calls = 0
    const weather = createWeatherCache(async () => {
        calls++
        if (calls === 1) throw new Error('unavailable')
        if (calls === 2) return null
        return { ...forecast, validForMs: 10000 }
    })
    await assert.rejects(weather(query), /unavailable/)
    assert.equal(await weather(query), null)
    await weather(query)
    t.mock.timers.tick(9999)
    await weather(query)
    assert.equal(calls, 3)
    t.mock.timers.tick(1)
    await weather(query)
    assert.equal(calls, 4)
})

test('meal advice uses precipitation, apparent temperature, wind and the daily fallback period', () => {
    assert.match(formatWeatherSummary(forecast), /阴 8°C .*61%/)
    assert.match(weatherAdvice(forecast, query.mealAt), /带伞.*保暖/)
    assert.match(weatherAdvice({ ...forecast, condition: '小雪' }, query.mealAt), /防滑/)
    assert.match(weatherAdvice({ ...forecast, windScale: 6 }, query.mealAt), /室内/)
    assert.match(weatherAdvice({ ...forecast, condition: '雷阵雨' }, query.mealAt), /预警/)
    const daily = {
        date: query.date,
        day: '晴',
        night: '雨',
        dayTemperatureC: 32,
        nightTemperatureC: 18,
        attributions: ['高德开放平台'],
    }
    assert.match(weatherAdvice(daily, '2030-01-02T05:00:00Z'), /补水/)
    assert.match(weatherAdvice(daily, '2030-01-02T12:00:00Z'), /带伞/)
})
