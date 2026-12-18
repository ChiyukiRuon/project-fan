import { AvatarGroup, Button, Card } from '@heroui/react'
import type { ComponentPropsWithRef } from 'react'
import { ChevronRight, Clock3, MapPin } from 'lucide-react'
import { isPlanInProgress, formatPlanTime, getPlanPlaceText, type PlanCardProps } from '@fan/core'
import { Avatar } from '../../../ui'
import { PlanCardMap, type CardMapLoader } from './plan-card-map'
import { StatusBadge } from './status-badge'
import styles from './plan-card.module.css'

interface WebPlanCardProps extends PlanCardProps {
    loadMap: CardMapLoader
}

// Keep the contents of the full-card button phrasing elements.
function renderSpan(props: ComponentPropsWithRef<'span'>) {
    return <span {...props} />
}

export function PlanCard({ plan, role, onOpen, loadMap }: WebPlanCardProps) {
    const center = plan.mealPlace?.coordinates
    return (
        <Card className={styles.card}>
            <Button variant="ghost" className={styles.open} onPress={() => onOpen(plan.id)}>
                {center && (
                    <PlanCardMap
                        key={center.longitude + ',' + center.latitude}
                        center={center}
                        loadMap={loadMap}
                    />
                )}
                <Card.Header<'span'> render={renderSpan} className={styles.head}>
                    <strong className={styles.title}>{plan.title}</strong>
                    <StatusBadge status={plan.status} active={isPlanInProgress(plan)} />
                </Card.Header>

                <Card.Content<'span'> render={renderSpan} className={styles.meta}>
                    <span className={styles.metaRow}>
                        <Clock3 size={15} className={styles.metaIcon} aria-hidden="true" />
                        <span className={styles.metaText}>{formatPlanTime(plan.mealAt)}</span>
                    </span>
                    <span className={styles.metaRow}>
                        <MapPin size={15} className={styles.metaIcon} aria-hidden="true" />
                        <span className={styles.metaText}>{getPlanPlaceText(plan)}</span>
                    </span>
                </Card.Content>

                <Card.Footer<'span'> render={renderSpan} className={styles.footer}>
                    <span className={styles.participants}>
                        <AvatarGroup<'span'> render={renderSpan} size="sm">
                            {plan.participants?.slice(0, 4).map((name, index) => (
                                <Avatar
                                    key={index}
                                    name={name}
                                    avatarUrl={plan.participantAvatarUrls?.[index]}
                                    size="sm"
                                    className={styles.avatar}
                                />
                            ))}
                        </AvatarGroup>
                        {plan.participants && (
                            <span className={styles.count}>{plan.participants.length} 人</span>
                        )}
                    </span>
                    <span className={styles.role}>
                        {role}
                        <ChevronRight size={15} aria-hidden="true" />
                    </span>
                </Card.Footer>
            </Button>
        </Card>
    )
}
