import { Chip, Disclosure as HeroDisclosure } from '@heroui/react'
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
        <HeroDisclosure className={styles.root} defaultExpanded={defaultOpen}>
            <HeroDisclosure.Heading>
                <HeroDisclosure.Trigger className={styles.summary}>
                    <span className={styles.titleGroup}>
                        <span className={styles.title}>{title}</span>
                        {badge && (
                            <Chip size="sm" className={styles.badge}>
                                {badge}
                            </Chip>
                        )}
                    </span>
                    <HeroDisclosure.Indicator className={styles.chevron} />
                </HeroDisclosure.Trigger>
            </HeroDisclosure.Heading>
            <HeroDisclosure.Content>
                <HeroDisclosure.Body className={styles.content}>{children}</HeroDisclosure.Body>
            </HeroDisclosure.Content>
        </HeroDisclosure>
    )
}
