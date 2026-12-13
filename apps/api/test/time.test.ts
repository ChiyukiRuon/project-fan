import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clockTime, formatPlanTime, instantAt } from '@fan/core'

test('plan times follow the viewer’s time zone while editing preserves the selected offset', () => {
    const previous = process.env.TZ
    try {
        const instant = instantAt('2026-01-02T01:15', '+09:00')
        assert.ok(instant)
        process.env.TZ = 'Asia/Hong_Kong'
        assert.equal(formatPlanTime(instant), '1月2日 周五 00:15')
        process.env.TZ = 'America/New_York'
        assert.equal(formatPlanTime(instant), '1月1日 周四 11:15')
        assert.equal(formatPlanTime('2026-07-01T16:15:00Z'), '7月1日 周三 12:15')
        assert.equal(clockTime(instant, '+09:00'), '2026-01-02T01:15')
        assert.equal(formatPlanTime(null), '时间待定')
    } finally {
        if (previous === undefined) delete process.env.TZ
        else process.env.TZ = previous
    }
})
