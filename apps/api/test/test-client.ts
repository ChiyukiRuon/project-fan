import { createClient } from '@fan/client'
import type { FastifyInstance } from 'fastify'

export function testClient(app: FastifyInstance, token: string) {
    return createClient('http://test', token, async (url, init) => {
        const target = new URL(url)
        const res = await app.inject({
            method: init.method,
            url: target.pathname + target.search,
            headers: init.headers,
            payload: init.body,
        })
        return new Response(res.statusCode === 204 ? null : res.body, { status: res.statusCode })
    })
}
