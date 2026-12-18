import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@fan/client'
import {
    clockTime,
    isPlanInProgress,
    groupPlans,
    instantAt,
    planPermissions,
    upcoming,
    zoneOffset,
} from '@fan/core'
import { PGlite } from '@electric-sql/pglite'
import { buildApp } from '../src/app.ts'
import { initializeDatabase } from '../src/db.ts'
import { sampleUser } from '../src/fixtures.ts'
import { issueToken } from '../src/modules/auth/tokens.ts'
import { testClient } from './test-client.ts'

test('offsets preserve local minutes across midnight and support existing named time zones', () => {
    const instant = instantAt('2099-01-02T00:15', '+05:45')
    assert.equal(instant, '2099-01-01T18:30:00.000Z')
    assert.equal(clockTime(instant, '+05:45'), '2099-01-02T00:15')
    assert.equal(clockTime(instant, '-03:30'), '2099-01-01T15:00')
    assert.equal(zoneOffset('America/New_York', '2026-07-10T00:00:00Z'), '-04:00')
    assert.equal(zoneOffset('America/New_York', '2026-01-10T00:00:00Z'), '-05:00')
})

test('shared client handles pending membership, concurrent updates and history', async (t) => {
    const db = new PGlite()
    const app = buildApp(db)
    t.after(async () => {
        await app.close()
        await db.close()
    })
    await initializeDatabase(db)
    async function account(name: string) {
        const token = await db.transaction(async (sql) =>
            issueToken(sql, await sampleUser(sql, name)),
        )
        return testClient(app, token.accessToken)
    }
    const status = await app.inject({ url: '/v1/auth/session' })
    assert.deepEqual(status.json(), { providers: [], userId: null })
    assert.equal((await app.inject({ url: '/v1/auth/token', method: 'POST' })).statusCode, 404)
    const host = await account('Host')
    const guest = await account('Guest')
    for (const invalid of ['  ', '甲\n乙', '🤗'.repeat(65), '甲\0乙']) {
        await assert.rejects(guest.updateProfile({ displayName: invalid }), /invalid_request/)
    }
    await guest.updateProfile({ displayName: '  小满🍚  ' })
    const { id: userId, displayName } = await guest.me()
    assert.equal(displayName, '小满🍚')
    assert.equal((await host.me()).displayName, 'Host')
    assert.equal((await host.add(userId)).displayName, displayName)
    const plan = await host.create({ title: 'Dinner', inviteeIds: [userId] })
    const pending = await guest.detail(plan.id)
    assert.equal(planPermissions(pending, userId).respond, true)
    assert.equal(planPermissions(pending, userId).invite, false)
    assert.equal(groupPlans(await guest.plans()).pending[0]?.participants, null)
    await guest.act(pending, { kind: 'respond', response: 'accepted' })
    const member = await guest.detail(plan.id)
    assert.equal(planPermissions(member, userId).discuss, true)
    assert.equal(planPermissions(member, userId).edit, false)
    assert.ok(groupPlans(await guest.plans()).joined[0]?.participants?.includes(displayName))
    await assert.rejects(
        host.act(plan, { kind: 'transition', status: 'discussing' }),
        /stale_version/,
    )
    const current = await guest.act(member, { kind: 'transition', status: 'discussing' })
    await host.act(current, { kind: 'transition', status: 'cancelled' })
    const confirmed = await host.create({
        title: 'Lunch',
        mealAt: '2099-01-02T12:00:00+08:00',
        mealPlace: { placeName: 'Restaurant' },
    })
    const groups = groupPlans(await host.plans())
    assert.ok(groups.owned.has(plan.id))
    assert.equal(upcoming(groups)?.id, confirmed.id)
    const start = Date.parse(confirmed.mealAt!)
    assert.equal(isPlanInProgress(confirmed, start - 1), false)
    assert.equal(isPlanInProgress(confirmed, start), true)
    assert.equal(isPlanInProgress(confirmed, start + 86400000), true)
    assert.equal(isPlanInProgress({ ...confirmed, status: 'completed' }, start), false)
    assert.ok(groups.history.some((p) => p.id === plan.id))
    assert.ok(!groups.all.some((p) => p.id === plan.id))
    const separate = await db.transaction((sql) => issueToken(sql, userId))
    const headers = { authorization: 'bearer ' + separate.accessToken }
    assert.equal((await app.inject({ url: '/v1/me', headers })).statusCode, 200)
    assert.equal(
        (await app.inject({ url: '/v1/auth/logout', method: 'POST', headers })).statusCode,
        204,
    )
    assert.equal((await app.inject({ url: '/v1/me', headers })).statusCode, 401)
    assert.equal((await guest.me()).id, userId)
})

test('browser client shares one token exchange, refreshes on demand and never sends cookies to business routes', async (t) => {
    let now = Date.now()
    t.mock.method(Date, 'now', () => now)
    let exchanges = 0
    const calls: string[] = []
    const client = createClient('', { userId: 'user' }, async (url, init) => {
        if (url === '/v1/auth/token') {
            assert.equal(init.method, 'POST')
            assert.equal(init.credentials, 'same-origin')
            assert.deepEqual(init.headers, { 'x-fan-user': 'user' })
            exchanges++
            if (exchanges === 3) return new Response(null, { status: 401 })
            return Response.json({
                tokenType: 'Bearer',
                accessToken: 'token' + exchanges,
                expiresIn: 900,
            })
        }
        assert.equal(init.credentials, 'omit')
        assert.equal(init.headers['x-fan-user'], undefined)
        calls.push(init.headers.authorization!)
        return Response.json({})
    })
    await Promise.all([client.me(), client.plans(), client.friends()])
    await client.me()
    assert.equal(exchanges, 1)
    now += 880000
    await client.me()
    assert.equal(exchanges, 2)
    now += 901000
    await assert.rejects(client.me(), /unauthorized/)
    assert.deepEqual(calls, [...Array(4).fill('Bearer token1'), 'Bearer token2'])
})
