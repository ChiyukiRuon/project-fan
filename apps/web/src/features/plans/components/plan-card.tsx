import { ChevronRight, Clock3, MapPin } from 'lucide-react'
import { formatPlanTime, getPlanPlaceText, type PlanCardProps } from '@fan/core'
import { Avatar } from '../../../ui'
import { PlanCardMap, type CardMapLoader } from './plan-card-map'
import { StatusBadge } from './status-badge'
import styles from './plan-card.module.css'

interface WebPlanCardProps extends PlanCardProps {
    loadMap: CardMapLoader
}

export function PlanCard({ plan, role, onOpen, loadMap }: WebPlanCardProps) {
    const center = plan.mealPlace?.coordinates
    return (
        <button type="button" className={styles.card} onClick={() => onOpen(plan.id)}>
            {center && (
                <PlanCardMap
                    key={center.longitude + ',' + center.latitude}
                    center={center}
                    loadMap={loadMap}
                />
            )}
            <div className={styles.head}>
                <strong className={styles.title}>{plan.title}</strong>
                <StatusBadge status={plan.status} />
            </div>

            <div className={styles.meta}>
                <span className={styles.metaRow}>
                    <Clock3 size={15} className={styles.metaIcon} aria-hidden="true" />
                    <span className={styles.metaText}>{formatPlanTime(plan.mealAt)}</span>
                </span>
                <span className={styles.metaRow}>
                    <MapPin size={15} className={styles.metaIcon} aria-hidden="true" />
                    <span className={styles.metaText}>{getPlanPlaceText(plan)}</span>
                </span>
            </div>

            <div className={styles.footer}>
                <div className={styles.participants}>
                    {plan.participants?.slice(0, 4).map((name, index) => (
                        <Avatar
                            key={index}
                            name={name}
                            avatarUrl={plan.participantAvatarUrls?.[index]}
                            size="sm"
                            className={styles.avatar}
                        />
                    ))}
                    {plan.participants && (
                        <span className={styles.count}>{plan.participants.length} 人</span>
                    )}
                </div>
                <span className={styles.role}>
                    {role}
                    <ChevronRight size={15} aria-hidden="true" />
                </span>
            </div>
        </button>
    )
}
