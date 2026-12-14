import { useState } from 'react'
import { getAvatarInitial, type AvatarProps } from '@fan/core'
import { getAvatarTint } from '@fan/design-tokens'
import styles from './avatar.module.css'

export interface WebAvatarProps extends AvatarProps {
    className?: string
}

export function Avatar({ name, avatarUrl, size = 'md', className }: WebAvatarProps) {
    const [failedUrl, setFailedUrl] = useState<string>()
    const initial = getAvatarInitial(name)
    const tint = getAvatarTint(initial)
    return (
        <span
            title={name}
            aria-hidden="true"
            className={[styles.avatar, styles[size], className].filter(Boolean).join(' ')}
            style={tint}
        >
            {avatarUrl && avatarUrl !== failedUrl ? (
                <img
                    className={styles.image}
                    src={avatarUrl}
                    referrerPolicy="no-referrer"
                    alt=""
                    onError={() => setFailedUrl(avatarUrl)}
                />
            ) : (
                initial
            )}
        </span>
    )
}
