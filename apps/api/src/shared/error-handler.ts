import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { Failure } from './failure.ts'

export function registerErrorHandler(app: FastifyInstance) {
    app.setErrorHandler((error: Error & { statusCode?: number }, _, reply) => {
        if (error.statusCode === 401) reply.header('WWW-Authenticate', 'Bearer')
        if (error instanceof Failure)
            return reply.code(error.statusCode).send({ error: error.message })
        if (error instanceof z.ZodError || (error.statusCode && error.statusCode < 500))
            return reply.code(400).send({ error: 'invalid_request' })
        console.error(error.message)
        return reply.code(500).send({ error: 'internal_error' })
    })
}
