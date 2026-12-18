import { useMemo } from 'react'
import { Button } from '@heroui/react'
import type { UploadPlanPhoto } from '@fan/hooks'
import type { Client } from '@fan/client'
import { History, Inbox, Plus, Utensils } from 'lucide-react'
import {
    EMPTY_SECTION_COPY,
    getPlanRole,
    getPlansForSection,
    upcoming,
    type PlanListProps,
} from '@fan/core'
import { EmptyState } from '../../ui'
import { PlanCard } from './components/plan-card'
import { createCardMapLoader } from './components/plan-card-map'
import { UpcomingBanner } from './components/upcoming-banner'
import styles from './plans-view.module.css'

const EMPTY_ICONS = {
    home: Utensils,
    pending: Inbox,
    history: History,
} as const

interface WebPlanListProps extends PlanListProps {
    api: Pick<Client, 'mapImage' | 'weather' | 'travelTimes'>
    userId?: string
    uploadPlanPhoto: UploadPlanPhoto
}

export function PlansView({
    api,
    uploadPlanPhoto,
    userId,
    groups,
    section,
    onOpen,
    onCreateNew,
}: WebPlanListProps) {
    const loadMap = useMemo(() => createCardMapLoader(api), [api])
    const nextPlan = section === 'home' ? upcoming(groups) : undefined
    const plans = getPlansForSection(groups, section)
    const list = nextPlan ? plans.filter((plan) => plan.id !== nextPlan.id) : plans
    const EmptyIcon = EMPTY_ICONS[section]
    const emptyCopy = EMPTY_SECTION_COPY[section]

    return (
        <div className={styles.root}>
            {section === 'home' && (
                <UpcomingBanner
                    next={nextPlan}
                    uploadPlanPhoto={uploadPlanPhoto}
                    userId={userId}
                    api={api}
                    loadMap={loadMap}
                    onPress={() => (nextPlan ? onOpen(nextPlan.id) : onCreateNew?.())}
                />
            )}

            {list.length > 0 ? (
                <section className={styles.grid} aria-label="饭局列表">
                    {list.map((plan) => (
                        <PlanCard
                            key={plan.id}
                            plan={plan}
                            loadMap={loadMap}
                            role={getPlanRole(plan, section, groups.owned)}
                            onOpen={onOpen}
                        />
                    ))}
                </section>
            ) : nextPlan ? null : (
                <EmptyState
                    icon={<EmptyIcon size={24} />}
                    title={emptyCopy.title}
                    description={emptyCopy.description}
                    action={
                        section === 'home' && onCreateNew ? (
                            <Button onPress={onCreateNew}>
                                <Plus size={17} />
                                发起饭局
                            </Button>
                        ) : undefined
                    }
                />
            )}
        </div>
    )
}
