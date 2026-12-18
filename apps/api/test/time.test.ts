import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
    clockTime,
    formatDepartureTime,
    formatPlanTime,
    formatTravelDuration,
    formatRouteDuration,
    formatWeatherDate,
    instantAt,
    zoneOffset,
} from '@fan/core'

test('runtimes without Intl use the native offset only for named time zones', () => {
    const original = globalThis.Intl
    const instant = '2026-07-01T16:15:00Z'
    try {
        Reflect.set(globalThis, 'Intl', undefined)
        assert.match(formatPlanTime(instant), /^\d+月\d+日 周. \d\d:\d\d$/)
        assert.equal(formatWeatherDate(instant), '2026-07-02')
        assert.equal(
            zoneOffset('+05:30', instant, () => 0),
            '+05:30',
        )
        const offset = zoneOffset('America/New_York', instant, (zone, timestamp) => {
            assert.equal(zone, 'America/New_York')
            assert.equal(timestamp, Date.parse(instant))
            return -240
        })
        assert.equal(offset, '-04:00')
    } finally {
        Reflect.set(globalThis, 'Intl', original)
    }
})

test('recommended departure uses the local clock and includes the date across midnight', () => {
    const previous = process.env.TZ
    try {
        process.env.TZ = 'Asia/Hong_Kong'
        assert.equal(formatDepartureTime('2027-01-01T19:00:00+08:00', 1500), '18:35')
        assert.equal(formatDepartureTime('2027-01-01T19:00:00+08:00', 1501), '18:34')
        const meal = '2027-01-01T00:10:00+08:00'
        assert.equal(formatDepartureTime(meal, 1200), '12月31日 23:50')
        process.env.TZ = 'America/New_York'
        assert.equal(formatDepartureTime(meal, 1200), '10:50')
        assert.equal(formatTravelDuration(1501), '约 26 分钟')
        assert.equal(formatTravelDuration(45), '不到 1 分钟')
        assert.equal(formatRouteDuration(45), '不到 1 分钟')
        assert.equal(formatRouteDuration(1501), '26分钟')
        assert.equal(formatRouteDuration(3599), '1小时')
        assert.equal(formatRouteDuration(13080), '3小时38分钟')
    } finally {
        if (previous === undefined) delete process.env.TZ
        else process.env.TZ = previous
    }
})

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
