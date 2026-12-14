import { Modal, Spinner } from '@heroui/react'
import type { ReactNode } from 'react'
import { useDelayedFlag } from '../use-delayed-flag'
import styles from './modal-sheet.module.css'

export interface ModalSheetProps {
    open: boolean
    title: string
    busy?: boolean
    onClose: () => void
    size?: 'compact' | 'sm' | 'md' | 'lg' | 'xl'
    desktopPlacement?: 'top' | 'center'
    children: ReactNode
}

export function ModalSheet({
    open,
    title,
    busy,
    onClose,
    size = 'md',
    desktopPlacement = 'top',
    children,
}: ModalSheetProps) {
    const showBusy = useDelayedFlag(Boolean(busy))

    return (
        <Modal.Backdrop
            className={styles.backdrop}
            isOpen={open}
            onOpenChange={(next) => {
                if (!next) onClose()
            }}
            variant="blur"
        >
            <Modal.Container placement="auto" size="lg" className={styles.container}>
                <Modal.Dialog
                    className={[styles.sheet, styles[size]].join(' ')}
                    data-desktop-placement={desktopPlacement}
                >
                    <span className={styles.handle} aria-hidden="true" />
                    <Modal.Header className={styles.header}>
                        <div className={styles.heading}>
                            <Modal.Heading className={styles.title}>{title}</Modal.Heading>
                            {showBusy && (
                                <Spinner className={styles.busy} size="sm" aria-label="处理中" />
                            )}
                        </div>
                        <Modal.CloseTrigger aria-label="关闭" className={styles.close} />
                    </Modal.Header>
                    {children}
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    )
}

export function ModalBody({ children }: { children: ReactNode }) {
    return <Modal.Body className={styles.body}>{children}</Modal.Body>
}

export function ModalFooter({ children }: { children: ReactNode }) {
    return <Modal.Footer className={styles.footer}>{children}</Modal.Footer>
}
