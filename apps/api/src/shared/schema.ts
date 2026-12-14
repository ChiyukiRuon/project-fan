import { z } from 'zod'

export const idParams = z.object({ id: z.uuid() })

export const coordinates = z.strictObject({
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
})
