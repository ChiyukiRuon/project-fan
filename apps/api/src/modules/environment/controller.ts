import type { FastifyRequest } from 'fastify'
import { coordinates } from '../../shared/schema.ts'
import type { EnvironmentService } from './service.ts'
import { queries } from './schema.ts'

export function environmentController(environment: EnvironmentService) {
    return {
        async map(req: FastifyRequest) {
            return { image: await environment.map(queries.map.parse(req.body)) }
        },
        convertGps: (req: FastifyRequest) => environment.convertGps(coordinates.parse(req.body)),
        cities: () => environment.cities(),
        city: (req: FastifyRequest) => environment.city(coordinates.parse(req.body)),
        places: (req: FastifyRequest) => environment.places(queries.places.parse(req.body)),
        routes: (req: FastifyRequest) => environment.routes(queries.routes.parse(req.body)),
        weather: (req: FastifyRequest) => environment.forecast(queries.weather.parse(req.body)),
    }
}
