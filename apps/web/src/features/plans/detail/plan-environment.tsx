import { Button } from '@heroui/react'
import { Footprints } from 'lucide-react'
import type { Client } from '@fan/client'
import type { PlanDetail } from '@fan/contracts'
import { usePlanEnvironment, usePlanWeather } from '@fan/hooks'
import { PlanWeather } from '../components/plan-weather'
import styles from './plan-detail.module.css'

export interface PlanEnvironmentProps {
    plan: PlanDetail
    api: Pick<Client, 'weather' | 'routes'>
    run: (task: () => Promise<void>) => void
}

export function PlanEnvironment({ plan, api, run }: PlanEnvironmentProps) {
    const weather = usePlanWeather(plan, api)
    const { canQueryRoute, routeInfo, queryWalkingRoute } = usePlanEnvironment(plan, api, run)

    if (!weather && !canQueryRoute) return null

    return (
        <section className={styles.section}>
            {weather && plan.mealAt && (
                <div className={styles.envResults}>
                    <PlanWeather weather={weather} mealAt={plan.mealAt} />
                </div>
            )}
            {canQueryRoute && (
                <div className={styles.actionRow}>
                    <Button size="sm" variant="secondary" onPress={queryWalkingRoute}>
                        <Footprints size={15} />
                        集合点步行路线
                    </Button>
                </div>
            )}
            {routeInfo && (
                <div className={styles.envItem}>
                    <Footprints size={15} className={styles.envIcon} aria-hidden="true" />
                    <span>{routeInfo}</span>
                </div>
            )}
        </section>
    )
}
