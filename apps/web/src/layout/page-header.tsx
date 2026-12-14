import { Button, Typography } from '@heroui/react'
import { Plus, RefreshCw } from 'lucide-react'
import styles from './page-header.module.css'

export interface PageHeaderProps {
    title: string
    busy: boolean
    canRefresh: boolean
    primaryLabel: string
    onRefresh: () => void
    onPrimaryAction: () => void
}

export function PageHeader({
    title,
    busy,
    canRefresh,
    primaryLabel,
    onRefresh,
    onPrimaryAction,
}: PageHeaderProps) {
    return (
        <header className={styles.header}>
            <Typography.Heading level={1} className={styles.title}>
                {title}
            </Typography.Heading>
            <div className={styles.actions}>
                <Button
                    isIconOnly
                    variant="ghost"
                    aria-label="刷新"
                    isDisabled={busy || !canRefresh}
                    onPress={onRefresh}
                >
                    <RefreshCw size={17} className={busy ? styles.spinning : undefined} />
                </Button>
                <Button className={styles.primaryBtn} onPress={onPrimaryAction}>
                    <Plus size={18} />
                    <span>{primaryLabel}</span>
                </Button>
            </div>
        </header>
    )
}
