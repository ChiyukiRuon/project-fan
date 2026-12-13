import { lazy, Suspense, type ComponentProps } from 'react'
import { Button, Spinner } from '@heroui/react'
import type { PlaceClient } from '@fan/client'
import type { PlanAction, PlanDetail } from '@fan/contracts'
import { useSchedule } from '@fan/hooks'
import styles from './schedule.module.css'

const LazyScheduleFields = lazy(() => import('./schedule-fields'))

export function ScheduleFields(props: ComponentProps<typeof LazyScheduleFields>) {
    return (
        <Suspense
            fallback={
                <div className={styles.loading}>
                    <Spinner aria-label="加载时间设置" />
                </div>
            }
        >
            <LazyScheduleFields {...props} />
        </Suspense>
    )
}

export interface ScheduleEditorProps {
    api: PlaceClient
    plan: PlanDetail
    onSave: (action: Extract<PlanAction, { kind: 'setSchedule' }>) => void
}

export function ScheduleEditor({ api, plan, onSave }: ScheduleEditorProps) {
    const schedule = useSchedule(plan)
    return (
        <div className={styles.stack}>
            <ScheduleFields api={api} plan={plan} schedule={schedule} />
            <Button
                fullWidth
                isDisabled={
                    !schedule.changed ||
                    schedule.invalidOrder ||
                    (Boolean(plan.mealAt) && !schedule.meal)
                }
                onPress={() => onSave({ kind: 'setSchedule', ...schedule.changes })}
            >
                保存安排
            </Button>
        </div>
    )
}
