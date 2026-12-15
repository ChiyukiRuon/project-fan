import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test, type TestContext } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { mcpPath } from '@fan/contracts'
import { createEnvironment } from '../src/modules/environment/service.ts'
import { buildApp } from '../src/app.ts'
import { initializeDatabase } from '../src/db.ts'
import { verifyMcpToken } from '../src/modules/auth/mcp.ts'
import { issueToken } from '../src/modules/auth/tokens.ts'
import { testClient } from './test-client.ts'

async function setup(t: TestContext, environment = createEnvironment()) {
    process.env.MCP_TOKEN_SECRET = randomBytes(32).toString('hex')
    const db = new PGlite()
    const app = buildApp(db, 'http://localhost', environment)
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

    async function connect(account: typeof owner, mode: 'legacy' | 'auto') {
        const settings = await account.client.setMcpEnabled(true)
        assert.ok(settings.enabled)
        const client = new Client(
            { name: 'test', version: '1.0.0' },
            { versionNegotiation: { mode } },
        )
        t.after(() => client.close())
        const transport = new StreamableHTTPClientTransport(new URL(mcpPath, 'http://localhost'), {
            requestInit: { headers: { authorization: 'Bearer ' + settings.token } },
            async fetch(url, init) {
                const request = new Request(url, init)
                const response = await app.inject({
                    url: new URL(request.url).pathname,
                    method: request.method as 'GET' | 'POST' | 'DELETE',
                    headers: Object.fromEntries(request.headers),
                    payload: request.body ? await request.text() : undefined,
                })
                assert.equal(response.headers['cache-control'], 'no-store')
                return new Response(response.body, {
                    status: response.statusCode,
                    headers: { 'content-type': String(response.headers['content-type']) },
                })
            },
        })
        await client.connect(transport)
        return client
    }
    return { app, owner, guest, verify, connect }
}

test('MCP settings are private, idempotent and independent of login tokens', async (t) => {
    const { app, owner, guest, verify } = await setup(t)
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

test('MCP authenticates each request, including discovery and notifications', async (t) => {
    const { app, owner } = await setup(t)
    const settings = await owner.client.setMcpEnabled(true)
    assert.ok(settings.enabled)
    const payload = { jsonrpc: '2.0', method: 'notifications/initialized' }
    function post(token: string, headers = {}) {
        return app.inject({
            url: mcpPath,
            method: 'POST',
            payload,
            headers: {
                accept: 'application/json, text/event-stream',
                ...(token && { authorization: 'Bearer ' + token }),
                ...headers,
            },
        })
    }
    for (const token of ['', owner.accessToken, settings.token + 'x']) {
        const response = await post(token)
        assert.equal(response.statusCode, 401)
        assert.equal(response.headers['www-authenticate'], 'Bearer')
    }
    assert.equal((await post(settings.token, { origin: 'https://other.test' })).statusCode, 403)
    assert.equal((await post(settings.token, { host: 'other.test' })).statusCode, 403)
    const initialized = await post(settings.token, { origin: 'http://localhost' })
    assert.equal(initialized.statusCode, 202)
    assert.equal(initialized.headers['cache-control'], 'no-store')
    const get = await app.inject({
        url: mcpPath,
        headers: { authorization: 'Bearer ' + settings.token },
    })
    assert.equal(get.statusCode, 405)
    assert.equal(get.headers.allow, 'POST')
    await owner.client.setMcpEnabled(false)
    assert.equal((await post(settings.token)).statusCode, 401)
})

const call = (client: Client, name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args })
function data(result: Awaited<ReturnType<typeof call>>) {
    assert.ok(!result.isError, JSON.stringify(result.content))
    const value = result.structuredContent
    assert.ok(value && typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>
}

test('MCP clients share plan rules, permissions and transactions with the REST API', async (t) => {
    const place = { placeName: '街角餐厅', coordinates: { longitude: 120, latitude: 30 } }
    let forecasts = 0
    const { connect, owner, guest } = await setup(
        t,
        createEnvironment({
            places: [async () => [place]],
            weather: [
                async ({ date }) => {
                    forecasts++
                    return {
                        date,
                        day: '晴',
                        night: '晴',
                        dayTemperatureC: 22,
                        nightTemperatureC: 12,
                        attributions: ['测试预报'],
                    }
                },
            ],
        }),
    )
    const a = await connect(owner, 'auto')
    const b = await connect(guest, 'legacy')
    assert.equal(a.getProtocolEra(), 'modern')
    assert.equal(b.getProtocolEra(), 'legacy')
    const { tools } = await a.listTools()
    assert.equal(tools.find((tool) => tool.name === 'list_plans')?.annotations?.readOnlyHint, true)
    assert.equal(
        tools.find((tool) => tool.name === 'plan_action')?.annotations?.destructiveHint,
        true,
    )
    assert.equal((await b.listTools()).tools.length, tools.length)
    assert.equal(data(await call(a, 'get_profile')).id, owner.id)
    assert.deepEqual(
        (await call(a, 'search_places', { query: { keyword: '餐厅' } })).structuredContent,
        { places: [place] },
    )
    const weather = { date: '2099-01-01', coordinates: place.coordinates }
    assert.deepEqual(data(await call(a, 'get_weather', weather)).attributions, ['测试预报'])
    await owner.client.weather(weather)
    assert.equal(forecasts, 1)
    const routes = await call(a, 'estimate_routes', {
        origin: place.coordinates,
        destination: place.coordinates,
        mode: 'walking',
    })
    assert.equal(routes.isError, true)
    assert.match(JSON.stringify(routes.content), /environment_unavailable/)
    const invalid = await call(a, 'create_plan', { title: '无效', ownerId: guest.id })
    assert.equal(invalid.isError, true)
    const failed = await call(a, 'create_plan', { title: '回滚', inviteeIds: [guest.id] })
    assert.equal(failed.isError, true)
    assert.match(JSON.stringify(failed.content), /invite_unavailable/)
    assert.deepEqual((await owner.client.plans()).created, [])
    await owner.client.add(guest.id)
    assert.deepEqual((await call(a, 'list_friends')).structuredContent, {
        friends: [{ id: guest.id, displayName: 'guest' }],
    })
    const created = await call(a, 'create_plan', { title: '聚餐', options: [place] })
    const id = data(created).id
    assert.ok(typeof id === 'string')
    const act = (client: Client, action: object) => call(client, 'plan_action', { id, action })
    const detail = () => call(b, 'get_plan', { id })
    assert.match(JSON.stringify((await detail()).content), /plan_not_found/)
    await act(a, { kind: 'invite', version: 1, inviteeIds: [guest.id] })
    assert.deepEqual(
        (await call(b, 'list_plans', { participants: true })).structuredContent,
        await guest.client.plans(),
    )
    const pending = data(await detail())
    assert.equal(pending.response, 'invited')
    assert.ok(!('members' in pending) && !('history' in pending))
    await act(b, { kind: 'respond', version: 2, response: 'accepted' })
    assert.match(
        JSON.stringify(
            (await act(b, { kind: 'transition', version: 3, status: 'cancelled' })).content,
        ),
        /owner_required/,
    )
    await act(a, { kind: 'transition', version: 3, status: 'discussing' })
    const optionId = (await guest.client.detail(id)).options[0]!.id
    const vote = { kind: 'vote', version: 4, optionId, support: true }
    await act(b, vote)
    assert.match(JSON.stringify((await act(b, vote)).content), /stale_version/)
    assert.equal((await owner.client.detail(id)).options[0]?.votes, 1)
    await act(a, { kind: 'setSchedule', version: 5, optionId, mealAt: '2099-01-01T18:00:00+08:00' })
    assert.equal((await guest.client.detail(id)).status, 'confirmed')
    assert.deepEqual((await call(b, 'list_travel_times', { id, optionId })).structuredContent, {
        travelTimes: [],
    })
})

test('MCP invitation links preserve the sharer, enforce permissions and rotate together', async (t) => {
    const { owner, guest, connect } = await setup(t)
    const host = await connect(owner, 'auto')
    const member = await connect(guest, 'legacy')
    const tools = (await host.listTools()).tools
    assert.equal(
        tools.find((tool) => tool.name === 'reset_invite_link')?.annotations?.destructiveHint,
        true,
    )
    assert.partialDeepStrictEqual(
        tools.find((tool) => tool.name === 'join_by_invite_link')?.inputSchema.properties?.url,
        { type: 'string' },
    )
    await owner.client.add(guest.id)
    const { id } = await owner.client.create({ title: '周末聚餐', inviteeIds: [guest.id] })
    const share = (client: Client) => call(client, 'get_invite_link', { id })
    const reset = (client: Client) => call(client, 'reset_invite_link', { id })
    const join = (url: string) => call(member, 'join_by_invite_link', { url })
    assert.match(JSON.stringify((await share(member)).content), /accept_first/)
    const first = data(await share(host))
    assert.deepEqual(first, { url: (await owner.client.share(id)).url })
    assert.equal((await join('http://localhost/invite#invalid')).isError, true)
    const { url } = data(await reset(host))
    assert.ok(typeof url === 'string' && typeof first.url === 'string')
    assert.notEqual(url, first.url)
    assert.deepEqual(data(await share(host)), { url })
    assert.match(JSON.stringify((await join(first.url)).content), /invite_unavailable/)
    assert.equal((await join(url.replace('localhost', 'other.test'))).isError, true)
    assert.equal((await guest.client.detail(id)).response, 'invited')
    assert.deepEqual(data(await join(url)), { id, version: 2 })
    assert.deepEqual(data(await join(url)), { id, version: 2 })
    const plan = await owner.client.detail(id)
    const joined = plan.members?.find((person) => person.userId === guest.id)
    assert.equal(joined?.inviterId, owner.id)
    assert.equal(joined?.inviteMethod, 'link')
    const shared = data(await share(member))
    assert.notEqual(shared.url, url)
    assert.deepEqual(shared, { url: (await guest.client.share(id)).url })
    assert.match(JSON.stringify((await reset(member)).content), /owner_required/)
    assert.deepEqual(data(await share(host)), { url })
    const current = data(await reset(host))
    assert.ok(typeof shared.url === 'string' && typeof current.url === 'string')
    assert.match(JSON.stringify((await join(shared.url)).content), /invite_unavailable/)
    await owner.client.act(plan, { kind: 'transition', status: 'cancelled' })
    assert.match(JSON.stringify((await share(host)).content), /plan_ended/)
    assert.match(JSON.stringify((await reset(host)).content), /plan_ended/)
    assert.match(JSON.stringify((await join(current.url)).content), /invite_unavailable/)
})
