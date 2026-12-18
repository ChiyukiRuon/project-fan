import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { PGlite } from '@electric-sql/pglite'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.ts'
import { testClient } from './test-client.ts'
import type { PlanDetail, RouteQuery } from '@fan/contracts'
import { formatPlanEventAction, resolveMemberName } from '@fan/core'
import { createEnvironment } from '../src/modules/environment/service.ts'
import { connect, digest, initializeDatabase } from '../src/db.ts'
import type { Database } from '../src/db.ts'
import { randomUUID } from 'node:crypto'

async function testDatabase(url?: string): Promise<Database & { close(): Promise<void> }> {
    if (!url) return new PGlite()
    const schema = 'fan_test_' + randomUUID().replaceAll('-', '')
    const pool = connect(url, '-c search_path=' + schema)
    await pool.transaction((sql) => sql.exec('CREATE SCHEMA ' + schema))
    return {
        transaction: pool.transaction,
        async close() {
            try {
                await pool.transaction((sql) => sql.exec('DROP SCHEMA ' + schema + ' CASCADE'))
            } finally {
                await pool.close()
            }
        },
    }
}

test('plan lifecycle', async (t) => {
    const db = await testDatabase(process.env.TEST_DATABASE_URL)
    const query = (statement: string, values?: unknown[]) =>
        db.transaction((sql) => sql.query(statement, values))
    const placeResult = {
        placeName: '新餐厅',
        reference: { provider: 'other', id: 'same-id' },
        coordinates: { longitude: 113, latitude: 23 },
    }
    const app = buildApp(
        db,
        undefined,
        createEnvironment({
            city: [async () => ({ name: '广州市', region: '广州市' })],
            cities: [
                async () => [
                    {
                        name: '广州市',
                        region: '440100',
                        province: '广东省',
                        center: placeResult.coordinates,
                    },
                ],
            ],
            places: [async () => [placeResult]],
            weather: [async () => null],
        }),
    )
    t.after(async () => {
        await app.close()
        await db.close()
    })
    await initializeDatabase(db)
    async function account(name: string) {
        const { rows } = await query('INSERT INTO users(display_name) VALUES ($1) RETURNING id', [
            name,
        ])
        const id = String(rows[0]!.id)
        await query("INSERT INTO access_tokens VALUES ($1,$2,now()+interval '1 day')", [
            digest(name),
            id,
        ])
        return id
    }
    const owner = await account('owner')
    function historyText(plan: PlanDetail) {
        const me = { id: owner, displayName: 'owner' }
        const resolveName = (id: string) => resolveMemberName(id, me, [], plan.members)
        return plan.history?.map(
            (event) =>
                resolveName(event.actorId) +
                formatPlanEventAction(event, plan.members, resolveName),
        )
    }
    async function api(
        token: string,
        url: string,
        expected: number,
        payload?: Record<string, unknown>,
        method: 'GET' | 'POST' | 'DELETE' = 'POST',
    ) {
        const result = await app.inject({
            method,
            url,
            headers: { authorization: 'Bearer ' + token },
            payload,
        })
        assert.equal(result.statusCode, expected, result.body)
        if (expected !== 204) return result.json()
    }
    const guest = await account('guest')
    async function request(
        token: string,
        path: string,
        expected: number,
        payload?: Record<string, unknown>,
    ) {
        const result = await app.inject({
            method: payload ? 'POST' : 'GET',
            url: '/v1/plans' + path,
            headers: { authorization: 'Bearer ' + token },
            payload,
        })
        assert.equal(result.statusCode, expected, result.body)
        return result.json()
    }
    const input = {
        title: '晚餐',
        mealAt: '2099-01-01T18:00:00+08:00',
        options: [{ placeName: '饭馆' }],
    }
    await api('invalid', '/v1/me/plans', 401, undefined, 'GET')
    await request('owner', '', 404)
    await request('owner', '', 400, { title: '  ' })
    await t.test(
        'travel publishing validates the body, then the session, then the path',
        async () => {
            const path = '/invalid/travel-times/invalid'
            const input = { origin: placeResult.coordinates, mode: 'walking' }
            assert.deepEqual(await request('invalid', path, 400, {}), { error: 'invalid_request' })
            assert.deepEqual(await request('invalid', path, 401, input), { error: 'unauthorized' })
            assert.deepEqual(await request('owner', path, 400, input), { error: 'invalid_request' })
        },
    )
    await t.test(
        'travel times are per member, private to participants and tied to the selected place',
        async (t) => {
            const calls: RouteQuery[] = []
            let reordered = false
            let beforeReturn = async () => {}
            const travelApp = buildApp(
                db,
                undefined,
                createEnvironment({
                    routes: [
                        async (input) => {
                            calls.push(input)
                            await beforeReturn()
                            if (input.mode === 'walking') return []
                            const routes = [
                                {
                                    distanceMeters: 7000,
                                    durationSeconds: input.mode === 'driving' ? 640 : 1260,
                                },
                                { distanceMeters: 8300, durationSeconds: 780 },
                                { distanceMeters: 9400, durationSeconds: 820 },
                            ]
                            return reordered ? [routes[2]!, routes[0]!, routes[1]!] : routes
                        },
                    ],
                }),
            )
            t.after(() => travelApp.close())
            await account('traveler')
            const memberId = await account('passenger')
            const host = testClient(travelApp, 'traveler')
            const member = testClient(travelApp, 'passenger')
            const outsider = testClient(travelApp, 'guest')
            assert.equal((await member.me()).preferredRouteMode, 'driving')
            await member.setPreferredRouteMode('bicycling')
            const preferencePath = '/v1/me/preferred-route-mode'
            await api('unknown', preferencePath, 401, { mode: 'walking' })
            await api('passenger', preferencePath, 400, { mode: 'flying' })
            await api('traveler', preferencePath, 400, { mode: 'walking', userId: memberId })
            assert.equal((await member.me()).preferredRouteMode, 'bicycling')
            assert.equal((await host.me()).preferredRouteMode, 'driving')
            assert.ok(!('preferredRouteMode' in (await host.add(memberId))))
            assert.ok(!('preferredRouteMode' in (await host.friends())[0]!))
            const plan = await host.create({
                title: 'Travel',
                mealPlace: placeResult,
                inviteeIds: [memberId],
            })
            assert.equal(plan.status, 'draft')
            const { id, selectedOptionId: option } = plan
            assert.ok(option)
            const origin = { longitude: 112.3456, latitude: 22.1234 }
            const drive = { origin, mode: 'driving' as const }
            await assert.rejects(member.travelTimes(id, option), /accept_first/)
            await assert.rejects(member.shareTravelTime(id, option, drive), /accept_first/)
            await assert.rejects(outsider.travelTimes(id, option), /plan_not_found/)
            await assert.rejects(
                host.shareTravelTime(id, randomUUID(), drive),
                /destination_changed/,
            )
            assert.equal(calls.length, 0)
            const accepted = await member.act(plan, { kind: 'respond', response: 'accepted' })
            const shared = await member.shareTravelTime(id, option, {
                ...drive,
                destination: origin,
            })
            assert.deepEqual(calls[0], { ...drive, destination: placeResult.coordinates })
            assert.deepEqual(await host.travelTimes(id, option), shared)
            assert.deepEqual(Object.keys(shared[0]!).sort(), [
                'displayName',
                'durationSeconds',
                'mode',
                'updatedAt',
                'userId',
            ])
            assert.equal(shared[0]!.userId, memberId)
            assert.equal(shared[0]!.durationSeconds, 640)
            const alternatives = await member.routes({
                ...drive,
                destination: placeResult.coordinates,
            })
            assert.equal(alternatives.length, 3)
            reordered = true
            const chosen = await member.shareTravelTime(id, option, {
                ...drive,
                routeId: alternatives[1]!.routeId,
            })
            assert.equal(chosen[0]?.durationSeconds, 780)
            assert.ok(!('routeId' in chosen[0]!))
            await assert.rejects(
                member.shareTravelTime(id, option, { ...drive, routeId: 'a'.repeat(43) }),
                /route_changed/,
            )
            assert.deepEqual(await host.travelTimes(id, option), chosen)
            reordered = false
            const saved = await member.shareTravelTime(id, option, { origin, mode: 'transit' })
            assert.equal(saved.length, 1)
            assert.equal(saved[0]!.durationSeconds, 1260)
            assert.equal((await member.me()).preferredRouteMode, 'bicycling')
            await member.setPreferredRouteMode('walking')
            assert.deepEqual(await host.travelTimes(id, option), saved)
            await assert.rejects(
                member.shareTravelTime(id, option, { origin, mode: 'walking' }),
                /route_unavailable/,
            )
            assert.deepEqual(await host.travelTimes(id, option), saved)
            assert.equal((await host.shareTravelTime(id, option, drive)).length, 2)
            assert.deepEqual(await host.removeTravelTime(id, option), saved)
            const detail = await host.detail(id)
            assert.equal(detail.version, accepted.version)
            assert.ok(!JSON.stringify(detail).includes('112.3456'))

            const unchanged = await host.act(accepted, {
                kind: 'setSchedule',
                mealPlace: placeResult,
            })
            assert.equal(unchanged.selectedOptionId, option)
            assert.deepEqual(await host.travelTimes(id, option), saved)

            // A slow result must not replace times for a newly selected restaurant.
            beforeReturn = async () => {
                await host.act(unchanged, { kind: 'confirm', mealPlace: { placeName: '手填餐厅' } })
            }
            await assert.rejects(member.shareTravelTime(id, option, drive), /destination_changed/)
            beforeReturn = async () => {}
            const changed = await host.detail(id)
            const next = changed.selectedOptionId!
            assert.deepEqual(await member.travelTimes(id, next), [])
            await assert.rejects(host.shareTravelTime(id, next, drive), /destination_required/)
            await host.shareTravelTime(id, next, { ...drive, destination: placeResult.coordinates })
            await host.act(changed, { kind: 'transition', status: 'cancelled' })
            await assert.rejects(member.shareTravelTime(id, next, drive), /plan_ended/)
            assert.deepEqual(
                (await query('SELECT * FROM plan_travel_times WHERE plan_id=$1', [id])).rows,
                [],
            )
        },
    )
    await t.test(
        'meeting destinations take priority and invalidate only affected travel times',
        async (t) => {
            const calls: RouteQuery[] = []
            let beforeReturn = async () => {}
            const travelApp = buildApp(
                db,
                undefined,
                createEnvironment({
                    routes: [
                        async (query) => {
                            calls.push(query)
                            await beforeReturn()
                            return [{ distanceMeters: 1500, durationSeconds: 420 }]
                        },
                    ],
                }),
            )
            t.after(() => travelApp.close())
            const host = testClient(travelApp, 'owner')
            const origin = { latitude: 23.1, longitude: 113.2 }
            const input = { origin, mode: 'walking' as const }
            const meetingPlace = {
                placeName: '车站',
                coordinates: { latitude: 23.2, longitude: 113.3 },
            }
            const plan = await host.create({ title: '先集合', meetingPlace })
            const id = plan.id
            const meeting = plan.travelDestinationId
            assert.ok(meeting)
            assert.equal(plan.selectedOptionId, null)
            const saved = await host.shareTravelTime(id, meeting, input)
            assert.deepEqual(calls.at(-1)?.destination, meetingPlace.coordinates)
            const meal = await host.act(plan, { kind: 'confirm', mealPlace: placeResult })
            assert.equal(meal.travelDestinationId, meeting)
            assert.deepEqual(await host.travelTimes(id, meeting), saved)
            const changed = await host.act(meal, {
                kind: 'setSchedule',
                meetingPlace,
                meetingAt: '2099-01-01T10:00:00Z',
                mealPlace: { ...placeResult, reference: undefined, placeName: '另一家餐厅' },
            })
            assert.notEqual(changed.selectedOptionId, meal.selectedOptionId)
            assert.equal(changed.travelDestinationId, meeting)
            assert.deepEqual(await host.travelTimes(id, meeting), saved)
            await assert.rejects(
                host.travelTimes(id, changed.selectedOptionId!),
                /destination_changed/,
            )
            beforeReturn = async () => {
                await host.act(changed, {
                    kind: 'setSchedule',
                    meetingPlace: { placeName: '地铁口' },
                })
            }
            await assert.rejects(host.shareTravelTime(id, meeting, input), /destination_changed/)
            beforeReturn = async () => {}
            const manual = await host.detail(id)
            const next = manual.travelDestinationId!
            assert.notEqual(next, meeting)
            assert.deepEqual(await host.travelTimes(id, next), [])
            await assert.rejects(host.shareTravelTime(id, next, input), /destination_required/)
            await host.shareTravelTime(id, next, {
                ...input,
                destination: meetingPlace.coordinates,
            })
            assert.deepEqual(calls.at(-1)?.destination, meetingPlace.coordinates)
            const direct = await host.act(manual, { kind: 'setSchedule', meetingPlace: null })
            assert.equal(direct.travelDestinationId, direct.selectedOptionId)
            assert.deepEqual(await host.travelTimes(id, direct.travelDestinationId!), [])
            await host.shareTravelTime(id, direct.travelDestinationId!, input)
            assert.deepEqual(calls.at(-1)?.destination, placeResult.coordinates)
            const restored = await host.act(direct, { kind: 'setSchedule', meetingPlace })
            assert.notEqual(restored.travelDestinationId, meeting)
            assert.deepEqual(await host.travelTimes(id, restored.travelDestinationId!), [])
        },
    )
    await t.test('batch invitation is atomic and time zone changes are versioned', async () => {
        const a = await account('batch-a')
        const b = await account('batch-b')
        await account('batch-host')
        for (const userId of [a, b]) await api('batch-host', '/v1/friends', 200, { userId })
        const plan = await request('batch-host', '', 201, { title: 'Batch', timeZone: '+05:45' })
        const path = '/' + plan.id
        const post = (expected: number, inviteeIds: string[]) =>
            request('batch-host', path + '/actions', expected, {
                kind: 'invite',
                version: 1,
                inviteeIds,
            })
        await post(400, [])
        await post(409, [a, randomUUID()])
        await post(409, [a, a])
        assert.equal((await request('batch-host', path, 200)).members.length, 1)
        const invited = await post(200, [a, b])
        assert.equal(invited.version, 2)
        assert.equal(invited.timeZone, '+05:45')
        assert.equal((await request('batch-host', path, 200)).members.length, 3)
        const updated = await request('batch-host', path + '/actions', 200, {
            kind: 'setSchedule',
            version: 2,
            timeZone: '-03:30',
            mealAt: '2099-01-02T00:15:00-03:30',
        })
        assert.equal(updated.timeZone, '-03:30')
        assert.equal(updated.mealAt, '2099-01-02T03:45:00.000Z')
    })
    await t.test('environment requests and provider-specific place references', async () => {
        const base = '/v1/environment/'
        await api('invalid', base + 'places', 401, { keyword: '餐厅' })
        const [place] = await api('owner', base + 'places', 200, { keyword: '餐厅' })
        assert.deepEqual(place, placeResult)
        const { coordinates } = placeResult
        await api('invalid', base + 'cities', 401, undefined, 'GET')
        const [manual] = await api('owner', base + 'cities', 200, undefined, 'GET')
        assert.equal(manual.region, '440100')
        await api('invalid', base + 'city', 401, coordinates)
        await api('owner', base + 'city', 400, { ...coordinates, latitude: 100 })
        const city = await api('owner', base + 'city', 200, coordinates)
        assert.equal(city.region, '广州市')
        for (const query of [
            { keyword: '餐厅', city: city.region },
            { center: coordinates },
            { center: coordinates, keyword: '餐厅' },
        ]) {
            assert.deepEqual(await api('owner', base + 'places', 200, query), [placeResult])
        }
        await api('owner', base + 'places', 400, { center: { ...coordinates, longitude: 181 } })
        await api('owner', base + 'weather', 400, {
            coordinates: { ...coordinates, latitude: 100 },
            date: '2030-01-01',
        })
        await api('owner', base + 'weather', 404, { coordinates, date: '2030-01-01' })
        const unavailable = await api('owner', base + 'routes', 503, {
            origin: coordinates,
            destination: coordinates,
            mode: 'walking',
        })
        assert.deepEqual(unavailable, { error: 'environment_unavailable' })
        const plan = await request('owner', '', 201, {
            title: '地点',
            options: [
                place,
                { placeName: '其他餐厅', reference: { provider: 'amap', id: 'same-id' } },
            ],
        })
        const detail = await request('owner', '/' + plan.id, 200)
        const current = detail.options.find(
            (o: typeof placeResult) => o.reference.provider === 'other',
        )
        assert.deepEqual(current.reference, placeResult.reference)
        assert.deepEqual(current.coordinates, coordinates)
        assert.equal(
            detail.options.find((o: typeof placeResult) => o.reference.provider === 'amap')
                .reference.id,
            'same-id',
        )
    })
    await t.test('friends are one-way and can be added and removed independently', async () => {
        const list = (name: string) => api(name, '/v1/friends', 200, undefined, 'GET')
        await api('owner', '/v1/friends', 400, { userId: owner })
        await api('owner', '/v1/friends', 404, { userId: randomUUID() })
        await request('owner', '', 409, { title: '聚餐', inviteeIds: [guest] })
        const added = await api('owner', '/v1/friends', 200, { userId: guest })
        assert.deepEqual(added, { id: guest, displayName: 'guest' })
        await api('owner', '/v1/friends', 200, { userId: guest })
        assert.deepEqual(await list('owner'), [added])
        assert.deepEqual(await list('guest'), [])
        await request('owner', '', 201, { title: '聚餐', inviteeIds: [guest] })
        await request('guest', '', 409, { title: '聚餐', inviteeIds: [owner] })
        await api('guest', '/v1/friends', 200, { userId: owner })
        await api('guest', '/v1/friends/' + owner, 204, undefined, 'DELETE')
        assert.deepEqual(await list('guest'), [])
        assert.deepEqual(await list('owner'), [added])
    })
    await t.test('only the accepted owner can be a member without an inviter', async () => {
        await assert.rejects(
            query("INSERT INTO plans(owner_id,title) VALUES ($1,'缺少发起人')", [owner]),
            { code: '23503', constraint: 'plans_owner_member' },
        )
        const { id } = await request('owner', '', 201, { title: '成员约束', inviteeIds: [guest] })
        await assert.rejects(query('UPDATE plans SET owner_id=$2 WHERE id=$1', [id, guest]), {
            code: '23503',
            constraint: 'plans_owner_member',
        })
        await assert.rejects(
            query("UPDATE plan_members SET response='declined' WHERE plan_id=$1 AND user_id=$2", [
                id,
                owner,
            ]),
            { code: '23514' },
        )
        await assert.rejects(
            query(
                `UPDATE plan_members SET response='accepted',responded_at=now(),inviter_id=NULL,
                   invite_method=NULL WHERE plan_id=$1 AND user_id=$2`,
                [id, guest],
            ),
            { code: '23505' },
        )
        await assert.rejects(
            query(
                `UPDATE plan_members SET inviter_id=$2,invite_method='friend'
                   WHERE plan_id=$1 AND user_id=$3`,
                [id, guest, owner],
            ),
            { code: '23503', constraint: 'plans_owner_member' },
        )
        await assert.rejects(
            query("UPDATE plan_events SET kind='unknown' WHERE plan_id=$1", [id]),
            { code: '23514' },
        )
    })
    await t.test(
        'one option per provider reference preserves the first proposal and votes',
        async () => {
            const host = testClient(app, 'owner')
            const member = testClient(app, 'guest')
            const manual = { placeName: placeResult.placeName }
            const plan = await host.create({
                title: '地点去重',
                inviteeIds: [guest],
                options: [placeResult, placeResult, manual, manual],
            })
            const initial = await host.detail(plan.id)
            assert.equal(initial.options.length, 3)
            const original = initial.options.find((o) => o.reference)
            assert.ok(original)
            const joined = await member.act(plan, { kind: 'respond', response: 'accepted' })
            const open = await host.act(joined, { kind: 'transition', status: 'discussing' })
            const renamed = { ...placeResult, placeName: '另一个名称' }
            const proposed = await member.act(open, { kind: 'propose', places: [renamed, renamed] })
            const voted = await member.act(proposed, {
                kind: 'vote',
                optionId: original.id,
                support: true,
            })
            const selected = await host.act(voted, { kind: 'confirm', mealPlace: renamed })
            assert.equal(selected.selectedOptionId, original.id)
            assert.deepEqual(selected.mealPlace, placeResult)
            const detail = await host.detail(plan.id)
            assert.equal(detail.options.length, 3)
            assert.deepEqual(
                detail.options.find((o) => o.id === original.id),
                { ...original, votes: 1 },
            )
        },
    )
    const path = '/' + (await request('owner', '', 201, input)).id
    const other = '/' + (await request('owner', '', 201, input)).id
    const optionId = (await request('owner', path, 200)).options[0].id
    const foreign = (await request('owner', other, 200)).options[0].id
    await request('guest', path, 404)
    const act = (
        token: string,
        version: number,
        kind: string,
        body: Record<string, unknown>,
        expected = 200,
    ) => request(token, path + '/actions', expected, { version, kind, ...body })
    await t.test('authorization and versions', async () => {
        const expired = await request('owner', '', 201, {
            title: '过期方案',
            mealAt: '2000-01-01T00:00:00Z',
            options: [{ placeName: '餐厅' }],
        })
        const detail = await request('owner', '/' + expired.id, 200)
        await request('owner', '/' + expired.id + '/actions', 409, {
            version: 1,
            kind: 'confirm',
            optionId: detail.options[0].id,
        })
        await act('owner', 1, 'confirm', { optionId: foreign }, 400)
        await act('owner', 1, 'transition', { status: 'discussing' })
        await act('owner', 1, 'invite', { userId: guest }, 409)
        await act('owner', 2, 'invite', { userId: guest })
        await act('guest', 3, 'vote', { optionId, support: true }, 403)
        await act('guest', 3, 'respond', { response: 'accepted' })
        await act('guest', 4, 'confirm', { optionId }, 403)
    })
    await t.test('option must belong to plan', async () => {
        await act('guest', 4, 'vote', { optionId: foreign, support: true }, 400)
        await assert.rejects(
            query('INSERT INTO votes(plan_id,option_id,user_id) VALUES ($1,$2,$3)', [
                path.slice(1),
                foreign,
                guest,
            ]),
            { code: '23503' },
        )
        await act('guest', 4, 'vote', { optionId, support: true })
        assert.equal((await request('owner', path, 200)).options[0].votes, 1)
    })
    await t.test('confirmation schedules reminders, completion clears pending work', async () => {
        const pending = async () =>
            (
                await query(
                    'SELECT kind FROM notifications WHERE cancelled_at IS NULL AND plan_id=$1 ORDER BY kind',
                    [path.slice(1)],
                )
            ).rows.map((row) => row.kind)
        await act('owner', 5, 'confirm', { optionId })
        assert.deepEqual(await pending(), ['confirmed', 'reminder', 'reminder'])
        await act('guest', 6, 'vote', { optionId, support: false }, 409)
        await act('owner', 6, 'transition', { status: 'completed' })
        assert.deepEqual(await pending(), [])
        await act('owner', 7, 'transition', { status: 'archived' })
        const result = await request('guest', path, 200)
        assert.equal(result.outcome, 'completed')
        assert.equal(result.history.length, 8)
        await act('owner', 8, 'transition', { status: 'discussing' }, 409)
    })
    await t.test('title only, draft invitations and member proposals', async () => {
        const plan = await request('owner', '', 201, { title: '周末' })
        assert.equal(plan.mealAt, null)
        const url = '/' + plan.id
        const actions = url + '/actions'
        const places = [{ placeName: '甲' }, { placeName: '乙' }]
        await request('owner', actions, 200, { kind: 'invite', version: 1, userId: guest })
        await request('guest', actions, 403, {
            kind: 'transition',
            version: 2,
            status: 'discussing',
        })
        await request('guest', actions, 200, { kind: 'respond', version: 2, response: 'accepted' })
        await request('guest', actions, 409, { kind: 'propose', version: 3, places })
        await request('guest', actions, 403, {
            kind: 'transition',
            version: 3,
            status: 'cancelled',
        })
        await request('guest', actions, 200, {
            kind: 'transition',
            version: 3,
            status: 'discussing',
        })
        await request('guest', actions, 200, { kind: 'propose', version: 4, places })
        const detail = await request('owner', url, 200)
        assert.deepEqual(
            detail.options.map((o: { proposedBy: string }) => o.proposedBy),
            [guest, guest],
        )
        const optionId = detail.options[0].id
        await request('owner', actions, 200, { kind: 'vote', version: 5, optionId, support: true })
        const selected = await request('owner', actions, 200, {
            kind: 'confirm',
            version: 6,
            optionId,
        })
        assert.equal(selected.status, 'draft')
        assert.equal(selected.selectedOptionId, optionId)
        await request('owner', actions, 409, {
            kind: 'transition',
            version: 7,
            status: 'completed',
        })
        await request('guest', actions, 409, {
            kind: 'transition',
            version: 7,
            status: 'discussing',
        })
        await request('guest', actions, 409, { kind: 'propose', version: 7, places })
        const timed = await request('owner', actions, 200, {
            kind: 'setSchedule',
            version: 7,
            mealAt: input.mealAt,
        })
        assert.equal(timed.status, 'confirmed')
        assert.equal(
            (
                await query("SELECT * FROM notifications WHERE plan_id=$1 AND kind='reminder'", [
                    plan.id,
                ])
            ).rows.length,
            2,
        )
    })
    await t.test('invitations survive direct confirmation and expire on completion', async () => {
        const late = await account('late')
        const pending = await account('pending')
        await api('owner', '/v1/friends', 200, { userId: late })
        await api('owner', '/v1/friends', 200, { userId: pending })
        const place = { placeName: '餐厅' }
        const data = {
            title: '聚餐',
            mealAt: input.mealAt,
            inviteeIds: [guest, pending],
        }
        await request('owner', '', 409, { ...data, inviteeIds: [guest, randomUUID()] })
        const plan = await request('owner', '', 201, data)
        const url = '/' + plan.id
        const actions = url + '/actions'
        await request('owner', actions, 200, { version: 1, kind: 'confirm', mealPlace: place })
        await request('owner', actions, 409, {
            version: 2,
            kind: 'transition',
            status: 'discussing',
        })
        assert.equal((await request('guest', url, 200)).response, 'invited')
        await request('owner', actions, 200, { version: 2, kind: 'invite', userId: late })
        await request('guest', actions, 200, { version: 3, kind: 'respond', response: 'accepted' })
        await request('late', actions, 200, { version: 4, kind: 'respond', response: 'accepted' })
        const active = async () =>
            (
                await query(
                    'SELECT kind FROM notifications WHERE plan_id=$1 AND cancelled_at IS NULL ORDER BY kind',
                    [plan.id],
                )
            ).rows.map((row) => row.kind)
        assert.deepEqual(await active(), ['invite', 'reminder', 'reminder', 'reminder'])
        await request('owner', actions, 200, {
            version: 5,
            kind: 'transition',
            status: 'completed',
        })
        await request('pending', url, 404)
        await request('pending', actions, 404, {
            version: 6,
            kind: 'respond',
            response: 'accepted',
        })
        await request('owner', actions, 409, { version: 6, kind: 'invite', userId: late })
        assert.deepEqual(await active(), [])
        const fixed = await request('owner', '', 201, {
            title: '直接定地点',
            mealPlace: place,
            inviteeIds: [guest],
        })
        assert.equal(fixed.status, 'draft')
        assert.ok(fixed.selectedOptionId)
        await request('owner', '/' + fixed.id + '/actions', 200, {
            version: 1,
            kind: 'transition',
            status: 'cancelled',
        })
        await request('guest', '/' + fixed.id, 404)
    })
    async function anonymousPreview(token: string, expected = 200) {
        const response = await app.inject({
            method: 'POST',
            url: '/v1/invitations/preview',
            payload: { token },
        })
        assert.equal(response.statusCode, expected, response.body)
        assert.equal(response.headers['cache-control'], 'no-store')
        return response.json()
    }
    await t.test(
        'declining does not affect link previews or expose private plan data',
        async () => {
            const plan = await request('owner', '', 201, {
                title: '周末',
                inviteeIds: [guest],
                options: [{ placeName: '候选餐厅' }],
            })
            const url = '/v1/plans/' + plan.id
            const share = await api('owner', url + '/invite-link', 200, undefined, 'GET')
            const token = new URL(share.url).hash.slice(1)
            const summary = {
                title: '周末',
                status: 'draft',
                mealAt: null,
                timeZone: 'Asia/Shanghai',
                mealPlace: null,
                meetingPlace: null,
                meetingAt: null,
                participantCount: 1,
            }
            assert.deepEqual(await anonymousPreview(token), summary)
            await api('guest', url + '/actions', 200, {
                kind: 'respond',
                version: 1,
                response: 'declined',
            })
            assert.deepEqual(await api('guest', '/v1/invitations/preview', 200, { token }), summary)
            assert.deepEqual(await anonymousPreview(token), summary)
            await request('guest', '/' + plan.id, 404)
            const join = await app.inject({
                method: 'POST',
                url: '/v1/invitations/join',
                payload: { token },
            })
            assert.equal(join.statusCode, 401)
            await api('guest', '/v1/invitations/join', 200, { token })
            await api('guest', url + '/actions', 200, {
                kind: 'transition',
                version: 3,
                status: 'discussing',
            })
            assert.deepEqual(await anonymousPreview(token), {
                ...summary,
                status: 'discussing',
                participantCount: 2,
            })
            await api('owner', url + '/actions', 200, {
                kind: 'transition',
                version: 4,
                status: 'cancelled',
            })
            await anonymousPreview(token, 404)
        },
    )
    await t.test('QR and link share one revocable invitation', async () => {
        await account('visitor')
        const plan = await request('owner', '', 201, {
            title: '晚饭',
            inviteeIds: [guest],
            mealPlace: { placeName: '甲', address: '一号街' },
            mealAt: input.mealAt,
        })
        const links = '/v1/plans/' + plan.id + '/invite-link'
        await api('guest', links, 403, undefined, 'GET')
        const share = await api('owner', links, 200, undefined, 'GET')
        const png = PNG.sync.read(Buffer.from(share.qrCode.split(',')[1], 'base64'))
        const decoded = jsQR.default(new Uint8ClampedArray(png.data), png.width, png.height)
        assert.ok(decoded)
        const qrToken = new URL(decoded.data).hash.slice(1)
        assert.equal(qrToken.split('.')[0], share.id)
        assert.notEqual(decoded.data, share.url)
        assert.deepEqual(await api('owner', links, 200, undefined, 'GET'), share)
        const url = new URL(share.url)
        assert.equal(url.pathname, '/invite')
        const body = { token: url.hash.slice(1) }
        const join = '/v1/invitations/join'
        await api('invalid', join, 401, body)
        await api('visitor', join, 404, { token: share.id + '.' + randomUUID() })
        const preview = await anonymousPreview(body.token)
        assert.deepEqual(preview, {
            title: plan.title,
            mealAt: plan.mealAt,
            meetingAt: null,
            meetingPlace: null,
            status: 'confirmed',
            timeZone: 'Asia/Shanghai',
            mealPlace: { placeName: '甲', address: '一号街' },
            participantCount: 1,
        })
        assert.deepEqual(await api('invalid', '/v1/invitations/preview', 200, body), preview)
        await request('visitor', '/' + plan.id, 404)
        assert.equal((await api('visitor', join, 200, body)).version, 2)
        assert.equal((await api('visitor', join, 200, body)).version, 2)
        const visitorShare = await api('visitor', links, 200, undefined, 'GET')
        assert.equal(visitorShare.id, share.id)
        await assert.rejects(
            query(
                `UPDATE plan_invite_tags SET tag=$2
                   WHERE plan_id=$1 AND user_id<>$3 AND method='qr'`,
                [plan.id, body.token.split('.')[1], owner],
            ),
            { code: '23505' },
        )
        const visitorPng = PNG.sync.read(Buffer.from(visitorShare.qrCode.split(',')[1], 'base64'))
        const visitorQR = jsQR.default(
            new Uint8ClampedArray(visitorPng.data),
            visitorPng.width,
            visitorPng.height,
        )!
        assert.equal(
            (await api('guest', join, 200, { token: new URL(visitorQR.data).hash.slice(1) }))
                .version,
            3,
        )
        assert.equal((await api('guest', join, 200, body)).version, 3)
        const detail = await request('visitor', '/' + plan.id, 200)
        assert.equal(detail.members.length, 3)
        const visitor = detail.members.find(
            (m: { inviteMethod: string }) => m.inviteMethod === 'link',
        )
        assert.equal(visitor.inviterId, owner)
        const scanned = detail.members.find((m: { userId: string }) => m.userId === guest)
        assert.equal(scanned.inviterId, visitor.userId)
        assert.equal(scanned.inviteMethod, 'qr')
        assert.equal(scanned.response, 'accepted')
        assert.equal(scanned.displayName, 'guest')
        assert.deepEqual(historyText(detail), [
            '我 创建饭局',
            'visitor通过我的邀请链接加入',
            'guest通过visitor的二维码加入',
        ])
        await api('guest', '/v1/plans/' + plan.id + '/actions', 409, {
            kind: 'respond',
            response: 'declined',
            version: 3,
        })
        assert.equal(JSON.stringify(detail).includes(body.token), false)
        const active = await query(
            'SELECT kind FROM notifications WHERE plan_id=$1 AND cancelled_at IS NULL',
            [plan.id],
        )
        assert.deepEqual(
            active.rows.map((row) => row.kind),
            ['reminder', 'reminder', 'reminder'],
        )
        await api('visitor', links, 403, undefined, 'DELETE')
        await api('owner', links, 204, undefined, 'DELETE')
        await anonymousPreview(qrToken, 404)
        await api('visitor', join, 404, body)
        await anonymousPreview(body.token, 404)
        const second = await api('owner', links, 200, undefined, 'GET')
        await request('owner', '/' + plan.id + '/actions', 200, {
            kind: 'transition',
            status: 'completed',
            version: 3,
        })
        await api('visitor', join, 404, { token: new URL(second.url).hash.slice(1) })
        await anonymousPreview(new URL(second.url).hash.slice(1), 404)
        await api('owner', links, 409, undefined, 'GET')
    })
    await t.test(
        'members invite their own friends and only friend invites can be declined',
        async () => {
            const pal = await account('pal')
            await api('guest', '/v1/friends', 200, { userId: pal })
            const plan = await request('owner', '', 201, { title: '好友', inviteeIds: [guest] })
            const actions = '/' + plan.id + '/actions'
            await request('guest', actions, 403, { kind: 'invite', version: 1, userId: pal })
            await request('guest', actions, 200, {
                kind: 'respond',
                version: 1,
                response: 'accepted',
            })
            await request('owner', actions, 409, { kind: 'invite', version: 2, userId: pal })
            await request('guest', actions, 200, { kind: 'invite', version: 2, userId: pal })
            const invited = await request('owner', '/' + plan.id, 200)
            assert.equal(
                invited.members.find((m: { userId: string }) => m.userId === pal).displayName,
                'pal',
            )
            await request('pal', actions, 200, {
                kind: 'respond',
                version: 3,
                response: 'declined',
            })
            const detail = await request('owner', '/' + plan.id, 200)
            assert.deepEqual(
                detail.members.find((m: { userId: string }) => m.userId === pal),
                {
                    userId: pal,
                    displayName: 'pal',
                    inviterId: guest,
                    inviteMethod: 'friend',
                    response: 'declined',
                },
            )
            assert.equal(historyText(detail)?.[1], 'guest同意了我的邀请')
            assert.equal(historyText(detail)?.[3], 'pal拒绝了guest的邀请')

            const share = await api(
                'owner',
                '/v1/plans/' + plan.id + '/invite-link',
                200,
                undefined,
                'GET',
            )
            await api('pal', '/v1/invitations/join', 200, {
                token: new URL(share.url).hash.slice(1),
            })
            const afterJoin = await request('owner', '/' + plan.id, 200)
            assert.deepEqual(historyText(afterJoin)?.slice(-2), [
                'pal拒绝了guest的邀请',
                'pal通过我的邀请链接加入',
            ])
        },
    )
    await t.test(
        'meeting and meal are independent, only the meal determines confirmation',
        async () => {
            const meetingPlace = {
                placeName: '地铁站',
                address: 'A 出口',
                coordinates: placeResult.coordinates,
            }
            const mealPlace = { placeName: '餐厅', address: '二楼' }
            const meetingAt = '2099-01-01T17:30:00+08:00'
            const mealAt = input.mealAt
            await request('owner', '', 400, {
                title: '时间错误',
                mealAt,
                meetingAt: '2099-01-01T10:01:00Z',
            })
            const plan = await request('owner', '', 201, {
                title: '集合',
                meetingAt,
                meetingPlace,
                mealAt,
            })
            assert.equal(plan.status, 'draft')
            assert.equal(plan.mealPlace, null)
            assert.deepEqual(plan.meetingPlace, meetingPlace)
            const path = '/' + plan.id
            const actions = path + '/actions'
            const changed = await request('owner', actions, 200, {
                kind: 'transition',
                status: 'discussing',
                version: 1,
            })
            assert.equal(changed.status, 'discussing')
            const confirmed = await request('owner', actions, 200, {
                kind: 'confirm',
                mealPlace,
                version: 2,
            })
            assert.equal(confirmed.status, 'confirmed')
            assert.deepEqual(confirmed.mealPlace, mealPlace)
            const detail = await request('owner', path, 200)
            assert.equal(detail.options.length, 1)
            assert.deepEqual(detail.meetingPlace, meetingPlace)
            assert.deepEqual(detail.mealPlace, mealPlace)
            const share = await api(
                'owner',
                '/v1/plans' + path + '/invite-link',
                200,
                undefined,
                'GET',
            )
            const token = new URL(share.url).hash.slice(1)
            const preview = await anonymousPreview(token)
            assert.deepEqual(preview.meetingPlace, { placeName: '地铁站', address: 'A 出口' })
            assert.deepEqual(preview.mealPlace, mealPlace)
            assert.equal(preview.meetingAt, new Date(meetingAt).toISOString())
            assert.equal(preview.mealAt, new Date(mealAt).toISOString())
            const due = async () =>
                (
                    await query(
                        "SELECT due_at FROM notifications WHERE plan_id=$1 AND kind='reminder' AND cancelled_at IS NULL",
                        [plan.id],
                    )
                ).rows.map((row) => new Date(String(row.due_at)).toISOString())
            assert.deepEqual(await due(), ['2099-01-01T08:30:00.000Z'])
            await request('owner', actions, 400, {
                version: 3,
                kind: 'setSchedule',
                mealAt: '2099-01-01T09:00:00Z',
            })
            const same = await request('owner', actions, 200, {
                version: 3,
                kind: 'setSchedule',
                meetingPlace: mealPlace,
                meetingAt: mealAt,
            })
            assert.deepEqual(same.meetingPlace, same.mealPlace)
            assert.deepEqual(await due(), ['2099-01-01T09:00:00.000Z'])
            const clear = await request('owner', actions, 200, {
                version: 4,
                kind: 'setSchedule',
                meetingPlace: null,
                meetingAt: null,
                mealAt: '2099-01-01T11:00:00Z',
            })
            assert.equal(clear.status, 'confirmed')
            assert.equal(clear.meetingPlace, null)
            assert.equal(clear.meetingAt, null)
            const replacement = { placeName: '新餐厅', coordinates: placeResult.coordinates }
            const moved = await request('owner', actions, 200, {
                version: clear.version,
                kind: 'confirm',
                mealPlace: replacement,
            })
            assert.equal(moved.status, 'confirmed')
            assert.deepEqual(moved.mealPlace, replacement)
            assert.equal(moved.mealAt, clear.mealAt)
            assert.equal((await anonymousPreview(token)).mealPlace.placeName, replacement.placeName)
            const restored = await request('owner', actions, 200, {
                version: moved.version,
                kind: 'confirm',
                optionId: confirmed.selectedOptionId,
            })
            assert.equal(restored.status, 'confirmed')
            assert.deepEqual(restored.mealPlace, mealPlace)
            assert.deepEqual(await due(), ['2099-01-01T10:00:00.000Z'])
        },
    )
    await t.test('edit the meal and meeting together in one version', async () => {
        const plan = await request('owner', '', 201, { title: '编辑饭局' })
        const path = '/' + plan.id
        const actions = path + '/actions'
        const edit = {
            kind: 'setSchedule',
            version: plan.version,
            timeZone: '+08:00',
            mealPlace: placeResult,
            mealAt: '2099-01-01T10:00:00Z',
            meetingPlace: { placeName: '车站' },
            meetingAt: '2099-01-01T09:30:00Z',
        }
        await request('owner', actions, 400, { ...edit, meetingAt: '2099-01-01T11:00:00Z' })
        await request('owner', actions, 400, { ...edit, optionId: randomUUID() })
        const unchanged = await request('owner', path, 200)
        assert.equal(unchanged.version, plan.version)
        assert.equal(unchanged.options.length, 0)
        const saved = await request('owner', actions, 200, edit)
        assert.equal(saved.version, plan.version + 1)
        assert.equal(saved.status, 'confirmed')
        assert.deepEqual(saved.mealPlace, edit.mealPlace)
        assert.equal(saved.timeZone, edit.timeZone)
        assert.equal(saved.mealAt, new Date(edit.mealAt).toISOString())
        assert.deepEqual(saved.meetingPlace, edit.meetingPlace)
        assert.equal(saved.meetingAt, new Date(edit.meetingAt).toISOString())
        const moved = await request('owner', actions, 200, {
            kind: 'setSchedule',
            version: saved.version,
            mealPlace: { placeName: '另一家餐厅' },
        })
        const restored = await request('owner', actions, 200, {
            kind: 'setSchedule',
            version: moved.version,
            optionId: saved.selectedOptionId,
            meetingAt: null,
            meetingPlace: null,
        })
        assert.equal(restored.selectedOptionId, saved.selectedOptionId)
        assert.equal(restored.meetingAt, null)
        assert.equal(restored.meetingPlace, null)
        assert.equal((await request('owner', path, 200)).options.length, 2)
    })
    await t.test('my plans are scoped to the session and grouped by role and outcome', async () => {
        await account('host')
        const member = await account('member')
        assert.deepEqual(await api('member', '/v1/me', 200, undefined, 'GET'), {
            id: member,
            displayName: 'member',
            preferredRouteMode: 'driving',
        })
        const withNames = () => api('member', '/v1/me/plans?participants=1', 200, undefined, 'GET')
        const mine = (name: string) => api(name, '/v1/me/plans', 200, undefined, 'GET')
        const empty = { created: [], pending: [], joined: [], past: [] }
        await api('host', '/v1/friends', 200, { userId: member })
        const create = () =>
            request('host', '', 201, {
                title: '聚餐',
                mealAt: input.mealAt,
                mealPlace: placeResult,
                inviteeIds: [member],
            })
        const plan = await create()
        assert.deepEqual(await mine('member'), { ...empty, pending: [plan] })
        assert.equal((await withNames()).pending[0].participants, null)
        assert.deepEqual(await mine('host'), { ...empty, created: [plan] })
        const actions = '/' + plan.id + '/actions'
        const joined = await request('member', actions, 200, {
            kind: 'respond',
            response: 'accepted',
            version: 1,
        })
        assert.deepEqual(await mine('member'), { ...empty, joined: [joined] })
        assert.deepEqual((await withNames()).joined[0].participants.sort(), ['host', 'member'])
        const completed = await request('host', actions, 200, {
            kind: 'transition',
            status: 'completed',
            version: 2,
        })
        assert.deepEqual(await mine('member'), { ...empty, past: [completed] })
        assert.deepEqual(await mine('host'), { ...empty, created: [completed], past: [completed] })
        const archived = await request('host', actions, 200, {
            kind: 'transition',
            status: 'archived',
            version: 3,
        })
        for (const response of ['declined', 'accepted']) {
            const path = '/' + (await create()).id + '/actions'
            await request('member', path, 200, { kind: 'respond', response, version: 1 })
            if (response === 'accepted') {
                await request('host', path, 200, {
                    kind: 'transition',
                    status: 'cancelled',
                    version: 2,
                })
            }
        }
        const pending = await create()
        assert.deepEqual(await mine('member'), { ...empty, pending: [pending], past: [archived] })
        await request('host', '/' + pending.id + '/actions', 200, {
            kind: 'transition',
            status: 'completed',
            version: 1,
        })
        assert.deepEqual(await mine('member'), { ...empty, past: [archived] })
    })
    await t.test('competing cancellations only advance once', async () => {
        const cancel = () =>
            app.inject({
                method: 'POST',
                url: '/v1/plans' + other + '/actions',
                headers: { authorization: 'Bearer owner' },
                payload: { version: 1, kind: 'transition', status: 'cancelled' },
            })
        const responses = await Promise.all([cancel(), cancel()])
        assert.deepEqual(responses.map((r) => r.statusCode).sort(), [200, 409])
        assert.equal((await request('owner', other, 200)).outcome, 'cancelled')
    })
})
