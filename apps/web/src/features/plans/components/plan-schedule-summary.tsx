import { Card } from '@heroui/react'
import { Clock3, Flag, Utensils } from 'lucide-react'
import { formatPlanTime, type PlanScheduleSummaryProps } from '@fan/core'
import styles from './plan-schedule-summary.module.css'

export function PlanScheduleSummary({ plan }: PlanScheduleSummaryProps) {
    const hasMeeting = Boolean(plan.meetingPlace || plan.meetingAt)
    return (
        <Card variant="secondary" className={styles.card}>
            {hasMeeting && (
                <div className={styles.row}>
                    <span className={styles.iconWrap} aria-hidden="true">
                        <Flag size={16} />
                    </span>
                    <div className={styles.info}>
                        <span className={styles.label}>集合安排</span>
                        {plan.meetingPlace?.placeName && (
                            <span className={styles.primary}>{plan.meetingPlace.placeName}</span>
                        )}
                        {plan.meetingPlace?.address && (
                            <span className={styles.secondary}>{plan.meetingPlace.address}</span>
                        )}
                        <span className={styles.time}>
                            <Clock3 size={13} aria-hidden="true" />
                            {formatPlanTime(plan.meetingAt)}
                        </span>
                    </div>
                </div>
            )}

            <div className={styles.row}>
                <span className={styles.iconWrap} aria-hidden="true">
                    <Utensils size={16} />
                </span>
                <div className={styles.info}>
                    <span className={styles.label}>用餐安排</span>
                    <span className={styles.primary}>
                        {plan.mealPlace?.placeName ?? '地点待定'}
                    </span>
                    {plan.mealPlace?.address && (
                        <span className={styles.secondary}>{plan.mealPlace.address}</span>
                    )}
                    <span className={styles.time}>
                        <Clock3 size={13} aria-hidden="true" />
                        {formatPlanTime(plan.mealAt)}
                    </span>
                </div>
            </div>
        </Card>
    )
}
