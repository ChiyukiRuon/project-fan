import { formatPlanEventAction, formatPlanTime, type PlanHistoryProps } from '@fan/core'
import { Disclosure } from '../../../ui'
import styles from './plan-detail.module.css'

export function PlanHistory({ plan, resolveName }: PlanHistoryProps) {
    if (!plan.history) return null

    const items = plan.history.slice().reverse()

    return (
        <Disclosure title="饭局动态" badge={`${items.length} 条`}>
            <ol className={styles.timeline}>
                {items.map((event) => (
                    <li className={styles.timelineItem} key={event.version}>
                        <span className={styles.timelineDot} aria-hidden="true" />
                        <div className={styles.timelineBody}>
                            <span className={styles.timelineEvent}>
                                <strong>{resolveName(event.actorId)}</strong>
                                {formatPlanEventAction(event, plan.members, resolveName)}
                            </span>
                            <span className={styles.timelineTime}>
                                {formatPlanTime(event.createdAt)}
                            </span>
                        </div>
                    </li>
                ))}
            </ol>
        </Disclosure>
    )
}
