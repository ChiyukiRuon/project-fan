import type { Place, PlanDetail } from '@fan/contracts'
import { formatPlanTime } from './time.ts'

export interface PlanCalendarEvent {
    title: string
    location: string
    startTime: number
    endTime: number
    notes: string
}

function locationText(place: Place) {
    const name = place.placeName.trim()
    const address = place.address?.trim()
    return address && address !== name ? `${name}（${address}）` : name
}

export function planCalendarEvent(plan: PlanDetail): PlanCalendarEvent | null {
    if (
        plan.status !== 'confirmed' ||
        plan.outcome ||
        plan.response !== 'accepted' ||
        !plan.mealPlace?.placeName.trim() ||
        !plan.mealAt
    )
        return null

    const startTime = Date.parse(plan.mealAt)
    if (!Number.isFinite(startTime)) return null
    const meeting = [
        plan.meetingAt && Number.isFinite(Date.parse(plan.meetingAt))
            ? formatPlanTime(plan.meetingAt)
            : '',
        plan.meetingPlace && locationText(plan.meetingPlace),
    ].filter(Boolean)

    return {
        title: plan.title,
        location: locationText(plan.mealPlace),
        startTime,
        endTime: startTime + 60 * 60 * 1000,
        notes: meeting.length ? `集合安排：${meeting.join(' · ')}` : '',
    }
}
