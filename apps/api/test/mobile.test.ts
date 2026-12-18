import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { createClient } from '@fan/client'
import { mobileCallback } from '@fan/contracts'
import { buildApp } from '../src/app.ts'
import { initializeDatabase } from '../src/db.ts'
import { configureRauthy } from '../src/modules/auth/rauthy.ts'
import { startProvider } from './oidc-provider.ts'

test('mobile Rauthy uses one-time PKCE and revocable sessions without cookies', async (t) => {
    const provider = await startProvider('https://fan.example.org', 'secret', false, mobileCallback)
    const db = new PGlite()
    const rauthy = configureRauthy({
        RAUTHY_ISSUER: provider.issuer,
        RAUTHY_CLIENT_ID: 'fan',
        RAUTHY_CLIENT_SECRET: 'secret',
    })!
    const app = buildApp(db, 'https://fan.example.org', undefined, [rauthy])
    t.after(async () => {
        await app.close()
        await provider.close()
        await db.close()
    })
    await initializeDatabase(db)
    const post = (path: string, payload?: object) =>
        app.inject({
            method: 'POST',
            url: '/v1/auth/mobile/' + path,
            payload,
        })
    const start = await post('login')
    assert.equal(start.statusCode, 200, start.body)
    assert.equal(start.headers['cache-control'], 'no-store')
    assert.equal(start.cookies.length, 0)
    const { url, verifier } = start.json()
    assert.equal(new URL(url).searchParams.get('redirect_uri'), mobileCallback)
    assert.ok(!url.includes(verifier) && !url.includes('secret'))
    const response = await fetch(url, { redirect: 'manual' })
    const callback = { url: response.headers.get('location')!, verifier }
    assert.equal(
        (await post('callback', { ...callback, url: 'https://example.org/' })).statusCode,
        400,
    )
    assert.equal(
        (await post('callback', { ...callback, verifier: 'x'.repeat(43) })).statusCode,
        401,
    )
    const result = await post('callback', callback)
    assert.equal(result.statusCode, 200, result.body)
    assert.equal(result.cookies.length, 0)
    assert.equal((await post('callback', callback)).statusCode, 401)
    const session = result.json()
    assert.equal((await post('token', { ...session, userId: crypto.randomUUID() })).statusCode, 401)
    let exchanges = 0
    const client = createClient('', session, async (url, init) => {
        assert.equal(init.credentials, 'omit')
        if (url.endsWith('/token')) exchanges++
        else assert.ok(!init.headers.authorization?.includes(session.mobileSession))
        const reply = await app.inject({
            url,
            method: init.method,
            headers: init.headers,
            payload: typeof init.body === 'string' ? init.body : undefined,
        })
        return new Response(reply.body, { status: reply.statusCode })
    })
    const [me] = await Promise.all([client.me(), client.friends()])
    assert.equal(me.id, session.userId)
    assert.equal(me.displayName, '小满')
    assert.equal(exchanges, 1)
    assert.equal((await post('logout', session)).statusCode, 204)
    await assert.rejects(client.me(), /unauthorized/)
    assert.equal((await post('token', session)).statusCode, 401)
})
