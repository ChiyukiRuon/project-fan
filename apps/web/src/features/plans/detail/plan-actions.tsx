import { useState } from 'react'
import { Button } from '@heroui/react'
import { Archive, Ban, CheckCheck } from 'lucide-react'
import type { PlanAction } from '@fan/contracts'
import type { ConfirmRequest, PlanActionsProps } from '@fan/core'
import { ConfirmDialog } from '../../../ui'
import styles from './plan-detail.module.css'

interface PendingAction {
    request: ConfirmRequest
    action: PlanAction
}

export function PlanActions({ can, onAct }: PlanActionsProps) {
    const [pending, setPending] = useState<PendingAction | null>(null)

    if (!can.complete && !can.edit && !can.archive) return null

    return (
        <>
            <div className={styles.footerActions}>
                {can.complete && (
                    <Button
                        onPress={() =>
                            setPending({
                                request: {
                                    title: '标记饭局已完成',
                                    description: '标记完成后，这场饭局会移入历史记录中。',
                                    confirmLabel: '标记完成',
                                    tone: 'primary',
                                },
                                action: { kind: 'transition', status: 'completed' },
                            })
                        }
                    >
                        <CheckCheck size={16} />
                        标记完成
                    </Button>
                )}

                {can.edit && (
                    <Button
                        variant="danger-soft"
                        onPress={() =>
                            setPending({
                                request: {
                                    title: '取消饭局',
                                    description: '确定取消这场饭局？取消后所有邀请和待发提醒将失效。',
                                    confirmLabel: '取消饭局',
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

                {can.archive && (
                    <Button
                        variant="secondary"
                        onPress={() => onAct({ kind: 'transition', status: 'archived' })}
                    >
                        <Archive size={16} />
                        归档
                    </Button>
                )}
            </div>

            <ConfirmDialog
                request={pending?.request ?? null}
                onCancel={() => setPending(null)}
                onConfirm={() => {
                    if (pending) onAct(pending.action)
                    setPending(null)
                }}
            />
        </>
    )
}
