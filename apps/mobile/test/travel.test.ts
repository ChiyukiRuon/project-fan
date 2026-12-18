import assert from 'node:assert/strict'
import test from 'node:test'
import type { Client } from '@fan/client'
import type { PlanSummary, RouteQuery } from '@fan/contracts'
import { getTravelTarget } from '@fan/core'
import { mobileTravel } from '../src/travel.ts'

const plan: PlanSummary = {
    id: 'plan',
    title: '晚饭',
    status: 'confirmed',
    version: 1,
    timeZone: 'Asia/Shanghai',
    meetingAt: '2099-01-01T17:00:00+08:00',
    mealAt: '2099-01-01T18:00:00+08:00',
    meetingPlace: { placeName: '车站', coordinates: { latitude: 31, longitude: 121 } },
    mealPlace: { placeName: '餐厅', coordinates: { latitude: 32, longitude: 122 } },
    outcome: null,
    selectedOptionId: 'restaurant',
}
const me = { id: 'me', displayName: '我' }

test('travel targets keep the meeting place even if its time or coordinates are missing', () => {
    const meeting = { ...plan, travelDestinationId: 'station' }
    assert.deepEqual(getTravelTarget(meeting), {
        place: plan.meetingPlace,
        id: 'station',
        at: plan.meetingAt,
        meeting: true,
    })
    const manual = { placeName: '门口' }
    assert.deepEqual(getTravelTarget({ ...meeting, meetingAt: null, meetingPlace: manual }), {
        place: manual,
        id: 'station',
        at: plan.mealAt,
        meeting: true,
    })
    assert.deepEqual(getTravelTarget({ ...plan, meetingPlace: null }), {
        place: plan.mealPlace,
        id: 'restaurant',
        at: plan.mealAt,
        meeting: false,
    })
    assert.equal(getTravelTarget({ ...plan, mealPlace: null, meetingPlace: null }), null)
})

test('older servers estimate the meeting route without publishing a restaurant trip', async () => {
    const calls: RouteQuery[] = []
    const api = {
        async routes(query: RouteQuery) {
            calls.push(query)
            return [{ durationSeconds: 35.2, distanceMeters: 50 }]
        },
    } as Client
    const target = mobileTravel(api, plan, me)!
    const input = { origin: { latitude: 19, longitude: 110 }, mode: 'walking' as const }
    const saved = await target.api.shareTravelTime(plan.id, target.key, input)
    assert.deepEqual(calls, [{ ...input, destination: plan.meetingPlace!.coordinates }])
    assert.equal(saved[0]?.durationSeconds, 36)
    assert.ok(!JSON.stringify(saved).includes('origin'))
    const banner = mobileTravel(api, { ...plan, selectedOptionId: 'another' }, me)!
    assert.deepEqual(await banner.api.travelTimes(plan.id, banner.key), saved)
    const changed = mobileTravel(api, { ...plan, meetingPlace: { placeName: '手填' } }, me)!
    assert.deepEqual(await changed.api.travelTimes(plan.id, changed.key), [])
    await assert.rejects(
        changed.api.shareTravelTime(plan.id, changed.key, input),
        /destination_required/,
    )
    const deployed = mobileTravel(api, { ...plan, travelDestinationId: 'station' }, me)!
    assert.equal(deployed.api, api)
    assert.equal(deployed.key, 'station')
})

test('local meeting trips honor the selected route and fail if it disappears', async () => {
    const api = {
        async routes() {
            return [
                { routeId: 'a', durationSeconds: 120, distanceMeters: 300 },
                { routeId: 'b', durationSeconds: 240, distanceMeters: 500 },
            ]
        },
    } as unknown as Client
    const target = mobileTravel(api, plan, me)!
    const input = {
        origin: { latitude: 31.1, longitude: 121 },
        mode: 'walking' as const,
        routeId: 'b',
    }
    const saved = await target.api.shareTravelTime(plan.id, target.key, input)
    assert.equal(saved[0]?.durationSeconds, 240)
    await assert.rejects(
        target.api.shareTravelTime(plan.id, target.key, { ...input, routeId: 'c' }),
        /route_changed/,
    )
    assert.deepEqual(await target.api.travelTimes(plan.id, target.key), saved)
})
