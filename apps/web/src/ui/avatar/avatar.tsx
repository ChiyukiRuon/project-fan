import { Avatar as HeroAvatar } from '@heroui/react'
import { getAvatarInitial, type AvatarProps } from '@fan/core'
import { getAvatarTint } from '@fan/design-tokens'
import styles from './avatar.module.css'

export interface WebAvatarProps extends AvatarProps {
    className?: string
}

export function Avatar({ name, avatarUrl, size = 'md', className }: WebAvatarProps) {
    const initial = getAvatarInitial(name)
    const tint = getAvatarTint(initial)
    return (
        <HeroAvatar
            size={size}
            title={name}
            aria-hidden="true"
            className={[styles.avatar, styles[size], className].filter(Boolean).join(' ')}
        >
            {avatarUrl && <HeroAvatar.Image src={avatarUrl} referrerPolicy="no-referrer" alt="" />}
            <HeroAvatar.Fallback style={tint} className={styles.initial}>
                {initial}
            </HeroAvatar.Fallback>
        </HeroAvatar>
    )
}
