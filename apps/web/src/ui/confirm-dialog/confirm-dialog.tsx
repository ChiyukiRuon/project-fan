import { Button, Typography } from '@heroui/react'
import { useState } from 'react'
import type { ConfirmRequest } from '@fan/core'
import { ModalBody, ModalFooter, ModalSheet } from '../modal-sheet/modal-sheet'
import styles from './confirm-dialog.module.css'

export interface ConfirmDialogProps {
    request: ConfirmRequest | null
    onCancel: () => void
    onConfirm: () => void
}

export function ConfirmDialog({
    request: currentRequest,
    onCancel,
    onConfirm,
}: ConfirmDialogProps) {
    // Keep the last message visible until the exit animation finishes.
    const [request, setRequest] = useState(currentRequest)
    if (currentRequest && currentRequest !== request) setRequest(currentRequest)
    if (!request) return null
    const danger = request.tone === 'danger'
    const confirm = (
        <Button variant={danger ? 'danger' : 'primary'} onPress={onConfirm}>
            {request.confirmLabel}
        </Button>
    )
    return (
        <ModalSheet
            open={Boolean(currentRequest)}
            title={request.title}
            size="sm"
            desktopPlacement="center"
            onClose={onCancel}
        >
            <ModalBody>
                <Typography.Paragraph className={styles.description}>
                    {request.description}
                </Typography.Paragraph>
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
