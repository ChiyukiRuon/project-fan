import { Surface } from '@heroui/react'
import type { ReactNode } from 'react'
import { Navigation, type NavigationProps } from './navigation'
import styles from './app-shell.module.css'

export interface AppShellProps {
    navigation: NavigationProps
    header: ReactNode
    children: ReactNode
}

export function AppShell({ navigation, header, children }: AppShellProps) {
    return (
        <Surface variant="transparent" className={styles.shell}>
            <Navigation {...navigation} />
            <main className={styles.main}>
                <div className={styles.container}>
                    {header}
                    {children}
                </div>
            </main>
        </Surface>
    )
}
