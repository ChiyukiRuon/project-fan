import { Button, Typography } from '@heroui/react'
import { useState } from 'react'
import type { ConfirmRequest } from '@fan/core'
import { ErrorBanner } from '../error-banner/error-banner'
import { ModalBody, ModalFooter, ModalSheet } from '../modal-sheet/modal-sheet'
import { useDelayedFlag } from '../use-delayed-flag'
import styles from './confirm-dialog.module.css'

export interface ConfirmDialogProps {
    request: ConfirmRequest | null
    busy?: boolean
    error?: string
    onCancel: () => void
    onConfirm: () => void
}

export function ConfirmDialog({
    request: currentRequest,
    busy,
    error,
    onCancel,
    onConfirm,
}: ConfirmDialogProps) {
    // Keep the last message visible until the exit animation finishes.
    const [request, setRequest] = useState(currentRequest)
    const showBusy = useDelayedFlag(Boolean(busy))
    if (currentRequest && currentRequest !== request) setRequest(currentRequest)
    if (!request) return null
    const danger = request.tone === 'danger'
    function cancel() {
        if (!busy) onCancel()
    }

    const confirm = (
        <Button
            variant={danger ? 'danger' : 'primary'}
            isDisabled={showBusy}
            onPress={() => {
                if (!busy) onConfirm()
            }}
        >
            {request.confirmLabel}
        </Button>
    )
    return (
        <ModalSheet
            open={Boolean(currentRequest)}
            title={request.title}
            size="sm"
            desktopPlacement="center"
            busy={busy}
            onClose={cancel}
        >
            <ModalBody>
                <Typography.Paragraph className={styles.description}>
                    {request.description}
                </Typography.Paragraph>
                {error && <ErrorBanner message={error} />}
            </ModalBody>
            <ModalFooter>
                <div className={styles.actions}>
                    {danger && confirm}
                    <Button
                        className={styles.cancel}
                        variant="ghost"
                        isDisabled={showBusy}
                        onPress={cancel}
                    >
                        取消
                    </Button>
                    {!danger && confirm}
                </div>
            </ModalFooter>
        </ModalSheet>
    )
}
