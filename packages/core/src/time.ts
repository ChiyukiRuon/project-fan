// Fixed offsets are stored as ±HH:MM. Existing plans can still use IANA zones.
export function offsetString(minutes: number) {
    const magnitude = Math.abs(minutes)
    return (
        (minutes < 0 ? '-' : '+') +
        String(Math.floor(magnitude / 60)).padStart(2, '0') +
        ':' +
        String(magnitude % 60).padStart(2, '0')
    )
}

export function zoneOffset(
    zone: string,
    instant: string | null,
    offsetMinutes?: (zone: string, timestamp: number) => number,
) {
    if (/^[+-]\d\d:\d\d$/.test(zone)) return zone
    const date = instant ? new Date(instant) : new Date()
    if (offsetMinutes) return offsetString(offsetMinutes(zone, date.getTime()))
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: zone,
        timeZoneName: 'longOffset',
    }).formatToParts(date)
    const label = parts.find((part) => part.type === 'timeZoneName')?.value
    return label?.slice(3) || '+00:00'
}

export function clockTime(instant: string | null | undefined, offset: string) {
    if (!instant) return ''
    const shift = -Date.parse('1970-01-01T00:00:00' + offset)
    return new Date(Date.parse(instant) + shift).toISOString().slice(0, 16)
}

export function instantAt(clock: string, offset: string) {
    return clock ? new Date(clock + offset).toISOString() : undefined
}

// 鸿蒙的 Hermes 未内置 Intl，按设备本地时间显示中文日期和 24 小时制时间。
function localClock(date: Date) {
    return (
        String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0')
    )
}

export function formatPlanTime(value: string | null) {
    if (!value) return '时间待定'
    const date = new Date(value)
    const weekday = '日一二三四五六'[date.getDay()]
    return `${date.getMonth() + 1}月${date.getDate()}日 周${weekday} ${localClock(date)}`
}

export function formatWeatherDate(instant: string) {
    if (typeof Intl === 'undefined') return clockTime(instant, '+08:00').slice(0, 10)
    return new Date(instant).toLocaleDateString('sv-SE', {
        timeZone: 'Asia/Shanghai',
    })
}

export function formatTravelDuration(seconds: number) {
    return seconds < 60 ? '不到 1 分钟' : '约 ' + Math.ceil(seconds / 60) + ' 分钟'
}

export function formatRouteDuration(seconds: number) {
    if (seconds < 60) return '不到 1 分钟'
    const minutes = Math.ceil(seconds / 60)
    const hours = Math.floor(minutes / 60)
    return (hours ? hours + '小时' : '') + (minutes % 60 ? (minutes % 60) + '分钟' : '')
}

export function formatDepartureTime(mealAt: string, durationSeconds: number) {
    const meal = new Date(mealAt)
    const departure = new Date(meal.getTime() - durationSeconds * 1000)
    const clock = localClock(departure)
    if (departure.toDateString() === meal.toDateString()) return clock
    return departure.getMonth() + 1 + '月' + departure.getDate() + '日 ' + clock
}

export const offsets = [
    ...Array.from({ length: 27 }, (_, i) => (i - 12) * 60),
    -570,
    -210,
    210,
    270,
    330,
    345,
    390,
    525,
    570,
    630,
    765,
    825,
]
    .sort((a, b) => a - b)
    .map(offsetString)
