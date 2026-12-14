import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateAction, validateSchedule } from '../src/modules/plans/rules.ts'

test('meeting and meal times are compared as instants across different offsets', () => {
    const meal = '2030-01-02T00:00:00+08:00'
    validateSchedule(null, meal)
    validateSchedule('2030-01-01T16:00:00Z', meal)
    assert.throws(() => validateSchedule('2030-01-01T16:01:00Z', meal), {
        statusCode: 400,
        message: 'meeting_after_meal',
    })
})

test('an accepted guest can open discussion but cannot cancel the plan', () => {
    const plan = {
        ownerId: 'host',
        response: 'accepted',
        status: 'draft',
        version: 2,
        outcome: null,
        selectedOptionId: null,
    } as const
    const discuss = { kind: 'transition', version: 2, status: 'discussing' } as const
    validateAction(plan, 'guest', discuss)
    assert.throws(() => validateAction({ ...plan, response: 'invited' }, 'guest', discuss), {
        statusCode: 403,
        message: 'accept_first',
    })
    assert.throws(() => validateAction(plan, 'guest', { ...discuss, status: 'cancelled' }), {
        statusCode: 403,
        message: 'owner_required',
    })
    assert.throws(
        () => validateAction({ ...plan, selectedOptionId: 'restaurant' }, 'guest', discuss),
        {
            statusCode: 409,
            message: 'place_already_set',
        },
    )
})
