import { Button } from '@heroui/react'
import { Check, X } from 'lucide-react'
import type { Client } from '@fan/client'
import type { PlanAction, PlanDetail as PlanDetailModel, Profile } from '@fan/contracts'
import { planPermissions, resolveMemberName } from '@fan/core'
import { Disclosure } from '../../../ui'
import { ShareLink } from '../../invitations'
import { PlanScheduleSummary } from '../components/plan-schedule-summary'
import { StatusBadge } from '../components/status-badge'
import { ScheduleEditor } from '../schedule/schedule-editor'
import { PlaceVoting } from './place-voting'
import { PlanActions } from './plan-actions'
import { PlanEnvironment } from './plan-environment'
import { PlanHistory } from './plan-history'
import { PlanMembers } from './plan-members'
import styles from './plan-detail.module.css'

export interface PlanDetailViewProps {
    plan: PlanDetailModel
    me: Profile
    friends: readonly Profile[]
    api: Client
    onAct: (action: PlanAction) => Promise<boolean> | void
    run: (task: () => Promise<void>) => void
}

export function PlanDetailView({ plan, me, friends, api, onAct, run }: PlanDetailViewProps) {
    const can = planPermissions(plan, me.id)
    const placeVoting = <PlaceVoting plan={plan} can={can} api={api} onAct={onAct} />
    const resolveName = (userId: string) => resolveMemberName(userId, me, friends)

    return (
        <div className={styles.root}>
            <div className={styles.heroHeader}>
                <div className={styles.titleRow}>
                    <h3 className={styles.title}>{plan.title}</h3>
                    <StatusBadge status={plan.status} />
                </div>
                <span className={styles.host}>{resolveName(plan.ownerId)} 发起</span>
            </div>

            <PlanScheduleSummary plan={plan} />

            <PlanEnvironment
                key={JSON.stringify([plan.selectedOptionId, plan.mealAt, plan.meetingPlace?.coordinates])}
                plan={plan}
                api={api}
                run={run}
            />

            {can.respond && (
                <div className={styles.respondCard}>
                    <span className={styles.respondHint}>你收到了这场饭局的邀请</span>
                    <div className={styles.actionRow}>
                        <Button onPress={() => onAct({ kind: 'respond', response: 'accepted' })}>
                            <Check size={16} />
                            接受邀请
                        </Button>
                        <Button
                            variant="secondary"
                            onPress={() => onAct({ kind: 'respond', response: 'declined' })}
                        >
                            <X size={16} />
                            拒绝
                        </Button>
                    </div>
                </div>
            )}

            {plan.mealPlace ? (
                can.confirm && (
                    <Disclosure key={plan.selectedOptionId} title="修改用餐地点">
                        {placeVoting}
                    </Disclosure>
                )
            ) : (
                placeVoting
            )}

            {can.edit && (
                <Disclosure title="修改时间与集合安排">
                    <ScheduleEditor key={plan.version} api={api} plan={plan} onSave={onAct} />
                </Disclosure>
            )}

            <PlanMembers
                plan={plan}
                can={can}
                friends={friends}
                resolveName={resolveName}
                onAct={onAct}
                shareSlot={
                    <ShareLink planId={plan.id} api={api} run={run} allowReset={can.edit} />
                }
            />

            <PlanHistory plan={plan} resolveName={resolveName} />

            <PlanActions can={can} onAct={onAct} />
        </div>
    )
}
