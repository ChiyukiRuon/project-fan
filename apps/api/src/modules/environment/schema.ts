import { formatWeatherDate } from '@fan/core'
import { routeModes } from '@fan/contracts'
import { z } from 'zod'
import { coordinates } from '../../shared/schema.ts'

const keyword = z.string().trim().min(1).max(100)

export const queries = {
    map: z.strictObject({ center: coordinates, zoom: z.int().min(3).max(17) }),
    places: z.union([
        z.strictObject({
            keyword,
            city: z.string().trim().min(1).max(80).optional(),
            origin: coordinates.optional(),
        }),
        z.strictObject({ center: coordinates, keyword: keyword.max(80).optional() }),
        z.strictObject({ point: coordinates }),
    ]),
    routes: z.strictObject({
        origin: coordinates,
        destination: coordinates,
        mode: z.enum(routeModes),
    }),
    weather: z
        .strictObject({
            coordinates,
            date: z.iso.date(),
            mealAt: z.iso.datetime({ offset: true }).optional(),
        })
        .refine(({ date, mealAt }) => !mealAt || formatWeatherDate(mealAt) === date),
}
