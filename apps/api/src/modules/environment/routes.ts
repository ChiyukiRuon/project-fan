import type { FastifyInstance } from 'fastify'
import type { Session } from '../auth/session.ts'
import { environmentController } from './controller.ts'
import type { EnvironmentService } from './service.ts'

export function registerEnvironmentRoutes(
    app: FastifyInstance,
    session: Session,
    environment: EnvironmentService,
) {
    const controller = environmentController(environment)
    const options = { preHandler: session.checkSession }
    app.post('/v1/environment/map', options, controller.map)
    app.post('/v1/environment/convert-gps', options, controller.convertGps)
    app.get('/v1/environment/cities', options, controller.cities)
    app.post('/v1/environment/city', options, controller.city)
    app.post('/v1/environment/places', options, controller.places)
    app.post('/v1/environment/routes', options, controller.routes)
    app.post('/v1/environment/weather', options, controller.weather)
}
