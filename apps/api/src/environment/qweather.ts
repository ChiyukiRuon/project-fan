import { z } from 'zod'
import type { Providers } from './service.ts'

const temperature = z.object({ value: z.number(), unit: z.literal('°C') })
const condition = z.object({ text: z.string().min(1) })
const forecast = z.object({
    metadata: z.object({ attributions: z.array(z.string()) }),
    days: z.array(
        z.object({
            forecastStartTime: z.union([
                z.iso.datetime({ offset: true }),
                z.iso.datetime({ offset: true, precision: -1 }),
            ]),
            daytime: z.object({ condition, temperatureMax: temperature }),
            nighttime: z.object({ condition, temperatureMin: temperature }),
        }),
    ),
})
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })

export function qweather(host: string, key: string, request = fetch): Providers['weather'][number] {
    const domain = z
        .string()
        .regex(/^[a-z0-9.-]+$/i)
        .parse(host)
    return async ({ coordinates, date }, signal) => {
        const { latitude, longitude } = coordinates
        const url = new URL(
            '/weather/v1/daily/' + latitude.toFixed(2) + '/' + longitude.toFixed(2),
            'https://' + domain,
        )
        url.searchParams.set('days', '10')
        const response = await request(url, {
            signal,
            redirect: 'error',
            headers: { 'X-QW-Api-Key': key },
        })
        if (!response.ok) throw new Error('upstream')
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
