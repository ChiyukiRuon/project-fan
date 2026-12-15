import type { FastifyRequest } from 'fastify'
import type { Database, Sql } from '../../db.ts'
import { parseBearer, verifyToken } from './tokens.ts'

export function createSession(db: Database) {
    function authenticated<T>(
        req: FastifyRequest,
        handler: (sql: Sql, user: string, browserHash: Uint8Array | null) => Promise<T>,
    ) {
        const token = parseBearer(req.headers.authorization)
        return db.transaction(async (sql) => {
            const { userId, browserHash } = await verifyToken(sql, token)
            return handler(sql, userId, browserHash)
        })
    }
    // Release the authentication transaction before contacting an external provider.
    async function checkSession(req: FastifyRequest) {
        await authenticated(req, async () => undefined)
    }
    return { authenticated, checkSession }
}

export type Session = ReturnType<typeof createSession>
