import { Modal } from '@heroui/react'
import type { ReactNode } from 'react'
import styles from './modal-sheet.module.css'

export interface ModalSheetProps {
    open: boolean
    title: string
    onClose: () => void
    size?: 'compact' | 'sm' | 'md' | 'lg' | 'xl'
    desktopPlacement?: 'top' | 'center'
    children: ReactNode
}

export function ModalSheet({
    open,
    title,
    onClose,
    size = 'md',
    desktopPlacement = 'top',
    children,
}: ModalSheetProps) {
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
                        <Modal.Heading className={styles.title}>{title}</Modal.Heading>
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
