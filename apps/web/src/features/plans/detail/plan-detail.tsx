import { useState } from 'react'
import { Button, Card, Typography } from '@heroui/react'
import { Check, X } from 'lucide-react'
import type { Client } from '@fan/client'
import type { MyProfile, PlanAction, PlanDetail as PlanDetailModel, Profile } from '@fan/contracts'
import { isPlanInProgress, planPermissions, resolveMemberName } from '@fan/core'
import { usePlanWeather, type UploadPlanPhoto } from '@fan/hooks'
import { ModalBody, ModalFooter } from '../../../ui'
import { PlanPhotos } from '../components/plan-photos'
import { PlanScheduleSummary } from '../components/plan-schedule-summary'
import { PlanWeather } from '../components/plan-weather'
import { StatusBadge } from '../components/status-badge'
import { PlaceVoting } from './place-voting'
import { PlanActions } from './plan-actions'
import { PlanEditModal } from './plan-edit-modal'
import { PlanHistory } from './plan-history'
import { PlanInviteModal } from './plan-invite-modal'
import { PlanMembers } from './plan-members'
import styles from './plan-detail.module.css'

export interface PlanDetailViewProps {
    plan: PlanDetailModel
    me: MyProfile
    friends: readonly Profile[]
    api: Client
    uploadPlanPhoto: UploadPlanPhoto
    onAct: (action: PlanAction) => Promise<boolean> | void
    onAddFriend: (userId: string) => Promise<void>
}

export function PlanDetailView({
    plan,
    me,
    friends,
    api,
    onAct,
    uploadPlanPhoto,
    onAddFriend,
}: PlanDetailViewProps) {
    const active = isPlanInProgress(plan)
    const can = planPermissions(plan, me.id)
    const weather = usePlanWeather(plan, api)
    const [editOpen, setEditOpen] = useState(false)
    const [inviteOpen, setInviteOpen] = useState(false)
    const resolveName = (userId: string) => resolveMemberName(userId, me, friends, plan.members)

    return (
        <>
            <ModalBody>
                <div className={styles.root}>
                    <div className={styles.heroHeader}>
                        <div className={styles.titleRow}>
                            <Typography.Heading level={3} className={styles.title}>
                                {plan.title}
                            </Typography.Heading>
                            <StatusBadge status={plan.status} active={active} />
                        </div>
                        <span className={styles.host}>{resolveName(plan.ownerId)} 发起</span>
                    </div>

                    <PlanScheduleSummary plan={plan} />

                    {weather && plan.mealAt && (
                        <div className={styles.weather}>
                            <PlanWeather weather={weather} mealAt={plan.mealAt} />
                        </div>
                    )}

                    {plan.response === 'accepted' && (can.uploadPhoto || !!plan.photos?.length) && (
                        <PlanPhotos
                            plan={plan}
                            upload={can.uploadPhoto ? uploadPlanPhoto : undefined}
                            resolveName={resolveName}
                        />
                    )}

                    <PlanMembers
                        plan={plan}
                        me={me}
                        friends={friends}
                        api={api}
                        onAddFriend={onAddFriend}
                    />

                    {!plan.mealPlace && (
                        <PlaceVoting plan={plan} can={can} api={api} onAct={onAct} />
                    )}

                    <PlanHistory plan={plan} resolveName={resolveName} />
                </div>
            </ModalBody>

            {can.respond && (
                <ModalFooter>
                    <Card variant="secondary" className={styles.respondCard}>
                        <span className={styles.respondHint}>你收到了这场饭局的邀请</span>
                        <div className={styles.actionRow}>
                            <Button
                                variant="secondary"
                                onPress={() => onAct({ kind: 'respond', response: 'declined' })}
                            >
                                <X size={16} />
                                拒绝
                            </Button>
                            <Button
                                onPress={() => onAct({ kind: 'respond', response: 'accepted' })}
                            >
                                <Check size={16} />
                                接受邀请
                            </Button>
                        </div>
                    </Card>
                </ModalFooter>
            )}

            <PlanActions
                can={can}
                onAct={onAct}
                onEdit={() => setEditOpen(true)}
                onInvite={() => setInviteOpen(true)}
            />

            <PlanEditModal
                open={editOpen}
                plan={plan}
                can={can}
                api={api}
                onAct={onAct}
                onClose={() => setEditOpen(false)}
            />

            <PlanInviteModal
                open={inviteOpen}
                plan={plan}
                friends={friends}
                allowReset={can.edit}
                api={api}
                onInviteFriends={(inviteeIds) => onAct({ kind: 'invite', inviteeIds })}
                onClose={() => setInviteOpen(false)}
            />
        </>
    )
}
