import { Modal } from '@heroui/react'
import type { ReactNode } from 'react'
import styles from './modal-sheet.module.css'

export interface ModalSheetProps {
    open: boolean
    title: string
    onClose: () => void
    size?: 'compact' | 'sm' | 'md' | 'lg' | 'xl'
    children: ReactNode
}

export function ModalSheet({ open, title, onClose, size = 'md', children }: ModalSheetProps) {
    return (
        <Modal.Backdrop
            isOpen={open}
            onOpenChange={(next) => {
                if (!next) onClose()
            }}
            variant="blur"
        >
            <Modal.Container placement="auto" size="lg" className={styles.container}>
                <Modal.Dialog className={[styles.sheet, styles[size]].join(' ')}>
                    <span className={styles.handle} aria-hidden="true" />
                    <div className={styles.header}>
                        <Modal.Heading className={styles.title}>{title}</Modal.Heading>
                        <Modal.CloseTrigger aria-label="关闭" className={styles.close} />
                    </div>
                    {children}
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    )
}

export function ModalBody({ children }: { children: ReactNode }) {
    return <div className={styles.body}>{children}</div>
}

export function ModalFooter({ children }: { children: ReactNode }) {
    return <div className={styles.footer}>{children}</div>
}
