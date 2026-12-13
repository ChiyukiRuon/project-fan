import { AlertCircle } from 'lucide-react'
import styles from './error-banner.module.css'

export function ErrorBanner({ message }: { message: string }) {
    if (!message) return null
    return (
        <div className={styles.banner} role="alert">
            <AlertCircle size={17} className={styles.icon} aria-hidden="true" />
            <span>{message}</span>
        </div>
    )
}
