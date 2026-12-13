import { Input } from '@heroui/react'
import type { ComponentProps } from 'react'
import styles from './text-field.module.css'

export interface TextFieldProps extends ComponentProps<typeof Input> {
    label: string
}

export function TextField({ label, className, ...props }: TextFieldProps) {
    return (
        <label className={[styles.field, className].filter(Boolean).join(' ')}>
            <span className={styles.label}>{label}</span>
            <Input {...props} />
        </label>
    )
}
