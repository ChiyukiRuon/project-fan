import { Alert } from '@heroui/react'
import { AlertCircle } from 'lucide-react'
import styles from './error-banner.module.css'

export function ErrorBanner({ message }: { message: string }) {
    if (!message) return null
    return (
        <Alert status="danger" className={styles.banner} role="alert">
            <Alert.Indicator>
                <AlertCircle size={17} className={styles.icon} aria-hidden="true" />
            </Alert.Indicator>
            <Alert.Content>
                <Alert.Description className={styles.message}>{message}</Alert.Description>
            </Alert.Content>
        </Alert>
    )
}
