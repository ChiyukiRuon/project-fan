import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupPlans, planPermissions, upcoming } from '@fan/core'
import { demoClient, startDemo } from '../src/demo.ts'
import { clockTime, instantAt, zoneOffset } from '@fan/core'

test('offsets preserve local minutes across midnight and support existing named time zones', () => {
    const instant = instantAt('2099-01-02T00:15', '+05:45')
    assert.equal(instant, '2099-01-01T18:30:00.000Z')
    assert.equal(clockTime(instant, '+05:45'), '2099-01-02T00:15')
    assert.equal(clockTime(instant, '-03:30'), '2099-01-01T15:00')
    assert.equal(zoneOffset('America/New_York', '2026-07-10T00:00:00Z'), '-04:00')
    assert.equal(zoneOffset('America/New_York', '2026-01-10T00:00:00Z'), '-05:00')
})

test('shared client handles pending membership, concurrent updates and history', async (t) => {
    const app = await startDemo()
    t.after(() => app.close())
    const host = demoClient(app, 'demo0')
    const guest = demoClient(app, 'demo6')
    const { id: userId, displayName } = await guest.me()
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
    const groups = groupPlans(await host.plans())
    assert.ok(groups.owned.has(plan.id))
    assert.equal(upcoming(groups)?.id, groups.all.find((p) => p.status === 'confirmed')?.id)
    assert.equal(upcoming(groups, Infinity), undefined)
    assert.ok(groups.history.some((p) => p.id === plan.id))
    assert.ok(!groups.all.some((p) => p.id === plan.id))
})
