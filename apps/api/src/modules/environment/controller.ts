import type { FastifyRequest } from 'fastify'
import { createWeatherCache } from '@fan/core'
import { coordinates } from '../../shared/schema.ts'
import { Failure } from '../../shared/failure.ts'
import type { EnvironmentService } from './service.ts'
import { queries } from './schema.ts'

export function environmentController(environment: EnvironmentService) {
    const weather = createWeatherCache(environment.weather)
    return {
        async map(req: FastifyRequest) {
            return { image: await environment.map(queries.map.parse(req.body)) }
        },
        convertGps: (req: FastifyRequest) => environment.convertGps(coordinates.parse(req.body)),
        cities: () => environment.cities(),
        city: (req: FastifyRequest) => environment.city(coordinates.parse(req.body)),
        places: (req: FastifyRequest) => environment.places(queries.places.parse(req.body)),
        routes: (req: FastifyRequest) => environment.routes(queries.routes.parse(req.body)),
        async weather(req: FastifyRequest) {
            const result = await weather(queries.weather.parse(req.body))
            if (!result) throw new Failure(404, 'forecast_unavailable')
            return { ...result.forecast, validForMs: Math.max(0, result.expiresAt - Date.now()) }
        },
    }
}
