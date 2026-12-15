import test from 'node:test'
import assert from 'node:assert/strict'
import type { PlanDetail } from '@fan/contracts'
import { formatPlanTime, planCalendarEvent } from '@fan/core'

const plan: PlanDetail = {
    id: 'dinner',
    ownerId: 'owner',
    title: '跨年聚餐',
    status: 'confirmed',
    response: 'accepted',
    version: 1,
    timeZone: '+08:00',
    mealAt: '2030-12-31T23:30:00+08:00',
    mealPlace: { placeName: '小馆', address: '中山路 1 号' },
    meetingAt: null,
    meetingPlace: null,
    selectedOptionId: 'place',
    options: [],
    outcome: null,
}

test('only accepted members of a confirmed meal with a time and place can add it', () => {
    const excluded: Partial<PlanDetail>[] = [
        { status: 'draft' },
        { status: 'discussing' },
        { status: 'completed', outcome: 'completed' },
        { status: 'cancelled', outcome: 'cancelled' },
        { status: 'archived', outcome: 'completed' },
        { response: 'invited' },
        { mealPlace: null, meetingPlace: { placeName: '地铁站' } },
        { mealPlace: { placeName: ' ' } },
        { mealAt: null, meetingAt: plan.mealAt },
        { mealAt: 'invalid' },
    ]
    for (const patch of excluded) {
        assert.equal(planCalendarEvent({ ...plan, ...patch }), null, JSON.stringify(patch))
    }
})

test('calendar fields preserve the meal instant across offsets and the year boundary', () => {
    assert.deepEqual(planCalendarEvent(plan), {
        title: '跨年聚餐',
        location: '小馆（中山路 1 号）',
        startTime: Date.parse('2030-12-31T15:30:00Z'),
        endTime: Date.parse('2030-12-31T16:30:00Z'),
        notes: '',
    })
    const edited = planCalendarEvent({
        ...plan,
        mealAt: '2031-01-01T00:30:00+08:00',
        mealPlace: { placeName: '新餐厅' },
    })
    assert.equal(edited?.location, '新餐厅')
    assert.equal(edited?.startTime, Date.parse('2030-12-31T16:30:00Z'))
})

test('meeting details are optional notes and never replace the meal time or location', () => {
    const meetingAt = '2030-12-31T23:00:00+08:00'
    const meetingPlace = { placeName: '地铁站', address: '2 号口' }
    const time = formatPlanTime(meetingAt)
    assert.deepEqual(planCalendarEvent({ ...plan, meetingAt, meetingPlace }), {
        ...planCalendarEvent(plan),
        notes: `集合安排：${time} · 地铁站（2 号口）`,
    })
    assert.equal(planCalendarEvent({ ...plan, meetingAt })?.notes, `集合安排：${time}`)
    assert.equal(planCalendarEvent({ ...plan, meetingPlace })?.notes, '集合安排：地铁站（2 号口）')
})
