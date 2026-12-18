import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Failure } from '../../shared/failure.ts'
import { photoBodyLimit, type PhotoStorage } from '../../shared/images.ts'
import type { Session } from '../auth/session.ts'
import { plansController } from './controller.ts'

export function registerPlanRoutes(app: FastifyInstance, session: Session, photos?: PhotoStorage) {
    const controller = plansController(session, photos)
    app.post('/v1/plans', controller.create)
    app.get('/v1/me/plans', controller.list)
    app.get('/v1/plans/:id', controller.detail)
    app.register(async (scope) => {
        scope.addContentTypeParser(
            'multipart/form-data',
            { parseAs: 'buffer' },
            async (req: FastifyRequest, body: Buffer<ArrayBuffer>) => {
                const headers = { 'content-type': req.headers['content-type']! }
                try {
                    return await new Response(body, { headers }).formData()
                } catch {
                    throw new Failure(400, 'invalid_photo')
                }
            },
        )
        scope.post(
            '/v1/plans/:id/photos',
            {
                bodyLimit: photoBodyLimit,
                onRequest: (req) => session.checkSession(req),
            },
            controller.uploadPhoto,
        )
    })
    app.post('/v1/plans/:id/actions', controller.act)
}
