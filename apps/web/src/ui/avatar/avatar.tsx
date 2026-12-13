import { getAvatarInitial, type AvatarProps } from '@fan/core'
import { getAvatarTint } from '@fan/design-tokens'
import styles from './avatar.module.css'

export interface WebAvatarProps extends AvatarProps {
    className?: string
}

export function Avatar({ name, size = 'md', className }: WebAvatarProps) {
    const initial = getAvatarInitial(name)
    const tint = getAvatarTint(initial)
    return (
        <span
            title={name}
            aria-hidden="true"
            className={[styles.avatar, styles[size], className].filter(Boolean).join(' ')}
            style={tint}
        >
            {initial}
        </span>
    )
}
