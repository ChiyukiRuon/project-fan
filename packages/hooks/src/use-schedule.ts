import { useState } from 'react'
import type { Place, PlanDetail } from '@fan/contracts'
import { clockTime, instantAt, offsetString, zoneOffset } from '@fan/core'

export function useSchedule(
    plan?: PlanDetail,
    offsetMinutes?: (zone: string, timestamp: number) => number,
) {
    const [initial] = useState(() => {
        const offset = plan
            ? zoneOffset(plan.timeZone, plan.mealAt ?? plan.meetingAt, offsetMinutes)
            : offsetString(-new Date().getTimezoneOffset())
        return {
            offset,
            meal: clockTime(plan?.mealAt, offset),
            meet: clockTime(plan?.meetingAt, offset),
        }
    })
    const [timeZone, setTimeZone] = useState(initial.offset)
    const [meal, setMeal] = useState(initial.meal)
    const [meet, setMeet] = useState(initial.meet)
    const [place, setPlace] = useState<Place | undefined>(plan?.meetingPlace ?? undefined)

    const zoneChanged = timeZone !== initial.offset
    const mealChanged = meal !== initial.meal || (zoneChanged && !!meal)
    const meetChanged = meet !== initial.meet || (zoneChanged && !!meet)
    const changed =
        zoneChanged || mealChanged || meetChanged || place !== (plan?.meetingPlace ?? undefined)

    const values = {
        timeZone,
        mealAt: instantAt(meal, timeZone),
        meetingAt: instantAt(meet, timeZone),
        meetingPlace: place,
    }

    const changes = {
        timeZone: zoneChanged || mealChanged || meetChanged ? timeZone : undefined,
        mealAt: mealChanged ? values.mealAt : undefined,
        meetingAt: meetChanged ? (values.meetingAt ?? null) : undefined,
        meetingPlace: place ?? null,
    }

    return {
        meal,
        setMeal,
        meet,
        setMeet,
        place,
        setPlace,
        timeZone,
        setTimeZone,
        values,
        changes,
        changed,
        invalidOrder: !!meal && meet > meal,
    }
}

export type ScheduleState = ReturnType<typeof useSchedule>
