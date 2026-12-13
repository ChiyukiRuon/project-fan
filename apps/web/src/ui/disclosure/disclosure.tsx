import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import styles from './disclosure.module.css'

export interface DisclosureProps {
    title: string
    badge?: string
    defaultOpen?: boolean
    children: ReactNode
}

export function Disclosure({ title, badge, defaultOpen, children }: DisclosureProps) {
    return (
        <details className={styles.root} open={defaultOpen}>
            <summary className={styles.summary}>
                <span className={styles.titleGroup}>
                    <span className={styles.title}>{title}</span>
                    {badge && <span className={styles.badge}>{badge}</span>}
                </span>
                <ChevronDown size={18} className={styles.chevron} aria-hidden="true" />
            </summary>
            <div className={styles.content}>{children}</div>
        </details>
    )
}
