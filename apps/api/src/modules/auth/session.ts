import type { FastifyRequest } from 'fastify'
import type { Database, Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import { sessionUserId } from './repository.ts'

export function createSession(
    db: Database,
    browserToken?: (req: FastifyRequest) => string | undefined,
) {
    function authenticated<T>(
        req: FastifyRequest,
        handler: (sql: Sql, user: string) => Promise<T>,
    ) {
        const authorization = req.headers.authorization
        const token =
            authorization === undefined
                ? browserToken?.(req)
                : /^Bearer (\S+)$/.exec(authorization)?.[1]
        if (!token) throw new Failure(401, 'unauthorized')
        return db.transaction(async (sql) => {
            const userId = await sessionUserId(sql, token)
            if (!userId || (authorization === undefined && req.headers['x-fan-user'] !== userId))
                throw new Failure(401, 'unauthorized')
            return handler(sql, userId)
        })
    }
    // Release the authentication transaction before contacting an external provider.
    async function checkSession(req: FastifyRequest) {
        await authenticated(req, async () => undefined)
    }
    return { authenticated, checkSession }
}

export type Session = ReturnType<typeof createSession>
