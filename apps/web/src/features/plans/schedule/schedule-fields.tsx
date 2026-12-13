import { I18nProvider } from 'react-aria-components'
import type { PlaceClient } from '@fan/client'
import type { PlanDetail } from '@fan/contracts'
import type { ScheduleState } from '@fan/hooks'
import { Disclosure } from '../../../ui'
import { PlaceField } from '../../places'
import { ScheduleTimeInput } from './schedule-time-input'
import { TimeZoneSelect } from './time-zone-select'
import styles from './schedule.module.css'

export interface ScheduleFieldsProps {
    api: PlaceClient
    schedule: ScheduleState
    plan?: PlanDetail
}

export default function ScheduleFields({ api, schedule, plan }: ScheduleFieldsProps) {
    const { meal, setMeal, meet, setMeet, place, setPlace, timeZone, setTimeZone } = schedule
    const meetingTime = (
        <ScheduleTimeInput
            label="集合时间"
            max={meal || undefined}
            value={meet}
            onChange={setMeet}
        />
    )
    const meetingPlace = <PlaceField label="集合地点" api={api} value={place} onChange={setPlace} />
    return (
        <I18nProvider locale="zh-CN">
            <div className={styles.stack}>
                <TimeZoneSelect value={timeZone} onChange={setTimeZone} />
                <ScheduleTimeInput
                    label="用餐时间"
                    required={Boolean(plan?.mealAt)}
                    value={meal}
                    onChange={setMeal}
                />
                {plan ? (
                    <>
                        {meetingPlace}
                        {meetingTime}
                    </>
                ) : (
                    <Disclosure title="集合安排">
                        {meetingTime}
                        {meetingPlace}
                    </Disclosure>
                )}
            </div>
        </I18nProvider>
    )
}
