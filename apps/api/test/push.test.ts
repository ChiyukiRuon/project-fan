import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { digest, initializeDatabase } from '../src/db.ts'
import { testClient } from './test-client.ts'
import { buildApp } from '../src/app.ts'
import { pushKeys } from '../src/modules/push/keys.ts'
import { dispatch, deliverOne } from '../src/modules/push/queue.ts'
import type { Message, Result } from '../src/modules/push/message.ts'
import { createEnvironment } from '../src/modules/environment/service.ts'

const keys = pushKeys('ab'.repeat(32))!
const appleToken = 'ab'.repeat(32)
const startToken = 'cd'.repeat(32)
const activeToken = '23'.repeat(32)
const android = { installationId: randomUUID(), provider: 'fcm', endpoint: 'a'.repeat(22) }
const ios = {
    installationId: randomUUID(),
    provider: 'apns-sandbox',
    endpoint: appleToken,
    startToken,
}
const soon = () => new Date(Date.now() + 600000).toISOString()

async function setup(t: import('node:test').TestContext) {
    const db = new PGlite()
    const app = buildApp(
        db,
        undefined,
        createEnvironment({
            routes: [async () => [{ mode: 'walking', durationSeconds: 120, distanceMeters: 50 }]],
        }),
        [],
        keys,
    )
    t.after(async () => {
        await app.close()
        await db.close()
    })
    await initializeDatabase(db)
    const users = [randomUUID(), randomUUID()]
    for (const [index, token] of ['owner', 'guest'].entries()) {
        await db.query('INSERT INTO users(id,display_name) VALUES ($1,$2)', [users[index], token])
        await db.query(
            "INSERT INTO browser_sessions(session_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
            [digest('session' + token), users[index]],
        )
        await db.query("INSERT INTO access_tokens VALUES ($1,$2,now()+interval '1 hour',$3)", [
            digest(token),
            users[index],
            digest('session' + token),
        ])
    }
    await db.query('INSERT INTO friendships VALUES($1,$2)', users)
    async function api(
        user: string,
        path: string,
        body?: Record<string, unknown>,
        expected = body ? 200 : 204,
    ) {
        const res = await app.inject({
            method: !body ? 'DELETE' : path.startsWith('/me/') ? 'PUT' : 'POST',
            url: '/v1' + path,
            headers: { authorization: 'Bearer ' + user },
            payload: body,
        })
        assert.equal(res.statusCode, expected, res.body)
        return res.statusCode === 204 ? undefined : res.json()
    }
    const register = (user: string, device = ios as Record<string, unknown>) =>
        api(user, '/me/devices', device)
    const plan = () =>
        api(
            'owner',
            '/plans',
            {
                title: '保密饭局',
                mealAt: soon(),
                mealPlace: { placeName: '保密餐厅', coordinates: { longitude: 113, latitude: 23 } },
                inviteeIds: [users[1]],
            },
            201,
        )
    const claim = () => db.transaction(dispatch)
    const messages: Message[] = []
    async function deliver(send: (m: Message) => Promise<Result> = async () => 'sent') {
        const sender = async (m: Message) => {
            messages.push(m)
            return send(m)
        }
        return deliverOne(db, keys, { fcm: sender, 'apns-sandbox': sender })
    }
    async function drain() {
        await claim()
        for (let i = 0; i < 20; i++) if (!(await deliver())) return
        assert.fail('queue did not drain')
    }
    return { db, app, api, register, plan, claim, deliver, drain, messages }
}

test('notification migration preserves existing accounts and enables all categories', async (t) => {
    const { db, app } = await setup(t)
    await db.exec(`ALTER TABLE users DROP COLUMN notify_enabled, DROP COLUMN notify_invitations,
        DROP COLUMN notify_changes, DROP COLUMN notify_reminders`)
    await db.exec(
        await readFile(
            new URL('../migrations/003-notification-settings.sql', import.meta.url),
            'utf8',
        ),
    )
    assert.deepEqual(await testClient(app, 'guest').notificationSettings(), {
        enabled: true,
        invitations: true,
        changes: true,
        reminders: true,
    })
})

test('notification switches sync across sessions, isolate accounts and preserve unrelated edits', async (t) => {
    const { db, app, api, register } = await setup(t)
    await db.query(
        `INSERT INTO access_tokens(token_hash,user_id,expires_at)
        SELECT $1,user_id,expires_at FROM access_tokens WHERE token_hash=$2`,
        [digest('tablet'), digest('guest')],
    )
    const phone = testClient(app, 'guest')
    const tablet = testClient(app, 'tablet')
    const defaults = await phone.notificationSettings()
    await Promise.all([
        phone.setNotification('invitations', false),
        tablet.setNotification('changes', false),
    ])
    await tablet.setNotification('enabled', false)
    const device = await register('guest')
    await phone.unregisterDevice(device.id)
    await register('guest', android)
    const expected = { ...defaults, enabled: false, invitations: false, changes: false }
    assert.deepEqual(await phone.notificationSettings(), expected)
    await phone.setNotification('enabled', true)
    assert.deepEqual(await tablet.notificationSettings(), { ...expected, enabled: true })
    assert.deepEqual(await testClient(app, 'owner').notificationSettings(), defaults)
    await assert.rejects(testClient(app, 'bad').notificationSettings(), /unauthorized/)
    await api('guest', '/me/notification-settings/unknown', { enabled: true }, 400)
    await api('guest', '/me/notification-settings/changes', { enabled: 'false' }, 400)
    await api(
        'guest',
        '/me/notification-settings/changes',
        { enabled: true, userId: randomUUID() },
        400,
    )
})

test('category filters apply to all devices, including queued and retrying alerts', async (t) => {
    const { app, db, api, register, plan, claim, deliver, messages, drain } = await setup(t)
    const client = testClient(app, 'guest')
    await register('guest')
    await register('guest', android)
    const p = await plan()
    assert.equal(await claim(), 2)
    await deliver(async () => 'retry')
    await client.setNotification('invitations', false)
    await db.exec('UPDATE push_deliveries SET next_attempt_at=now()')
    await drain()
    assert.equal(messages.length, 1)
    assert.match(messages[0]!.body, /好友/)
    const skipped = await db.query("SELECT id FROM push_deliveries WHERE result='skipped'")
    assert.equal(skipped.rows.length, 2)
    await plan()
    assert.equal(await claim(), 0)
    await client.setNotification('invitations', true)
    await drain()
    assert.equal(messages.length, 1)
    const actions = '/plans/' + p.id + '/actions'
    await api('guest', actions, { kind: 'respond', response: 'accepted', version: 1 })
    await client.setNotification('reminders', false)
    assert.equal(await claim(), 0)
    await api('owner', actions, { kind: 'setSchedule', mealAt: soon(), version: 2 })
    await drain()
    assert.deepEqual(
        messages.map((m) => m.kind),
        ['invite', 'changed', 'changed'],
    )
    await client.setNotification('changes', false)
    await client.setNotification('reminders', true)
    await api('owner', actions, {
        kind: 'setSchedule',
        mealAt: new Date(Date.now() + 900000).toISOString(),
        version: 3,
    })
    await drain()
    assert.deepEqual(
        messages.slice(3).map((m) => m.kind),
        ['reminder', 'reminder'],
    )
    await api('owner', actions, { kind: 'transition', status: 'cancelled', version: 4 })
    await drain()
    assert.equal(messages.length, 5)
})

test('account mute leaves device registration and live updates intact', async (t) => {
    const { app, plan, drain, messages } = await setup(t)
    const owner = testClient(app, 'owner')
    const device = await owner.registerDevice({ ...android, provider: 'fcm' })
    await owner.setNotification('enabled', false)
    const meal = await plan()
    await owner.trackPlan(device.id, meal.id, { mode: 'active' })
    await drain()
    assert.deepEqual(
        messages.map((m) => m.event),
        ['update'],
    )
    await owner.setNotification('enabled', true)
    await plan()
    await drain()
    assert.deepEqual(
        messages.map((m) => m.kind),
        ['activity', 'reminder'],
    )
})

test('push registration, rotation, rebind and logout are scoped to the session', async (t) => {
    const { db, api, register, plan, claim, deliver } = await setup(t)
    await api('bad', '/me/devices', ios, 401)
    await api('owner', '/me/devices', { ...ios, endpoint: 'invalid' }, 400)
    const first = await register('guest')
    assert.deepEqual(await register('guest'), first)
    const rotated = { ...ios, endpoint: 'AF'.repeat(32) }
    assert.deepEqual(await register('guest', rotated), first)
    const { rows } = await db.query<{ endpoint_ciphertext: Uint8Array; endpoint_hash: Uint8Array }>(
        'SELECT * FROM devices',
    )
    assert.equal(rows.length, 1)
    assert.equal(Buffer.from(rows[0]!.endpoint_ciphertext).includes('af'.repeat(32)), false)
    assert.deepEqual(Buffer.from(rows[0]!.endpoint_hash), keys.hash(rotated.endpoint.toLowerCase()))
    await plan()
    assert.equal(await claim(), 1)
    const owner = await register('owner', rotated)
    assert.notEqual(owner.id, first.id)
    assert.equal(await deliver(), false)
    await api('guest', '/me/devices/' + owner.id)
    assert.equal((await db.query('SELECT * FROM devices')).rows.length, 1)
    await db.query('DELETE FROM browser_sessions WHERE session_hash=$1', [digest('sessionowner')])
    assert.equal((await db.query('SELECT * FROM devices')).rows.length, 0)
})

test('HarmonyOS routes alerts to the latest token and stops after unbinding', async (t) => {
    const { app, db, plan, claim, api } = await setup(t)
    const client = testClient(app, 'guest')
    const device = {
        provider: 'huawei' as const,
        installationId: randomUUID(),
        endpoint: randomUUID(),
    }
    const binding = await client.registerDevice(device)
    assert.deepEqual(binding.plans, [])
    const meal = await plan()
    assert.equal(await claim(), 1)
    const endpoint = randomUUID()
    assert.deepEqual(await client.registerDevice({ ...device, endpoint }), binding)
    const messages: Message[] = []
    await deliverOne(db, keys, {
        huawei: async (message) => {
            messages.push(message)
            return 'sent'
        },
    })
    assert.equal(messages.length, 1)
    assert.equal(messages[0]!.event, 'alert')
    assert.equal(messages[0]!.kind, 'invite')
    assert.equal(messages[0]!.planId, meal.id)
    assert.equal(messages[0]!.endpoint, endpoint)
    await api('guest', '/plans/' + meal.id + '/actions', {
        kind: 'respond',
        response: 'accepted',
        version: 1,
    })
    await assert.rejects(
        client.trackPlan(binding.id, meal.id, { mode: 'active' }),
        /unsupported_activity/,
    )
    await client.unregisterDevice(binding.id)
    await plan()
    assert.equal(await claim(), 0)
})

test('fanout is atomic, retries are isolated and obsolete reminders are suppressed', async (t) => {
    const { db, api, register, plan, claim, deliver, messages, drain } = await setup(t)
    await register('guest')
    await register('guest', android)
    const p = await plan()
    assert.equal(
        (await Promise.all([claim(), claim()])).reduce((a, b) => a + b),
        2,
    )
    await Promise.all([deliver(async () => 'retry'), deliver()])
    assert.equal(messages.length, 2)
    assert.equal(new Set(messages.map((m) => m.endpoint)).size, 2)
    assert.equal(messages[0]!.id, messages[1]!.id)
    assert.equal(await deliver(), false)
    await db.exec('UPDATE push_deliveries SET next_attempt_at=now()')
    await drain()
    assert.equal(messages.length, 3)
    assert.equal(messages.filter((m) => m.endpoint === messages[0]!.endpoint).length, 2)
    const actions = '/plans/' + p.id + '/actions'
    await api('guest', actions, { kind: 'respond', response: 'accepted', version: 1 })
    assert.equal(await claim(), 2)
    await deliver()
    await api('owner', actions, {
        kind: 'setSchedule',
        mealAt: new Date(Date.now() + 7200000).toISOString(),
        version: 2,
    })
    await drain()
    assert.equal(messages.filter((m) => m.kind === 'reminder').length, 1)
    assert.equal(messages.filter((m) => m.kind === 'changed').length, 2)
    await api('owner', actions, { kind: 'transition', status: 'cancelled', version: 3 })
    await claim()
    await deliver(async () => 'invalid')
    await drain()
    assert.equal(messages.filter((m) => m.kind === 'cancelled').length, 2)
    assert.equal((await db.query('SELECT * FROM devices')).rows.length, 1)
})

test('live activity requires membership, uses separate tokens and refreshes after travel changes', async (t) => {
    const { api, register, plan, messages, drain, db } = await setup(t)
    const owner = await register('owner')
    const guest = await register('guest', android)
    const p = await plan()
    const path = (device: string) => '/me/devices/' + device + '/activities/' + p.id
    await api('guest', path(guest.id), { mode: 'active' }, 403)
    await api('owner', path(guest.id), { mode: 'active' }, 404)
    await api('owner', path(owner.id), { mode: 'active' }, 400)
    await api('owner', path(owner.id), { mode: 'scheduled' }, 204)
    await drain()
    await api('owner', path(owner.id), { mode: 'scheduled' }, 204)
    await drain()
    assert.deepEqual(
        messages.filter((m) => m.event === 'start').map((m) => m.endpoint),
        [startToken],
    )
    await api('owner', path(owner.id), { mode: 'active', token: activeToken }, 204)
    const actions = '/plans/' + p.id + '/actions'
    await api('guest', actions, { kind: 'respond', response: 'accepted', version: 1 })
    await api('guest', path(guest.id), { mode: 'active' }, 204)
    await drain()
    assert.deepEqual(
        messages
            .filter((m) => m.event === 'update')
            .map((m) => m.endpoint)
            .sort(),
        [activeToken, android.endpoint].sort(),
    )
    await api('owner', '/plans/' + p.id + '/travel-times/' + p.selectedOptionId, {
        origin: { longitude: 114, latitude: 24 },
        mode: 'walking',
    })
    await drain()
    assert.deepEqual(messages.at(-1)?.state?.travelSeconds, [120])
    assert.equal(JSON.stringify(messages).includes('保密'), false)
    await api('owner', actions, { kind: 'transition', status: 'completed', version: 2 })
    await drain()
    assert.equal(messages.filter((m) => m.event === 'end').length, 2)
    assert.equal((await db.query('SELECT * FROM live_activities')).rows.length, 0)
})

test('lease expiry allows recovery and a late failure cannot overwrite success', async (t) => {
    const { db, register, plan, claim, deliver, messages } = await setup(t)
    await register('guest')
    await plan()
    await claim()
    let release!: () => void
    const block = new Promise<void>((resolve) => {
        release = resolve
    })
    let started!: () => void
    const ready = new Promise<void>((resolve) => {
        started = resolve
    })
    const first = deliver(async () => {
        started()
        await block
        return 'invalid'
    })
    await ready
    assert.equal(await deliver(), false)
    await db.exec("UPDATE push_deliveries SET lease_until=now()-interval '1 second'")
    assert.equal(await deliver(), true)
    release()
    await first
    assert.equal(messages[0]!.id, messages[1]!.id)
    assert.deepEqual((await db.query('SELECT result FROM push_deliveries')).rows, [
        { result: 'sent' },
    ])
})

test('expired invites, missing providers and expired sessions do not send', async (t) => {
    const { db, register, plan, claim, deliver, messages } = await setup(t)
    await register('guest')
    await plan()
    await claim()
    assert.equal(await deliverOne(db, keys, {}), false)
    await db.exec("UPDATE notifications SET due_at=now()-interval '2 days'")
    await deliver()
    assert.deepEqual((await db.query('SELECT result FROM push_deliveries')).rows, [
        { result: 'skipped' },
    ])
    await plan()
    await claim()
    await db.exec("UPDATE browser_sessions SET expires_at=now()-interval '1 second'")
    await deliver()
    assert.equal(messages.length, 0)
    assert.equal((await db.query('SELECT * FROM devices')).rows.length, 0)
})

test('a rescheduled start is deferred and completion during an update still delivers the end', async (t) => {
    const { db, api, register, plan, drain, deliver, messages } = await setup(t)
    const owner = await register('owner')
    const p = await plan()
    const actions = '/plans/' + p.id + '/actions'
    const path = '/me/devices/' + owner.id + '/activities/' + p.id
    await api('owner', path, { mode: 'scheduled' }, 204)
    await api('owner', actions, {
        kind: 'setSchedule',
        mealAt: new Date(Date.now() + 7200000).toISOString(),
        version: 1,
    })
    await drain()
    assert.equal(messages.length, 0)
    assert.equal(
        (
            await db.query(
                "SELECT * FROM push_deliveries WHERE next_attempt_at>now()+interval '1 hour'",
            )
        ).rows.length,
        1,
    )
    await api('owner', actions, { kind: 'setSchedule', mealAt: soon(), version: 2 })
    await drain()
    assert.equal(messages.filter((m) => m.event === 'start').length, 1)
    await api('owner', path, { mode: 'active', token: activeToken }, 204)
    await deliver(async () => {
        await api('owner', actions, { kind: 'transition', status: 'completed', version: 3 })
        return 'sent'
    })
    await drain()
    assert.deepEqual(
        messages.slice(-2).map((m) => m.event),
        ['update', 'end'],
    )
})

test('locked-device ActivityKit callback is bound to a single live subscription and cannot revive it', async (t) => {
    const { api, register, plan, drain, messages, app } = await setup(t)
    const device = await register('owner')
    const p = await plan()
    const path = '/me/devices/' + device.id + '/activities/' + p.id
    await api('owner', path, { mode: 'scheduled' }, 204)
    await drain()
    const start = messages.find((m) => m.event === 'start')!
    assert.ok(start.proof)
    async function callback(id: string, proof: string, token: string | null) {
        const res = await app.inject({
            method: 'PUT',
            url: '/v1/push/activities/' + id + '/token',
            headers: { authorization: 'Bearer ' + proof },
            payload: { token },
        })
        return res.statusCode
    }
    assert.equal(await callback(randomUUID(), start.proof, activeToken), 401)
    assert.equal(await callback(start.id, 'owner', activeToken), 401)
    assert.equal(await callback(start.id, start.proof, activeToken), 204)
    await drain()
    assert.equal(messages.at(-1)?.endpoint, activeToken)
    const count = messages.length
    assert.equal(await callback(start.id, start.proof, activeToken), 204)
    await drain()
    assert.equal(messages.length, count)
    assert.deepEqual((await register('owner')).plans, [p.id])
    assert.equal(await callback(start.id, start.proof, null), 204)
    assert.equal(await callback(start.id, start.proof, activeToken), 404)
    assert.deepEqual((await register('owner')).plans, [])
})

test('mobile client binds a device and removes a live subscription on the authenticated routes', async (t) => {
    const { app, plan, drain, messages, db } = await setup(t)
    const client = testClient(app, 'owner')
    const { id } = await client.registerDevice({ ...android, provider: 'fcm' })
    const p = await plan()
    await client.trackPlan(id, p.id, { mode: 'active' })
    await drain()
    assert.equal(messages.filter((m) => m.event === 'update').length, 1)
    await client.untrackPlan(id, p.id)
    assert.equal((await db.query('SELECT * FROM live_activities')).rows.length, 0)
    await client.unregisterDevice(id)
    assert.equal((await db.query('SELECT * FROM devices')).rows.length, 0)
})
