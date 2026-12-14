import { EmptyState as HeroEmptyState, Typography } from '@heroui/react'
import type { ReactNode } from 'react'
import styles from './empty-state.module.css'

export interface EmptyStateProps {
    icon?: ReactNode
    title: string
    description?: string
    action?: ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
    return (
        <HeroEmptyState className={styles.root}>
            {icon && <div className={styles.icon}>{icon}</div>}
            <Typography.Heading level={2} align="center" className={styles.title}>
                {title}
            </Typography.Heading>
            {description && (
                <Typography.Paragraph align="center" className={styles.description}>
                    {description}
                </Typography.Paragraph>
            )}
            {action && <div className={styles.action}>{action}</div>}
        </HeroEmptyState>
    )
}
