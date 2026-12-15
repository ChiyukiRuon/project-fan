import { isIP } from 'node:net'
import { mcpPath } from '@fan/contracts'
import { createMcpHandler } from '@modelcontextprotocol/server'
import type { FastifyInstance } from 'fastify'
import type { Database } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import { verifyMcpToken } from '../auth/mcp.ts'
import { parseBearer } from '../auth/tokens.ts'
import type { EnvironmentService } from '../environment/service.ts'
import { createMcpServer } from './server.ts'

export function registerMcpRoutes(
    app: FastifyInstance,
    db: Database,
    publicUrl: string,
    environment: EnvironmentService,
) {
    const endpoint = new URL(mcpPath, publicUrl)
    const handler = createMcpHandler(({ authInfo }) => {
        if (!authInfo) throw new Failure(401, 'unauthorized')
        return createMcpServer(db, authInfo.clientId, environment, endpoint.origin)
    })
    app.addHook('onClose', () => handler.close())
    app.route({
        method: ['POST', 'GET', 'DELETE'],
        url: mcpPath,
        async onRequest(req, reply) {
            reply.header('Cache-Control', 'no-store')
            const host = req.hostname
            if (
                host !== endpoint.hostname &&
                host !== 'localhost' &&
                !isIP(host.replace(/^\[|\]$/g, ''))
            )
                throw new Failure(403, 'invalid_host')
            if (req.headers.origin !== undefined && req.headers.origin !== endpoint.origin)
                throw new Failure(403, 'invalid_origin')
        },
        async handler(req, reply) {
            const token = parseBearer(req.headers.authorization)
            const user = await db.transaction((sql) => verifyMcpToken(sql, token))
            const headers = new Headers()
            for (const [name, value] of Object.entries(req.headers)) {
                if (
                    typeof value === 'string' &&
                    (name === 'accept' || name === 'content-type' || name.startsWith('mcp-'))
                )
                    headers.set(name, value)
            }
            const request = new Request(endpoint, {
                method: req.method,
                headers,
                signal: req.signal,
            })
            const response = await handler.fetch(request, {
                parsedBody: req.body,
                authInfo: { token, clientId: user, scopes: [] },
            })
            response.headers.set('Cache-Control', 'no-store')
            if (response.status === 405) response.headers.set('Allow', 'POST')
            return reply.send(response)
        },
    })
}
