import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { buildApp } from '../src/app.ts'
import { initializeDatabase } from '../src/db.ts'
import { verifyMcpToken } from '../src/modules/auth/mcp.ts'
import { issueToken } from '../src/modules/auth/tokens.ts'
import { testClient } from './test-client.ts'

test('MCP settings are private, idempotent and independent of login tokens', async (t) => {
    process.env.MCP_TOKEN_SECRET = randomBytes(32).toString('hex')
    const db = new PGlite()
    const app = buildApp(db)
    t.after(async () => {
        await app.close()
        await db.close()
    })
    await initializeDatabase(db)
    async function account(name: string) {
        const { rows } = await db.query<{ id: string }>(
            'INSERT INTO users(display_name) VALUES ($1) RETURNING id',
            [name],
        )
        const id = rows[0]!.id
        const { accessToken } = await db.transaction((sql) => issueToken(sql, id))
        return { id, accessToken, client: testClient(app, accessToken) }
    }
    const owner = await account('owner')
    const guest = await account('guest')
    const verify = (token: string) => db.transaction((sql) => verifyMcpToken(sql, token))
    const url = '/v1/me/mcp'
    const headers = { authorization: 'Bearer ' + owner.accessToken }
    assert.equal((await app.inject({ url })).statusCode, 401)
    for (const payload of [{ enabled: 'true' }, { enabled: true, userId: guest.id }]) {
        const response = await app.inject({ method: 'POST', url, headers, payload })
        assert.equal(response.statusCode, 400)
    }
    assert.deepEqual(await owner.client.mcpSettings(), { enabled: false })
    const first = await owner.client.setMcpEnabled(true)
    assert.ok(first.enabled)
    assert.equal(await verify(first.token), owner.id)
    assert.deepEqual(await owner.client.setMcpEnabled(true), first)
    const read = await app.inject({ url, headers })
    assert.equal(read.headers['cache-control'], 'no-store')
    assert.deepEqual(read.json(), first)
    assert.deepEqual(await guest.client.mcpSettings(), { enabled: false })
    assert.deepEqual(await guest.client.add(owner.id), { id: owner.id, displayName: 'owner' })
    await assert.rejects(testClient(app, first.token).mcpSettings(), /unauthorized/)
    await assert.rejects(verify(owner.accessToken), /unauthorized/)
    const tampered = first.token.slice(0, -1) + (first.token.endsWith('x') ? 'y' : 'x')
    await assert.rejects(verify(tampered), /unauthorized/)
    assert.deepEqual(await owner.client.setMcpEnabled(false), { enabled: false })
    await assert.rejects(verify(first.token), /unauthorized/)
    const next = await owner.client.setMcpEnabled(true)
    assert.ok(next.enabled)
    assert.notEqual(next.token, first.token)
    await assert.rejects(verify(first.token), /unauthorized/)
    assert.equal(await verify(next.token), owner.id)
})
