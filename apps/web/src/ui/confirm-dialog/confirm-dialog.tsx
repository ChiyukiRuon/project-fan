import { Button } from '@heroui/react'
import type { ConfirmRequest } from '@fan/core'
import { ModalSheet } from '../modal-sheet/modal-sheet'
import styles from './confirm-dialog.module.css'

export interface ConfirmDialogProps {
    request: ConfirmRequest | null
    onCancel: () => void
    onConfirm: () => void
}

export function ConfirmDialog({ request, onCancel, onConfirm }: ConfirmDialogProps) {
    if (!request) return null
    return (
        <ModalSheet open title={request.title} size="sm" onClose={onCancel}>
            <div className={styles.content}>
                <p className={styles.description}>{request.description}</p>
                <div className={styles.actions}>
                    <Button variant="ghost" onPress={onCancel}>
                        取消
                    </Button>
                    <Button
                        variant={request.tone === 'danger' ? 'danger' : 'primary'}
                        onPress={onConfirm}
                    >
                        {request.confirmLabel}
                    </Button>
                </div>
            </div>
        </ModalSheet>
    )
}
