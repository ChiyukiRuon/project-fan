import { createClient } from '@fan/client'
import type { FastifyInstance } from 'fastify'

export function testClient(app: FastifyInstance, token: string) {
    return createClient('http://test', token, async (url, init) => {
        const target = new URL(url)
        const multipart = init.body instanceof FormData ? new Response(init.body) : null
        const res = await app.inject({
            method: init.method,
            url: target.pathname + target.search,
            headers: multipart
                ? { ...init.headers, 'content-type': multipart.headers.get('content-type')! }
                : init.headers,
            payload: multipart
                ? Buffer.from(await multipart.arrayBuffer())
                : typeof init.body === 'string'
                  ? init.body
                  : undefined,
        })
        return new Response(res.statusCode === 204 ? null : res.body, { status: res.statusCode })
    })
}
