import Fastify from 'fastify'
import type { FastifyInstance } from 'fastify'

export function registerMapSdk(app: FastifyInstance, env: NodeJS.ProcessEnv, request = fetch) {
    const key = env.AMAP_JS_KEY?.trim()
    const code = env.AMAP_JS_SECURITY_CODE?.trim()
    app.get('/_AMapService/config', async () => ({ key: key && code ? key : null }))
    if (!key || !code) return

    // The JS SDK uses a same-origin proxy. Never forward session headers or client credentials.
    app.get('/_AMapService/*', async (req, reply) => {
        const incoming = new URL(req.url, 'http://localhost')
        const path = incoming.pathname.slice('/_AMapService'.length)
        if (!['/v3/log/init', '/v3/iasdkauth', '/v3/ip', '/v4/map/styles'].includes(path))
            return reply.code(404).send()
        const upstream = new URL(
            path,
            path === '/v4/map/styles' ? 'https://webapi.amap.com' : 'https://restapi.amap.com',
        )
        upstream.search = incoming.search
        upstream.searchParams.set('key', key)
        upstream.searchParams.set('jscode', code)
        try {
            const result = await request(upstream, {
                redirect: 'error',
                signal: AbortSignal.timeout(8000),
            })
            if (!result.ok) return reply.code(502).send()
            const body = Buffer.from(await result.arrayBuffer())
            return reply
                .type(result.headers.get('content-type') ?? 'application/octet-stream')
                .send(body)
        } catch {
            return reply.code(502).send()
        }
    })
}

export async function createMapProxy(env: NodeJS.ProcessEnv) {
    const app = Fastify()
    registerMapSdk(app, env)
    await app.ready()
    return app
}
