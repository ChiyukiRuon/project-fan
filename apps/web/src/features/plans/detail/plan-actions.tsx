import { useState } from 'react'
import { Button } from '@heroui/react'
import { Archive, Ban, CheckCheck, Pencil, UserPlus } from 'lucide-react'
import type { PlanAction } from '@fan/contracts'
import type { ConfirmRequest, PlanActionsProps } from '@fan/core'
import { ConfirmDialog, ModalFooter } from '../../../ui'
import styles from './plan-detail.module.css'

interface PendingAction {
    request: ConfirmRequest
    action: PlanAction
}

export interface WebPlanActionsProps extends PlanActionsProps {
    onEdit?: () => void
    onInvite?: () => void
}

export function PlanActions({ can, onAct, onEdit, onInvite }: WebPlanActionsProps) {
    const [pending, setPending] = useState<PendingAction | null>(null)

    if (!can.complete && !can.edit && !can.invite && !can.archive) return null

    return (
        <ModalFooter>
            {can.edit && (
                <Button
                    className={styles.planAction}
                    variant="danger-soft"
                    onPress={() =>
                        setPending({
                            request: {
                                title: '取消饭局',
                                description: '确定取消这场饭局？取消后所有邀请和待发提醒将失效。',
                                confirmLabel: '确认取消',
                                tone: 'danger',
                            },
                            action: { kind: 'transition', status: 'cancelled' },
                        })
                    }
                >
                    <Ban size={16} />
                    取消饭局
                </Button>
            )}

            {can.edit && onEdit && (
                <Button className={styles.planAction} variant="secondary" onPress={onEdit}>
                    <Pencil size={16} />
                    编辑
                </Button>
            )}

            {can.invite && onInvite && (
                <Button className={styles.planAction} variant="secondary" onPress={onInvite}>
                    <UserPlus size={16} />
                    邀请
                </Button>
            )}

            {can.archive && (
                <Button
                    className={styles.planAction}
                    variant="secondary"
                    onPress={() => onAct({ kind: 'transition', status: 'archived' })}
                >
                    <Archive size={16} />
                    归档
                </Button>
            )}

            {can.complete && (
                <Button
                    className={styles.planAction}
                    onPress={() =>
                        setPending({
                            request: {
                                title: '标记饭局已结束',
                                description: '结束后，这场饭局会移入历史记录，归档前仍可补传照片。',
                                confirmLabel: '确认结束',
                                tone: 'primary',
                            },
                            action: { kind: 'transition', status: 'completed' },
                        })
                    }
                >
                    <CheckCheck size={16} />
                    已结束
                </Button>
            )}

            <ConfirmDialog
                request={pending?.request ?? null}
                onCancel={() => setPending(null)}
                onConfirm={() => {
                    if (pending) onAct(pending.action)
                    setPending(null)
                }}
            />
        </ModalFooter>
    )
}
