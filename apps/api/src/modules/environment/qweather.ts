import { createPrivateKey, sign } from 'node:crypto'
import { z } from 'zod'
import type { Providers } from './service.ts'

const temperature = z.object({ value: z.number(), unit: z.literal('°C') })
const condition = z.object({ text: z.string().min(1) })
const metadata = z.object({ attributions: z.array(z.string()) })
const forecastTime = z.union([
    z.iso.datetime({ offset: true }),
    z.iso.datetime({ offset: true, precision: -1 }),
])
const hourly = z.object({
    metadata,
    hours: z.array(
        z.object({
            forecastTime,
            condition,
            temperature,
            feelsLike: temperature.optional(),
            precipitation: z
                .object({ probability: z.number().min(0).max(1).optional() })
                .optional(),
            wind: z.object({ scale: z.number().optional() }).optional(),
        }),
    ),
})
const forecast = z.object({
    metadata,
    days: z.array(
        z.object({
            forecastStartTime: forecastTime,
            daytime: z.object({ condition, temperatureMax: temperature }),
            nighttime: z.object({ condition, temperatureMin: temperature }),
        }),
    ),
})
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })

type Credentials = { developerId: string; projectId: string; keyId: string; privateKey: Buffer }

function encode(value: object) {
    return Buffer.from(JSON.stringify(value)).toString('base64url')
}

export function qweather(
    host: string,
    { developerId, projectId, keyId, privateKey }: Credentials,
    request = fetch,
): Providers['weather'][number] {
    const key = createPrivateKey(privateKey)
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('QWeather requires an Ed25519 key')
    const header = encode({ alg: 'EdDSA', kid: keyId })
    const domain = z
        .string()
        .regex(/^[a-z0-9.-]+$/i)
        .parse(host)
    return async ({ coordinates, date, mealAt }, signal) => {
        const { latitude, longitude } = coordinates
        const location = latitude.toFixed(2) + '/' + longitude.toFixed(2)
        const period = mealAt ? 'hourly' : 'daily'
        const url = new URL('/weather/v1/' + period + '/' + location, 'https://' + domain)
        const hourMs = 3600000
        const mealHour = mealAt ? Math.floor(Date.parse(mealAt) / hourMs) : undefined
        if (mealHour !== undefined) {
            const hours = mealHour - Math.floor(Date.now() / hourMs) + 1
            if (hours < 1 || hours > 240) return null
            url.searchParams.set('hours', String(hours))
        } else {
            url.searchParams.set('days', '10')
        }
        const now = Math.floor(Date.now() / 1000)
        const payload = encode({ iss: developerId, sub: projectId, iat: now - 30, exp: now + 300 })
        const input = header + '.' + payload
        const signature = sign(null, Buffer.from(input), key).toString('base64url')
        const response = await request(url, {
            signal,
            redirect: 'error',
            headers: { Authorization: 'Bearer ' + input + '.' + signature },
        })
        if (!response.ok) throw new Error('upstream')
        if (mealHour !== undefined) {
            const data = hourly.parse(await response.json())
            const item = data.hours.find(
                (hour) => Date.parse(hour.forecastTime) === mealHour * hourMs,
            )
            if (!item) return null
            return {
                date,
                forecastTime: item.forecastTime,
                condition: item.condition.text,
                temperatureC: item.temperature.value,
                feelsLikeC: item.feelsLike?.value,
                precipitationProbability: item.precipitation?.probability,
                windScale: item.wind?.scale,
                attributions: data.metadata.attributions,
            }
        }
        const data = forecast.parse(await response.json())
        const item = data.days.find(
            (day) => localDate.format(new Date(day.forecastStartTime)) === date,
        )
        return item
            ? {
                  date,
                  day: item.daytime.condition.text,
                  night: item.nighttime.condition.text,
                  dayTemperatureC: item.daytime.temperatureMax.value,
                  nightTemperatureC: item.nighttime.temperatureMin.value,
                  attributions: data.metadata.attributions,
              }
            : null
    }
}
