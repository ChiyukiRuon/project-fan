import { Button } from '@heroui/react'
import type { ConfirmRequest } from '@fan/core'
import { ModalBody, ModalFooter, ModalSheet } from '../modal-sheet/modal-sheet'
import styles from './confirm-dialog.module.css'

export interface ConfirmDialogProps {
    request: ConfirmRequest | null
    onCancel: () => void
    onConfirm: () => void
}

export function ConfirmDialog({ request, onCancel, onConfirm }: ConfirmDialogProps) {
    if (!request) return null
    const danger = request.tone === 'danger'
    const confirm = (
        <Button variant={danger ? 'danger' : 'primary'} onPress={onConfirm}>
            {request.confirmLabel}
        </Button>
    )
    return (
        <ModalSheet open title={request.title} size="sm" onClose={onCancel}>
            <ModalBody>
                <p className={styles.description}>{request.description}</p>
            </ModalBody>
            <ModalFooter>
                <div className={styles.actions}>
                    {danger && confirm}
                    <Button className={styles.cancel} variant="ghost" onPress={onCancel}>
                        取消
                    </Button>
                    {!danger && confirm}
                </div>
            </ModalFooter>
        </ModalSheet>
    )
}
